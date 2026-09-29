import {
  reduceAllOf,
  reduceAnyOf,
  evaluateLeafRule,
  evaluateRuleGroup,
  evaluateScholarship,
} from "../index.ts";
import {
  StudentProfile,
  LeafRule,
  RuleGroup,
  ScholarshipVersion,
  EvaluationResult,
  ResultDetailsSchema,
  EducationRecordSchema,
} from "../types.ts";

// Helper assert function
function assert(condition: boolean, msg: string) {
  if (!condition) {
    console.error(`❌ FAILED: ${msg}`);
    throw new Error(`Assertion failed: ${msg}`);
  }
}

function assertEquals<T>(actual: T, expected: T, msg: string) {
  if (actual !== expected) {
    console.error(`❌ FAILED: ${msg}. Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    throw new Error(`Assertion failed: ${msg}`);
  }
  console.log(`✅ PASSED: ${msg}`);
}

console.log("\n=======================================================");
console.log("   PHASE 1: PURE DOMAIN EVALUATOR EXHAUSTIVE TEST SUITE");
console.log("=======================================================\n");

/* --------------------------------------------------------------------------
   TEST SUITE 1: TRUTH TABLES & 4-VALUE ALGEBRA (EXHAUSTIVE 4x4 MATRIX)
   -------------------------------------------------------------------------- */
console.log("--- Test Suite 1: Exhaustive 4x4 Logic Reducer Truth Tables ---");

const allStates: EvaluationResult[] = ["PASS", "FAIL", "UNKNOWN", "NOT_APPLICABLE"];

// Truth table expectation map for ALL_OF (AND)
const expectedAllOf: Record<string, EvaluationResult> = {
  "PASS,PASS": "PASS",
  "PASS,FAIL": "FAIL",
  "PASS,UNKNOWN": "UNKNOWN",
  "PASS,NOT_APPLICABLE": "PASS",

  "FAIL,PASS": "FAIL",
  "FAIL,FAIL": "FAIL",
  "FAIL,UNKNOWN": "FAIL",
  "FAIL,NOT_APPLICABLE": "FAIL",

  "UNKNOWN,PASS": "UNKNOWN",
  "UNKNOWN,FAIL": "FAIL",
  "UNKNOWN,UNKNOWN": "UNKNOWN",
  "UNKNOWN,NOT_APPLICABLE": "UNKNOWN",

  "NOT_APPLICABLE,PASS": "PASS",
  "NOT_APPLICABLE,FAIL": "FAIL",
  "NOT_APPLICABLE,UNKNOWN": "UNKNOWN",
  "NOT_APPLICABLE,NOT_APPLICABLE": "NOT_APPLICABLE",
};

// Truth table expectation map for ANY_OF (OR)
const expectedAnyOf: Record<string, EvaluationResult> = {
  "PASS,PASS": "PASS",
  "PASS,FAIL": "PASS",
  "PASS,UNKNOWN": "PASS",
  "PASS,NOT_APPLICABLE": "PASS",

  "FAIL,PASS": "PASS",
  "FAIL,FAIL": "FAIL",
  "FAIL,UNKNOWN": "UNKNOWN",
  "FAIL,NOT_APPLICABLE": "FAIL",

  "UNKNOWN,PASS": "PASS",
  "UNKNOWN,FAIL": "UNKNOWN",
  "UNKNOWN,UNKNOWN": "UNKNOWN",
  "UNKNOWN,NOT_APPLICABLE": "UNKNOWN",

  "NOT_APPLICABLE,PASS": "PASS",
  "NOT_APPLICABLE,FAIL": "FAIL",
  "NOT_APPLICABLE,UNKNOWN": "UNKNOWN",
  "NOT_APPLICABLE,NOT_APPLICABLE": "NOT_APPLICABLE",
};

for (const a of allStates) {
  for (const b of allStates) {
    const key = `${a},${b}`;
    const allOfResult = reduceAllOf([a, b]);
    assertEquals(allOfResult, expectedAllOf[key], `ALL_OF(${key}) -> ${expectedAllOf[key]}`);

    const anyOfResult = reduceAnyOf([a, b]);
    assertEquals(anyOfResult, expectedAnyOf[key], `ANY_OF(${key}) -> ${expectedAnyOf[key]}`);
  }
}

// Multi-children edge cases
assertEquals(reduceAllOf(["PASS", "PASS", "NOT_APPLICABLE", "PASS"]), "PASS", "ALL_OF multi PASS + N/A");
assertEquals(reduceAllOf(["PASS", "PASS", "UNKNOWN", "PASS"]), "UNKNOWN", "ALL_OF multi with UNKNOWN");
assertEquals(reduceAllOf(["PASS", "FAIL", "UNKNOWN"]), "FAIL", "ALL_OF with FAIL and UNKNOWN must be FAIL");
assertEquals(reduceAnyOf(["FAIL", "FAIL", "NOT_APPLICABLE"]), "FAIL", "ANY_OF all fail/NA must be FAIL");
assertEquals(reduceAnyOf(["FAIL", "PASS", "UNKNOWN"]), "PASS", "ANY_OF with PASS and UNKNOWN must be PASS");
assertEquals(reduceAllOf([]), "NOT_APPLICABLE", "ALL_OF empty children");
assertEquals(reduceAnyOf([]), "NOT_APPLICABLE", "ANY_OF empty children");

/* --------------------------------------------------------------------------
   TEST SUITE 2: QUANTIFIERS (CURRENT vs LATEST TIE-BREAKS)
   -------------------------------------------------------------------------- */
console.log("\n--- Test Suite 2: CURRENT & LATEST Deterministic Quantifiers ---");

const testProfile: StudentProfile = {
  id: "profile-1",
  userId: "user-1",
  personal: { nationality: "Malaysian", age: 21, stateOfOrigin: "Selangor" },
  eligibility: { isBumiputera: true },
  financial: { householdMonthlyIncome: 4500, householdSize: 4 },
  educations: [
    {
      id: "edu-spm",
      level: "SPM",
      status: "completed",
      fieldCategory: "general",
      studyYear: null,
      studySemester: null,
      expectedCompletionDate: "2020-12",
      createdAt: "2020-01-01T00:00:00Z",
      result: {
        type: "SPM_GRADES",
        numberOfA: 8,
        subjectGrades: {
          "Bahasa Melayu": "A+",
          "Mathematics": "A+",
          "Sejarah": "A",
          "English": "A",
        },
      },
    },
    {
      id: "edu-dip",
      level: "DIPLOMA",
      status: "completed",
      fieldCategory: "computing_technology",
      programme: "Diploma in Computer Science",
      expectedCompletionDate: "2023-06",
      createdAt: "2021-01-01T00:00:00Z",
      result: {
        type: "CGPA",
        cgpa: 3.85,
        maxScale: 4.0,
      },
    },
    {
      id: "edu-deg",
      level: "DEGREE",
      status: "enrolled",
      fieldCategory: "computing_technology",
      programme: "Bachelor of Software Engineering",
      studyYear: 2,
      studySemester: 1,
      expectedCompletionDate: "2026-06",
      createdAt: "2023-09-01T00:00:00Z",
      result: {
        type: "CGPA",
        cgpa: 3.75,
        maxScale: 4.0,
      },
    },
  ],
};

// 1. Test CURRENT Enrolled Degree CGPA
const currentDegreeCgpaRule: LeafRule = {
  id: "rule-curr-cgpa",
  kind: "RULE",
  selector: {
    domain: "education",
    filters: [{ field: "level", operator: "EQUALS", value: "DEGREE" }],
    quantifier: "CURRENT",
    targetType: "attribute",
    attribute: "cgpa",
  },
  valueType: "number",
  operator: "GTE",
  expectedValue: 3.5,
  requirementType: "mandatory",
  evaluationMode: "deterministic",
  title: "Current Degree CGPA >= 3.50",
};

const currCgpaEvidence = evaluateLeafRule(currentDegreeCgpaRule, testProfile);
assertEquals(currCgpaEvidence.result, "PASS", "CURRENT Degree CGPA (3.75 >= 3.50) -> PASS");
assertEquals(currCgpaEvidence.actualValue, 3.75, "Actual value is 3.75");

// 2. Test CURRENT when user is not enrolled in Diploma (Diploma is completed)
const currentDipRule: LeafRule = {
  id: "rule-curr-dip",
  kind: "RULE",
  selector: {
    domain: "education",
    filters: [{ field: "level", operator: "EQUALS", value: "DIPLOMA" }],
    quantifier: "CURRENT",
    targetType: "attribute",
    attribute: "cgpa",
  },
  valueType: "number",
  operator: "GTE",
  expectedValue: 3.0,
  requirementType: "mandatory",
  evaluationMode: "deterministic",
  title: "Current Diploma CGPA >= 3.00",
};

const currDipEvidence = evaluateLeafRule(currentDipRule, testProfile);
assertEquals(currDipEvidence.result, "NOT_APPLICABLE", "CURRENT Diploma when Diploma completed -> NOT_APPLICABLE");

// 3. Test LATEST Tie-break hierarchy: Degree (8) > Diploma (7) > SPM (2)
const latestEduRule: LeafRule = {
  id: "rule-latest",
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
  expectedValue: 3.5,
  requirementType: "mandatory",
  evaluationMode: "deterministic",
  title: "Latest Education CGPA >= 3.50",
};

const latestEvidence = evaluateLeafRule(latestEduRule, testProfile);
assertEquals(latestEvidence.result, "PASS", "LATEST resolves to Degree (CGPA 3.75) -> PASS");

/* --------------------------------------------------------------------------
   TEST SUITE 3: SPM SUBJECT-GRADE SELECTOR MATCHING
   -------------------------------------------------------------------------- */
console.log("\n--- Test Suite 3: SPM Subject Grade Selector Matching ---");

// SPM Mathematics Grade A+ -> Equals A+
const spmMathRule: LeafRule = {
  id: "rule-spm-math",
  kind: "RULE",
  selector: {
    domain: "education",
    filters: [{ field: "level", operator: "EQUALS", value: "SPM" }],
    quantifier: "LATEST",
    targetType: "subject_grade",
    subjectName: "Mathematics",
  },
  valueType: "string",
  operator: "EQUALS",
  expectedValue: "A+",
  requirementType: "mandatory",
  evaluationMode: "deterministic",
  title: "SPM Mathematics must be A+",
};

const spmMathEv = evaluateLeafRule(spmMathRule, testProfile);
assertEquals(spmMathEv.result, "PASS", "SPM Mathematics A+ -> PASS");

// SPM Physics (Missing in profile) -> UNKNOWN
const spmPhysicsRule: LeafRule = {
  id: "rule-spm-phys",
  kind: "RULE",
  selector: {
    domain: "education",
    filters: [{ field: "level", operator: "EQUALS", value: "SPM" }],
    quantifier: "LATEST",
    targetType: "subject_grade",
    subjectName: "Physics",
  },
  valueType: "string",
  operator: "EQUALS",
  expectedValue: "A",
  requirementType: "mandatory",
  evaluationMode: "deterministic",
  title: "SPM Physics must be A",
};

const spmPhysEv = evaluateLeafRule(spmPhysicsRule, testProfile);
assertEquals(spmPhysEv.result, "UNKNOWN", "SPM Physics missing -> UNKNOWN");

/* --------------------------------------------------------------------------
   TEST SUITE 4: FINANCIAL & PER-CAPITA INCOME CALCULATOR
   -------------------------------------------------------------------------- */
console.log("\n--- Test Suite 4: Financial Income & Per-Capita Income ---");

const perCapitaRule: LeafRule = {
  id: "rule-per-capita",
  kind: "RULE",
  selector: {
    domain: "financial",
    attribute: "perCapitaIncome",
  },
  valueType: "number",
  operator: "LTE",
  expectedValue: 1200,
  requirementType: "mandatory",
  evaluationMode: "deterministic",
  title: "Per Capita Income <= RM1,200",
};

// Income 4500 / 4 = 1125 <= 1200 -> PASS
const perCapitaEv = evaluateLeafRule(perCapitaRule, testProfile);
assertEquals(perCapitaEv.result, "PASS", "Per Capita Income RM1,125 <= RM1,200 -> PASS");
assertEquals(perCapitaEv.actualValue, 1125, "Actual per capita income is 1125");

/* --------------------------------------------------------------------------
   TEST SUITE 5: MANUAL & INFORMATIONAL EVALUATION MODES
   -------------------------------------------------------------------------- */
console.log("\n--- Test Suite 5: Manual & Informational Evaluation Modes ---");

const manualLeadershipRule: LeafRule = {
  id: "rule-manual-lead",
  kind: "RULE",
  selector: {
    domain: "personal",
    attribute: "nationality",
  },
  valueType: "string",
  operator: "EQUALS",
  expectedValue: "Malaysian",
  requirementType: "mandatory",
  evaluationMode: "manual",
  title: "Demonstrated Leadership & Extracurricular Excellence",
  sourceText: "Calon mesti mempunyai rekod kepimpinan yang aktif",
};

const manualEv = evaluateLeafRule(manualLeadershipRule, testProfile);
assertEquals(manualEv.result, "UNKNOWN", "Manual rule always returns UNKNOWN in rule engine");

const infoRule: LeafRule = {
  id: "rule-info",
  kind: "RULE",
  selector: {
    domain: "personal",
    attribute: "nationality",
  },
  valueType: "string",
  operator: "EQUALS",
  expectedValue: "Malaysian",
  requirementType: "preference",
  evaluationMode: "informational",
  title: "Interview will be held in Kuala Lumpur",
};

const infoEv = evaluateLeafRule(infoRule, testProfile);
assertEquals(infoEv.result, "NOT_APPLICABLE", "Informational rule always returns NOT_APPLICABLE to engine");

/* --------------------------------------------------------------------------
   TEST SUITE 6: FULL SCHOLARSHIP TREE & FINAL MATCH STATUS
   -------------------------------------------------------------------------- */
console.log("\n--- Test Suite 6: Full AST Rule Tree & Final Match Status ---");

// Scholarship 1: ELIGIBLE (All mandatory pass, includes manual review criterion)
const scholarshipKhazanah: ScholarshipVersion = {
  id: "ver-khazanah-1",
  scholarshipId: "sch-khazanah",
  versionNumber: 1,
  ruleSchemaVersion: 1,
  effectiveFrom: "2026-01-01",
  ruleTree: {
    id: "khazanah-root",
    kind: "GROUP",
    logicalOperator: "ALL_OF",
    children: [
      currentDegreeCgpaRule, // PASS (3.75 >= 3.50)
      spmMathRule,           // PASS (A+)
      perCapitaRule,         // PASS (1125 <= 1200)
      manualLeadershipRule,  // MANUAL (UNKNOWN) -> does NOT block ELIGIBLE!
    ],
  },
  informationalCriteria: ["Shortlisted candidates will be invited for assessment camp."],
};

const report1 = evaluateScholarship(testProfile, scholarshipKhazanah);
assertEquals(report1.matchStatus, "ELIGIBLE", "All deterministic mandatory PASS -> ELIGIBLE");
assertEquals(report1.requiresManualReview, true, "Has manual mandatory rule -> requiresManualReview = true");
assertEquals(report1.informationalNotes.length > 0, true, "Informational notes populated");

// Scholarship 2: POTENTIAL_MATCH (Missing SPM Physics result)
const scholarshipShell: ScholarshipVersion = {
  id: "ver-shell-1",
  scholarshipId: "sch-shell",
  versionNumber: 1,
  ruleSchemaVersion: 1,
  effectiveFrom: "2026-01-01",
  ruleTree: {
    id: "shell-root",
    kind: "GROUP",
    logicalOperator: "ALL_OF",
    children: [
      currentDegreeCgpaRule, // PASS
      spmPhysicsRule,        // UNKNOWN (missing Physics in profile)
    ],
  },
};

const report2 = evaluateScholarship(testProfile, scholarshipShell);
assertEquals(report2.matchStatus, "POTENTIAL_MATCH", "Missing data -> POTENTIAL_MATCH");
assertEquals(report2.missingInformationPrompts.length, 1, "Missing prompt generated");

// Scholarship 3: NOT_ELIGIBLE (Fails Income ceiling)
const strictIncomeRule: LeafRule = {
  id: "rule-strict-income",
  kind: "RULE",
  selector: { domain: "financial", attribute: "householdMonthlyIncome" },
  valueType: "number",
  operator: "LTE",
  expectedValue: 3000,
  requirementType: "mandatory",
  evaluationMode: "deterministic",
  title: "Household Income <= RM3,000",
};

const scholarshipB40Only: ScholarshipVersion = {
  id: "ver-b40-1",
  scholarshipId: "sch-b40",
  versionNumber: 1,
  ruleSchemaVersion: 1,
  effectiveFrom: "2026-01-01",
  ruleTree: {
    id: "b40-root",
    kind: "GROUP",
    logicalOperator: "ALL_OF",
    children: [
      currentDegreeCgpaRule, // PASS
      strictIncomeRule,      // FAIL (4500 > 3000)
    ],
  },
};

const report3 = evaluateScholarship(testProfile, scholarshipB40Only);
assertEquals(report3.matchStatus, "NOT_ELIGIBLE", "Mandatory requirement failed -> NOT_ELIGIBLE");

/* --------------------------------------------------------------------------
   TEST SUITE 7: ZOD RUNTIME CONSTRAINTS & DOMAIN VALIDATION
   -------------------------------------------------------------------------- */
console.log("\n--- Test Suite 7: Zod Runtime Semantic Validations ---");

// 1. CGPA exceeding maxScale must throw
let cgpaInvalidThrown = false;
try {
  ResultDetailsSchema.parse({
    type: "CGPA",
    cgpa: 4.5,
    maxScale: 4.0,
  });
} catch (err) {
  cgpaInvalidThrown = true;
}
assertEquals(cgpaInvalidThrown, true, "CGPA 4.5 > 4.0 correctly rejected by Zod refinement");

// 2. Valid SPM grades parse successfully
const spmValid = ResultDetailsSchema.parse({
  type: "SPM_GRADES",
  numberOfA: 8,
  subjectGrades: { Mathematics: "A+" },
});
assertEquals(spmValid.type, "SPM_GRADES", "SPM grades valid Zod parse");

console.log("\n=======================================================");
console.log("🎉 ALL PHASE 1 EXHAUSTIVE EVALUATOR TESTS PASSED 100%!");
console.log("=======================================================\n");
