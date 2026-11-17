# SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
# SPDX-License-Identifier: LicenseRef-Proprietary
# @file Binds bounded technical SQL-definition reviews to their complete captured texts.
# @module tools/dev/review_sql_capture
# Data handled: saved SQL definition captures, hashes and review descriptions.
# Access: developer-only offline tool; never executes SQL; updates reviews only with --apply.
"""Record bounded technical reads of an exact, already captured SQL population.

No SQL is executed. This is not legal validation, policy activation, a review of
external C implementations, or a whole-database/whole-source-file inspection.
The frozen input prevents these observations being applied to changed bodies.
"""

import argparse
import hashlib
import json
from pathlib import Path

REGISTER_SHA256 = (
    "7808e1ce99e0660d5e8ac12cd476589730d49b53fc29f6a1f66b222ee10320f6"
)
REGISTER = "generated-artifacts/sql-definition-register.json"
LEDGER = "research/rules-inventory/sql-content-reviews.json"
LIMITATIONS = (
    "Bounded technical declaration/body read only; not policy-authority, current-law, "
    "runtime, security or nationwide-coverage validation. Referenced implementations "
    "and enclosing source records retain separate inspection states. No activation."
)

# These behaviors were read from the complete bodies in the pinned population,
# not inferred from function names. The names are lookup labels within that input.
FUNCTION_READS = {
    "app.verify_audit_chain": (
        "storage_integrity",
        "Recomputes tenant audit-entry hashes in sequence and returns the first inconsistent link; does not decide eligibility.",
    ),
    "public.training_lessons_frozen": (
        "workflow_logic",
        "Rejects lesson changes when the enclosing training module is not draft.",
    ),
    "public.ops_append_only": (
        "workflow_logic",
        "Always raises a check violation when its mutation trigger invokes it.",
    ),
    "core.current_subject_id": (
        "access_control",
        "Reads the third signed-context field and casts a nonempty value to a subject UUID.",
    ),
    "public.case_results_immutable": (
        "workflow_logic",
        "Always rejects mutations of frozen case results when invoked by its trigger.",
    ),
    "core.is_staff": (
        "access_control",
        "Tests current roles for worker, supervisor, QC reviewer or tenant-administrator membership.",
    ),
    "public.cases_protect_findings": (
        "workflow_logic",
        "Protects released findings and restricts cleared-case changes, with a regional-return setting exception.",
    ),
    "public.case_document_version_guard": (
        "workflow_logic",
        "Rejects version deletion, changes to version identity/content metadata and restoration of null content.",
    ),
    "public.second_look_runs_immutable": (
        "workflow_logic",
        "Always rejects triggered mutation; a new run or decision must be recorded instead.",
    ),
    "public.cases_qa_guard": (
        "workflow_logic",
        "Rejects a QA-kind case whose transmitted timestamp is non-null.",
    ),
    "public.model_sources_guard": (
        "workflow_logic",
        "Protects source/license/evidence identity fields and disallows further updates after a source record has ended.",
    ),
    "public.sample_list_guard": (
        "workflow_logic",
        "Protects sampled-case identifiers and prevents replacing an already established case link.",
    ),
    "core.begin_request": (
        "access_control",
        "Verifies an assertion, active tenant/principal and unexpired role grants; validates delegated subjects and sets MAC-protected transaction context.",
    ),
    "core.ctx_text": (
        "access_control",
        "Returns request context only after checking its MAC and expiry; otherwise returns null.",
    ),
    "public.second_look_predictions_immutable": (
        "workflow_logic",
        "Always rejects triggered prediction mutation; a new screening result must be recorded.",
    ),
    "public.iee_mappings_guard": (
        "workflow_logic",
        "Protects mapping proposal contents and permits only the declared proposed/active/terminal status transitions.",
    ),
    "core.issue_assertion": (
        "access_control",
        "Checks an active principal/tenant and a 1–900 second lifetime, then returns a MAC-signed expiring assertion.",
    ),
    "core.hmac_sha256": (
        "access_control",
        "Computes HMAC-SHA256 using key shortening/padding and inner/outer pads; this read is not cryptographic certification.",
    ),
    "core.current_tenant_id": (
        "access_control",
        "Reads the first signed-context field and casts a nonempty value to a tenant UUID.",
    ),
    "app.audit_immutable": (
        "workflow_logic",
        "Always raises when its audit mutation trigger invokes it.",
    ),
    "core.current_roles_text": (
        "access_control",
        "Returns the nonempty fourth signed-context field containing role text.",
    ),
    "public.policy_chat_immutable": (
        "workflow_logic",
        "Always rejects triggered changes to recorded policy-chat exchanges.",
    ),
    "public.case_chat_facts_guard": (
        "workflow_logic",
        "Rejects deletion and updates to facts whose old status is no longer proposed.",
    ),
    "public.audit_log_immutable": (
        "workflow_logic",
        "Always raises when its audit-log mutation trigger invokes it.",
    ),
    "core.current_roles": (
        "access_control",
        "Splits signed role text into an array, defaulting to an empty text array.",
    ),
    "app.deny_mutation": (
        "workflow_logic",
        "Always raises an insufficient-privilege error for the triggering table/operation.",
    ),
    "public.cases_stage_entered": (
        "workflow_logic",
        "Sets the stage-entry timestamp to now when the case stage changes.",
    ),
    "public.document_verification_immutable": (
        "workflow_logic",
        "Always rejects triggered changes to recorded document verifications.",
    ),
    "app.audit_before_insert": (
        "storage_integrity",
        "Locks per tenant, reads the previous hash, timestamps and hashes the new audit entry, then returns it.",
    ),
    "public.document_disposal_guard": (
        "workflow_logic",
        "Rejects disposal-record deletion and changes after rejected or executed status.",
    ),
    "core.verify_assertion": (
        "access_control",
        "Checks three assertion components, a matching HMAC and expiry before returning the principal UUID.",
    ),
    "public.case_events_immutable": (
        "workflow_logic",
        "Always rejects triggered changes to recorded case history.",
    ),
    "public.consent_events_immutable": (
        "workflow_logic",
        "Always rejects triggered mutations of consent-event history.",
    ),
    "public.qcp_current_agency": (
        "access_control",
        "Looks up the agency mapped to the database session user.",
    ),
    "public.letter_template_frozen": (
        "workflow_logic",
        "Protects template body, summary, title and version when the old status is not draft.",
    ),
    "core.get_secret": (
        "access_control",
        "Selects a named secret value through a security-definer function; privileges and live values were not inspected or invoked.",
    ),
    "public.rule_governing_valid": (
        "workflow_logic",
        "Checks governing-source array shape, required citation/provenance fields, allowed evidence roles and unique identities; does not verify legal truth.",
    ),
    "core.current_principal_id": (
        "access_control",
        "Reads the second signed-context field and casts a nonempty value to a principal UUID.",
    ),
    "policy.deny_mutation": (
        "workflow_logic",
        "Always raises an insufficient-privilege error for the triggering policy table/operation.",
    ),
    "public.case_document_guard": (
        "workflow_logic",
        "Rejects document deletion, restoration from disposed state and changes of case or agency.",
    ),
    "core.has_role": (
        "access_control",
        "Tests whether the supplied role equals any current signed-context role.",
    ),
    "policy.log_reference_change": (
        "workflow_logic",
        "Appends triggering table/operation and applicable old/new JSON rows to reference history.",
    ),
    "public.person_counter_guard": (
        "workflow_logic",
        "Rejects deletion and updates whose counter is not exactly the old value plus one.",
    ),
    "app.current_tenant": (
        "access_control",
        "Reads a nullable app.tenant_id setting and casts a nonempty value to UUID.",
    ),
    "public.second_look_evidence_immutable": (
        "workflow_logic",
        "Always rejects triggered changes to second-look evidence.",
    ),
    "jawn_policy_reference.reject_source_snapshot_mutation": (
        "workflow_logic",
        "Always rejects triggered changes to source snapshots; new revisions must be inserted.",
    ),
    "public.second_look_settings_guard": (
        "workflow_logic",
        "Protects settings proposal contents and permits only the declared proposed/active/terminal status transitions.",
    ),
    "public.preapproval_immutable": (
        "workflow_logic",
        "Always rejects triggered mutation of preapproval records.",
    ),
    "public.iee_immutable": (
        "workflow_logic",
        "Always rejects triggered mutation of recorded IEE extracts/results.",
    ),
    "jawn_north_star.reject_history_changes": (
        "workflow_logic",
        "Always rejects triggered mutation of revision/publication history.",
    ),
    "core.system_context": (
        "access_control",
        "Sets a system-role context for the supplied tenant with a sixty-second expiry and a context MAC.",
    ),
}


def describe(text):
    """Describe only the exact frozen population; callers enforce its byte hash."""
    if text.startswith("CREATE OR REPLACE FUNCTION "):
        name = text.split("FUNCTION ", 1)[1].split("(", 1)[0]
        if "\n LANGUAGE c\n" in text:
            return "external_implementation", (
                "Declares a C-language function bound to the captured shared-library "
                "path and symbol. The external implementation is not in this declaration."
            )
        return FUNCTION_READS[name]
    if text.startswith("NOT NULL "):
        return (
            "storage_integrity",
            "Requires the declared column value to be non-null.",
        )
    if text.startswith(("PRIMARY KEY ", "UNIQUE ")):
        return (
            "storage_integrity",
            "Declares the captured key-column uniqueness constraint; primary-key null restrictions apply where declared.",
        )
    if text.startswith("FOREIGN KEY "):
        return (
            "storage_integrity",
            "Declares the referenced key/columns and any captured referential actions; does not evaluate benefit eligibility.",
        )
    if text.startswith(("CREATE INDEX ", "CREATE UNIQUE INDEX ")):
        return (
            "storage_structure",
            "Creates the declared index, retaining its expressions, uniqueness and any predicate; referenced functions have separate implementations.",
        )
    if text.startswith("CHECK (") and text.endswith(")"):
        return (
            "storage_integrity",
            "Rejects stored rows when the complete captured CHECK predicate is false; a SQL null predicate alone does not violate CHECK.",
        )
    if text.startswith("CREATE TRIGGER "):
        return (
            "workflow_logic",
            "Binds the captured table, events, timing and row/statement granularity to its named trigger function; declaration alone does not provide the function behavior.",
        )
    if text.startswith("{"):
        value = json.loads(text)
        if {"roles", "using", "command", "withCheck", "permissive"} != set(
            value
        ):
            raise ValueError("Unreviewed row-security representation")
        return (
            "access_control",
            "Declares the captured roles, command and row visibility/write predicates; effective access also depends on grants, other policies and RLS configuration.",
        )
    if text.startswith("USING="):
        return (
            "access_control",
            "Uses the agency-context predicate for row visibility and write checks; surrounding roles/grants remain separate evidence.",
        )
    if text.lstrip().startswith("SELECT r.id AS revision_id,"):
        return (
            "workflow_logic",
            "Joins the singleton publication head to its event and model revision, exposing the published digest/document/source reference and timestamp.",
        )
    return (
        "needs_context",
        "Captured scalar/default or function-call expression is preserved in full; its enclosing column and dependencies determine operational meaning.",
    )


def build_reviews(root):
    """Validate the pinned SQL population and assemble bounded technical reads."""
    raw = (root / REGISTER).read_bytes()
    if hashlib.sha256(raw).hexdigest() != REGISTER_SHA256:
        raise ValueError(
            "SQL population changed; do not carry these reads onto new bodies"
        )
    register = json.loads(raw)
    ledger = json.loads((root / LEDGER).read_text())
    definitions = register["definitions"]
    known = {row["definitionSha256"]: row for row in ledger["definitions"]}
    if len(known) != len(ledger["definitions"]):
        raise ValueError("Duplicate existing technical review")
    for row in definitions:
        text, sha = row["definition"], row["definitionSha256"]
        if hashlib.sha256(text.encode()).hexdigest() != sha:
            raise ValueError("Definition body does not match its identity")
        if sha in known:
            continue
        category, summary = describe(text)
        known[sha] = {
            "key": row["key"],
            "definitionSha256": sha,
            "category": category,
            "summary": summary,
            "limitations": LIMITATIONS,
            "evidence": {
                "firstLine": 1,
                "lastLine": len(text.splitlines()) or 1,
                "definitionSha256": sha,
            },
            "reviewKind": "technical_definition_read",
            "policyAuthorityVerified": False,
        }
    if set(known) != {row["definitionSha256"] for row in definitions}:
        raise ValueError(
            "Reviews must cover each captured SQL text exactly once"
        )
    ledger["definitions"] = [known[key] for key in sorted(known)]
    ledger["completeSourceFilesInspected"] = False
    ledger["boundedPopulationReview"] = {
        "register": REGISTER,
        "sha256": REGISTER_SHA256,
        "distinctTextsRead": len(definitions),
        "remainingTextsWithoutBoundedTechnicalReview": 0,
        "method": "Complete captured declaration/body reads; source-bound technical descriptions.",
        "limitations": LIMITATIONS,
        "runtimeActivation": False,
    }
    return ledger


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--apply", action="store_true")
    args = parser.parse_args()
    root = Path(__file__).resolve().parents[2]
    result = build_reviews(root)
    if args.apply:
        (root / LEDGER).write_text(json.dumps(result, indent=2) + "\n")
    print(json.dumps(result["boundedPopulationReview"]))
