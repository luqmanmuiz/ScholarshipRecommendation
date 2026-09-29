import {
  RuleGroup,
  RuleNode,
  StudentProfile,
  RuleEvaluationEvidence,
  EvaluationResult,
} from "./types.ts";
import { evaluateLeafRule } from "./evaluateLeafRule.ts";

export interface GroupEvaluationResult {
  result: EvaluationResult;
  evidenceList: RuleEvaluationEvidence[];
}

/**
 * Evaluates a boolean algebra array of EvaluationResults for ALL_OF
 */
export function reduceAllOf(results: EvaluationResult[]): EvaluationResult {
  if (results.length === 0) return "NOT_APPLICABLE";

  // 1. Any FAIL -> FAIL
  if (results.some((r) => r === "FAIL")) {
    return "FAIL";
  }

  // 2. Any UNKNOWN -> UNKNOWN
  if (results.some((r) => r === "UNKNOWN")) {
    return "UNKNOWN";
  }

  // 3. All NOT_APPLICABLE -> NOT_APPLICABLE
  if (results.every((r) => r === "NOT_APPLICABLE")) {
    return "NOT_APPLICABLE";
  }

  // 4. All PASS (or mix of PASS and NOT_APPLICABLE) -> PASS
  return "PASS";
}

/**
 * Evaluates a boolean algebra array of EvaluationResults for ANY_OF
 */
export function reduceAnyOf(results: EvaluationResult[]): EvaluationResult {
  if (results.length === 0) return "NOT_APPLICABLE";

  // 1. Any PASS -> PASS
  if (results.some((r) => r === "PASS")) {
    return "PASS";
  }

  // 2. Any UNKNOWN -> UNKNOWN
  if (results.some((r) => r === "UNKNOWN")) {
    return "UNKNOWN";
  }

  // 3. All NOT_APPLICABLE -> NOT_APPLICABLE
  if (results.every((r) => r === "NOT_APPLICABLE")) {
    return "NOT_APPLICABLE";
  }

  // 4. All FAIL (or mix of FAIL and NOT_APPLICABLE) -> FAIL
  return "FAIL";
}

/**
 * Recursively evaluates a RuleNode (RuleGroup or LeafRule)
 */
export function evaluateRuleNode(
  node: RuleNode,
  profile: StudentProfile
): GroupEvaluationResult {
  if (node.kind === "RULE") {
    const ev = evaluateLeafRule(node, profile);
    return {
      result: ev.result,
      evidenceList: [ev],
    };
  }

  // It's a RuleGroup
  return evaluateRuleGroup(node, profile);
}

/**
 * Recursively evaluates a RuleGroup
 */
export function evaluateRuleGroup(
  group: RuleGroup,
  profile: StudentProfile
): GroupEvaluationResult {
  const childResults: EvaluationResult[] = [];
  const allEvidence: RuleEvaluationEvidence[] = [];

  for (const child of group.children) {
    const childEval = evaluateRuleNode(child, profile);
    childResults.push(childEval.result);
    allEvidence.push(...childEval.evidenceList);
  }

  const reducedResult =
    group.logicalOperator === "ALL_OF"
      ? reduceAllOf(childResults)
      : reduceAnyOf(childResults);

  return {
    result: reducedResult,
    evidenceList: allEvidence,
  };
}
