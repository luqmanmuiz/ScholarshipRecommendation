import { db } from "../../../db/index.ts";
import { StudentProfileService } from "../../../services/studentProfileService.ts";
import { EligibilityMatchingService } from "../../../services/eligibilityMatchingService.ts";
import { institutions } from "../../../db/schema.ts";
import { eq } from "drizzle-orm";

function assertEquals<T>(actual: T, expected: T, msg: string) {
  if (actual !== expected) {
    throw new Error(`Assertion failed: ${msg}. Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
  console.log(`✅ PASSED: ${msg}`);
}

export async function runExhaustiveEligibilityValidation() {
  console.log("================================================================================");
  console.log("   EXHAUSTIVE ELIGIBILITY REGRESSION & PRODUCTION VALIDATION TEST SUITE");
  console.log("================================================================================\n");

  /* ==========================================================================
     TEST FIXTURE 1: Enrolled UiTM Degree Student in Computer Science (CGPA 3.65)
     ========================================================================== */
  console.log("--- 1. Testing Enrolled UiTM Degree Student (CS, CGPA 3.65) ---");
  const [uitm] = await db.select().from(institutions).where(eq(institutions.code, "UITM")).limit(1);

  const uitmProfileId = await StudentProfileService.createProfile({
    personal: { nationality: "Malaysian", stateOfOrigin: "Selangor", age: 21, gender: "male" },
    financial: { householdMonthlyIncome: 3000, householdSize: 4, numberOfDependents: 2 },
    eligibility: { isBumiputera: true, isOrphan: false, isDisabledPerson: false }
  });

  await StudentProfileService.addEducation(uitmProfileId, {
    level: "DEGREE",
    status: "enrolled",
    institutionId: uitm.id,
    institution: uitm.name,
    institutionNameRaw: uitm.name,
    programme: "Bachelor of Computer Science (Hons)",
    fieldCategory: "computing_technology",
    studyYear: 2,
    studySemester: 1,
    result: { type: "CGPA", cgpa: 3.65, maxScale: 4.0 }
  });

  const uitmRes = await EligibilityMatchingService.evaluateProfile(uitmProfileId);

  // Group A: Postgrad/Master/PhD scholarships MUST be NOT_ELIGIBLE
  const groupA = [
    { id: "21", name: "Lee Kuan Yew School of Public Policy (LKYSPP)" },
    { id: "20", name: "Gates Cambridge Scholarship 2027" },
    { id: "48", name: "Fulbright Malaysian Scholar Program" },
    { id: "22", name: "JAPAN-IMF Scholarship (JISPA)" },
    { id: "51", name: "Asian Development Bank Japan Scholarship (ADB-JSP)" },
    { id: "35", name: "Hanns Seidel Foundation (HSF)" },
    { id: "36", name: "Rosa Luxemburg Scholarship" },
  ];

  for (const tc of groupA) {
    const isEligible = uitmRes.reports.eligible.some(r => r.scholarshipId === tc.id);
    const report = uitmRes.reports.notEligible.find(r => r.scholarshipId === tc.id);
    assertEquals(isEligible, false, `[ID ${tc.id}] ${tc.name} must be NOT_ELIGIBLE for Degree student`);
    const levelRule = report?.mandatoryEvidence.find(e => e.id.startsWith("rule-levels"));
    assertEquals(levelRule?.result, "FAIL", `[ID ${tc.id}] Level rule fails because student is DEGREE not MASTER/PHD`);
  }

  // Course Discipline & Institution Restrictions for UiTM CS Student:
  const disciplineCases = [
    { id: "29", name: "BAC Education Group & ZICO Trust", expectedFailAttr: "institutionCode" },
    { id: "33", name: "TLS Rahmat Lim Scholarship (Law only)", expectedFailAttr: "fieldCategory" },
    { id: "32", name: "PMG Scholarship (Pharmacy only)", expectedFailAttr: "fieldCategory" },
    { id: "54", name: "Gadang Scholarship Programme (Engineering only)", expectedFailAttr: "fieldCategory" },
  ];

  for (const dc of disciplineCases) {
    const isEligible = uitmRes.reports.eligible.some(r => r.scholarshipId === dc.id);
    const report = uitmRes.reports.notEligible.find(r => r.scholarshipId === dc.id);
    assertEquals(isEligible, false, `[ID ${dc.id}] ${dc.name} must be NOT_ELIGIBLE for UiTM CS student`);
    const failingRule = report?.mandatoryEvidence.find(e => e.result === "FAIL");
    assertEquals(failingRule !== undefined, true, `[ID ${dc.id}] Has explicit failing rule`);
  }

  /* ==========================================================================
     TEST FIXTURE 2: Group B - University-Specific Level Misclassifications
     Testing enrolled degree students at their respective institutions!
     ========================================================================== */
  console.log("\n--- 2. Testing Group B: University-Specific Postgrad/Diploma Restrictions ---");

  // 2a. APU Undergrad Degree Student -> MUST NOT be eligible for APU Postgrad (ID 60)
  const [apu] = await db.select().from(institutions).where(eq(institutions.code, "APU")).limit(1);
  const apuProfileId = await StudentProfileService.createProfile({
    personal: { nationality: "Malaysian", stateOfOrigin: "Selangor", age: 21, gender: "male" },
    financial: { householdMonthlyIncome: 3000, householdSize: 4, numberOfDependents: 2 },
    eligibility: { isBumiputera: true, isOrphan: false, isDisabledPerson: false }
  });
  await StudentProfileService.addEducation(apuProfileId, {
    level: "DEGREE",
    status: "enrolled",
    institutionId: apu.id,
    institution: apu.name,
    institutionNameRaw: apu.name,
    programme: "Bachelor of Software Engineering (Hons)",
    fieldCategory: "computing_technology",
    studyYear: 2,
    studySemester: 1,
    result: { type: "CGPA", cgpa: 3.75, maxScale: 4.0 }
  });
  const apuRes = await EligibilityMatchingService.evaluateProfile(apuProfileId);
  const apuMatch60 = apuRes.reports.eligible.find(r => r.scholarshipId === "60");
  assertEquals(apuMatch60 === undefined, true, "APU Undergrad Degree student is NOT_ELIGIBLE for APU Postgrad (ID 60)");
  const apuReport60 = apuRes.reports.notEligible.find(r => r.scholarshipId === "60");
  const apuLevelRule = apuReport60?.mandatoryEvidence.find(e => e.id.startsWith("rule-levels"));
  assertEquals(apuLevelRule?.result, "FAIL", "APU Postgrad fails level check (requires MASTER/PHD)");

  // 2b. Monash Undergrad Degree Student -> MUST NOT be eligible for Monash Diploma (ID 43)
  const [monash] = await db.select().from(institutions).where(eq(institutions.code, "MONASH")).limit(1);
  const monashProfileId = await StudentProfileService.createProfile({
    personal: { nationality: "Malaysian", stateOfOrigin: "Selangor", age: 21, gender: "male" },
    financial: { householdMonthlyIncome: 3000, householdSize: 4, numberOfDependents: 2 },
    eligibility: { isBumiputera: true, isOrphan: false, isDisabledPerson: false }
  });
  await StudentProfileService.addEducation(monashProfileId, {
    level: "DEGREE",
    status: "enrolled",
    institutionId: monash.id,
    institution: monash.name,
    institutionNameRaw: monash.name,
    programme: "Bachelor of Business Administration",
    fieldCategory: "business_finance_accounting",
    studyYear: 2,
    studySemester: 1,
    result: { type: "CGPA", cgpa: 3.65, maxScale: 4.0 }
  });
  const monashRes = await EligibilityMatchingService.evaluateProfile(monashProfileId);
  const monashMatch43 = monashRes.reports.eligible.find(r => r.scholarshipId === "43");
  assertEquals(monashMatch43 === undefined, true, "Monash Undergrad Degree student is NOT_ELIGIBLE for Monash Diploma (ID 43)");
  const monashReport43 = monashRes.reports.notEligible.find(r => r.scholarshipId === "43");
  const monashLevelRule = monashReport43?.mandatoryEvidence.find(e => e.id.startsWith("rule-levels"));
  assertEquals(monashLevelRule?.result, "FAIL", "Monash Diploma fails level check (requires DIPLOMA)");

  // 2c. Saito Undergrad Degree Student -> MUST NOT be eligible for Saito MBA (ID 27)
  const [saito] = await db.select().from(institutions).where(eq(institutions.code, "SAITO")).limit(1);
  const saitoProfileId = await StudentProfileService.createProfile({
    personal: { nationality: "Malaysian", stateOfOrigin: "Selangor", age: 21, gender: "male" },
    financial: { householdMonthlyIncome: 3000, householdSize: 4, numberOfDependents: 2 },
    eligibility: { isBumiputera: true, isOrphan: false, isDisabledPerson: false }
  });
  await StudentProfileService.addEducation(saitoProfileId, {
    level: "DEGREE",
    status: "enrolled",
    institutionId: saito.id,
    institution: saito.name,
    institutionNameRaw: saito.name,
    programme: "Bachelor of Design",
    fieldCategory: "law_social_sciences",
    studyYear: 2,
    studySemester: 1,
    result: { type: "CGPA", cgpa: 3.5, maxScale: 4.0 }
  });
  const saitoRes = await EligibilityMatchingService.evaluateProfile(saitoProfileId);
  const saitoMatch27 = saitoRes.reports.eligible.find(r => r.scholarshipId === "27");
  assertEquals(saitoMatch27 === undefined, true, "Saito Undergrad Degree student is NOT_ELIGIBLE for Saito MBA (ID 27)");

  // 2d. UCSI Undergrad Degree Student -> MUST NOT be eligible for UCSI Pre-U (ID 39)
  const [ucsi] = await db.select().from(institutions).where(eq(institutions.code, "UCSI")).limit(1);
  const ucsiProfileId = await StudentProfileService.createProfile({
    personal: { nationality: "Malaysian", stateOfOrigin: "Selangor", age: 21, gender: "male" },
    financial: { householdMonthlyIncome: 3000, householdSize: 4, numberOfDependents: 2 },
    eligibility: { isBumiputera: true, isOrphan: false, isDisabledPerson: false }
  });
  await StudentProfileService.addEducation(ucsiProfileId, {
    level: "DEGREE",
    status: "enrolled",
    institutionId: ucsi.id,
    institution: ucsi.name,
    institutionNameRaw: ucsi.name,
    programme: "Bachelor of Engineering",
    fieldCategory: "engineering_built_environment",
    studyYear: 2,
    studySemester: 1,
    result: { type: "CGPA", cgpa: 3.8, maxScale: 4.0 }
  });
  const ucsiRes = await EligibilityMatchingService.evaluateProfile(ucsiProfileId);
  const ucsiMatch39 = ucsiRes.reports.eligible.find(r => r.scholarshipId === "39");
  assertEquals(ucsiMatch39 === undefined, true, "UCSI Undergrad Degree student is NOT_ELIGIBLE for UCSI Pre-U (ID 39)");

  /* ==========================================================================
     TEST FIXTURE 3: Positive Control - Open National Scholarships
     UiTM CS male student MUST be eligible for major gender-neutral national scholarships!
     ========================================================================== */
  console.log("\n--- 3. Testing Positive Controls: Open National Scholarships for UiTM CS Student ---");
  const expectedEligibleNames = [
    "The Creador Scholarship for Excellence & Opportunity",
    "Tan Sri Lee Loy Seng Foundation Scholarship",
    "Yayasan Sime Darby Undergraduate Excellence Scholarship",
    "Shell Malaysia Scholarship Award",
    "Kijang Undergraduate Scholarship",
    "PIDM Undergraduate Scholarship Programme",
  ];

  for (const name of expectedEligibleNames) {
    const matched = uitmRes.reports.eligible.some(r => r.scholarshipTitle?.includes(name));
    assertEquals(matched, true, `Positive Control: Enrolled UiTM CS student is ELIGIBLE for ${name}`);
  }

  // Ensure expired seasonal scholarships (PETRONAS, Maybank) are never recommended in active matches
  const hasExpiredPetronas = uitmRes.reports.eligible.some(r => r.scholarshipTitle?.includes("PETRONAS"));
  const hasExpiredMaybank = uitmRes.reports.eligible.some(r => r.scholarshipTitle?.includes("Maybank"));
  assertEquals(hasExpiredPetronas, false, "Expired PETRONAS PESP must NOT be recommended to active students");
  assertEquals(hasExpiredMaybank, false, "Expired Maybank Scholarship must NOT be recommended to active students");

  // Male student MUST be NOT_ELIGIBLE for Siswi Safi (Female only)
  const isMaleSafi = uitmRes.reports.eligible.some(r => r.scholarshipTitle?.includes("Biasiswa Siswi Safi"));
  assertEquals(isMaleSafi, false, "Male student MUST be NOT_ELIGIBLE for Biasiswa Siswi Safi (Female only)");

  // Female student MUST be ELIGIBLE for Siswi Safi
  const femaleProfileId = await StudentProfileService.createProfile({
    personal: { nationality: "Malaysian", stateOfOrigin: "Selangor", age: 21, gender: "female" },
    financial: { householdMonthlyIncome: 3000, householdSize: 4 },
  });
  await StudentProfileService.addEducation(femaleProfileId, {
    level: "DEGREE",
    status: "enrolled",
    programme: "Bachelor of Business",
    fieldCategory: "business_finance_accounting",
    studyYear: 2,
    result: { type: "CGPA", cgpa: 3.5, maxScale: 4.0 },
  });
  const femaleRes = await EligibilityMatchingService.evaluateProfile(femaleProfileId);
  const isFemaleSafi = femaleRes.reports.eligible.some(r => r.scholarshipTitle?.includes("Biasiswa Siswi Safi"));
  assertEquals(isFemaleSafi, true, "Female student MUST be ELIGIBLE for Biasiswa Siswi Safi");

  console.log("\n🎉 ALL EXHAUSTIVE ELIGIBILITY REGRESSION & VALIDATION TESTS PASSED 100%!\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runExhaustiveEligibilityValidation()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
