import { LeafRule, RuleGroup, RuleNode } from "../evaluator/types.ts";
import { parseRawCriteria, StructuredCriteria } from "../../utils/criteriaParser.ts";

export interface CompileScrapedInput {
  scholarshipId: number | string;
  title: string;
  providerName?: string | null;
  minGpa?: number | null;
  studyLevels?: string[] | null;
  criteriaRaw?: string | null;
  eligibleCourses?: string[] | null;
  nationalityType?: "MALAYSIAN_ONLY" | "FOREIGN_ONLY" | "OPEN_INTERNATIONAL" | "SPECIFIC_COUNTRIES" | string | null;
  eligibleNationalities?: string[] | null;
  amount?: string | null;
  deadline?: Date | string | null;
}

export interface CompiledScholarshipRuleResult {
  ruleTree: RuleGroup;
  structuredCriteria: StructuredCriteria;
  informationalCriteria: string[];
}

/**
 * Detects whether a scholarship is locked to specific higher education institutions
 * (e.g. MSU, Budimas partner coalition, Sunway, Monash, TAR UMT, etc.)
 */
export function detectInstitutionRestrictions(
  title: string,
  providerName?: string | null,
  eligibleCourses?: string[] | null,
  criteriaRaw?: string | null
): { codes: string[]; label: string } | null {
  const t = title.toLowerCase();
  const p = (providerName || "").toLowerCase();
  const combined = `${title} ${providerName || ""} ${(eligibleCourses || []).join(" ")} ${criteriaRaw || ""}`.toLowerCase();

  // 1. Budimas Scholarship Programme (Special Partner Coalition of 7 private institutions)
  if (t.includes("budimas") || p.includes("budimas")) {
    return {
      codes: ["IMPERIUM", "GEOMATIKA", "MSU", "MAHSA", "UPTM", "UNITEN", "TARUMT"],
      label: "Budimas Partner Institutions (Imperium, Geomatika, MSU, MAHSA, UPTM, UNITEN, TAR UMT)",
    };
  }

  // 2. Management & Science University (MSU) - Strict word boundary to avoid NEMSU
  if (
    /\bmsu\b/i.test(title) ||
    /\bmsu\b/i.test(providerName || "") ||
    combined.includes("management & science university") ||
    combined.includes("all msu programmes")
  ) {
    if (!t.includes("nemsu")) {
      return {
        codes: ["MSU"],
        label: "Management & Science University (MSU)",
      };
    }
  }

  // 3. Sunway University & Colleges
  if (t.includes("sunway") || p.includes("sunway")) {
    return {
      codes: ["SUNWAY"],
      label: "Sunway University & Colleges",
    };
  }

  // 4. Tunku Abdul Rahman University of Management and Technology (TAR UMT)
  if (
    t.includes("tar umt") ||
    t.includes("tarumt") ||
    t.includes("tarc") ||
    t.includes("tunku abdul rahman university of management")
  ) {
    return {
      codes: ["TARUMT"],
      label: "Tunku Abdul Rahman University of Management and Technology (TAR UMT)",
    };
  }

  // 5. Monash University Malaysia
  if (t.includes("monash") || p.includes("monash")) {
    return {
      codes: ["MONASH"],
      label: "Monash University Malaysia",
    };
  }

  // 6. UOW Malaysia (KDU)
  if (t.includes("uow") || p.includes("uow")) {
    return {
      codes: ["UOW"],
      label: "UOW Malaysia KDU",
    };
  }

  // 7. UCSI University
  if (t.includes("ucsi") || p.includes("ucsi")) {
    return {
      codes: ["UCSI"],
      label: "UCSI University",
    };
  }

  // 8. UNITAR International University
  if (t.includes("unitar") || p.includes("unitar")) {
    return {
      codes: ["UNITAR"],
      label: "UNITAR International University",
    };
  }

  // 9. Asia Pacific University (APU)
  if (/\bapu\b/i.test(title) || /\bapu\b/i.test(providerName || "") || t.includes("asia pacific university")) {
    return {
      codes: ["APU"],
      label: "Asia Pacific University of Technology & Innovation (APU)",
    };
  }

  // 10. Multimedia University (MMU)
  if (/\bmmu\b/i.test(title) || /\bmmu\b/i.test(providerName || "") || t.includes("multimedia university")) {
    return {
      codes: ["MMU"],
      label: "Multimedia University (MMU)",
    };
  }

  // 11. University of Cyberjaya (UoC)
  if (/\buoc\b/i.test(title) || /\buoc\b/i.test(providerName || "") || t.includes("university of cyberjaya")) {
    return {
      codes: ["UOC"],
      label: "University of Cyberjaya (UoC)",
    };
  }

  // 12. International University of Malaya-Wales (UM-Wales)
  if (t.includes("um-wales") || t.includes("iumw")) {
    return {
      codes: ["IUMW"],
      label: "International University of Malaya-Wales (UM-Wales)",
    };
  }

  // 13. Raffles University
  if (t.includes("raffles") || p.includes("raffles")) {
    return {
      codes: ["RAFFLES"],
      label: "Raffles University",
    };
  }

  // 14. Saito University College
  if (t.includes("saito") || p.includes("saito")) {
    return {
      codes: ["SAITO"],
      label: "Saito University College",
    };
  }

  // 15. Peninsula College Malaysia
  if (t.includes("peninsula") || p.includes("peninsula")) {
    return {
      codes: ["PENINSULA"],
      label: "Peninsula College Malaysia",
    };
  }

  // 16. International Islamic University Malaysia (IIUM / UIAM)
  if (criteriaRaw && (criteriaRaw.toLowerCase().includes("international islamic university malaysia") || criteriaRaw.toLowerCase().includes("iium"))) {
    return {
      codes: ["UIAM"],
      label: "International Islamic University Malaysia (IIUM)",
    };
  }

  // 17. BAC Education Group & Veritas University College
  if (
    /\bbac\b/i.test(title) ||
    /\bbac\b/i.test(providerName || "") ||
    t.includes("brickfields") ||
    t.includes("veritas")
  ) {
    return {
      codes: ["BAC", "VERITAS"],
      label: "Brickfields Asia College (BAC) & Veritas University College",
    };
  }

  return null;
}

export class UnhandledCourseDisciplineError extends Error {
  constructor(public readonly rawCourse: string) {
    super(`Unhandled course discipline encountered during rule compilation: "${rawCourse}". Add to normalizeAndMapCourse mapping.`);
    this.name = "UnhandledCourseDisciplineError";
  }
}

export class UnhandledNationalityTypeError extends Error {
  constructor(public readonly scholarshipId: number | string, public readonly title: string) {
    super(`UnhandledNationalityTypeError: Scholarship [ID ${scholarshipId}] "${title}" has no explicit nationalityType. Silent fallback is strictly prohibited.`);
    this.name = "UnhandledNationalityTypeError";
  }
}

/**
 * Normalizes raw scraper course/prose strings and maps them into the canonical fieldCategory taxonomy.
 * Throws UnhandledCourseDisciplineError loudly if an unmapped course string is encountered.
 */
export function normalizeAndMapCourse(raw: string): string[] {
  const clean = raw.trim().toLowerCase();

  // 1. Generic / All fields / Catch-all clauses -> Wildcard "*"
  if (
    clean.includes("all disciplines") ||
    clean.includes("all fields") ||
    clean.includes("all msu programmes") ||
    clean.includes("all apu postgraduate") ||
    clean.includes("all academic disciplines") ||
    clean.includes("available for all") ||
    clean.includes("any fields of study except for medicine") ||
    clean.includes("any other related courses") ||
    clean.includes("approved by the bank") ||
    clean === "*" ||
    clean === "general"
  ) {
    return ["*"];
  }

  const categories = new Set<string>();

  // 2. Computing & Technology
  if (
    clean.includes("computer science") ||
    clean.includes("software engineering") ||
    clean.includes("information technology") ||
    clean.includes("artificial intelligence") ||
    clean.includes("data analytics") ||
    clean.includes("data science") ||
    clean.includes("digital media") ||
    clean.includes("digital skills") ||
    clean.includes("ir 4.0") ||
    /\bit\b/i.test(clean) ||
    clean.includes("cyber security") ||
    /\btechnology\b/i.test(clean)
  ) {
    categories.add("computing_technology");
  }

  // 3. Engineering & Built Environment
  if (
    clean.includes("engineering") ||
    clean.includes("civil") ||
    clean.includes("mechanical") ||
    clean.includes("electrical") ||
    clean.includes("chemical") ||
    clean.includes("telecommunication") ||
    clean.includes("quantity surveying") ||
    clean.includes("architecture") ||
    clean.includes("construction") ||
    clean.includes("building") ||
    clean.includes("highway") ||
    clean.includes("structure") ||
    clean.includes("hydraulic") ||
    clean.includes("pavement") ||
    clean.includes("real estate") ||
    clean.includes("urban & town planning")
  ) {
    categories.add("engineering_built_environment");
  }

  // 4. Business, Finance, Accounting & Economics
  if (
    clean.includes("accounting") ||
    clean.includes("finance") ||
    clean.includes("banking") ||
    clean.includes("economics") ||
    clean.includes("business") ||
    clean.includes("marketing") ||
    clean.includes("actuarial science") ||
    clean.includes("risk management") ||
    clean.includes("hospitality management")
  ) {
    categories.add("business_finance_accounting");
  }

  // 5. Health, Medicine & Nursing
  if (
    clean.includes("medicine") ||
    clean.includes("mbbs") ||
    clean.includes("pharmacy") ||
    clean.includes("nursing") ||
    clean.includes("health")
  ) {
    categories.add("health_medicine_nursing");
  }

  // 6. Law & Social Sciences
  if (
    clean.includes("law") ||
    clean.includes("public policy") ||
    clean.includes("development studies") ||
    clean.includes("social science") ||
    clean.includes("mass communication") ||
    clean.includes("journalism") ||
    clean.includes("graphic design") ||
    clean.includes("arts & social sciences")
  ) {
    categories.add("law_social_sciences");
  }

  // 7. Applied Sciences, Biotech & Agriculture
  if (
    clean.includes("agriculture") ||
    clean.includes("agronomy") ||
    clean.includes("agribusiness") ||
    clean.includes("plantation") ||
    clean.includes("forestry") ||
    clean.includes("horticulture") ||
    clean.includes("plant") ||
    clean.includes("science") ||
    clean.includes("geology") ||
    clean.includes("geophysics") ||
    clean.includes("food product") ||
    clean.includes("environmental science") ||
    clean.includes("sustainability") ||
    clean.includes("statistics") ||
    clean.includes("mathematics")
  ) {
    categories.add("applied_sciences_biotech");
  }

  if (categories.size === 0) {
    throw new UnhandledCourseDisciplineError(raw);
  }

  return Array.from(categories);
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

  // 1. Institutional Residency Constraint (Enforces strict university matching for currently enrolled students)
  const instRestriction = detectInstitutionRestrictions(
    input.title,
    input.providerName,
    input.eligibleCourses,
    input.criteriaRaw
  );

  if (instRestriction) {
    rules.push({
      id: `rule-inst-${schId}`,
      kind: "RULE",
      selector: {
        domain: "education",
        filters: [],
        quantifier: "CURRENT",
        targetType: "attribute",
        attribute: "institutionCode",
      },
      valueType: "string_set",
      operator: "IN",
      expectedValue: instRestriction.codes,
      requirementType: "mandatory",
      evaluationMode: "deterministic",
      title: `Eligible Institution: ${instRestriction.label}`,
    });
  }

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
        attribute: "level",
      },
      valueType: "string_set",
      operator: "IN",
      expectedValue: levels,
      requirementType: "mandatory",
      evaluationMode: "deterministic",
      title: `Eligible Study Level: ${levels.join(", ")}`,
    });
  }

  // 3. Course Disciplines Constraint (Deterministic)
  if (input.eligibleCourses && input.eligibleCourses.length > 0) {
    const mappedCategories = new Set<string>();
    let isOpenToAll = false;

    for (const rawCourse of input.eligibleCourses) {
      const categories = normalizeAndMapCourse(rawCourse);
      for (const cat of categories) {
        if (cat === "*") {
          isOpenToAll = true;
        } else {
          mappedCategories.add(cat);
        }
      }
    }

    if (!isOpenToAll && mappedCategories.size > 0) {
      const categoriesList = Array.from(mappedCategories);
      rules.push({
        id: `rule-field-${schId}`,
        kind: "RULE",
        selector: {
          domain: "education",
          filters: [],
          quantifier: "CURRENT",
          targetType: "attribute",
          attribute: "fieldCategory",
        },
        valueType: "string_set",
        operator: "IN",
        expectedValue: categoriesList,
        requirementType: "mandatory",
        evaluationMode: "deterministic",
        title: `Eligible Study Disciplines: ${input.eligibleCourses.slice(0, 3).join(", ")}`,
      });
    }
  }

  // 4. Nationality / Citizenship (Deterministic & Explicit)
  if (!input.nationalityType) {
    throw new UnhandledNationalityTypeError(schId, input.title);
  }

  if (input.nationalityType === "MALAYSIAN_ONLY") {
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
  } else if (input.nationalityType === "FOREIGN_ONLY" || input.nationalityType === "SPECIFIC_COUNTRIES") {
    const allowed = input.eligibleNationalities && input.eligibleNationalities.length > 0
      ? input.eligibleNationalities
      : [];
    if (allowed.length === 0) {
      throw new Error(`Scholarship [ID ${schId}] "${input.title}" marked as ${input.nationalityType} but eligibleNationalities list is empty.`);
    }
    rules.push({
      id: `rule-nat-${schId}`,
      kind: "RULE",
      selector: {
        domain: "personal",
        attribute: "nationality",
      },
      valueType: "string_set",
      operator: "IN",
      expectedValue: allowed,
      requirementType: "mandatory",
      evaluationMode: "deterministic",
      title: `Eligible Nationalities: ${allowed.join(", ")}`,
    });
  } else if (input.nationalityType === "OPEN_INTERNATIONAL") {
    // Open to all nationalities -> No nationality restriction rule is compiled into the tree
  } else {
    throw new Error(`Unknown nationalityType: "${input.nationalityType}" for scholarship [ID ${schId}] "${input.title}".`);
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
