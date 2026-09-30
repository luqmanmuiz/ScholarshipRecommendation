import {
  FinalMatchStatus,
  RuleEvaluationEvidence,
  MissingInformationPrompt,
} from "./types.ts";

export interface MatchCalculationSummary {
  matchStatus: FinalMatchStatus;
  requiresManualReview: boolean;
  missingInformationPrompts: MissingInformationPrompt[];
}

/**
 * Calculates Final Match Status with strict isolation of manual/preference/informational criteria
 */
export function calculateFinalMatchStatus(
  evidenceList: RuleEvaluationEvidence[]
): MatchCalculationSummary {
  const mandatoryEvidence = evidenceList.filter((e) => e.requirementType === "mandatory");

  // 1. Active Mandatory Deterministic Evidence
  const activeMandatoryDeterministic = mandatoryEvidence.filter(
    (e) => e.evaluationMode === "deterministic" && e.result !== "NOT_APPLICABLE"
  );

  // Check if mandatory rules requiring active current enrollment (quantifier CURRENT) were bypassed
  const hasUnfulfilledCurrentMandatory = mandatoryEvidence.some(
    (e) =>
      e.evaluationMode === "deterministic" &&
      e.selector.domain === "education" &&
      "quantifier" in e.selector &&
      e.selector.quantifier === "CURRENT" &&
      e.result === "NOT_APPLICABLE"
  );

  // 2. Final Match Status calculation
  let matchStatus: FinalMatchStatus;

  if (activeMandatoryDeterministic.some((e) => e.result === "FAIL") || hasUnfulfilledCurrentMandatory) {
    matchStatus = "NOT_ELIGIBLE";
  } else if (activeMandatoryDeterministic.some((e) => e.result === "UNKNOWN")) {
    matchStatus = "POTENTIAL_MATCH";
  } else if (activeMandatoryDeterministic.length === 0 && mandatoryEvidence.length > 0) {
    // If every mandatory rule was NOT_APPLICABLE, the scholarship requirements do not apply to this student
    matchStatus = "NOT_ELIGIBLE";
  } else {
    // All active mandatory deterministic criteria are PASS
    matchStatus = "ELIGIBLE";
  }

  // 3. Check if manual applicant verification is required
  const requiresManualReview = mandatoryEvidence.some(
    (e) => e.evaluationMode === "manual" && e.result !== "NOT_APPLICABLE"
  );

  // 4. Extract missing information prompts
  const missingPrompts: MissingInformationPrompt[] = [];
  const seenSelectors = new Set<string>();

  for (const ev of evidenceList) {
    if (ev.result === "UNKNOWN" && ev.missingField) {
      const key = JSON.stringify(ev.selector);
      if (!seenSelectors.has(key)) {
        seenSelectors.add(key);

        let friendlyReason: string;
        if (ev.missingField.startsWith("institution_pending_verification:")) {
          const instName = ev.missingField.replace("institution_pending_verification:", "");
          friendlyReason = `Institution verification in progress: Your recorded institution "${instName}" is being verified for "${ev.title}".`;
        } else {
          friendlyReason = `Provide ${ev.missingField} to complete verification for "${ev.title}".`;
        }

        missingPrompts.push({
          selector: ev.selector,
          label: ev.title,
          reason: friendlyReason,
        });
      }
    }
  }

  return {
    matchStatus,
    requiresManualReview,
    missingInformationPrompts: missingPrompts,
  };
}
