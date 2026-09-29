import {
  StudentProfile,
  ScholarshipVersion,
  EvaluationReport,
  RuleEvaluationEvidence,
} from "./types.ts";
import { evaluateRuleGroup } from "./evaluateRuleGroup.ts";
import { calculateFinalMatchStatus } from "./calculateFinalMatchStatus.ts";

/**
 * Pure Domain Evaluator Entry Point
 * Consumes StudentProfile + published ScholarshipVersion -> EvaluationReport
 * ZERO DB, ZERO HTTP, ZERO Framework dependencies.
 */
export function evaluateScholarship(
  profile: StudentProfile,
  scholarship: ScholarshipVersion
): EvaluationReport {
  // 1. Evaluate AST Rule Tree
  const groupEval = evaluateRuleGroup(scholarship.ruleTree, profile);
  const allEvidence: RuleEvaluationEvidence[] = groupEval.evidenceList;

  // 2. Separate Mandatory vs Preference Evidence
  const mandatoryEvidence = allEvidence.filter((e) => e.requirementType === "mandatory");
  const preferenceEvidence = allEvidence.filter((e) => e.requirementType === "preference");

  // 3. Calculate Final Match Status & Missing Prompts
  const { matchStatus, requiresManualReview, missingInformationPrompts } =
    calculateFinalMatchStatus(allEvidence);

  // 4. Gather Informational Notes
  const informationalNotes: string[] = [
    ...(scholarship.informationalCriteria || []),
    ...allEvidence
      .filter((e) => e.evaluationMode === "informational")
      .map((e) => e.explanation),
  ];

  return {
    scholarshipId: scholarship.scholarshipId,
    versionNumber: scholarship.versionNumber,
    scholarshipTitle: scholarship.ruleTree ? scholarship.ruleTree.id || "Scholarship" : "Scholarship",
    matchStatus,
    requiresManualReview,
    mandatoryEvidence,
    preferenceEvidence,
    informationalNotes,
    missingInformationPrompts,
    evaluatedAt: new Date().toISOString(),
  };
}
