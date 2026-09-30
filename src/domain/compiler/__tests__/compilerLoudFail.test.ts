import {
  compileScrapedToRuleTree,
  UnhandledCourseDisciplineError,
  UnhandledNationalityTypeError,
  normalizeAndMapCourse,
} from "../compileScrapedToRuleTree.ts";

function assertEquals<T>(actual: T, expected: T, msg: string) {
  if (actual !== expected) {
    throw new Error(`Assertion failed: ${msg}. Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
  console.log(`✅ PASSED: ${msg}`);
}

export function runCompilerLoudFailTests() {
  console.log("=======================================================");
  console.log("   COMPILER LOUD-FAIL & DISCIPLINE RULE UNIT TESTS");
  console.log("=======================================================\n");

  // 1. Unknown course string must throw UnhandledCourseDisciplineError loudly
  console.log("--- Test 1: Unknown course string throws loudly ---");
  let threwCourse = false;
  try {
    normalizeAndMapCourse("Underwater Astrological Quantum Weaving");
  } catch (err: any) {
    threwCourse = true;
    assertEquals(err instanceof UnhandledCourseDisciplineError, true, "Throws UnhandledCourseDisciplineError");
    assertEquals(err.message.includes("Unhandled course discipline"), true, "Error message contains descriptive details");
  }
  assertEquals(threwCourse, true, "Compiler throws loudly on unmapped course string");

  // 2. Generic 'All Disciplines' / wildcard must NOT throw and NOT compile rule-field
  console.log("\n--- Test 2: Generic 'All Disciplines' compiles cleanly without field rule ---");
  const genericResult = compileScrapedToRuleTree({
    scholarshipId: 999,
    title: "Open General Scholarship",
    eligibleCourses: ["All Disciplines / General"],
    studyLevels: ["Degree"],
    nationalityType: "MALAYSIAN_ONLY",
  });
  const hasFieldRuleGeneric = genericResult.ruleTree.children.some(
    (c: any) => c.selector?.attribute === "fieldCategory"
  );
  assertEquals(hasFieldRuleGeneric, false, "Generic wildcard does NOT create restrictive fieldCategory rule");

  // 3. Specific Law & Accounting courses compile strict fieldCategory rule
  console.log("\n--- Test 3: Specific courses compile deterministic fieldCategory rule ---");
  const specificResult = compileScrapedToRuleTree({
    scholarshipId: 1000,
    title: "BAC & ZICO Law Scholarship",
    eligibleCourses: ["Law", "Accounting & Finance", "Business Administration"],
    studyLevels: ["Degree"],
    nationalityType: "MALAYSIAN_ONLY",
  });
  const fieldRule = specificResult.ruleTree.children.find(
    (c: any) => c.selector?.attribute === "fieldCategory"
  ) as any;

  assertEquals(fieldRule !== undefined, true, "Specific courses generate fieldCategory rule");
  assertEquals(fieldRule?.operator, "IN", "Rule operator is IN");
  assertEquals(fieldRule?.valueType, "string_set", "Value type is string_set");
  assertEquals(
    fieldRule?.expectedValue.includes("law_social_sciences"),
    true,
    "Contains law_social_sciences"
  );
  assertEquals(
    fieldRule?.expectedValue.includes("business_finance_accounting"),
    true,
    "Contains business_finance_accounting"
  );

  // 4. Empty / null eligible courses compiles without field rule
  console.log("\n--- Test 4: Empty eligibleCourses compiles without field rule ---");
  const emptyResult = compileScrapedToRuleTree({
    scholarshipId: 1001,
    title: "No Course Info Scholarship",
    eligibleCourses: [],
    studyLevels: ["Degree"],
    nationalityType: "MALAYSIAN_ONLY",
  });
  const hasFieldRuleEmpty = emptyResult.ruleTree.children.some(
    (c: any) => c.selector?.attribute === "fieldCategory"
  );
  assertEquals(hasFieldRuleEmpty, false, "Empty courses does NOT create restrictive fieldCategory rule");

  // 5. Missing nationalityType must throw UnhandledNationalityTypeError loudly (No silent fallback!)
  console.log("\n--- Test 5: Missing nationalityType throws UnhandledNationalityTypeError loudly ---");
  let threwNat = false;
  try {
    compileScrapedToRuleTree({
      scholarshipId: 1002,
      title: "Unknown Nationality Scholarship",
      studyLevels: ["Degree"],
      nationalityType: null as any,
    });
  } catch (err: any) {
    threwNat = true;
    assertEquals(err instanceof UnhandledNationalityTypeError, true, "Throws UnhandledNationalityTypeError");
    assertEquals(err.message.includes("has no explicit nationalityType"), true, "Error message contains descriptive details");
  }
  assertEquals(threwNat, true, "Compiler throws loudly when nationalityType is null/missing");

  // 6. FOREIGN_ONLY nationality compiles strict IN rule
  console.log("\n--- Test 6: FOREIGN_ONLY compiles strict IN rule with allowed countries ---");
  const foreignResult = compileScrapedToRuleTree({
    scholarshipId: 1003,
    title: "NEMSU Lianga ASEAN Scholarship",
    studyLevels: ["Degree"],
    nationalityType: "FOREIGN_ONLY",
    eligibleNationalities: ["Philippines", "Filipino"],
  });
  const natRuleForeign = foreignResult.ruleTree.children.find(
    (c: any) => c.selector?.attribute === "nationality"
  ) as any;
  assertEquals(natRuleForeign !== undefined, true, "Foreign scholarship generates nationality rule");
  assertEquals(natRuleForeign?.operator, "IN", "Rule operator is IN");
  assertEquals(natRuleForeign?.expectedValue.includes("Philippines"), true, "Contains Philippines");

  // 7. OPEN_INTERNATIONAL compiles ZERO nationality rule (open to all)
  console.log("\n--- Test 7: OPEN_INTERNATIONAL compiles ZERO nationality rule ---");
  const openResult = compileScrapedToRuleTree({
    scholarshipId: 1004,
    title: "MMU Achievers Research Scholarship",
    studyLevels: ["Master", "PhD"],
    nationalityType: "OPEN_INTERNATIONAL",
  });
  const hasNatRuleOpen = openResult.ruleTree.children.some(
    (c: any) => c.selector?.attribute === "nationality"
  );
  assertEquals(hasNatRuleOpen, false, "OPEN_INTERNATIONAL compiles ZERO nationality restriction rules");

  console.log("\n🎉 ALL COMPILER LOUD-FAIL TESTS PASSED 100%!\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  try {
    runCompilerLoudFailTests();
  } catch (err) {
    console.error(err);
    process.exit(1);
  }
}
