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

export async function runNationalityRegressionSuite() {
  console.log("================================================================================");
  console.log("   NATIONALITY ARCHITECTURE REGRESSION TEST SUITE (9 PRODUCTION SCENARIOS)");
  console.log("================================================================================\n");

  const [uitm] = await db.select().from(institutions).where(eq(institutions.code, "UITM")).limit(1);
  const [mmu] = await db.select().from(institutions).where(eq(institutions.code, "MMU")).limit(1);

  /* --------------------------------------------------------------------------
     TEST 1 & 3 & 7: Standard Malaysian Degree Student (UiTM, CGPA 3.65, CS)
     -------------------------------------------------------------------------- */
  console.log("--- Tests 1, 3, 7: Malaysian Undergrad Degree Student ---");
  const myDegreeId = await StudentProfileService.createProfile({
    personal: { nationality: "Malaysian", stateOfOrigin: "Selangor", age: 21, gender: "male" },
    financial: { householdMonthlyIncome: 3000, householdSize: 4, numberOfDependents: 2 },
    eligibility: { isBumiputera: true, isOrphan: false, isDisabledPerson: false }
  });
  await StudentProfileService.addEducation(myDegreeId, {
    level: "DEGREE",
    status: "enrolled",
    institutionId: uitm.id,
    institution: uitm.name,
    programme: "Bachelor of Computer Science (Hons)",
    fieldCategory: "computing_technology",
    studyYear: 2,
    studySemester: 1,
    result: { type: "CGPA", cgpa: 3.65, maxScale: 4.0 }
  });
  const myRes = await EligibilityMatchingService.evaluateProfile(myDegreeId);

  // Test 1: Malaysian student vs NEMSU (ID 25) -> MUST BE NOT_ELIGIBLE
  const myNemsu = myRes.reports.eligible.some(r => r.scholarshipId === "25");
  assertEquals(myNemsu, false, "Test 1: Malaysian student is NOT_ELIGIBLE for NEMSU (ID 25)");
  const nemsuReport = myRes.reports.notEligible.find(r => r.scholarshipId === "25");
  const nemsuNatFail = nemsuReport?.mandatoryEvidence.find(e => e.id.startsWith("rule-nat"));
  assertEquals(nemsuNatFail?.result, "FAIL", "Test 1 Evidence: Fails nationality check (requires Philippines)");

  // Test 3: Malaysian student vs MILA ASEAN (ID 28) -> MUST BE NOT_ELIGIBLE
  const myMila = myRes.reports.eligible.some(r => r.scholarshipId === "28");
  assertEquals(myMila, false, "Test 3: Malaysian student is NOT_ELIGIBLE for MILA ASEAN (ID 28)");
  const milaReport = myRes.reports.notEligible.find(r => r.scholarshipId === "28");
  const milaNatFail = milaReport?.mandatoryEvidence.find(e => e.id.startsWith("rule-nat"));
  assertEquals(milaNatFail?.result, "FAIL", "Test 3 Evidence: Fails nationality check (requires Indonesia/Laos/etc.)");

  // Test 7: Malaysian student vs The Creador Scholarship (ID 23) -> MUST BE ELIGIBLE
  const myCreador = myRes.reports.eligible.some(r => r.scholarshipId === "23");
  assertEquals(myCreador, true, "Test 7: Malaysian student is ELIGIBLE for The Creador Scholarship (ID 23)");

  /* --------------------------------------------------------------------------
     TEST 2: Filipino Student (Degree, CGPA 3.50) -> NEMSU (ID 25) MUST BE ELIGIBLE
     -------------------------------------------------------------------------- */
  console.log("\n--- Test 2: Filipino Student Applying for NEMSU (ID 25) ---");
  const phProfileId = await StudentProfileService.createProfile({
    personal: { nationality: "Philippines", stateOfOrigin: "Manila", age: 20, gender: "female" },
    financial: { householdMonthlyIncome: 3000, householdSize: 4, numberOfDependents: 2 },
    eligibility: { isBumiputera: false, isOrphan: false, isDisabledPerson: false }
  });
  await StudentProfileService.addEducation(phProfileId, {
    level: "DEGREE",
    status: "enrolled",
    programme: "Bachelor of Science",
    fieldCategory: "general_all_fields",
    studyYear: 1,
    studySemester: 1,
    result: { type: "CGPA", cgpa: 3.5, maxScale: 4.0 }
  });
  const phRes = await EligibilityMatchingService.evaluateProfile(phProfileId);
  const phNemsu = phRes.reports.eligible.some(r => r.scholarshipId === "25");
  assertEquals(phNemsu, true, "Test 2: Filipino student is ELIGIBLE for NEMSU (ID 25)");

  /* --------------------------------------------------------------------------
     TEST 4: Indonesian Student (Degree, CGPA 3.50) -> MILA ASEAN (ID 28) MUST BE ELIGIBLE
     -------------------------------------------------------------------------- */
  console.log("\n--- Test 4: Indonesian Student Applying for MILA ASEAN (ID 28) ---");
  const idProfileId = await StudentProfileService.createProfile({
    personal: { nationality: "Indonesia", stateOfOrigin: "Jakarta", age: 20, gender: "male" },
    financial: { householdMonthlyIncome: 3000, householdSize: 4, numberOfDependents: 2 },
    eligibility: { isBumiputera: false, isOrphan: false, isDisabledPerson: false }
  });
  await StudentProfileService.addEducation(idProfileId, {
    level: "DEGREE",
    status: "enrolled",
    programme: "Bachelor of Arts",
    fieldCategory: "general_all_fields",
    studyYear: 1,
    studySemester: 1,
    result: { type: "CGPA", cgpa: 3.5, maxScale: 4.0 }
  });
  const idRes = await EligibilityMatchingService.evaluateProfile(idProfileId);
  const idMila = idRes.reports.eligible.some(r => r.scholarshipId === "28");
  assertEquals(idMila, true, "Test 4: Indonesian student is ELIGIBLE for MILA ASEAN (ID 28)");

  /* --------------------------------------------------------------------------
     TEST 5 & 8: Malaysian Master Student at MMU (CGPA 3.75)
     -------------------------------------------------------------------------- */
  console.log("\n--- Tests 5 & 8: Malaysian Master Student at MMU ---");
  const myMasterId = await StudentProfileService.createProfile({
    personal: { nationality: "Malaysian", stateOfOrigin: "Selangor", age: 24, gender: "female" },
    financial: { householdMonthlyIncome: 3500, householdSize: 3, numberOfDependents: 1 },
    eligibility: { isBumiputera: true, isOrphan: false, isDisabledPerson: false }
  });
  await StudentProfileService.addEducation(myMasterId, {
    level: "MASTER",
    status: "enrolled",
    institutionId: mmu.id,
    institution: mmu.name,
    programme: "Master of Science in Information Technology",
    fieldCategory: "computing_technology",
    studyYear: 1,
    studySemester: 2,
    result: { type: "CGPA", cgpa: 3.75, maxScale: 4.0 }
  });
  const myMasterRes = await EligibilityMatchingService.evaluateProfile(myMasterId);

  // Test 5: Malaysian Master MMU student vs MMU Research (ID 59) -> ELIGIBLE
  const myMmu59 = myMasterRes.reports.eligible.some(r => r.scholarshipId === "59");
  assertEquals(myMmu59, true, "Test 5: Malaysian Master MMU student is ELIGIBLE for MMU Research (ID 59)");

  // Test 8: Malaysian Master student vs Gates Cambridge (ID 20) -> ELIGIBLE
  const myGates20 = myMasterRes.reports.eligible.some(r => r.scholarshipId === "20");
  assertEquals(myGates20, true, "Test 8: Malaysian Master student is ELIGIBLE for Gates Cambridge (ID 20)");

  /* --------------------------------------------------------------------------
     TEST 6: International Master Student at MMU (CGPA 3.75) -> MMU Research ELIGIBLE
     -------------------------------------------------------------------------- */
  console.log("\n--- Test 6: International Master Student at MMU ---");
  const intMasterId = await StudentProfileService.createProfile({
    personal: { nationality: "Japanese", stateOfOrigin: "Tokyo", age: 25, gender: "male" },
    financial: { householdMonthlyIncome: 5000, householdSize: 2, numberOfDependents: 0 },
    eligibility: { isBumiputera: false, isOrphan: false, isDisabledPerson: false }
  });
  await StudentProfileService.addEducation(intMasterId, {
    level: "MASTER",
    status: "enrolled",
    institutionId: mmu.id,
    institution: mmu.name,
    programme: "Master of Computer Science",
    fieldCategory: "computing_technology",
    studyYear: 1,
    studySemester: 1,
    result: { type: "CGPA", cgpa: 3.75, maxScale: 4.0 }
  });
  const intMasterRes = await EligibilityMatchingService.evaluateProfile(intMasterId);
  const intMmu59 = intMasterRes.reports.eligible.some(r => r.scholarshipId === "59");
  assertEquals(intMmu59, true, "Test 6: International Master MMU student is ELIGIBLE for MMU Research (ID 59)");

  /* --------------------------------------------------------------------------
     TEST 9: Non-Malaysian Student Applying for Creador Scholarship (ID 23) -> MUST BE NOT_ELIGIBLE
     -------------------------------------------------------------------------- */
  console.log("\n--- Test 9: Non-Malaysian Student Applying for Creador Scholarship (ID 23) ---");
  const foreignCreador = intMasterRes.reports.eligible.some(r => r.scholarshipId === "23");
  assertEquals(foreignCreador, false, "Test 9: Non-Malaysian student is NOT_ELIGIBLE for Creador Scholarship (ID 23)");

  // TEST 10: Seasonal Closed Scholarships (PETRONAS ID 1 & Maybank ID 2) Exclusion
  console.log("\n--- Test 10: Seasonal Closed Scholarships (PETRONAS ID 1 & Maybank ID 2) Exclusion ---");
  const hasExpiredPetronas = myRes.reports.eligible.some(r => r.scholarshipId === "1");
  const hasExpiredMaybank = myRes.reports.eligible.some(r => r.scholarshipId === "2");
  assertEquals(hasExpiredPetronas, false, "Test 10a: Expired PETRONAS PESP (ID 1) is NOT in active matches");
  assertEquals(hasExpiredMaybank, false, "Test 10b: Expired Maybank Group Scholarship (ID 2) is NOT in active matches");

  console.log("\n🎉 ALL 10 NATIONALITY ARCHITECTURE REGRESSION TESTS PASSED 100%!\n");
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runNationalityRegressionSuite()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
