// @control(7CFR/273.2): Reduces documentation burden via electronic verification per SNAP simplified-reporting requirements
import { db } from '../../api/db';
import { sql } from 'drizzle-orm';
import { dbRows } from './../../api/utils/typeUtils.ts';
import { createLogger } from '../../api/shared/logger.service';

const serviceLogger = createLogger('adminBurdenReduction');

interface BurdenComponentRow {
  id: number;
  tenant_id: string;
  component_code: string;
  component_name: string;
  component_category: string;
  description: string;
  measurement_method: string;
  data_source: string;
  weight_factor: string;
  is_active: boolean;
}

interface BurdenAssessmentRow {
  id: number;
  tenant_id: string;
  case_id: string | null;
  application_id: string | null;
  program_type: string;
  assessment_date: string;
  assessor_id: string | null;
  assessment_type: string;
  total_burden_score: string | null;
  burden_level: string;
  component_scores: Record<string, number> | null;
  time_spent_minutes: number | null;
  documents_required: number | null;
  documents_submitted: number | null;
  contacts_made: number | null;
  eligibility_uncertainty_score: string | null;
  staff_courtesy_rating: number | null;
  notes: string | null;
}

interface EquityMetricRow {
  id: number;
  tenant_id: string;
  reporting_period: string;
  program_type: string;
  demographic_category: string;
  demographic_value: string;
  sample_size: number | null;
  avg_burden_score: string | null;
  avg_processing_days: string | null;
  approval_rate: string | null;
  churn_rate: string | null;
  documentation_burden_rate: string | null;
  staff_courtesy_avg: string | null;
  disparity_flag: boolean;
  disparity_notes: string | null;
}

interface DocRequirementRow {
  id: number;
  tenant_id: string;
  program_type: string;
  document_type: string;
  document_name: string;
  is_required: boolean;
  alternative_accepted: boolean;
  verification_method: string;
  simplification_status: string;
  regulatory_citation: string | null;
  burden_weight: string | null;
  estimated_minutes: number | null;
}

interface StaffFeedbackRow {
  id: number;
  tenant_id: string;
  case_id: string | null;
  application_id: string | null;
  staff_id: string | null;
  office_id: string | null;
  interaction_date: string;
  interaction_type: string;
  courtesy_rating: number | null;
  helpfulness_rating: number | null;
  clarity_rating: number | null;
  wait_time_minutes: number | null;
  issue_resolved: boolean;
  follow_up_required: boolean;
  feedback_text: string | null;
}

interface UncertaintyFactorRow {
  id: number;
  tenant_id: string;
  program_type: string;
  factor_code: string;
  factor_name: string;
  factor_category: string;
  uncertainty_weight: string | null;
  clarification_method: string;
  common_resolution: string;
  is_active: boolean;
}

interface InitiativeRow {
  id: number;
  tenant_id: string;
  initiative_code: string;
  initiative_name: string;
  target_component: string;
  description: string;
  implementation_date: string | null;
  status: string;
  expected_reduction_pct: string | null;
  actual_reduction_pct: string | null;
  computed_actual_reduction_pct: string | null;
  affected_programs: string[] | null;
  metrics: Record<string, unknown> | null;
}

interface ConfigRow {
  config_key: string;
  config_value: string;
}

interface SummaryStatsRow {
  total: string;
  avg_score: string | null;
  avg_time: string | null;
  avg_courtesy: string | null;
}

interface GroupCountRow {
  [key: string]: unknown;
  count: string;
}

interface DocSimplificationRow {
  simplified: string;
  total: string;
}

interface StaffCourtesyStatsRow {
  avg_courtesy: string | null;
  avg_helpfulness: string | null;
  avg_clarity: string | null;
  total: string;
  resolution_rate: string | null;
}

interface BurdenComponent {
  id: number;
  tenantId: string;
  componentCode: string;
  componentName: string;
  componentCategory: string;
  description: string;
  measurementMethod: string;
  dataSource: string;
  weightFactor: number;
  isActive: boolean;
}

interface BurdenAssessment {
  id: number;
  tenantId: string;
  caseId: string | null;
  applicationId: string | null;
  programType: string;
  assessmentDate: Date;
  assessorId: string | null;
  assessmentType: string;
  totalBurdenScore: number;
  burdenLevel: string;
  componentScores: Record<string, number>;
  timeSpentMinutes: number;
  documentsRequired: number;
  documentsSubmitted: number;
  contactsMade: number;
  eligibilityUncertaintyScore: number;
  staffCourtesyRating: number;
  notes: string | null;
}

interface EquityMetric {
  id: number;
  tenantId: string;
  reportingPeriod: string;
  programType: string;
  demographicCategory: string;
  demographicValue: string;
  sampleSize: number;
  avgBurdenScore: number;
  avgProcessingDays: number;
  approvalRate: number;
  churnRate: number;
  documentationBurdenRate: number;
  staffCourtesyAvg: number;
  disparityFlag: boolean;
  disparityNotes: string | null;
}

interface DocumentRequirement {
  id: number;
  tenantId: string;
  programType: string;
  documentType: string;
  documentName: string;
  isRequired: boolean;
  alternativeAccepted: boolean;
  verificationMethod: string;
  simplificationStatus: string;
  regulatoryCitation: string | null;
  burdenWeight: number;
  estimatedMinutes: number;
}

interface StaffFeedback {
  id: number;
  tenantId: string;
  caseId: string | null;
  applicationId: string | null;
  staffId: string | null;
  officeId: string | null;
  interactionDate: Date;
  interactionType: string;
  courtesyRating: number;
  helpfulnessRating: number;
  clarityRating: number;
  waitTimeMinutes: number;
  issueResolved: boolean;
  followUpRequired: boolean;
  feedbackText: string | null;
}

interface UncertaintyFactor {
  id: number;
  tenantId: string;
  programType: string;
  factorCode: string;
  factorName: string;
  factorCategory: string;
  uncertaintyWeight: number;
  clarificationMethod: string;
  commonResolution: string | null;
  isActive: boolean;
}

interface BurdenInitiative {
  id: number;
  tenantId: string;
  initiativeCode: string;
  initiativeName: string;
  targetComponent: string;
  description: string;
  implementationDate: Date | null;
  status: string;
  expectedReductionPct: number;
  actualReductionPct: number | null;
  affectedPrograms: string[];
  metrics: Record<string, unknown>;
}

interface BurdenSummary {
  totalAssessments: number;
  avgBurdenScore: number;
  avgTimeSpentMinutes: number;
  burdenByLevel: Record<string, number>;
  burdenByProgram: Record<string, number>;
  componentAverages: Record<string, number>;
  staffCourtesyAvg: number;
  activeInitiatives: number;
  documentSimplificationRate: number;
  equityDisparities: number;
}

class AdminBurdenReductionService {
  private mapComponentRow(row: BurdenComponentRow): BurdenComponent {
    return {
      id: row.id,
      tenantId: row.tenant_id,
      componentCode: row.component_code,
      componentName: row.component_name,
      componentCategory: row.component_category,
      description: row.description,
      measurementMethod: row.measurement_method,
      dataSource: row.data_source,
      weightFactor: parseFloat(row.weight_factor),
      isActive: row.is_active,
    };
  }

  private mapAssessmentRow(row: BurdenAssessmentRow): BurdenAssessment {
    return {
      id: row.id,
      tenantId: row.tenant_id,
      caseId: row.case_id,
      applicationId: row.application_id,
      programType: row.program_type,
      assessmentDate: new Date(row.assessment_date),
      assessorId: row.assessor_id,
      assessmentType: row.assessment_type,
      totalBurdenScore: parseFloat(row.total_burden_score || '0'),
      burdenLevel: row.burden_level,
      componentScores: row.component_scores || {},
      timeSpentMinutes: row.time_spent_minutes || 0,
      documentsRequired: row.documents_required || 0,
      documentsSubmitted: row.documents_submitted || 0,
      contactsMade: row.contacts_made || 0,
      eligibilityUncertaintyScore: parseFloat(
        row.eligibility_uncertainty_score || '0',
      ),
      staffCourtesyRating: row.staff_courtesy_rating || 0,
      notes: row.notes,
    };
  }

  private mapEquityMetricRow(row: EquityMetricRow): EquityMetric {
    return {
      id: row.id,
      tenantId: row.tenant_id,
      reportingPeriod: row.reporting_period,
      programType: row.program_type,
      demographicCategory: row.demographic_category,
      demographicValue: row.demographic_value,
      sampleSize: row.sample_size || 0,
      avgBurdenScore: parseFloat(row.avg_burden_score || '0'),
      avgProcessingDays: parseFloat(row.avg_processing_days || '0'),
      approvalRate: parseFloat(row.approval_rate || '0'),
      churnRate: parseFloat(row.churn_rate || '0'),
      documentationBurdenRate: parseFloat(row.documentation_burden_rate || '0'),
      staffCourtesyAvg: parseFloat(row.staff_courtesy_avg || '0'),
      disparityFlag: row.disparity_flag,
      disparityNotes: row.disparity_notes,
    };
  }

  private mapDocRequirementRow(row: DocRequirementRow): DocumentRequirement {
    return {
      id: row.id,
      tenantId: row.tenant_id,
      programType: row.program_type,
      documentType: row.document_type,
      documentName: row.document_name,
      isRequired: row.is_required,
      alternativeAccepted: row.alternative_accepted,
      verificationMethod: row.verification_method,
      simplificationStatus: row.simplification_status,
      regulatoryCitation: row.regulatory_citation,
      burdenWeight: parseFloat(row.burden_weight || '1'),
      estimatedMinutes: row.estimated_minutes || 15,
    };
  }

  private mapStaffFeedbackRow(row: StaffFeedbackRow): StaffFeedback {
    return {
      id: row.id,
      tenantId: row.tenant_id,
      caseId: row.case_id,
      applicationId: row.application_id,
      staffId: row.staff_id,
      officeId: row.office_id,
      interactionDate: new Date(row.interaction_date),
      interactionType: row.interaction_type,
      courtesyRating: row.courtesy_rating || 0,
      helpfulnessRating: row.helpfulness_rating || 0,
      clarityRating: row.clarity_rating || 0,
      waitTimeMinutes: row.wait_time_minutes || 0,
      issueResolved: row.issue_resolved,
      followUpRequired: row.follow_up_required,
      feedbackText: row.feedback_text,
    };
  }

  private mapUncertaintyFactorRow(
    row: UncertaintyFactorRow,
  ): UncertaintyFactor {
    return {
      id: row.id,
      tenantId: row.tenant_id,
      programType: row.program_type,
      factorCode: row.factor_code,
      factorName: row.factor_name,
      factorCategory: row.factor_category,
      uncertaintyWeight: parseFloat(row.uncertainty_weight || '1'),
      clarificationMethod: row.clarification_method,
      commonResolution: row.common_resolution,
      isActive: row.is_active,
    };
  }

  private mapInitiativeRow(row: InitiativeRow): BurdenInitiative {
    const computedRaw = row.computed_actual_reduction_pct ?? null;
    return {
      id: row.id,
      tenantId: row.tenant_id,
      initiativeCode: row.initiative_code,
      initiativeName: row.initiative_name,
      targetComponent: row.target_component,
      description: row.description,
      implementationDate: row.implementation_date
        ? new Date(row.implementation_date)
        : null,
      status: row.status,
      expectedReductionPct: parseFloat(row.expected_reduction_pct || '0'),
      actualReductionPct: computedRaw !== null ? parseFloat(computedRaw) : null,
      affectedPrograms: row.affected_programs || [],
      metrics: row.metrics || {},
    };
  }

  async getConfig(tenantId: string): Promise<Record<string, string>> {
    const result = await db.execute(sql`
      SELECT config_key, config_value FROM admin_burden_config
      WHERE tenant_id = ${tenantId} OR tenant_id = 'FEDERAL'
      ORDER BY CASE WHEN tenant_id = ${tenantId} THEN 0 ELSE 1 END, display_order
    `);

    const config: Record<string, string> = {};
    for (const row of dbRows<ConfigRow>(result.rows)) {
      if (!config[row.config_key]) {
        config[row.config_key] = row.config_value;
      }
    }
    return config;
  }

  private async getBurdenLevel(
    tenantId: string,
    score: number,
  ): Promise<string> {
    const config = await this.getConfig(tenantId);
    const severeThreshold = parseFloat(config['threshold_severe'] || '7');
    const highThreshold = parseFloat(config['threshold_high'] || '5');
    const moderateThreshold = parseFloat(config['threshold_moderate'] || '3');

    if (score >= severeThreshold) return 'severe';
    if (score >= highThreshold) return 'high';
    if (score >= moderateThreshold) return 'moderate';
    return 'low';
  }

  async getBurdenComponents(tenantId: string): Promise<BurdenComponent[]> {
    const result = await db.execute(sql`
      SELECT id, tenant_id, component_code, component_name, component_category,
             description, measurement_method, data_source, weight_factor, is_active
      FROM admin_burden_components
      WHERE (tenant_id = ${tenantId} OR tenant_id = 'FEDERAL') AND is_active = true
      ORDER BY component_category, component_code
    `);
    return dbRows<BurdenComponentRow>(result.rows).map(this.mapComponentRow);
  }

  async getComponentsByCategory(
    tenantId: string,
    category: string,
  ): Promise<BurdenComponent[]> {
    const result = await db.execute(sql`
      SELECT id, tenant_id, component_code, component_name, component_category,
             description, measurement_method, data_source, weight_factor, is_active
      FROM admin_burden_components
      WHERE (tenant_id = ${tenantId} OR tenant_id = 'FEDERAL')
        AND component_category = ${category}
        AND is_active = true
      ORDER BY component_code
    `);
    return dbRows<BurdenComponentRow>(result.rows).map(this.mapComponentRow);
  }

  async getSummary(tenantId: string): Promise<BurdenSummary> {
    const assessmentsResult = await db.execute(sql`
      SELECT 
        COUNT(*) as total,
        AVG(total_burden_score) as avg_score,
        AVG(time_spent_minutes) as avg_time,
        AVG(staff_courtesy_rating) as avg_courtesy
      FROM admin_burden_assessments
      WHERE tenant_id = ${tenantId} OR tenant_id = 'FEDERAL'
    `);

    const byLevelResult = await db.execute(sql`
      SELECT burden_level, COUNT(*) as count
      FROM admin_burden_assessments
      WHERE (tenant_id = ${tenantId} OR tenant_id = 'FEDERAL')
        AND burden_level IS NOT NULL
      GROUP BY burden_level
    `);

    const byProgramResult = await db.execute(sql`
      SELECT program_type, COUNT(*) as count
      FROM admin_burden_assessments
      WHERE tenant_id = ${tenantId} OR tenant_id = 'FEDERAL'
      GROUP BY program_type
    `);

    const initiativesResult = await db.execute(sql`
      SELECT COUNT(*) as count FROM admin_burden_initiatives
      WHERE (tenant_id = ${tenantId} OR tenant_id = 'FEDERAL')
        AND status IN ('active', 'piloting')
    `);

    const docSimplificationResult = await db.execute(sql`
      SELECT 
        COUNT(*) FILTER (WHERE simplification_status != 'standard') as simplified,
        COUNT(*) as total
      FROM admin_burden_doc_requirements
      WHERE tenant_id = ${tenantId} OR tenant_id = 'FEDERAL'
    `);

    const disparitiesResult = await db.execute(sql`
      SELECT COUNT(*) as count FROM admin_burden_equity_metrics
      WHERE (tenant_id = ${tenantId} OR tenant_id = 'FEDERAL')
        AND disparity_flag = true
    `);

    const stats = dbRows<SummaryStatsRow>(assessmentsResult.rows)[0];
    const byLevel: Record<string, number> = {};
    const byProgram: Record<string, number> = {};

    const byLevelRows = dbRows<GroupCountRow & { burden_level: string }>(
      byLevelResult.rows,
    );
    for (const row of byLevelRows) {
      byLevel[row.burden_level] = parseInt(row.count);
    }

    const byProgramRows = dbRows<GroupCountRow & { program_type: string }>(
      byProgramResult.rows,
    );
    for (const row of byProgramRows) {
      byProgram[row.program_type] = parseInt(row.count);
    }

    const docStats = dbRows<DocSimplificationRow>(
      docSimplificationResult.rows,
    )[0];
    const simplificationRate =
      parseInt(docStats.total) > 0
        ? (parseInt(docStats.simplified) / parseInt(docStats.total)) * 100
        : 0;

    return {
      totalAssessments: parseInt(stats.total) || 0,
      avgBurdenScore: parseFloat(stats.avg_score || '0') || 0,
      avgTimeSpentMinutes: parseFloat(stats.avg_time || '0') || 0,
      burdenByLevel: byLevel,
      burdenByProgram: byProgram,
      componentAverages: {},
      staffCourtesyAvg: parseFloat(stats.avg_courtesy || '0') || 0,
      activeInitiatives:
        parseInt(
          (initiativesResult.rows as GroupCountRow[])[0]?.count || '0',
        ) || 0,
      documentSimplificationRate: simplificationRate,
      equityDisparities:
        parseInt(
          (disparitiesResult.rows as GroupCountRow[])[0]?.count || '0',
        ) || 0,
    };
  }

  async createAssessment(
    tenantId: string,
    data: {
      caseId?: string;
      applicationId?: string;
      programType: string;
      assessorId?: string;
      assessmentType: string;
      componentScores: Record<string, number>;
      timeSpentMinutes: number;
      documentsRequired: number;
      documentsSubmitted: number;
      contactsMade: number;
      eligibilityUncertaintyScore: number;
      staffCourtesyRating: number;
      notes?: string;
    },
  ): Promise<BurdenAssessment> {
    if (data.caseId && !('DOC_INSUFFICIENCY' in data.componentScores)) {
      try {
        const { insufficiencyRate } =
          await this.getDocumentationInsufficiencyRate(tenantId, data.caseId);
        data.componentScores['DOC_INSUFFICIENCY'] = parseFloat(
          (insufficiencyRate * 10).toFixed(1),
        );
      } catch {}
    }

    const components = await this.getBurdenComponents(tenantId);
    let totalScore = 0;
    let totalWeight = 0;

    for (const component of components) {
      const score = data.componentScores[component.componentCode] || 0;
      totalScore += score * component.weightFactor;
      totalWeight += component.weightFactor;
    }

    const avgScore = totalWeight > 0 ? totalScore / totalWeight : 0;
    const burdenLevel = await this.getBurdenLevel(tenantId, avgScore);

    const result = await db.execute(sql`
      INSERT INTO admin_burden_assessments (
        tenant_id, case_id, application_id, program_type, assessor_id,
        assessment_type, total_burden_score, burden_level, component_scores,
        time_spent_minutes, documents_required, documents_submitted,
        contacts_made, eligibility_uncertainty_score, staff_courtesy_rating, notes
      ) VALUES (
        ${tenantId}, ${data.caseId || null}, ${data.applicationId || null},
        ${data.programType}, ${data.assessorId || null}, ${data.assessmentType},
        ${avgScore}, ${burdenLevel}, ${JSON.stringify(data.componentScores)}::jsonb,
        ${data.timeSpentMinutes}, ${data.documentsRequired}, ${data.documentsSubmitted},
        ${data.contactsMade}, ${data.eligibilityUncertaintyScore},
        ${data.staffCourtesyRating}, ${data.notes || null}
      )
      RETURNING id, tenant_id, case_id, application_id, program_type, assessment_date,
                assessor_id, assessment_type, total_burden_score, burden_level, component_scores,
                time_spent_minutes, documents_required, documents_submitted, contacts_made,
                eligibility_uncertainty_score, staff_courtesy_rating, notes
    `);

    return this.mapAssessmentRow(dbRows<BurdenAssessmentRow>(result.rows)[0]);
  }

  async getAssessments(
    tenantId: string,
    filters?: { programType?: string; burdenLevel?: string; limit?: number },
  ): Promise<BurdenAssessment[]> {
    let query = sql`
      SELECT id, tenant_id, case_id, application_id, program_type, assessment_date,
             assessor_id, assessment_type, total_burden_score, burden_level, component_scores,
             time_spent_minutes, documents_required, documents_submitted, contacts_made,
             eligibility_uncertainty_score, staff_courtesy_rating, notes
      FROM admin_burden_assessments
      WHERE (tenant_id = ${tenantId} OR tenant_id = 'FEDERAL')
    `;

    if (filters?.programType) {
      query = sql`${query} AND program_type = ${filters.programType}`;
    }
    if (filters?.burdenLevel) {
      query = sql`${query} AND burden_level = ${filters.burdenLevel}`;
    }

    query = sql`${query} ORDER BY assessment_date DESC`;

    if (filters?.limit) {
      query = sql`${query} LIMIT ${filters.limit}`;
    }

    const result = await db.execute(query);
    return dbRows<BurdenAssessmentRow>(result.rows).map(this.mapAssessmentRow);
  }

  async getEquityMetrics(
    tenantId: string,
    reportingPeriod?: string,
  ): Promise<EquityMetric[]> {
    let query = sql`
      SELECT id, tenant_id, reporting_period, program_type, demographic_category,
             demographic_value, sample_size, avg_burden_score, avg_processing_days,
             approval_rate, churn_rate, documentation_burden_rate, staff_courtesy_avg,
             disparity_flag, disparity_notes
      FROM admin_burden_equity_metrics
      WHERE tenant_id = ${tenantId} OR tenant_id = 'FEDERAL'
    `;

    if (reportingPeriod) {
      query = sql`${query} AND reporting_period = ${reportingPeriod}`;
    }

    query = sql`${query} ORDER BY reporting_period DESC, demographic_category, demographic_value`;

    const result = await db.execute(query);
    return dbRows<EquityMetricRow>(result.rows).map(this.mapEquityMetricRow);
  }

  async getDisparities(tenantId: string): Promise<EquityMetric[]> {
    const result = await db.execute(sql`
      SELECT id, tenant_id, reporting_period, program_type, demographic_category,
             demographic_value, sample_size, avg_burden_score, avg_processing_days,
             approval_rate, churn_rate, documentation_burden_rate, staff_courtesy_avg,
             disparity_flag, disparity_notes
      FROM admin_burden_equity_metrics
      WHERE (tenant_id = ${tenantId} OR tenant_id = 'FEDERAL')
        AND disparity_flag = true
      ORDER BY reporting_period DESC
    `);
    return dbRows<EquityMetricRow>(result.rows).map(this.mapEquityMetricRow);
  }

  async getDocumentRequirements(
    tenantId: string,
    programType?: string,
  ): Promise<DocumentRequirement[]> {
    let query = sql`
      SELECT id, tenant_id, program_type, document_type, document_name, is_required,
             alternative_accepted, verification_method, simplification_status,
             regulatory_citation, burden_weight, estimated_minutes
      FROM admin_burden_doc_requirements
      WHERE tenant_id = ${tenantId} OR tenant_id = 'FEDERAL'
    `;

    if (programType) {
      query = sql`${query} AND program_type = ${programType}`;
    }

    query = sql`${query} ORDER BY program_type, document_type`;

    const result = await db.execute(query);
    return dbRows<DocRequirementRow>(result.rows).map(
      this.mapDocRequirementRow,
    );
  }

  async updateDocumentSimplification(
    tenantId: string,
    id: number,
    simplificationStatus: string,
    verificationMethod?: string,
  ): Promise<DocumentRequirement> {
    const result = await db.execute(sql`
      UPDATE admin_burden_doc_requirements
      SET simplification_status = ${simplificationStatus},
          verification_method = COALESCE(${verificationMethod || null}, verification_method),
          updated_at = NOW()
      WHERE id = ${id} AND (tenant_id = ${tenantId} OR tenant_id = 'FEDERAL')
      RETURNING id, tenant_id, program_type, document_type, document_name, is_required,
                alternative_accepted, verification_method, simplification_status,
                regulatory_citation, burden_weight, estimated_minutes
    `);

    if (result.rows.length === 0) {
      throw new Error('Document requirement not found');
    }

    return this.mapDocRequirementRow(dbRows<DocRequirementRow>(result.rows)[0]);
  }

  async createStaffFeedback(
    tenantId: string,
    data: {
      caseId?: string;
      applicationId?: string;
      staffId?: string;
      officeId?: string;
      interactionType: string;
      courtesyRating: number;
      helpfulnessRating: number;
      clarityRating: number;
      waitTimeMinutes?: number;
      issueResolved: boolean;
      followUpRequired?: boolean;
      feedbackText?: string;
    },
  ): Promise<StaffFeedback> {
    const result = await db.execute(sql`
      INSERT INTO admin_burden_staff_feedback (
        tenant_id, case_id, application_id, staff_id, office_id,
        interaction_type, courtesy_rating, helpfulness_rating, clarity_rating,
        wait_time_minutes, issue_resolved, follow_up_required, feedback_text
      ) VALUES (
        ${tenantId}, ${data.caseId || null}, ${data.applicationId || null},
        ${data.staffId || null}, ${data.officeId || null}, ${data.interactionType},
        ${data.courtesyRating}, ${data.helpfulnessRating}, ${data.clarityRating},
        ${data.waitTimeMinutes || null}, ${data.issueResolved},
        ${data.followUpRequired || false}, ${data.feedbackText || null}
      )
      RETURNING id, tenant_id, case_id, application_id, staff_id, office_id,
                interaction_date, interaction_type, courtesy_rating, helpfulness_rating,
                clarity_rating, wait_time_minutes, issue_resolved, follow_up_required, feedback_text
    `);

    return this.mapStaffFeedbackRow(dbRows<StaffFeedbackRow>(result.rows)[0]);
  }

  async getStaffFeedback(
    tenantId: string,
    filters?: { staffId?: string; officeId?: string; limit?: number },
  ): Promise<StaffFeedback[]> {
    let query = sql`
      SELECT id, tenant_id, case_id, application_id, staff_id, office_id,
             interaction_date, interaction_type, courtesy_rating, helpfulness_rating,
             clarity_rating, wait_time_minutes, issue_resolved, follow_up_required, feedback_text
      FROM admin_burden_staff_feedback
      WHERE tenant_id = ${tenantId} OR tenant_id = 'FEDERAL'
    `;

    if (filters?.staffId) {
      query = sql`${query} AND staff_id = ${filters.staffId}`;
    }
    if (filters?.officeId) {
      query = sql`${query} AND office_id = ${filters.officeId}`;
    }

    query = sql`${query} ORDER BY interaction_date DESC`;

    if (filters?.limit) {
      query = sql`${query} LIMIT ${filters.limit}`;
    }

    const result = await db.execute(query);
    return dbRows<StaffFeedbackRow>(result.rows).map(this.mapStaffFeedbackRow);
  }

  async getStaffCourtesyStats(tenantId: string): Promise<{
    avgCourtesy: number;
    avgHelpfulness: number;
    avgClarity: number;
    totalFeedback: number;
    issueResolutionRate: number;
  }> {
    const result = await db.execute(sql`
      SELECT 
        AVG(courtesy_rating) as avg_courtesy,
        AVG(helpfulness_rating) as avg_helpfulness,
        AVG(clarity_rating) as avg_clarity,
        COUNT(*) as total,
        AVG(CASE WHEN issue_resolved THEN 1 ELSE 0 END) * 100 as resolution_rate
      FROM admin_burden_staff_feedback
      WHERE tenant_id = ${tenantId} OR tenant_id = 'FEDERAL'
    `);

    const stats = dbRows<StaffCourtesyStatsRow>(result.rows)[0];
    return {
      avgCourtesy: parseFloat(stats?.avg_courtesy || '0') || 0,
      avgHelpfulness: parseFloat(stats?.avg_helpfulness || '0') || 0,
      avgClarity: parseFloat(stats?.avg_clarity || '0') || 0,
      totalFeedback: parseInt(stats?.total || '0') || 0,
      issueResolutionRate: parseFloat(stats?.resolution_rate || '0') || 0,
    };
  }

  async getUncertaintyFactors(
    tenantId: string,
    programType?: string,
  ): Promise<UncertaintyFactor[]> {
    let query = sql`
      SELECT id, tenant_id, program_type, factor_code, factor_name, factor_category,
             uncertainty_weight, clarification_method, common_resolution, is_active
      FROM admin_burden_uncertainty_factors
      WHERE (tenant_id = ${tenantId} OR tenant_id = 'FEDERAL') AND is_active = true
    `;

    if (programType) {
      query = sql`${query} AND program_type = ${programType}`;
    }

    query = sql`${query} ORDER BY program_type, uncertainty_weight DESC`;

    const result = await db.execute(query);
    return dbRows<UncertaintyFactorRow>(result.rows).map(
      this.mapUncertaintyFactorRow,
    );
  }

  async getInitiatives(
    tenantId: string,
    status?: string,
  ): Promise<BurdenInitiative[]> {
    const statusFilter = status || null;
    const result = await db.execute(sql`
      SELECT
        i.id,
        i.tenant_id,
        i.initiative_code,
        i.initiative_name,
        i.target_component,
        i.description,
        i.implementation_date,
        i.status,
        i.expected_reduction_pct,
        i.actual_reduction_pct,
        i.affected_programs,
        i.metrics,
        CASE
          WHEN i.implementation_date IS NULL THEN NULL
          WHEN AVG(ab.total_burden_score::numeric) IS NULL OR
               AVG(ab.total_burden_score::numeric) = 0   THEN NULL
          ELSE ROUND(
            (
              (AVG(ab.total_burden_score::numeric) -
               COALESCE(AVG(aa.total_burden_score::numeric),
                        AVG(ab.total_burden_score::numeric)))
              / AVG(ab.total_burden_score::numeric)
            ) * 100,
            2
          )
        END AS computed_actual_reduction_pct
      FROM admin_burden_initiatives i
      LEFT JOIN admin_burden_assessments ab
        ON ab.program_type = ANY(i.affected_programs)
        AND ab.assessment_date < i.implementation_date
        AND (ab.tenant_id = i.tenant_id OR ab.tenant_id = 'FEDERAL')
        AND ab.total_burden_score IS NOT NULL
      LEFT JOIN admin_burden_assessments aa
        ON aa.program_type = ANY(i.affected_programs)
        AND aa.assessment_date >= i.implementation_date
        AND (aa.tenant_id = i.tenant_id OR aa.tenant_id = 'FEDERAL')
        AND aa.total_burden_score IS NOT NULL
      WHERE (i.tenant_id = ${tenantId} OR i.tenant_id = 'FEDERAL')
        AND (${statusFilter}::text IS NULL OR i.status = ${statusFilter}::text)
      GROUP BY
        i.id, i.tenant_id, i.initiative_code, i.initiative_name, i.target_component,
        i.description, i.implementation_date, i.status, i.expected_reduction_pct,
        i.actual_reduction_pct, i.affected_programs, i.metrics
      ORDER BY i.status, i.initiative_code
    `);
    return dbRows<InitiativeRow>(result.rows).map(
      this.mapInitiativeRow.bind(this),
    );
  }

  async updateInitiativeStatus(
    tenantId: string,
    id: number,
    status: string,
  ): Promise<BurdenInitiative> {
    const result = await db.execute(sql`
      UPDATE admin_burden_initiatives
      SET status = ${status},
          updated_at = NOW()
      WHERE id = ${id} AND (tenant_id = ${tenantId} OR tenant_id = 'FEDERAL')
      RETURNING id, tenant_id, initiative_code, initiative_name, target_component,
                description, implementation_date, status, expected_reduction_pct,
                actual_reduction_pct, affected_programs, metrics,
                NULL::numeric AS computed_actual_reduction_pct
    `);

    if (result.rows.length === 0) {
      throw new Error('Initiative not found');
    }

    return this.mapInitiativeRow(dbRows<InitiativeRow>(result.rows)[0]);
  }
  // ── Administrative Burden Indicators ──────────────────────────────────────
  // Aggregates the six canonical burden metrics from existing DB tables
  // (cases, eligibility_determinations, admin_burden_assessments,
  //  admin_burden_staff_feedback).  No new tables required.
  //
  // Academic basis: Herd & Moynihan (2018) "Administrative Burden" three-cost
  // taxonomy (learning, compliance, psychological), plus Burden-Reduction EO
  // 14058 (2021) operationalisation across federal benefit programs.
  async getStepAbandonmentRates(
    tenantId: string,
  ): Promise<
    { step: string; abandonmentRatePct: number; attemptCount: number }[]
  > {
    try {
      const result = await db.execute(sql`
        SELECT
          step,
          completed_count,
          abandon_count,
          CASE WHEN (completed_count + abandon_count) > 0
               THEN abandon_count::float / (completed_count + abandon_count)
               ELSE 0
          END AS abandonment_rate
        FROM (
          SELECT
            COALESCE(c.step_name, a.step_name) AS step,
            COALESCE(c.completed_count, 0)     AS completed_count,
            COALESCE(a.abandon_count, 0)        AS abandon_count
          FROM (
            SELECT details->>'step' AS step_name, COUNT(*)::int AS completed_count
            FROM audit_logs
            WHERE action = 'APPLICATION_STEP_COMPLETED'
              AND details->>'step' IS NOT NULL
              AND (tenant_id = ${tenantId} OR ${tenantId} = 'FEDERAL')
            GROUP BY details->>'step'
          ) c
          FULL OUTER JOIN (
            SELECT details->>'step' AS step_name, COUNT(*)::int AS abandon_count
            FROM audit_logs
            WHERE action = 'APPLICATION_ABANDONED'
              AND details->>'step' IS NOT NULL
              AND (tenant_id = ${tenantId} OR ${tenantId} = 'FEDERAL')
            GROUP BY details->>'step'
          ) a ON c.step_name = a.step_name
          WHERE COALESCE(c.step_name, a.step_name) IS NOT NULL
        ) sub
        ORDER BY abandonment_rate DESC, abandon_count DESC, step ASC
      `);

      type StepRow = {
        step: string;
        completed_count: number;
        abandon_count: number;
        abandonment_rate: number;
      };
      return (result.rows as StepRow[])
        .filter((r) => r.step)
        .map((r) => {
          const completed = Number(r.completed_count ?? 0);
          const abandoned = Number(r.abandon_count ?? 0);
          const total = completed + abandoned;
          const abandonmentRatePct =
            total > 0 ? Math.round((abandoned / total) * 1000) / 10 : 0;
          return { step: r.step, abandonmentRatePct, attemptCount: total };
        });
    } catch (err) {
      serviceLogger.warn(
        'getStepAbandonmentRates query failed — returning empty array',
        {
          action: 'getStepAbandonmentRates',
          tenantId,
          error: err instanceof Error ? err.message : String(err),
        },
      );
      return [];
    }
  }

  async getIndicators(tenantId: string): Promise<{
    reApplicationRatePct: number;
    reApplicationWindow: string;
    medianTimeToDeterminationDays: number | null;
    churnByProgram: {
      program: string;
      churnRatePct: number;
      closedCount: number;
    }[];
    staffInterventionsPerCase: number | null;
    avgBurdenScore: number | null;
    avgDocumentsRequired: number | null;
    abandonedCasesCount: number;
    stepAbandonmentRates: {
      step: string;
      abandonmentRatePct: number;
      attemptCount: number;
    }[];
    computedAt: string;
  }> {
    const [
      reAppRow,
      medianRow,
      churnRows,
      staffRow,
      burdenRow,
      docRow,
      abandonedRow,
      stepAbandonmentRates,
    ] = await Promise.all([
      // 1. Re-application rate: cases submitted within 90 days of a prior
      //    denied/closed case for the same household + program.
      db.execute(sql`
        SELECT
          COUNT(*)::int AS re_app_count,
          (SELECT COUNT(*)::int FROM cases
           WHERE deleted_at IS NULL
             AND submitted_at IS NOT NULL
             AND (tenant_id = ${tenantId} OR ${tenantId} = 'FEDERAL')
          ) AS total_submitted
        FROM cases c1
        WHERE c1.deleted_at IS NULL
          AND c1.submitted_at IS NOT NULL
          AND (c1.tenant_id = ${tenantId} OR ${tenantId} = 'FEDERAL')
          AND EXISTS (
            SELECT 1 FROM cases c2
            WHERE c2.household_id = c1.household_id
              AND c2.program = c1.program
              AND c2.id <> c1.id
              AND c2.status IN ('closed', 'denied', 'terminated')
              AND c2.deleted_at IS NULL
              AND c1.submitted_at > c2.updated_at
              AND c1.submitted_at <= c2.updated_at + INTERVAL '90 days'
          )
      `),

      // 2. Median time-to-determination (days): submitted_at → determination_date
      db.execute(sql`
        SELECT
          PERCENTILE_CONT(0.5) WITHIN GROUP (
            ORDER BY EXTRACT(EPOCH FROM (determination_date - submitted_at)) / 86400
          )::float AS median_days
        FROM cases
        WHERE deleted_at IS NULL
          AND submitted_at IS NOT NULL
          AND determination_date IS NOT NULL
          AND (tenant_id = ${tenantId} OR ${tenantId} = 'FEDERAL')
      `),

      // 3. Churn rate by program: % of approved cases that closed/denied
      //    within 90 days of approval, grouped by program.
      db.execute(sql`
        SELECT
          c1.program::text AS program,
          COUNT(c2.id)::int AS churn_count,
          COUNT(c1.id)::int AS approved_count
        FROM cases c1
        LEFT JOIN cases c2
          ON c2.household_id = c1.household_id
          AND c2.program = c1.program
          AND c2.id <> c1.id
          AND c2.status IN ('closed', 'denied', 'terminated')
          AND c2.deleted_at IS NULL
          AND c2.updated_at > c1.determination_date
          AND c2.updated_at <= c1.determination_date + INTERVAL '90 days'
        WHERE c1.status = 'approved'
          AND c1.determination_date IS NOT NULL
          AND c1.deleted_at IS NULL
          AND (c1.tenant_id = ${tenantId} OR ${tenantId} = 'FEDERAL')
        GROUP BY c1.program
        ORDER BY churn_count DESC
      `),

      // 4. Staff interventions per case: avg contacts_made from burden assessments
      db.execute(sql`
        SELECT
          AVG(contacts_made)::float AS avg_contacts,
          COUNT(*)::int AS sample_size
        FROM admin_burden_assessments
        WHERE (tenant_id = ${tenantId} OR tenant_id = 'FEDERAL')
          AND contacts_made IS NOT NULL
          AND contacts_made > 0
      `),

      // 5. Average burden score across all assessments
      db.execute(sql`
        SELECT
          AVG(total_burden_score::numeric)::float AS avg_score,
          COUNT(*)::int AS assessment_count
        FROM admin_burden_assessments
        WHERE (tenant_id = ${tenantId} OR tenant_id = 'FEDERAL')
          AND total_burden_score IS NOT NULL
      `),

      // 6. Average documents required per case
      db.execute(sql`
        SELECT
          AVG(documents_required)::float AS avg_docs
        FROM admin_burden_assessments
        WHERE (tenant_id = ${tenantId} OR tenant_id = 'FEDERAL')
          AND documents_required IS NOT NULL
          AND documents_required > 0
      `),

      // 7. Abandoned cases: draft/pending with no determination after 30 days
      db.execute(sql`
        SELECT COUNT(*)::int AS abandoned_count
        FROM cases
        WHERE status IN ('draft', 'submitted', 'pending')
          AND deleted_at IS NULL
          AND submitted_at IS NOT NULL
          AND submitted_at < NOW() - INTERVAL '30 days'
          AND determination_date IS NULL
          AND (tenant_id = ${tenantId} OR ${tenantId} = 'FEDERAL')
      `),

      // 8. Step-level abandonment rates from audit_logs
      this.getStepAbandonmentRates(tenantId),
    ]);

    const reApp = (reAppRow.rows[0] ?? {}) as {
      re_app_count?: number;
      total_submitted?: number;
    };
    const reAppCount = Number(reApp.re_app_count ?? 0);
    const totalSubmitted = Number(reApp.total_submitted ?? 0);
    const reApplicationRatePct =
      totalSubmitted > 0
        ? Math.round((reAppCount / totalSubmitted) * 1000) / 10
        : 0;

    const med = (medianRow.rows[0] ?? {}) as { median_days?: number | null };
    const medianTimeToDeterminationDays =
      med.median_days != null
        ? Math.round(Number(med.median_days) * 10) / 10
        : null;

    type ChurnRow = {
      program: string;
      churn_count: number;
      approved_count: number;
    };
    const churnByProgram = (churnRows.rows as ChurnRow[]).map((r) => ({
      program: r.program,
      churnRatePct:
        r.approved_count > 0
          ? Math.round((r.churn_count / r.approved_count) * 1000) / 10
          : 0,
      closedCount: Number(r.churn_count),
    }));

    const staffR = (staffRow.rows[0] ?? {}) as { avg_contacts?: number | null };
    const staffInterventionsPerCase =
      staffR.avg_contacts != null
        ? Math.round(Number(staffR.avg_contacts) * 10) / 10
        : null;

    const burdenR = (burdenRow.rows[0] ?? {}) as { avg_score?: number | null };
    const avgBurdenScore =
      burdenR.avg_score != null
        ? Math.round(Number(burdenR.avg_score) * 10) / 10
        : null;

    const docR = (docRow.rows[0] ?? {}) as { avg_docs?: number | null };
    const avgDocumentsRequired =
      docR.avg_docs != null
        ? Math.round(Number(docR.avg_docs) * 10) / 10
        : null;

    const abR = (abandonedRow.rows[0] ?? {}) as { abandoned_count?: number };
    const abandonedCasesCount = Number(abR.abandoned_count ?? 0);

    return {
      reApplicationRatePct,
      reApplicationWindow: '90 days',
      medianTimeToDeterminationDays,
      churnByProgram,
      staffInterventionsPerCase,
      avgBurdenScore,
      avgDocumentsRequired,
      abandonedCasesCount,
      stepAbandonmentRates,
      computedAt: new Date().toISOString(),
    };
  }

  async getIndicatorTrend(
    tenantId: string,
    lookbackDays: number,
  ): Promise<
    {
      date: string;
      reApplicationRatePct: number;
      medianTimeToDeterminationDays: number | null;
    }[]
  > {
    const result = await db.execute(sql`
      WITH weeks AS (
        SELECT
          DATE_TRUNC('week', submitted_at) AS week_start,
          COUNT(*) FILTER (
            WHERE EXISTS (
              SELECT 1 FROM cases c2
              WHERE c2.household_id = cases.household_id
                AND c2.program = cases.program
                AND c2.id <> cases.id
                AND c2.status IN ('closed', 'denied', 'terminated')
                AND c2.deleted_at IS NULL
                AND cases.submitted_at > c2.updated_at
                AND cases.submitted_at <= c2.updated_at + INTERVAL '90 days'
            )
          )::int AS re_app_count,
          COUNT(*)::int AS total_submitted,
          PERCENTILE_CONT(0.5) WITHIN GROUP (
            ORDER BY EXTRACT(EPOCH FROM (determination_date - submitted_at)) / 86400
          )::float AS median_days
        FROM cases
        WHERE deleted_at IS NULL
          AND submitted_at IS NOT NULL
          AND submitted_at >= NOW() - (${lookbackDays} || ' days')::interval
          AND (tenant_id = ${tenantId} OR ${tenantId} = 'FEDERAL')
        GROUP BY DATE_TRUNC('week', submitted_at)
        ORDER BY week_start
      )
      SELECT
        TO_CHAR(week_start, 'YYYY-MM-DD') AS date,
        CASE WHEN total_submitted > 0
          THEN ROUND((re_app_count::numeric / total_submitted) * 1000) / 10
          ELSE 0
        END AS re_application_rate_pct,
        ROUND(median_days::numeric * 10) / 10 AS median_ttd_days
      FROM weeks
    `);

    return (
      result.rows as {
        date: string;
        re_application_rate_pct: number | string | null;
        median_ttd_days: number | string | null;
      }[]
    ).map((row) => ({
      date: row.date,
      reApplicationRatePct:
        row.re_application_rate_pct != null
          ? Number(row.re_application_rate_pct)
          : 0,
      medianTimeToDeterminationDays:
        row.median_ttd_days != null ? Number(row.median_ttd_days) : null,
    }));
  }

  async getSufficiencyRates(
    tenantId: string,
    options?: {
      startDate?: Date;
      endDate?: Date;
      programCodes?: string[];
    },
  ): Promise<
    {
      documentType: string;
      requirementType: string;
      programCode: string;
      eligibilityWorkerId: string | null;
      acceptedCount: number;
      rejectedCount: number;
      pendingCount: number;
      totalCount: number;
      firstSubmissionAcceptanceRatePct: number;
      resubmissionCount: number;
    }[]
  > {
    const DEFAULT_PROGRAMS = ['SNAP', 'MEDICAID', 'TANF', 'LIHEAP'];
    const allowedPrograms = new Set(
      options?.programCodes?.length ? options.programCodes : DEFAULT_PROGRAMS,
    );

    // Build the CTE WHERE clause incrementally so date bounds are parameterised.
    // ROW_NUMBER() OVER (PARTITION BY case_id, requirement_type) isolates the
    // first submission per case+requirement so acceptance-rate stats reflect
    // first-attempt outcomes, not cumulative resubmission noise.
    let cteWhere = sql`WHERE d.tenant_id = ${tenantId}`;
    if (options?.startDate != null) {
      cteWhere = sql`${cteWhere} AND dv.created_at >= ${options.startDate}`;
    }
    if (options?.endDate != null) {
      cteWhere = sql`${cteWhere} AND dv.created_at <= ${options.endDate}`;
    }

    const query = sql`
      WITH ranked AS (
        SELECT
          dv.requirement_type,
          dv.is_valid,
          dv.verification_status,
          dv.satisfies_requirements,
          dv.created_at,
          d.document_type,
          d.case_id,
          c.assigned_eligibility_worker_id,
          ROW_NUMBER() OVER (
            PARTITION BY d.case_id, dv.requirement_type
            ORDER BY dv.created_at ASC
          ) AS rn,
          COUNT(*) OVER (
            PARTITION BY d.case_id, dv.requirement_type
          ) AS total_attempts
        FROM document_verifications dv
        JOIN documents d ON d.id = dv.document_id
        LEFT JOIN cases c ON c.id = d.case_id
        ${cteWhere}
      )
      SELECT
        document_type,
        requirement_type,
        prog.program_code,
        assigned_eligibility_worker_id                                                    AS eligibility_worker_id,
        COUNT(*) FILTER (WHERE is_valid = true)::int                              AS accepted_count,
        COUNT(*) FILTER (WHERE verification_status = 'rejected')::int             AS rejected_count,
        COUNT(*) FILTER (WHERE verification_status = 'pending_review')::int       AS pending_count,
        COUNT(*)::int                                                              AS total_count,
        ROUND(
          COUNT(*) FILTER (WHERE is_valid = true)::numeric
          / NULLIF(COUNT(*), 0) * 100, 1
        )                                                                          AS first_submission_acceptance_rate_pct,
        COUNT(*) FILTER (WHERE total_attempts > 1)::int                           AS resubmission_count
      FROM ranked
      CROSS JOIN LATERAL jsonb_array_elements_text(
        CASE jsonb_typeof(satisfies_requirements)
          WHEN 'array' THEN satisfies_requirements
          ELSE '[]'::jsonb
        END
      ) AS prog(program_code)
      WHERE rn = 1
      GROUP BY document_type, requirement_type, prog.program_code, assigned_eligibility_worker_id
      ORDER BY first_submission_acceptance_rate_pct ASC NULLS LAST,
               document_type,
               requirement_type
    `;

    const result = await db.execute(query);

    return (
      result.rows as {
        document_type: string;
        requirement_type: string;
        program_code: string;
        eligibility_worker_id: string | null;
        accepted_count: number;
        rejected_count: number;
        pending_count: number;
        total_count: number;
        first_submission_acceptance_rate_pct: string | number | null;
        resubmission_count: number;
      }[]
    )
      .filter((row) => allowedPrograms.has(row.program_code))
      .map((row) => ({
        documentType: row.document_type,
        requirementType: row.requirement_type,
        programCode: row.program_code,
        eligibilityWorkerId: row.eligibility_worker_id ?? null,
        acceptedCount: Number(row.accepted_count),
        rejectedCount: Number(row.rejected_count),
        pendingCount: Number(row.pending_count),
        totalCount: Number(row.total_count),
        firstSubmissionAcceptanceRatePct:
          row.first_submission_acceptance_rate_pct != null
            ? Number(row.first_submission_acceptance_rate_pct)
            : 0,
        resubmissionCount: Number(row.resubmission_count ?? 0),
      }));
  }

  async getDocumentationInsufficiencyRate(
    tenantId: string,
    caseId: string,
  ): Promise<{
    caseId: string;
    rejectedCount: number;
    totalCount: number;
    insufficiencyRate: number;
  }> {
    const result = await db.execute(sql`
      SELECT
        COUNT(*) FILTER (WHERE dv.is_valid = false AND dv.verification_status = 'rejected')::int
          AS rejected_count,
        COUNT(*)::int AS total_count
      FROM document_verifications dv
      JOIN documents d ON d.id = dv.document_id
      WHERE d.case_id = ${caseId}
        AND d.tenant_id = ${tenantId}
    `);

    const row = (
      result.rows as { rejected_count: number; total_count: number }[]
    )[0] ?? {
      rejected_count: 0,
      total_count: 0,
    };

    const rejectedCount = Number(row.rejected_count);
    const totalCount = Number(row.total_count);
    const insufficiencyRate = totalCount > 0 ? rejectedCount / totalCount : 0;

    return { caseId, rejectedCount, totalCount, insufficiencyRate };
  }

  // #274 — EO 14058 metrics: avg burden hours and cost by program
  /**
   * Aggregates per-case burden attribution across cases that disenrolled within
   * the given period. For each qualifying predictive_profiles row with a non-null
   * top_burden_attribution, the top-ranked component (index 0) is tallied.
   *
   * Returns ranked breakdown sorted by count desc so UI tables show the most
   * impactful burden driver first.
   *
   * Role gate: supervisor+ (enforced at the route layer).
   */
  async getChurnAttribution(
    tenantId: string,
    startDate: string,
    endDate: string,
  ): Promise<{
    periodStart: string;
    periodEnd: string;
    totalCases: number;
    attribution: { component: string; count: number; percentage: number }[];
  }> {
    const result = await db.execute(sql`
      WITH disenrolled AS (
        SELECT pp.case_id,
               pp.top_burden_attribution
        FROM predictive_profiles pp
        JOIN cases c ON c.id::text = pp.case_id
        WHERE pp.tenant_id = ${tenantId}
          AND pp.top_burden_attribution IS NOT NULL
          AND jsonb_array_length(pp.top_burden_attribution) > 0
          AND c.status IN ('denied', 'closed', 'terminated', 'withdrawn')
          AND c.updated_at >= ${startDate}::date
          AND c.updated_at <  ${endDate}::date + INTERVAL '1 day'
      ),
      top_components AS (
        SELECT (top_burden_attribution -> 0 ->> 'component') AS component
        FROM disenrolled
        WHERE (top_burden_attribution -> 0 ->> 'component') IS NOT NULL
      )
      SELECT
        component,
        COUNT(*)::int AS cnt
      FROM top_components
      GROUP BY component
      ORDER BY cnt DESC
    `);

    const rows = result.rows as { component: string; cnt: number }[];
    const totalCases = rows.reduce((s, r) => s + r.cnt, 0);

    return {
      periodStart: startDate,
      periodEnd: endDate,
      totalCases,
      attribution: rows.map((r) => ({
        component: r.component,
        count: r.cnt,
        percentage: totalCases > 0 ? Math.round((r.cnt / totalCases) * 100) : 0,
      })),
    };
  }

  async getEO14058Metrics(tenantId: string): Promise<
    {
      program_type: string;
      avg_burden_hours: number;
      avg_burden_cost: number;
      assessment_count: number;
    }[]
  > {
    const result = await db.execute(sql`
      SELECT
        program_type,
        AVG(burden_hours_estimate)::float AS avg_burden_hours,
        AVG(burden_cost_estimate)::float  AS avg_burden_cost,
        COUNT(*)::int                     AS assessment_count
      FROM admin_burden_assessments
      WHERE tenant_id = ${tenantId}
        AND (burden_hours_estimate IS NOT NULL OR burden_cost_estimate IS NOT NULL)
      GROUP BY program_type
      ORDER BY avg_burden_hours DESC NULLS LAST
    `);
    return result.rows as {
      program_type: string;
      avg_burden_hours: number;
      avg_burden_cost: number;
      assessment_count: number;
    }[];
  }
}

export const adminBurdenReductionService = new AdminBurdenReductionService();
