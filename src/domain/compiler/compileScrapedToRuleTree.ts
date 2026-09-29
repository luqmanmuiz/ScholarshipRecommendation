import { LeafRule, RuleGroup, RuleNode } from "../evaluator/types.ts";
import { parseRawCriteria, StructuredCriteria } from "../../utils/criteriaParser.ts";

export interface CompileScrapedInput {
  scholarshipId: number | string;
  title: string;
  minGpa?: number | null;
  studyLevels?: string[] | null;
  criteriaRaw?: string | null;
  eligibleCourses?: string[] | null;
  amount?: string | null;
  deadline?: Date | string | null;
}

export interface CompiledScholarshipRuleResult {
  ruleTree: RuleGroup;
  structuredCriteria: StructuredCriteria;
  informationalCriteria: string[];
}

/**
 * Compiles flat scraped scholarship metadata into a deterministic, schema-compliant AST Rule Tree.
 * Bridges raw scraped content into first-class AST Evaluation Versions.
 */
export function compileScrapedToRuleTree(input: CompileScrapedInput): CompiledScholarshipRuleResult {
  const schId = String(input.scholarshipId);
  const parsed = parseRawCriteria(input.criteriaRaw);
  const rules: LeafRule[] = [];
  const informational: string[] = [];

  // 1. Minimum CGPA Rule (Deterministic)
  const effectiveGpa = input.minGpa ?? parsed.minGpa;
  if (effectiveGpa && effectiveGpa > 0 && effectiveGpa <= 4.0) {
    rules.push({
      id: `rule-cgpa-${schId}`,
      kind: "RULE",
      selector: {
        domain: "education",
        filters: [],
        quantifier: "LATEST",
        targetType: "attribute",
        attribute: "cgpa",
      },
      valueType: "number",
      operator: "GTE",
      expectedValue: effectiveGpa,
      requirementType: "mandatory",
      evaluationMode: "deterministic",
      title: `Minimum CGPA ≥ ${effectiveGpa.toFixed(2)}`,
    });
  }

  // 2. Study Levels Constraint (Deterministic)
  const levels = (input.studyLevels && input.studyLevels.length > 0)
    ? input.studyLevels
    : [];

  if (levels.length > 0) {
    rules.push({
      id: `rule-levels-${schId}`,
      kind: "RULE",
      selector: {
        domain: "education",
        filters: [],
        quantifier: "CURRENT",
        targetType: "attribute",
        attribute: "programme",
      },
      valueType: "string_set",
      operator: "IN",
      expectedValue: levels,
      requirementType: "mandatory",
      evaluationMode: "deterministic",
      title: `Eligible Study Level: ${levels.join(", ")}`,
    });
  }

  // 3. Nationality / Citizenship (Deterministic)
  // Default to Malaysian citizenship requirement unless explicitly international scholarship
  const isExplicitlyInternational =
    input.title.toLowerCase().includes("international") ||
    input.title.toLowerCase().includes("asean") ||
    input.title.toLowerCase().includes("cambridge") ||
    input.title.toLowerCase().includes("global");

  if (!isExplicitlyInternational) {
    rules.push({
      id: `rule-nat-${schId}`,
      kind: "RULE",
      selector: {
        domain: "personal",
        attribute: "nationality",
      },
      valueType: "string",
      operator: "EQUALS",
      expectedValue: "Malaysian",
      requirementType: "mandatory",
      evaluationMode: "deterministic",
      title: "Malaysian Citizenship",
    });
  }

  // 4. Age Constraints (Deterministic)
  if (parsed.maxAge && parsed.maxAge > 0) {
    rules.push({
      id: `rule-age-max-${schId}`,
      kind: "RULE",
      selector: {
        domain: "personal",
        attribute: "age",
      },
      valueType: "number",
      operator: "LTE",
      expectedValue: parsed.maxAge,
      requirementType: "mandatory",
      evaluationMode: "deterministic",
      title: `Maximum Age: Not more than ${parsed.maxAge} years old`,
    });
  }

  // 5. Household Income / Financial Need Cap (Deterministic)
  if (parsed.maxHouseholdIncome && parsed.maxHouseholdIncome > 0) {
    rules.push({
      id: `rule-income-${schId}`,
      kind: "RULE",
      selector: {
        domain: "financial",
        attribute: "householdMonthlyIncome",
      },
      valueType: "number",
      operator: "LTE",
      expectedValue: parsed.maxHouseholdIncome,
      requirementType: "mandatory",
      evaluationMode: "deterministic",
      title: `Household Monthly Income ≤ RM ${parsed.maxHouseholdIncome.toLocaleString()}`,
    });
  }

  // 6. Qualitative Assessment Criteria (Manual Verification)
  if (parsed.qualitativeTerms && parsed.qualitativeTerms.length > 0) {
    for (let i = 0; i < parsed.qualitativeTerms.length; i++) {
      const term = parsed.qualitativeTerms[i];
      rules.push({
        id: `rule-qual-${schId}-${i}`,
        kind: "RULE",
        selector: {
          domain: "eligibility",
          attribute: "isBumiputera", // Neutral fallback domain attribute for manual check
        },
        valueType: "boolean",
        operator: "EQUALS",
        expectedValue: true,
        requirementType: "mandatory",
        evaluationMode: "manual",
        title: term,
      });
    }
  }

  // 7. Informational / Qualitative Notes
  if (input.criteriaRaw && input.criteriaRaw.trim()) {
    informational.push(input.criteriaRaw.trim());
  }

  // If no hard rules could be compiled (e.g. purely qualitative listing), provide an informational root rule
  if (rules.length === 0) {
    rules.push({
      id: `rule-general-${schId}`,
      kind: "RULE",
      selector: {
        domain: "personal",
        attribute: "nationality",
      },
      valueType: "string",
      operator: "EQUALS",
      expectedValue: "Malaysian",
      requirementType: "mandatory",
      evaluationMode: "informational",
      title: "General Eligibility (Review Provider Guidelines)",
    });
  }

  const ruleTree: RuleGroup = {
    id: `tree-root-${schId}`,
    kind: "GROUP",
    logicalOperator: "ALL_OF",
    children: rules as RuleNode[],
  };

  return {
    ruleTree,
    structuredCriteria: parsed,
    informationalCriteria: informational,
  };
}
