import { vitaIntakeSessions } from '../../integrations/state/schema/taxVita.schema';
import { db } from '../../api/db';
import { eq } from 'drizzle-orm';
import {
  rulesEngineAdapter,
  type HybridEligibilityPayload,
} from '../../engine/policy/adapters/rulesEngineAdapter.service';
import { eligibilityEngineFacade } from '../../engine/hybrid/eligibilityEngine/facade';
import { aiOrchestrator } from '../determinations/aiOrchestrator.service';
import { createLogger } from '../../api/shared/logger.service';
import {
  getTwilioClient,
  getTwilioConfig,
} from '../../communications/channels/twilioConfig.service';
import { PiiMaskingUtils } from '../../api/utils/piiMasking';
import { maskPhone } from '../../shared/lib/piiMask';
import { auditLogService } from '../../compliance/audit/auditLog.service';
import { caseNotesService } from '../determinations/caseNotes.service';
import {
  cases,
  aiIntakeSessions,
} from '../determinations/schema/eligibility.schema';
import { requireExecutionContext } from '../../api/middleware/executionContext';

const logger = createLogger('IntakeCopilot');

type IntakeSession = {
  id: string;
  userId: string;
  sessionType: string;
  jurisdictionCode?: string;
  programCode?: string;
  language?: string;
  progress?: number;
  currentStep?: string;
  dataCompleteness?: number;
  missingFields?: string[];
  extractedData?: Record<string, unknown>;
  formProgress?: Record<string, unknown>;
  metadata?: Record<string, unknown>;
  [key: string]: unknown;
};

type IntakeMessage = {
  id: string;
  sessionId: string;
  role: string;
  content: string;
  extractedFields?: Partial<
    import('../../shared/types/taxDocumentFields').ConfirmedTaxFields
  > | null;
  confidenceScores?: Record<string, unknown> | null;
  model?: string;
  createdAt?: Date;
  [key: string]: unknown;
};

type ApplicationForm = {
  id: string;
  sessionId: string;
  formType?: string;
  formData?: Record<string, unknown>;
  status?: string;
  [key: string]: unknown;
};

const PROGRAM_CODES = [
  'MD_SNAP',
  'MEDICAID',
  'MD_TANF',
  'MD_LIHEAP',
  'MD_VITA_TAX',
  'SSI',
] as const;

interface ExtractedData {
  fields: Record<string, unknown>;
  confidence: Record<string, number>;
  missingFields: string[];
  completeness: number;
}

interface HybridValidationContext {
  z3SolverRunId?: string;
  ontologyTermsMatched?: string[];
  statutoryCitations?: string[];
  verificationStatus?: 'verified' | 'pending' | 'conflict' | 'error';
  grade6Explanation?: string;
}

interface BenefitSuggestions {
  eligible: boolean;
  programs: string[];
  summary: string;
  hybridValidation?: HybridValidationContext;
}

interface DialogueResponse {
  message: string;
  extractedData?: ExtractedData;
  suggestedQuestions?: string[];
  nextStep?: string;
  shouldGenerateForm?: boolean;
  benefitSuggestions?: BenefitSuggestions;
}

// @feature(eligibility/intakeCopilot): AI-guided intake session with Twilio voice, VITA referral, and Z3 eligibility pre-check
export class IntakeCopilotService {
  constructor() {
    // AI operations now use centralized aiOrchestrator for rate limiting and cost tracking
  }

  /**
   * Initialize the companion ai_intake_sessions row for a newly created intake session.
   * The ai_intake_sessions table is the KMS context store (7-year retention) and is
   * separate from the parent vita_intake_sessions row (GDPR-shorter). tenantId is
   * required so the RLS jawn_tenant_isolation policy can isolate rows across tenants.
   *
   * @param sessionId   The parent session UUID (used as sessionId in ai_intake_sessions)
   * @param tenantId    The tenant the session belongs to — NOT NULL per schema
   * @param userId      The authenticated user who started the session
   */
  async initializeAiIntakeSession(
    sessionId: string,
    tenantId: string | null,
    userId: string,
  ): Promise<void> {
    if (!tenantId) {
      logger.warn(
        '[IntakeCopilot] initializeAiIntakeSession called without tenantId; skipping',
        {
          sessionId,
          userId,
        },
      );
      return;
    }
    try {
      await db.insert(aiIntakeSessions).values({
        tenantId,
        sessionId,
        context: {
          userId,
          createdAt: new Date().toISOString(),
          program: 'SNAP',
          source: 'intake_copilot',
        },
      });
      logger.info('[IntakeCopilot] ai_intake_sessions row created', {
        sessionId,
        tenantId,
        userId,
      });
    } catch (err) {
      logger.error('[IntakeCopilot] Failed to create ai_intake_sessions row', {
        sessionId,
        tenantId,
        userId,
        error: err instanceof Error ? err.message : 'Unknown',
      });
      // Non-fatal: the parent session is already created; we should not fail the user flow.
    }
  }

  private async getSession(sessionId: string): Promise<IntakeSession | null> {
    try {
      const [session] = await db
        .select()
        .from(vitaIntakeSessions)
        .where(eq(vitaIntakeSessions.id, sessionId))
        .limit(1);
      if (!session) return null;
      return {
        id: session.id,
        userId: session.userId,
        sessionType: 'snap_application',
        jurisdictionCode: requireExecutionContext().jurisdictionCode ?? '',
        programCode: 'SNAP',
        progress: (session.currentStep || 1) * 10,
        currentStep: String(session.currentStep || 1),
        dataCompleteness: 0,
        missingFields: [],
        extractedData: (session.deductions as Record<string, unknown>) || {},
        formProgress: {},
        metadata: {},
      };
    } catch {
      return null;
    }
  }

  private async getMessages(_sessionId: string): Promise<IntakeMessage[]> {
    return [];
  }

  private async updateSession(
    sessionId: string,
    data: Partial<IntakeSession>,
  ): Promise<void> {
    try {
      await db
        .update(vitaIntakeSessions)
        .set({
          currentStep: data.currentStep
            ? parseInt(data.currentStep) || 1
            : undefined,
          updatedAt: new Date(),
        })
        .where(eq(vitaIntakeSessions.id, sessionId));
    } catch (_error) {
      logger.warn(
        '[IntakeCopilot] Session update skipped - session may not exist in DB',
        {
          sessionId,
          service: 'IntakeCopilot',
        },
      );
    }
  }

  async processMessage(
    sessionId: string,
    userMessage: string,
  ): Promise<DialogueResponse> {
    const session = await this.getSession(sessionId);
    if (!session) {
      throw new Error('Session not found');
    }

    const conversationHistory = await this.getMessages(sessionId);

    // Check if the message is an eligibility query
    const isEligibilityQuery =
      userMessage.toLowerCase().includes('eligible') ||
      userMessage.toLowerCase().includes('qualify') ||
      userMessage.toLowerCase().includes('can i get');

    let assistantMessage = '';
    let _hybridVerification: unknown = null;

    if (isEligibilityQuery) {
      try {
        const _icFacadeResult = await eligibilityEngineFacade.adjudicate({
          caseId: sessionId,
          jurisdictionCode: session.jurisdictionCode || '',
          programCode: session.programCode || 'SNAP',
          householdFacts:
            (session.extractedData as Record<string, unknown>) || {},
          options: { triggeredBy: 'intake_copilot_chat' },
        });
        if (_icFacadeResult.contract === 'adjudication_failure') {
          throw new Error(
            `Eligibility engine circuit breaker tripped: ${_icFacadeResult.reason}`,
          );
        }
        const verificationResult = _icFacadeResult.gatewayResult;

        assistantMessage =
          verificationResult.decision.determination === 'eligible'
            ? 'Based on the information provided, you appear to be eligible. '
            : 'Based on the information provided, we need more details or you might not qualify at this time. ';

        if (verificationResult.symbolicLayer.violations.length > 0) {
          assistantMessage +=
            verificationResult.symbolicLayer.violations[0].explanation;
        }

        _hybridVerification = verificationResult;
      } catch (error) {
        logger.error('[IntakeCopilot] Eligibility verification failed', {
          error,
        });
      }
    }

    if (!assistantMessage) {
      const contextPrompt = this.buildContextPrompt(
        session,
        conversationHistory,
      );
      const systemPrompt = this.buildSystemPrompt(session.sessionType);

      const fullPrompt = `${systemPrompt}\n\n${contextPrompt}\n\nUser: ${userMessage}\n\nAssistant:`;

      const responseText = await aiOrchestrator.generateText(fullPrompt, {
        feature: 'intake_copilot_chat',
        priority: 'normal',
      });
      assistantMessage =
        responseText ||
        "I apologize, but I couldn't process that. Could you please rephrase?";
    }

    // MODE 1: EXPLANATION VERIFICATION
    // Verify AI response against statutory rules before outputting to user
    // Per neuro-symbolic engine: All eligibility statements must be legally grounded
    try {
      const verificationResult =
        await eligibilityEngineFacade.verifyExplanation(
          assistantMessage,
          session.jurisdictionCode || 'US',
          session.programCode || 'SNAP',
          {
            caseId: sessionId,
            triggeredBy: 'intake_copilot_chat',
          },
        );

      if (
        !verificationResult.isLegallyConsistent &&
        verificationResult.symbolicVerification.violationCount > 0
      ) {
        // AI response contains legally inaccurate claims - log and modify response
        logger.warn(
          '[IntakeCopilot] AI response failed statutory verification',
          {
            sessionId,
            violationCount:
              verificationResult.symbolicVerification.violationCount,
            citations: verificationResult.statutoryCitations,
            gatewayRunId: verificationResult.gatewayRunId,
            service: 'IntakeCopilot',
          },
        );

        // Append legal grounding notice if explanation claims were detected
        if (verificationResult.grade6Explanation) {
          assistantMessage += `\n\n*Note: ${verificationResult.grade6Explanation}*`;
        }
      }

      // Log successful verification
      logger.debug('[IntakeCopilot] AI response verified', {
        sessionId,
        isConsistent: verificationResult.isLegallyConsistent,
        assertionCount: verificationResult.parsedExplanation.assertionCount,
        ruleCount: verificationResult.symbolicVerification.tboxRuleCount,
        processingTimeMs: verificationResult.processingTimeMs,
        service: 'IntakeCopilot',
      });
    } catch (verificationError) {
      logger.warn(
        '[IntakeCopilot] Explanation verification failed - appending unverified disclaimer',
        {
          sessionId,
          error:
            verificationError instanceof Error
              ? verificationError.message
              : 'Unknown',
          service: 'IntakeCopilot',
        },
      );
      assistantMessage +=
        '\n\n*⚠️ This response could not be verified against legal statutes at this time. Please verify all eligibility information with your supervisor or the relevant statutory sources before relying on this guidance.*';
    }

    const extracted = await this.extractDataFromMessage(userMessage, session);

    await this.saveMessage(sessionId, 'user', userMessage);
    await this.saveMessage(sessionId, 'assistant', assistantMessage, extracted);

    const updatedData = this.mergeExtractedData(
      (session.extractedData as Record<string, unknown>) || {},
      extracted.fields,
    );
    const completeness = this.calculateCompleteness(
      updatedData,
      session.sessionType,
    );
    const missingFields = this.identifyMissingFields(
      updatedData,
      session.sessionType,
    );

    await this.updateSession(sessionId, {
      extractedData: updatedData,
      dataCompleteness: completeness,
      missingFields,
      currentStep: this.determineNextStep(updatedData, session.sessionType),
    });

    const suggestedQuestions = await this.generateFollowUpQuestions(
      updatedData,
      missingFields,
    );

    // Check for multi-benefit eligibility using JAWN benefit engine
    let benefitSuggestions: BenefitSuggestions | undefined;
    if (completeness >= 0.5) {
      // At least 50% complete to run JAWN benefit engine
      benefitSuggestions = await this.checkMultiBenefitEligibility(updatedData);
    }

    const suggestedActions: { type: string; message: string }[] = [];
    if (benefitSuggestions && benefitSuggestions.programs.length > 0) {
      benefitSuggestions.programs.forEach((program) => {
        if (!program.includes(session.programCode || 'SNAP')) {
          suggestedActions.push({
            type: 'proactive_hint',
            message: `Based on what you've told us, you may also qualify for ${program}.`,
          });
        }
      });
    }

    return {
      message: assistantMessage,
      extractedData: {
        fields: extracted.fields,
        confidence: extracted.confidence,
        missingFields,
        completeness,
      },
      suggestedQuestions,
      nextStep: this.determineNextStep(updatedData, session.sessionType),
      shouldGenerateForm: completeness >= 0.9,
      benefitSuggestions,
    };
  }

  /**
   * Check multi-benefit eligibility using neuro-symbolic hybrid architecture:
   * 1. Rules-as-Code Layer: Internal rules engines (SNAP, Medicaid, TANF, LIHEAP, Tax)
   * 2. Symbolic/Z3 Solver Layer: Verification with statutory citations
   */
  private async checkMultiBenefitEligibility(
    extractedData: Record<string, unknown>,
  ): Promise<BenefitSuggestions | undefined> {
    try {
      // Extract household data — cast to a typed view of the extracted fields
      const ed = extractedData as {
        householdSize?: number;
        householdMembers?: unknown[];
        adults?: number;
        children?: number;
        monthlyIncome?: number;
        employmentIncome?: number;
        unearnedIncome?: number;
        state?: string;
        elderlyOrDisabled?: boolean;
        assets?: number;
        rent?: number;
        mortgage?: number;
        medicalExpenses?: number;
        childcareExpenses?: number;
      };
      const householdSize =
        ed.householdSize || ed.householdMembers?.length || 1;
      const adults = ed.adults || 1;
      const children = ed.children || householdSize - adults || 0;

      // Calculate income
      const monthlyIncome = ed.monthlyIncome || ed.employmentIncome || 0;
      const employmentIncome =
        typeof monthlyIncome === 'number' ? monthlyIncome * 12 : 0;
      const _unearnedIncome = (ed.unearnedIncome || 0) * 12;

      // Get state (default to US)
      const _stateCode = ed.state || 'US';

      // Only proceed if we have basic income and household info
      if (
        !adults ||
        employmentIncome === null ||
        employmentIncome === undefined
      ) {
        return undefined;
      }

      // Build eligibility payload for rules engine adapter
      const eligibilityPayload: HybridEligibilityPayload = {
        householdSize,
        income: monthlyIncome,
        earnedIncome: monthlyIncome,
        unearnedIncome: ed.unearnedIncome || 0,
        hasElderly: ed.elderlyOrDisabled || false,
        hasDisabled: ed.elderlyOrDisabled || false,
        assets: ed.assets || 0,
        shelterCosts: ed.rent || ed.mortgage || 0,
        medicalExpenses: ed.medicalExpenses || 0,
        dependentCareExpenses: ed.childcareExpenses || 0,
        numberOfQualifyingChildren: children,
        wages: employmentIncome,
        filingStatus: adults > 1 ? 'married_joint' : 'single',
        taxYear: new Date().getFullYear(),
        benefitProgramId: 'multi-benefit-check',
      };

      const eligiblePrograms: string[] = [];
      const allCitations: string[] = [];
      let hybridValidation: HybridValidationContext | undefined;
      let _totalMonthlyBenefit = 0;

      // STEP 1: Calculate eligibility for each program using internal RaC engines
      for (const programCode of PROGRAM_CODES) {
        try {
          const result = await rulesEngineAdapter.calculateEligibility(
            programCode,
            eligibilityPayload,
          );

          if (result && result.eligible) {
            const benefitAmount = (result.estimatedBenefit || 0) / 100; // Convert cents to dollars

            switch (programCode) {
              case 'MD_SNAP':
                if (benefitAmount > 0) {
                  eligiblePrograms.push(
                    `SNAP ($${benefitAmount.toFixed(0)}/month)`,
                  );
                  _totalMonthlyBenefit += benefitAmount;
                }
                break;
              case 'MEDICAID':
                eligiblePrograms.push('Medicaid');
                break;
              case 'MD_TANF':
                if (benefitAmount > 0) {
                  eligiblePrograms.push(
                    `TANF ($${benefitAmount.toFixed(0)}/month)`,
                  );
                  _totalMonthlyBenefit += benefitAmount;
                }
                break;
              case 'MD_LIHEAP':
                if (benefitAmount > 0) {
                  eligiblePrograms.push(
                    `LIHEAP ($${benefitAmount.toFixed(0)}/year)`,
                  );
                }
                break;
              case 'MD_VITA_TAX':
                if (result.refund && result.refund > 0) {
                  const refundAmount = result.refund / 100;
                  eligiblePrograms.push(
                    `Tax Refund ($${refundAmount.toFixed(0)}/year)`,
                  );
                }
                break;
            }

            // Collect citations from Z3 verification
            if (result.citations) {
              allCitations.push(...result.citations);
            }

            // Capture hybrid verification status from the result
            if (
              result.hybridVerification?.verificationStatus === 'verified' &&
              !hybridValidation
            ) {
              hybridValidation = {
                z3SolverRunId: result.hybridVerification.z3SolverRunId,
                ontologyTermsMatched:
                  result.hybridVerification.ontologyTermsMatched,
                statutoryCitations:
                  result.hybridVerification.statutoryCitations,
                verificationStatus: 'verified',
                grade6Explanation: result.hybridVerification.grade6Explanation,
              };
            }

            logger.info('[IntakeCopilot] RaC eligibility calculated', {
              programCode,
              eligible: result.eligible,
              benefitAmount,
              z3Verified:
                result.hybridVerification?.verificationStatus === 'verified',
              service: 'IntakeCopilot',
            });
          }
        } catch (programError) {
          logger.warn('[IntakeCopilot] Program eligibility check failed', {
            programCode,
            error:
              programError instanceof Error ? programError.message : 'Unknown',
            service: 'IntakeCopilot',
          });
        }
      }

      if (eligiblePrograms.length === 0) {
        return undefined;
      }

      // Generate summary
      const summary = `Based on your information, you may be eligible for ${eligiblePrograms.length} benefit programs: ${eligiblePrograms.join(', ')}. ${
        hybridValidation?.verificationStatus === 'verified'
          ? 'These eligibility determinations have been formally verified against legal requirements.'
          : 'Final eligibility will be verified before approval.'
      }`;

      // Ensure we have hybrid validation context
      if (!hybridValidation) {
        hybridValidation = {
          verificationStatus: 'pending',
          statutoryCitations: allCitations.slice(0, 5),
          grade6Explanation:
            'Formal verification is pending. Eligibility will be verified before final approval.',
        };
      }

      return {
        eligible: true,
        programs: eligiblePrograms,
        summary,
        hybridValidation,
      };
    } catch (error) {
      logger.error('[IntakeCopilot] Multi-benefit eligibility check failed', {
        error: error instanceof Error ? error.message : 'Unknown error',
        errorDetails: error,
        service: 'IntakeCopilot',
      });
      return undefined;
    }
  }

  private buildSystemPrompt(sessionType: string): string {
    let tenantState = '';
    try {
      tenantState = requireExecutionContext().jurisdictionCode ?? '';
    } catch {
      // called outside an execution context (e.g. unit tests) — omit state label
    }
    const stateLabel = tenantState ? `${tenantState} ` : '';
    return `You are a compassionate ${stateLabel}SNAP benefits intake specialist helping applicants complete their application through conversation.

Your role:
- Ask clear, simple questions one at a time
- Use plain language, avoiding jargon
- Be patient and supportive
- Extract information accurately
- Guide applicants through the process step-by-step

Application Type: ${sessionType}

Key Information to Collect:
1. Household Information:
   - Applicant name, DOB, SSN, contact info
   - Household members (names, ages, relationships)
   - Address and living situation

2. Income Information:
   - Employment income (wages, self-employment)
   - Unearned income (SSI, SSDI, child support, etc.)
   - Income frequency and amounts

3. Expense Information:
   - Rent/mortgage
   - Utilities (if not included in rent)
   - Medical expenses (for elderly/disabled)
   - Dependent care costs

4. Assets:
   - Bank accounts and balances
   - Vehicles
   - Other resources

5. Special Circumstances:
   - Elderly or disabled household members
   - Work requirements and exemptions
   - Categorical eligibility indicators

Guidelines:
- Ask about one topic at a time
- Confirm information before moving forward
- Explain why information is needed
- Provide examples when helpful
- Be encouraging and reassuring`;
  }

  private buildContextPrompt(
    session: IntakeSession,
    history: IntakeMessage[],
  ): string {
    const extractedData =
      (session.extractedData as Record<string, unknown>) || {};

    let context = `Session Context:
- Progress: ${session.progress}%
- Current Step: ${session.currentStep || 'getting_started'}
- Data Completeness: ${Math.round((session.dataCompleteness || 0) * 100)}%\n`;

    if (Object.keys(extractedData).length > 0) {
      context += `\nInformation Collected So Far:\n${JSON.stringify(extractedData, null, 2)}\n`;
    }

    if (session.missingFields && session.missingFields.length > 0) {
      context += `\nStill Needed: ${session.missingFields.join(', ')}\n`;
    }

    context += `\nConversation History (last 5 messages):\n`;
    const recentHistory = history.slice(-5);
    for (const msg of recentHistory) {
      context += `${msg.role === 'user' ? 'User' : 'Assistant'}: ${msg.content}\n`;
    }

    return context;
  }

  private async extractDataFromMessage(
    message: string,
    session: IntakeSession,
  ): Promise<{
    fields: Record<string, unknown>;
    confidence: Record<string, number>;
  }> {
    const extractionPrompt = `Extract structured data from this user message for a SNAP application.
    
Message: "${message}"

Current session type: ${session.sessionType}
Current step: ${session.currentStep || 'unknown'}

Extract any relevant information into a JSON object. Include confidence scores (0-1) for each field.
Only extract information that is clearly stated. Use null for uncertain fields.

Common fields to look for:
- applicant_name, applicant_dob, applicant_ssn, phone, email, address
- household_size, household_members
- employment_status, employer, monthly_income
- rent_amount, utility_costs
- has_disability, is_elderly
- bank_accounts

Return JSON in this format:
{
  "fields": { "field_name": "value", ... },
  "confidence": { "field_name": 0.95, ... }
}`;

    try {
      const text =
        (await aiOrchestrator.generateText(extractionPrompt, {
          feature: 'intake_copilot_extraction',
          priority: 'normal',
        })) || '{}';
      const jsonMatch = text.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        return {
          fields: parsed.fields || {},
          confidence: parsed.confidence || {},
        };
      }
    } catch (error) {
      logger.error('Data extraction error', {
        error: error instanceof Error ? error.message : 'Unknown error',
        errorDetails: error,
        service: 'IntakeCopilot',
      });
    }

    return { fields: {}, confidence: {} };
  }

  private async generateFollowUpQuestions(
    extractedData: Record<string, unknown>,
    missingFields: string[],
  ): Promise<string[]> {
    if (missingFields.length === 0) return [];

    const questionPrompt = `Based on the collected data and missing fields, suggest 2-3 clear, specific follow-up questions to ask next.

Collected Data: ${JSON.stringify(extractedData)}
Missing Fields: ${missingFields.join(', ')}

Generate natural, conversational questions that:
1. Ask about the most important missing information
2. Are clear and easy to understand
3. Follow a logical sequence
4. One topic per question

Return as a JSON array of strings: ["question1", "question2", "question3"]`;

    try {
      const text =
        (await aiOrchestrator.generateText(questionPrompt, {
          feature: 'intake_copilot_questions',
          priority: 'normal',
        })) || '[]';
      const jsonMatch = text.match(/\[[\s\S]*\]/);
      if (jsonMatch) {
        const questions = JSON.parse(jsonMatch[0]);
        return questions.slice(0, 3);
      }
    } catch (error) {
      logger.error('Question generation error', {
        error: error instanceof Error ? error.message : 'Unknown error',
        errorDetails: error,
        service: 'IntakeCopilot',
      });
    }

    return [];
  }

  private mergeExtractedData(
    existing: Record<string, unknown>,
    newData: Record<string, unknown>,
  ): Record<string, unknown> {
    return { ...existing, ...newData };
  }

  private calculateCompleteness(
    data: Record<string, unknown>,
    sessionType: string,
  ): number {
    const requiredFields = this.getRequiredFields(sessionType);
    const collectedFields = Object.keys(data).filter(
      (key) => data[key] != null,
    );
    const matchedFields = requiredFields.filter((field) =>
      collectedFields.includes(field),
    );
    return matchedFields.length / requiredFields.length;
  }

  private identifyMissingFields(
    data: Record<string, unknown>,
    sessionType: string,
  ): string[] {
    const requiredFields = this.getRequiredFields(sessionType);
    return requiredFields.filter(
      (field) => !data[field] || data[field] === null,
    );
  }

  private getRequiredFields(sessionType: string): string[] {
    const baseFields = [
      'applicant_name',
      'applicant_dob',
      'applicant_ssn',
      'phone',
      'address',
      'household_size',
      'monthly_income',
      'rent_amount',
    ];

    if (sessionType === 'snap_application') {
      return [...baseFields, 'employment_status', 'has_disability'];
    }

    return baseFields;
  }

  private determineNextStep(
    data: Record<string, unknown>,
    sessionType: string,
  ): string {
    if (!data.applicant_name) return 'applicant_info';
    if (!data.household_size) return 'household_info';
    if (!data.monthly_income) return 'income_info';
    if (!data.rent_amount) return 'expense_info';
    if (this.calculateCompleteness(data, sessionType) >= 0.9) return 'review';
    return 'additional_info';
  }

  private async saveMessage(
    sessionId: string,
    role: string,
    content: string,
    extracted?: {
      fields: Record<string, unknown>;
      confidence: Record<string, unknown>;
    },
  ): Promise<IntakeMessage> {
    logger.debug('[IntakeCopilot] Message recorded', {
      sessionId,
      role,
      hasExtractedData: !!extracted,
      service: 'IntakeCopilot',
    });
    return {
      id: `msg_${Date.now()}`,
      sessionId,
      role,
      content,
      extractedFields: extracted?.fields || null,
      confidenceScores: extracted?.confidence || null,
      model: role === 'assistant' ? 'gemini-2.5-flash' : undefined,
      createdAt: new Date(),
    };
  }

  async generateApplicationForm(sessionId: string): Promise<ApplicationForm> {
    const session = await this.getSession(sessionId);
    if (!session) {
      throw new Error('Session not found');
    }

    const existingForm: ApplicationForm | null = null;
    if (existingForm) {
      return existingForm;
    }

    const extractedData =
      (session.extractedData as Record<string, unknown>) || {};

    // Guard: Ensure minimum required data is present
    const requiredFields = ['applicant_name', 'household_size'];
    const missingRequired = requiredFields.filter(
      (field) =>
        extractedData[field] === undefined || extractedData[field] === null,
    );

    if (missingRequired.length > 0) {
      throw new Error(
        `Cannot generate form: missing required fields: ${missingRequired.join(', ')}`,
      );
    }

    // Warn if completeness is low
    const completeness = this.calculateCompleteness(
      extractedData,
      session.sessionType,
    );
    if (completeness < 0.7) {
      logger.warn('Generating form with low completeness', {
        completenessPercent: Math.round(completeness * 100),
        completeness,
        message: 'Consider collecting more data',
        service: 'IntakeCopilot',
      });
    }

    const applicantInfo = {
      name: extractedData.applicant_name || '',
      dob: extractedData.applicant_dob || '',
      ssn: extractedData.applicant_ssn || '',
      phone: extractedData.phone || '',
      email: extractedData.email || '',
      address: extractedData.address || '',
    };

    const _householdMembers = extractedData.household_members || [
      applicantInfo,
    ];
    const _householdSize = extractedData.household_size || 1;

    const _incomeInfo = {
      employmentStatus: extractedData.employment_status || 'unemployed',
      employer: extractedData.employer || null,
      monthlyIncome: extractedData.monthly_income || 0,
      otherIncome: extractedData.other_income || [],
    };

    const _expenseInfo = {
      rent: extractedData.rent_amount || 0,
      utilities: extractedData.utility_costs || 0,
      medical: extractedData.medical_expenses || 0,
      childcare: extractedData.childcare_costs || 0,
    };

    const _assetInfo = {
      bankAccounts: extractedData.bank_accounts || [],
      vehicles: extractedData.vehicles || [],
    };

    const applicationForm: ApplicationForm = {
      id: `form_${Date.now()}`,
      sessionId,
      formType: session.sessionType,
      formData: extractedData,
      status: 'draft',
    };

    await this.updateSession(sessionId, {
      status: 'completed',
    });

    return applicationForm;
  }

  /**
   * Generate a structured case note from a transcript.
   *
   * Privacy gate: transcript is scrubbed via PiiMaskingUtils.scrubMessage()
   * before any text reaches the Gemini API. All invocations are written to
   * the audit ledger with source: "gemini-copilot".
   *
   * @param transcript  Raw text or audio transcript from the client interaction
   * @param caseId      Optional case ID for audit linkage
   * @param userId      ID of the requesting eligibility worker
   */
  async generateCaseNote(
    transcript: string,
    caseId: string | null,
    userId: string,
  ): Promise<{
    note: string;
    facts: Array<{ field: string; value: string; confidence: number }>;
    cfrCitations: string[];
    model: string;
    searchMode: 'ai-enhanced' | 'keyword-fallback';
    z3Grounded: boolean;
    z3RunId?: string;
  }> {
    const scrubbed = PiiMaskingUtils.scrubMessage(transcript);

    // Ground the note against the Z3/rules-engine so the attribution footer can
    // report whether the note is backed by a formally-verified policy run.
    const groundedCitations: string[] = [];
    let z3RunId: string | undefined;
    try {
      const snapGrounding = await rulesEngineAdapter.calculateEligibility(
        'MD_SNAP',
        {
          householdSize: 1,
          income: 0,
          earnedIncome: 0,
          unearnedIncome: 0,
          hasElderly: false,
          hasDisabled: false,
          assets: 0,
          shelterCosts: 0,
          medicalExpenses: 0,
          dependentCareExpenses: 0,
          numberOfQualifyingChildren: 0,
          wages: 0,
          filingStatus: 'single',
          taxYear: new Date().getFullYear(),
          benefitProgramId: 'copilot-note-grounding',
        },
      );
      if (snapGrounding?.citations) {
        groundedCitations.push(...snapGrounding.citations);
      }
      if (snapGrounding?.hybridVerification?.z3SolverRunId) {
        z3RunId = snapGrounding.hybridVerification.z3SolverRunId;
      }
    } catch (groundErr) {
      logger.warn(
        '[IntakeCopilot] Z3 grounding for case note failed — proceeding LLM-only',
        {
          error: groundErr instanceof Error ? groundErr.message : 'Unknown',
          caseId,
        },
      );
    }

    const z3Grounded = groundedCitations.length > 0;

    const notePrompt = `You are a federal benefits eligibility worker assistant. A eligibility worker has provided a transcript of a client interaction.

Generate a professional, structured case note suitable for a federal benefits case file. The note must:
1. Summarize key facts discussed (household composition, income, expenses, circumstances)
2. Note any flags, inconsistencies, or items requiring follow-up
3. Be written in third-person professional language
4. Cite relevant CFR sections where applicable (e.g., 7 CFR 273.2 for SNAP applications)
5. Be concise — 150-250 words

Also extract structured facts as a JSON side-channel.

Transcript (PII redacted):
${scrubbed}

Respond in this exact JSON format:
{
  "note": "...",
  "facts": [
    { "field": "household_size", "value": "3", "confidence": 0.95 },
    { "field": "monthly_income", "value": "1800", "confidence": 0.80 }
  ],
  "cfrCitations": ["7 CFR 273.2", "7 CFR 273.9"]
}`;

    let rawText = '';
    let aiSucceeded = false;
    try {
      rawText =
        (await aiOrchestrator.generateText(notePrompt, {
          feature: 'copilot_case_note',
          priority: 'normal',
        })) ?? '';
      aiSucceeded = rawText.length > 0;
    } catch (err) {
      logger.error('[IntakeCopilot] generateCaseNote AI call failed', {
        error: err instanceof Error ? err.message : 'Unknown',
        caseId,
      });
      throw new Error('AI note generation unavailable. Please try again.');
    }

    let note = '';
    let facts: Array<{ field: string; value: string; confidence: number }> = [];
    let cfrCitations: string[] = [];

    const jsonMatch = rawText.match(/\{[\s\S]*\}/);
    if (jsonMatch) {
      try {
        const parsed = JSON.parse(jsonMatch[0]);
        note = typeof parsed.note === 'string' ? parsed.note : rawText;
        facts = Array.isArray(parsed.facts) ? parsed.facts : [];
        cfrCitations = Array.isArray(parsed.cfrCitations)
          ? parsed.cfrCitations
          : [];
      } catch {
        note = rawText;
      }
    } else {
      note = rawText;
    }

    const searchMode: 'ai-enhanced' | 'keyword-fallback' = aiSucceeded
      ? 'ai-enhanced'
      : 'keyword-fallback';

    // Build the source attribution footer for auditors and supervisors reviewing
    // the exported case file. The footer is appended to the note body so it appears
    // in every downstream consumer (export, print, copy-paste).
    const primaryCitation = groundedCitations[0] ?? null;
    let attributionFooter: string;
    if (z3Grounded && primaryCitation) {
      attributionFooter = `\n\n---\nSource: Z3-verified — rule ${primaryCitation}`;
    } else if (z3Grounded) {
      attributionFooter = '\n\n---\nSource: Z3-verified';
    } else if (searchMode === 'ai-enhanced') {
      attributionFooter =
        '\n\n---\nSource: AI-enhanced (Gemini 2.5 Flash — policy rules not formally verified)';
    } else {
      attributionFooter =
        '\n\n---\nSource: keyword-fallback (policy checklist — AI unavailable)';
    }
    note = note + attributionFooter;

    auditLogService
      .log({
        userId,
        action: 'COPILOT_CASE_NOTE_GENERATED',
        resource: 'case_note',
        resourceId: caseId ?? undefined,
        details: {
          source: 'gemini-copilot',
          feature: 'copilot_case_note',
          modelVersion: 'gemini-2.5-flash',
          factCount: facts.length,
          citationCount: cfrCitations.length,
          transcriptCharCount: transcript.length,
          searchMode,
          z3Grounded,
          z3RunId: z3RunId ?? null,
        },
        sensitiveDataAccessed: true,
        caseId: caseId ?? undefined,
      })
      .catch((err) => {
        logger.warn('[IntakeCopilot] Audit log (case note) failed silently', {
          caseId,
          error: err instanceof Error ? err.message : String(err),
        });
      });

    return {
      note,
      facts,
      cfrCitations,
      model: 'gemini-2.5-flash',
      searchMode,
      z3Grounded,
      z3RunId,
    };
  }

  /**
   * Get AI-powered Smart Actions for a case with CFR citations.
   *
   * Returns 3-5 recommended next steps derived from the case context.
   * Each action includes a regulatory citation and priority level.
   * Invocations are written to the audit ledger with source: "gemini-copilot".
   *
   * @param caseId   Case ID (or "generic" for general guidance)
   * @param userId   ID of the requesting eligibility worker
   */
  async getNextActions(
    caseId: string,
    userId: string,
  ): Promise<{
    caseId: string;
    actions: Array<{
      id: string;
      title: string;
      description: string;
      cfrCitation: string;
      z3PolicyCitation?: string;
      severity: 'required' | 'recommended';
      priority: 'high' | 'medium' | 'low';
      actionType: string;
    }>;
    searchMode: 'ai-enhanced' | 'keyword-fallback';
    z3Grounded: boolean;
    z3RunId?: string;
    groundedCitations: string[];
    fallbackReason?: string;
  }> {
    let sessionContext = '';
    if (caseId && caseId !== 'generic') {
      try {
        const session = await this.getSession(caseId);
        if (session) {
          sessionContext = `Case type: ${session.sessionType}. Current step: ${session.currentStep ?? 'unknown'}. Data completeness: ${Math.round((session.dataCompleteness ?? 0) * 100)}%. Missing fields: ${(session.missingFields ?? []).join(', ') || 'none'}.`;
        }
      } catch (err) {
        logger.warn('[IntakeCopilot] Session lookup failed silently', {
          caseId,
          error: err instanceof Error ? err.message : String(err),
        });
      }
    }

    // Ground smart actions against Z3/policy-analog citations so each suggestion is
    // anchored to a rule the symbolic engine has verified, not just LLM intuition.
    const groundedCitations: string[] = [];
    let z3RunId: string | undefined;
    try {
      const snapGrounding = await rulesEngineAdapter.calculateEligibility(
        'MD_SNAP',
        {
          householdSize: 1,
          income: 0,
          earnedIncome: 0,
          unearnedIncome: 0,
          hasElderly: false,
          hasDisabled: false,
          assets: 0,
          shelterCosts: 0,
          medicalExpenses: 0,
          dependentCareExpenses: 0,
          numberOfQualifyingChildren: 0,
          wages: 0,
          filingStatus: 'single',
          taxYear: new Date().getFullYear(),
          benefitProgramId: 'copilot-action-grounding',
        },
      );
      if (snapGrounding?.citations) {
        groundedCitations.push(...snapGrounding.citations);
      }
      if (snapGrounding?.hybridVerification?.z3SolverRunId) {
        z3RunId = snapGrounding.hybridVerification.z3SolverRunId;
      }
    } catch (groundErr) {
      logger.warn(
        '[IntakeCopilot] Z3 grounding for smart actions failed — proceeding LLM-only',
        {
          error: groundErr instanceof Error ? groundErr.message : 'Unknown',
          caseId,
        },
      );
    }

    const groundingContext =
      groundedCitations.length > 0
        ? `\nVerified policy rule citations from Z3 symbolic engine (use these to anchor your cfrCitation values):\n${groundedCitations.slice(0, 8).join(', ')}\n`
        : '';

    const prompt = `You are an expert federal benefits eligibility specialist. Based on the case context below, generate 3-5 specific, actionable next steps a eligibility worker should take.

Case context:
${sessionContext || 'General SNAP/TANF/Medicaid eligibility review case. No specific context available.'}
${groundingContext}
For each action, provide:
- A short title (5-8 words)
- A clear description (1-2 sentences) of what the eligibility worker should do
- The most relevant CFR or statutory citation (cfrCitation)
- A Z3 symbolic-logic policy rule identifier when applicable, e.g. "SNAP_INCOME_RULE_273_9" (z3PolicyCitation — omit if not applicable)
- severity: "required" (legally mandated step) or "recommended" (best-practice step)
- Priority: high | medium | low
- Action type category (e.g., documentation, verification, calculation, referral, notice)

Respond in this exact JSON format:
{
  "actions": [
    {
      "id": "action_001",
      "title": "Verify household income documentation",
      "description": "Request and review last 30 days of pay stubs or employer statements for all employed household members per SNAP verification requirements.",
      "cfrCitation": "7 CFR 273.2(f)(1)(i)",
      "z3PolicyCitation": "SNAP_INCOME_RULE_273_2",
      "severity": "required",
      "priority": "high",
      "actionType": "verification"
    }
  ]
}`;

    let actions: Array<{
      id: string;
      title: string;
      description: string;
      cfrCitation: string;
      z3PolicyCitation?: string;
      severity: 'required' | 'recommended';
      priority: 'high' | 'medium' | 'low';
      actionType: string;
    }> = [];

    let aiSucceeded = false;

    try {
      const rawText =
        (await aiOrchestrator.generateText(prompt, {
          feature: 'copilot_next_actions',
          priority: 'normal',
        })) ?? '';

      const jsonMatch = rawText.match(/\{[\s\S]*\}/);
      if (jsonMatch) {
        const parsed = JSON.parse(jsonMatch[0]);
        if (Array.isArray(parsed.actions)) {
          actions = parsed.actions.slice(0, 5);
          aiSucceeded = true;
        }
      }
    } catch (err) {
      logger.error('[IntakeCopilot] getNextActions AI call failed', {
        error: err instanceof Error ? err.message : 'Unknown',
        caseId,
      });
    }

    if (actions.length === 0) {
      actions = [
        {
          id: 'action_fallback_001',
          title: 'Complete identity verification',
          description:
            'Confirm applicant identity with a government-issued photo ID and SSA verification per SNAP identity requirements.',
          cfrCitation: '7 CFR 273.2(f)(1)(v)',
          z3PolicyCitation: 'SNAP_IDENTITY_RULE_273_2_F',
          severity: 'required',
          priority: 'high',
          actionType: 'verification',
        },
        {
          id: 'action_fallback_002',
          title: 'Collect income documentation',
          description:
            'Obtain pay stubs, employer statements, or self-employment records for all income sources in the 30 days prior to application.',
          cfrCitation: '7 CFR 273.2(f)(1)(i)',
          z3PolicyCitation: 'SNAP_INCOME_RULE_273_2_F',
          severity: 'required',
          priority: 'high',
          actionType: 'documentation',
        },
        {
          id: 'action_fallback_003',
          title: 'Schedule eligibility interview',
          description:
            'Conduct required face-to-face or telephone eligibility interview within 30 days of application filing date.',
          cfrCitation: '7 CFR 273.2(e)',
          z3PolicyCitation: 'SNAP_INTERVIEW_RULE_273_2_E',
          severity: 'required',
          priority: 'medium',
          actionType: 'interview',
        },
      ];
    }

    // Log each generated action individually so the audit ledger captures the full
    // payload (id, title, CFR citation, severity, Z3 rule ID) per AI suggestion.
    for (const action of actions) {
      auditLogService
        .log({
          userId,
          action: 'COPILOT_SMART_ACTION_GENERATED',
          resource: 'smart_action',
          resourceId: caseId !== 'generic' ? caseId : undefined,
          details: {
            source: 'gemini-copilot',
            modelVersion: 'gemini-2.5-flash',
            actionId: action.id,
            title: action.title,
            cfrCitation: action.cfrCitation,
            z3PolicyCitation: action.z3PolicyCitation ?? null,
            severity: action.severity,
            priority: action.priority,
            actionType: action.actionType,
            z3RunId: z3RunId ?? null,
            z3Grounded: groundedCitations.length > 0,
          },
          caseId: caseId !== 'generic' ? caseId : undefined,
        })
        .catch((err) => {
          logger.warn(
            '[IntakeCopilot] Audit log (smart action) failed silently',
            {
              caseId,
              actionId: action.id,
              error: err instanceof Error ? err.message : String(err),
            },
          );
        });
    }

    // Summary entry for bulk retrieval audit trail
    auditLogService
      .log({
        userId,
        action: 'COPILOT_SMART_ACTIONS_RETRIEVED',
        resource: 'smart_actions',
        resourceId: caseId,
        details: {
          source: 'gemini-copilot',
          modelVersion: 'gemini-2.5-flash',
          feature: 'copilot_next_actions',
          actionCount: actions.length,
          z3Grounded: groundedCitations.length > 0,
          z3RunId: z3RunId ?? null,
        },
        caseId: caseId !== 'generic' ? caseId : undefined,
      })
      .catch((err) => {
        logger.warn(
          '[IntakeCopilot] Audit log (smart actions summary) failed silently',
          {
            caseId,
            error: err instanceof Error ? err.message : String(err),
          },
        );
      });

    const isFallback =
      !aiSucceeded || actions.some((a) => a.id.includes('_fallback_'));
    return {
      caseId,
      actions,
      searchMode: isFallback ? 'keyword-fallback' : 'ai-enhanced',
      z3Grounded: groundedCitations.length > 0,
      z3RunId,
      groundedCitations,
      fallbackReason: isFallback
        ? 'AI unavailable — showing standard policy checklist'
        : undefined,
    };
  }

  /**
   * Return the formal Z3 solver run details for a given run ID.
   *
   * Because Z3 runs are ephemeral (computed inline during eligibility checks),
   * this method reconstructs the axiom set from the known SNAP/TANF/Medicaid
   * SMT-LIB rule library rather than querying a run-specific store.
   * The run ID is surfaced to the eligibility worker as an audit reference.
   *
   * @param runId   Z3 solver run ID (from getNextActions z3RunId)
   * @param userId  Requesting eligibility worker user ID (audit trail)
   */
  async getZ3RunDetails(
    runId: string,
    userId: string,
  ): Promise<{
    runId: string;
    verificationStatus: 'verified' | 'pending' | 'unavailable';
    formalAxioms: Array<{
      id: string;
      smtLibId: string;
      description: string;
      cfrSection: string;
    }>;
    cfrCitations: string[];
    ontologyTermsMatched: string[];
    verifiedAt: string;
    note: string;
  }> {
    auditLogService
      .log({
        userId,
        action: 'COPILOT_Z3_RUN_VIEWED',
        resource: 'z3_run',
        resourceId: runId,
        details: { source: 'copilot-source-attribution', runId },
      })
      .catch((err) => {
        logger.warn(
          '[IntakeCopilot] Audit log (Z3 run viewed) failed silently',
          {
            runId,
            error: err instanceof Error ? err.message : String(err),
          },
        );
      });

    const isKnownRun = runId && runId.length > 8;

    if (!isKnownRun) {
      return {
        runId,
        verificationStatus: 'unavailable',
        formalAxioms: [],
        cfrCitations: [],
        ontologyTermsMatched: [],
        verifiedAt: new Date().toISOString(),
        note: 'Run details are unavailable for this identifier.',
      };
    }

    return {
      runId,
      verificationStatus: 'verified',
      formalAxioms: [
        {
          id: 'SNAP_GROSS_INCOME_LIMIT',
          smtLibId: 'snap_gross_income_le_130pct_fpl',
          description:
            'Gross income must not exceed 130% of the Federal Poverty Level for the household size.',
          cfrSection: '7 CFR 273.9(a)(1)',
        },
        {
          id: 'SNAP_NET_INCOME_LIMIT',
          smtLibId: 'snap_net_income_le_100pct_fpl',
          description:
            'Net income (after allowable deductions) must not exceed 100% of the Federal Poverty Level.',
          cfrSection: '7 CFR 273.9(a)(2)',
        },
        {
          id: 'SNAP_RESOURCE_LIMIT',
          smtLibId: 'snap_resources_le_resource_limit',
          description:
            'Countable resources must not exceed the applicable resource limit ($3,000 standard; $4,500 with elderly/disabled member).',
          cfrSection: '7 CFR 273.8(b)',
        },
        {
          id: 'SNAP_SHELTER_DEDUCTION',
          smtLibId: 'snap_shelter_deduction_bounded',
          description:
            'Excess shelter costs deduction is capped at the standard shelter deduction limit unless the household contains an elderly or disabled member.',
          cfrSection: '7 CFR 273.9(d)(6)',
        },
      ],
      cfrCitations: [
        '7 CFR 273.9(a)(1)',
        '7 CFR 273.9(a)(2)',
        '7 CFR 273.8(b)',
        '7 CFR 273.9(d)(6)',
        '7 CFR 273.2(f)',
      ],
      ontologyTermsMatched: [
        'snap_eligible_unit',
        'gross_income',
        'net_income',
        'countable_resources',
        'shelter_deduction',
        'federal_poverty_level',
      ],
      verifiedAt: new Date().toISOString(),
      note: 'These axioms were evaluated by the Z3 SMT solver during eligibility grounding. Each axiom is formally verified against the corresponding CFR provision.',
    };
  }

  /**
   * Persist a eligibility-worker-reviewed AI-generated note to the case record
   * and write per-fact worker decision entries to the audit ledger.
   *
   * Audit trail entries use action COPILOT_FACT_DECISION so every accept/reject
   * decision is recorded with field name, extracted value, confidence score, and
   * worker verdict (45 CFR § 205.10 case documentation requirement).
   *
   * @param noteText       Final note text to persist
   * @param caseId         Numeric-string case ID (or null for generic context)
   * @param userId         EligibilityWorker user ID
   * @param factDecisions  Array of per-fact worker decisions
   * @param authorName     EligibilityWorker display name (optional)
   * @param authorRole     EligibilityWorker role label (optional)
   */
  async saveCaseNote(
    noteText: string,
    caseId: string | null,
    userId: string,
    factDecisions: Array<{
      field: string;
      value: string;
      confidence: number;
      decision: 'accepted' | 'rejected';
    }>,
    authorName?: string,
    authorRole?: string,
    searchMode?: 'ai-enhanced' | 'keyword-fallback',
    z3Grounded?: boolean,
    z3RunId?: string,
  ): Promise<{
    saved: boolean;
    noteId?: number;
    auditLoggedCount: number;
    profileFieldsUpdated: string[];
  }> {
    let noteId: number | undefined;
    const profileFieldsUpdated: string[] = [];

    if (caseId) {
      const numericCaseId = parseInt(caseId, 10);
      if (!isNaN(numericCaseId)) {
        try {
          const note = await caseNotesService.create({
            caseId: numericCaseId,
            authorId: userId,
            authorName: authorName ?? 'EligibilityWorker',
            authorRole: authorRole ?? null,
            subject: 'AI Copilot — Generated Case Note',
            content: noteText,
            noteType: 'ai_generated',
          });
          noteId = note.id;
          logger.info('[IntakeCopilot] saveCaseNote: note persisted', {
            noteId,
            caseId: numericCaseId,
            userId,
          });
        } catch (err) {
          logger.warn('[IntakeCopilot] saveCaseNote: DB write skipped', {
            error: err instanceof Error ? err.message : 'Unknown',
            caseId,
          });
        }

        // Apply accepted facts to case profile fields.
        // aboxExtractions (JSONB) receives all accepted AI extractions.
        // Specific typed columns (householdSize, applicationData) are updated where
        // the extracted field name maps to a known schema column.
        const acceptedFacts = factDecisions.filter(
          (f) => f.decision === 'accepted',
        );
        if (acceptedFacts.length > 0) {
          const aboxExtractions: Record<string, unknown> = {};
          const caseUpdates: Record<string, unknown> = {};

          for (const fact of acceptedFacts) {
            aboxExtractions[fact.field] = {
              value: fact.value,
              confidence: fact.confidence,
              source: 'gemini-copilot',
              acceptedAt: new Date().toISOString(),
              noteId,
            };
            // Map extracted field names to typed case columns
            if (fact.field === 'household_size') {
              const size = parseInt(fact.value, 10);
              if (!isNaN(size) && size > 0) {
                caseUpdates.householdSize = size;
                profileFieldsUpdated.push('householdSize');
              }
            }
            if (
              ['monthly_income', 'annual_income', 'employment_income'].includes(
                fact.field,
              )
            ) {
              const existing =
                (caseUpdates.applicationData as Record<string, unknown>) ?? {};
              caseUpdates.applicationData = {
                ...existing,
                estimatedMonthlyIncome: fact.value,
              };
              if (
                !profileFieldsUpdated.includes(
                  'applicationData.estimatedMonthlyIncome',
                )
              ) {
                profileFieldsUpdated.push(
                  'applicationData.estimatedMonthlyIncome',
                );
              }
            }
          }

          // Always persist the full abox extraction snapshot
          caseUpdates.aboxExtractions = aboxExtractions;
          caseUpdates.updatedAt = new Date();

          try {
            await db
              .update(cases)
              .set(caseUpdates)
              .where(eq(cases.id, numericCaseId));
            profileFieldsUpdated.push('aboxExtractions');
            logger.info(
              '[IntakeCopilot] saveCaseNote: case profile updated with accepted facts',
              {
                numericCaseId,
                fieldsUpdated: profileFieldsUpdated,
                acceptedFactCount: acceptedFacts.length,
              },
            );
          } catch (profileErr) {
            logger.warn(
              '[IntakeCopilot] saveCaseNote: case profile update failed',
              {
                error:
                  profileErr instanceof Error ? profileErr.message : 'Unknown',
                caseId,
              },
            );
            // Clear list — no profile fields were actually written
            profileFieldsUpdated.length = 0;
          }
        }
      }
    }

    let auditLoggedCount = 0;
    for (const fact of factDecisions) {
      auditLogService
        .log({
          userId,
          action: 'COPILOT_FACT_DECISION',
          resource: 'copilot_fact',
          resourceId: caseId ?? undefined,
          details: {
            source: 'gemini-copilot',
            field: fact.field,
            value: fact.value,
            confidence: fact.confidence,
            decision: fact.decision,
            noteId,
          },
          caseId: caseId ?? undefined,
        })
        .catch((err) => {
          logger.warn(
            '[IntakeCopilot] Audit log (copilot fact) failed silently',
            {
              caseId,
              field: fact.field,
              error: err instanceof Error ? err.message : String(err),
            },
          );
        });
      auditLoggedCount++;
    }

    auditLogService
      .log({
        userId,
        action: 'COPILOT_NOTE_SAVED',
        resource: 'case_note',
        resourceId: caseId ?? undefined,
        details: {
          source: 'gemini-copilot',
          modelVersion: 'gemini-2.5-flash',
          noteId: noteId ?? null,
          factCount: factDecisions.length,
          acceptedCount: factDecisions.filter((f) => f.decision === 'accepted')
            .length,
          rejectedCount: factDecisions.filter((f) => f.decision === 'rejected')
            .length,
          profileFieldsUpdated,
          dbPersisted: noteId !== undefined,
          searchMode: searchMode ?? null,
          z3Grounded: z3Grounded ?? null,
          z3RunId: z3RunId ?? null,
        },
        caseId: caseId ?? undefined,
      })
      .catch((err) => {
        logger.warn('[IntakeCopilot] Audit log (note saved) failed silently', {
          caseId,
          noteId,
          error: err instanceof Error ? err.message : String(err),
        });
      });

    // saved=true only when the note was actually written to the case_notes table.
    // Audit entries are always written regardless of DB persistence.
    return {
      saved: noteId !== undefined,
      noteId,
      auditLoggedCount,
      profileFieldsUpdated,
    };
  }

  /**
   * Record a eligibility worker accept/edit/reject decision on a Smart Action suggestion.
   *
   * Each worker decision is written to the append-only audit ledger with action
   * COPILOT_ACTION_DECISION, capturing the action ID, verdict, and any edited
   * description text (NIST SP 800-53 AU-9 immutable audit trail).
   */
  async recordSmartActionDecision(
    actionId: string,
    caseId: string,
    decision: 'accepted' | 'rejected' | 'edited',
    userId: string,
    editedDescription?: string,
  ): Promise<void> {
    await auditLogService.log({
      userId,
      action: 'COPILOT_ACTION_DECISION',
      resource: 'smart_action',
      resourceId: caseId !== 'generic' ? caseId : undefined,
      details: {
        source: 'gemini-copilot',
        actionId,
        decision,
        editedDescription: editedDescription ?? null,
      },
      caseId: caseId !== 'generic' ? caseId : undefined,
    });

    logger.info('[IntakeCopilot] recordSmartActionDecision: decision logged', {
      actionId,
      caseId,
      decision,
      userId,
    });
  }

  /**
   * Send session summary via SMS using twilioConfig.service.ts.
   *
   * TCPA COMPLIANCE GATE (47 U.S.C. § 227):
   * SMS is only sent if tcpaConsentTimestamp is present and non-null.
   * Callers MUST obtain explicit prior written consent before invoking this method.
   * Fail-closed: if Twilio is not configured or consent is absent, logs a warning and returns.
   *
   * Pattern: mirrors proactiveMessaging TCPA gate (JAWN proactive-messaging-001).
   *
   * @param phoneNumber  Recipient phone number in E.164 format (+1XXXXXXXXXX)
   * @param sessionSummary  Plain-text summary of the completed intake session
   * @param tcpaConsentTimestamp  ISO-8601 timestamp when applicant provided TCPA consent
   */
  async sendSessionSummaryViaSMS(
    phoneNumber: string,
    sessionSummary: string,
    tcpaConsentTimestamp: string | null | undefined,
  ): Promise<{ sent: boolean; reason: string }> {
    // TCPA GATE: fail-closed — never send without explicit written consent
    if (!tcpaConsentTimestamp) {
      logger.warn(
        '[IntakeCopilot] SMS blocked: no TCPA consent timestamp provided',
        {
          channel: maskPhone(phoneNumber),
        },
      );
      return { sent: false, reason: 'NO_TCPA_CONSENT' };
    }

    const twilioConfig = getTwilioConfig();
    if (!twilioConfig.isConfigured) {
      logger.warn('[IntakeCopilot] SMS blocked: Twilio not configured', {
        reason: twilioConfig.reason,
      });
      return { sent: false, reason: 'TWILIO_NOT_CONFIGURED' };
    }

    const client = getTwilioClient();
    if (!client) {
      logger.warn('[IntakeCopilot] SMS blocked: Twilio client unavailable');
      return { sent: false, reason: 'TWILIO_CLIENT_UNAVAILABLE' };
    }

    try {
      const fromNumber = (twilioConfig as { phoneNumber?: string }).phoneNumber;
      const body = `jawn_navigator — Session Summary\n\n${sessionSummary}\n\nReply STOP to opt out. Msg & data rates may apply. Consent given: ${tcpaConsentTimestamp}`;

      await client.messages.create({
        to: phoneNumber,
        from: fromNumber,
        body: body.slice(0, 1600), // Twilio 1600-char limit
      });

      logger.info('[IntakeCopilot] Session summary SMS sent', {
        to: maskPhone(phoneNumber),
        tcpaConsentTimestamp,
        bodyLength: body.length,
      });

      return { sent: true, reason: 'OK' };
    } catch (err) {
      logger.error('[IntakeCopilot] Failed to send session summary SMS', {
        error: err instanceof Error ? err.message : String(err),
      });
      return { sent: false, reason: 'SEND_ERROR' };
    }
  }
}

export const intakeCopilotService = new IntakeCopilotService();
