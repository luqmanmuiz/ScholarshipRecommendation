import {
  LeafRule,
  StudentProfile,
  RuleEvaluationEvidence,
  EvaluationResult,
  ActualValue,
} from "./types.ts";
import { resolveSelector } from "./resolveSelector.ts";

/**
 * Evaluates a single LeafRule against a StudentProfile
 */
export function evaluateLeafRule(
  rule: LeafRule,
  profile: StudentProfile
): RuleEvaluationEvidence {
  // 1. Informational Mode -> always NOT_APPLICABLE for rule logic
  if (rule.evaluationMode === "informational") {
    return {
      ...rule,
      result: "NOT_APPLICABLE",
      actualValue: null,
      explanation: rule.sourceText || rule.title,
    };
  }

  // 2. Manual Mode -> always UNKNOWN for rule logic, does not block ELIGIBLE
  if (rule.evaluationMode === "manual") {
    return {
      ...rule,
      result: "UNKNOWN",
      actualValue: null,
      explanation: `Requires applicant manual verification: ${rule.title}`,
    };
  }

  // 3. Deterministic Mode -> Resolve Selector
  const resolved = resolveSelector(rule.selector, profile);

  if (resolved.status === "NOT_APPLICABLE") {
    return {
      ...rule,
      result: "NOT_APPLICABLE",
      actualValue: null,
      explanation: `Requirement does not apply to your current profile.`,
    };
  }

  if (resolved.status === "MISSING") {
    return {
      ...rule,
      result: "UNKNOWN",
      actualValue: null,
      missingField: resolved.missingField,
      explanation: `Information not provided yet: ${resolved.missingField || rule.title}`,
    };
  }

  const actual = resolved.value;

  // 4. Compare Actual vs Expected based on rule type
  const { result, explanation } = compareRuleValue(rule, actual);

  return {
    ...rule,
    result,
    actualValue: (actual === undefined ? null : actual) as ActualValue,
    explanation,
  };
}

function compareRuleValue(
  rule: LeafRule,
  actual: ActualValue | ActualValue[]
): { result: EvaluationResult; explanation: string } {
  // Handle array of values if quantifier was ANY / ALL
  if (Array.isArray(actual)) {
    if (actual.length === 0) {
      return { result: "UNKNOWN", explanation: `No matching records found to evaluate ${rule.title}` };
    }
    // Check if ANY matched or ALL matched
    const isAnyQuantifier = "quantifier" in rule.selector && rule.selector.quantifier === "ANY";
    if (isAnyQuantifier) {
      for (const item of actual) {
        const singleComp = compareSingleValue(rule, item);
        if (singleComp.result === "PASS") {
          return singleComp;
        }
      }
      return compareSingleValue(rule, actual[0]);
    } else {
      // ALL quantifier
      for (const item of actual) {
        const singleComp = compareSingleValue(rule, item);
        if (singleComp.result !== "PASS") {
          return singleComp;
        }
      }
      return { result: "PASS", explanation: `All records meet requirement (${rule.title})` };
    }
  }

  return compareSingleValue(rule, actual);
}

function compareSingleValue(
  rule: LeafRule,
  actual: ActualValue
): { result: EvaluationResult; explanation: string } {
  if (actual === undefined || actual === null) {
    return {
      result: "UNKNOWN",
      explanation: `Missing data for ${rule.title}`,
    };
  }

  switch (rule.valueType) {
    case "number": {
      const actNum = Number(actual);
      if (isNaN(actNum)) {
        return { result: "UNKNOWN", explanation: `Invalid numeric value for ${rule.title}` };
      }
      const expNum = rule.expectedValue;
      let pass = false;

      switch (rule.operator) {
        case "GTE":
          pass = actNum >= expNum;
          break;
        case "LTE":
          pass = actNum <= expNum;
          break;
        case "GT":
          pass = actNum > expNum;
          break;
        case "LT":
          pass = actNum < expNum;
          break;
        case "EQUALS":
          pass = actNum === expNum;
          break;
        case "NOT_EQUALS":
          pass = actNum !== expNum;
          break;
      }

      const opSymbol =
        rule.operator === "GTE"
          ? "≥"
          : rule.operator === "LTE"
          ? "≤"
          : rule.operator === "GT"
          ? ">"
          : rule.operator === "LT"
          ? "<"
          : rule.operator === "EQUALS"
          ? "="
          : "≠";

      return {
        result: pass ? "PASS" : "FAIL",
        explanation: pass
          ? `${rule.title}: ${actNum} satisfies requirement (${opSymbol} ${expNum})`
          : `${rule.title}: ${actNum} does not satisfy requirement (requires ${opSymbol} ${expNum})`,
      };
    }

    case "string": {
      const actStr = String(actual).trim().toLowerCase();
      const expStr = String(rule.expectedValue).trim().toLowerCase();
      let pass = false;

      switch (rule.operator) {
        case "EQUALS":
          pass = actStr === expStr;
          break;
        case "NOT_EQUALS":
          pass = actStr !== expStr;
          break;
        case "CONTAINS": {
          const tokens = expStr.includes("|") ? expStr.split("|").map((t) => t.trim()) : [expStr];
          pass = tokens.some((t) => actStr.includes(t) || t.includes(actStr));
          break;
        }
      }

      return {
        result: pass ? "PASS" : "FAIL",
        explanation: pass
          ? `${rule.title}: "${actual}" matches requirement ("${rule.expectedValue}")`
          : `${rule.title}: "${actual}" does not match requirement ("${rule.expectedValue}")`,
      };
    }

    case "string_set": {
      const actStr = String(actual).trim().toLowerCase();
      const expSet = rule.expectedValue.map((s) => s.trim().toLowerCase());
      let pass = false;

      if (rule.operator === "IN") {
        pass = expSet.includes(actStr) || expSet.includes("all");
      } else if (rule.operator === "NOT_IN") {
        pass = !expSet.includes(actStr);
      }

      return {
        result: pass ? "PASS" : "FAIL",
        explanation: pass
          ? `${rule.title}: "${actual}" is eligible (${rule.operator} [${rule.expectedValue.join(", ")}])`
          : `${rule.title}: "${actual}" is not in eligible list ([${rule.expectedValue.join(", ")}])`,
      };
    }

    case "boolean": {
      const actBool = Boolean(actual);
      const expBool = Boolean(rule.expectedValue);
      const pass = actBool === expBool;

      return {
        result: pass ? "PASS" : "FAIL",
        explanation: pass
          ? `${rule.title}: Requirement verified`
          : `${rule.title}: Requirement not met`,
      };
    }

    default:
      return { result: "UNKNOWN", explanation: `Unknown rule type for ${rule.title}` };
  }
}
