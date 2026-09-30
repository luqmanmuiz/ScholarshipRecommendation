import { db } from "../../../db/index.ts";
import { StudentProfileService } from "../../../services/studentProfileService.ts";
import { EligibilityMatchingService } from "../../../services/eligibilityMatchingService.ts";
import { scholarships, scholarshipVersions, institutions } from "../../../db/schema.ts";
import { eq, inArray } from "drizzle-orm";

export interface TestResultRow {
  id: string;
  testName: string;
  targetScholarship: string;
  scholarshipId: string;
  actualStatus: "ELIGIBLE" | "POTENTIAL_MATCH" | "NOT_ELIGIBLE" | "NOT_FOUND";
  expectedCurrentBugStatus: string;
  targetProductionStatus: string;
  failingRules?: string[];
  notes: string;
}

export async function runStressTestMatrix12(): Promise<TestResultRow[]> {
  console.log("\n================================================================================");
  console.log("   LIVE BASELINE STRESS TEST RUNNER: 12 TEST CASES MATRIX");
  console.log("================================================================================\n");

  const results: TestResultRow[] = [];

  // Helper to extract match status of a specific scholarship from the report
  function getScholarshipStatus(
    report: Awaited<ReturnType<typeof EligibilityMatchingService.evaluateProfile>>,
    schId: string
  ): { status: "ELIGIBLE" | "POTENTIAL_MATCH" | "NOT_ELIGIBLE" | "NOT_FOUND"; failingRules: string[] } {
    const el = report.reports.eligible.find((r) => String(r.scholarshipId) === schId);
    if (el) return { status: "ELIGIBLE", failingRules: [] };

    const pm = report.reports.potentialMatches.find((r) => String(r.scholarshipId) === schId);
    if (pm) {
      const missing = pm.missingInformationPrompts.map((p) => p.label);
      return { status: "POTENTIAL_MATCH", failingRules: missing };
    }

    const ne = report.reports.notEligible.find((r) => String(r.scholarshipId) === schId);
    if (ne) {
      const fails = ne.mandatoryEvidence.filter((e) => e.result === "FAIL").map((e) => e.title);
      return { status: "NOT_ELIGIBLE", failingRules: fails };
    }

    return { status: "NOT_FOUND", failingRules: [] };
  }

  // Helper to find scholarship title by ID
  const allSchs = await db.select({ id: scholarships.id, title: scholarships.title }).from(scholarships);
  const titleMap = new Map(allSchs.map((s) => [String(s.id), s.title]));

  /* --------------------------------------------------------------------------
     A1: Male Student vs Siswi Safi (ID 19)
     -------------------------------------------------------------------------- */
  console.log("Running A1: Male Student vs Siswi Safi (ID 19)...");
  const pA1 = await StudentProfileService.createProfile({
    personal: { nationality: "Malaysian", gender: "male", age: 20 },
    financial: { householdMonthlyIncome: 3000, householdSize: 4 },
  });
  await StudentProfileService.addEducation(pA1, {
    level: "DEGREE",
    status: "enrolled",
    programme: "Bachelor of Business Administration",
    fieldCategory: "business_finance_accounting",
    studyYear: 1,
    result: { type: "CGPA", cgpa: 3.5, maxScale: 4.0 },
  });
  const resA1 = await EligibilityMatchingService.evaluateProfile(pA1);
  const statusA1 = getScholarshipStatus(resA1, "19");
  results.push({
    id: "A1",
    testName: 'gender: "male"',
    targetScholarship: titleMap.get("19") || "Siswi Safi (ID 19)",
    scholarshipId: "19",
    actualStatus: statusA1.status,
    expectedCurrentBugStatus: "ELIGIBLE",
    targetProductionStatus: "NOT_ELIGIBLE",
    failingRules: statusA1.failingRules,
    notes: statusA1.status === "ELIGIBLE" ? "CONFIRMED BUG: Male student marked ELIGIBLE for female-only scholarship." : "Handled",
  });

  /* --------------------------------------------------------------------------
     A2: Non-OKU Student vs YSD Special Needs (ID 46)
     -------------------------------------------------------------------------- */
  console.log("Running A2: Non-OKU Student vs YSD Special Needs (ID 46)...");
  const pA2 = await StudentProfileService.createProfile({
    personal: { nationality: "Malaysian", age: 21 },
    financial: { householdMonthlyIncome: 3000, householdSize: 4 },
    eligibility: { isDisabledPerson: false },
  });
  await StudentProfileService.addEducation(pA2, {
    level: "DEGREE",
    status: "enrolled",
    programme: "Bachelor of Computer Science",
    fieldCategory: "computing_technology",
    studyYear: 2,
    result: { type: "CGPA", cgpa: 3.5, maxScale: 4.0 },
  });
  const resA2 = await EligibilityMatchingService.evaluateProfile(pA2);
  const statusA2 = getScholarshipStatus(resA2, "46");
  results.push({
    id: "A2",
    testName: "isDisabledPerson: false",
    targetScholarship: titleMap.get("46") || "YSD Special Needs (ID 46)",
    scholarshipId: "46",
    actualStatus: statusA2.status,
    expectedCurrentBugStatus: "ELIGIBLE",
    targetProductionStatus: "NOT_ELIGIBLE",
    failingRules: statusA2.failingRules,
    notes: statusA2.status === "ELIGIBLE" ? "CONFIRMED BUG: Non-OKU student marked ELIGIBLE for special needs scholarship." : "Handled",
  });

  /* --------------------------------------------------------------------------
     A3: T20 Household RM25,000/month vs YSD Excellence (ID 3, cap RM11,000)
     -------------------------------------------------------------------------- */
  console.log("Running A3: T20 Household (RM 25,000/mo) vs YSD Excellence (ID 3)...");
  const pA3 = await StudentProfileService.createProfile({
    personal: { nationality: "Malaysian", age: 21 },
    financial: { householdMonthlyIncome: 25000, householdSize: 4 },
  });
  await StudentProfileService.addEducation(pA3, {
    level: "DEGREE",
    status: "enrolled",
    programme: "Bachelor of Accounting",
    fieldCategory: "business_finance_accounting",
    studyYear: 2,
    result: { type: "CGPA", cgpa: 3.8, maxScale: 4.0 },
  });
  const resA3 = await EligibilityMatchingService.evaluateProfile(pA3);
  const statusA3 = getScholarshipStatus(resA3, "3");
  results.push({
    id: "A3",
    testName: "householdMonthlyIncome: 25000",
    targetScholarship: titleMap.get("3") || "YSD Excellence (ID 3, Cap RM11k)",
    scholarshipId: "3",
    actualStatus: statusA3.status,
    expectedCurrentBugStatus: "ELIGIBLE",
    targetProductionStatus: "NOT_ELIGIBLE",
    failingRules: statusA3.failingRules,
    notes: statusA3.status === "ELIGIBLE" ? "CONFIRMED BUG: T20 student (RM25k) passes YSD (Cap RM11k) because income rule is not seeded." : "Handled",
  });

  /* --------------------------------------------------------------------------
     B1: Degree status="completed", waiting for Master (No enrolled)
     Target: Degree-level scholarship with active level requirement (YSD ID 3)
     -------------------------------------------------------------------------- */
  console.log("Running B1: Degree completed with no active enrolled vs YSD (ID 3)...");
  const pB1 = await StudentProfileService.createProfile({
    personal: { nationality: "Malaysian", age: 23 },
    financial: { householdMonthlyIncome: 3000, householdSize: 4 },
  });
  await StudentProfileService.addEducation(pB1, {
    level: "DEGREE",
    status: "completed",
    programme: "Bachelor of Computer Science",
    fieldCategory: "computing_technology",
    result: { type: "CGPA", cgpa: 3.8, maxScale: 4.0 },
  });
  const resB1 = await EligibilityMatchingService.evaluateProfile(pB1);
  const statusB1 = getScholarshipStatus(resB1, "3");
  results.push({
    id: "B1",
    testName: 'Degree status="completed", no enrolled',
    targetScholarship: titleMap.get("3") || "YSD Excellence (ID 3)",
    scholarshipId: "3",
    actualStatus: statusB1.status,
    expectedCurrentBugStatus: "NOT_ELIGIBLE",
    targetProductionStatus: "NOT_ELIGIBLE",
    failingRules: statusB1.failingRules,
    notes: statusB1.status === "NOT_ELIGIBLE" ? "FIX CONFIRMED: Student without active enrollment correctly rejected for CURRENT requirement." : "Bypass active",
  });

  /* --------------------------------------------------------------------------
     B2: status="offer_received" vs YSD Excellence (ID 3)
     -------------------------------------------------------------------------- */
  console.log('Running B2: status="offer_received" vs YSD Excellence (ID 3)...');
  const pB2 = await StudentProfileService.createProfile({
    personal: { nationality: "Malaysian", age: 19 },
    financial: { householdMonthlyIncome: 3000, householdSize: 4 },
  });
  await StudentProfileService.addEducation(pB2, {
    level: "DEGREE",
    status: "offer_received",
    programme: "Bachelor of Computer Science",
    fieldCategory: "computing_technology",
    result: { type: "CGPA", cgpa: 3.85, maxScale: 4.0 },
  });
  const resB2 = await EligibilityMatchingService.evaluateProfile(pB2);
  const statusB2 = getScholarshipStatus(resB2, "3");
  results.push({
    id: "B2",
    testName: 'status="offer_received"',
    targetScholarship: titleMap.get("3") || "YSD Excellence (ID 3)",
    scholarshipId: "3",
    actualStatus: statusB2.status,
    expectedCurrentBugStatus: "ELIGIBLE",
    targetProductionStatus: "ELIGIBLE",
    failingRules: statusB2.failingRules,
    notes: statusB2.status === "ELIGIBLE" ? "FIX CONFIRMED: offer_received recognized under CURRENT quantifier." : "Failed CURRENT",
  });

  /* --------------------------------------------------------------------------
     C1a: result.type="PERCENTAGE", percentage=45 vs minGpa 3.30 scholarship (YSD ID 3)
     -------------------------------------------------------------------------- */
  console.log("Running C1a: result.type='PERCENTAGE', value=45 vs minGpa 3.30 (YSD ID 3)...");
  const pC1a = await StudentProfileService.createProfile({
    personal: { nationality: "Malaysian", age: 20 },
    financial: { householdMonthlyIncome: 3000, householdSize: 4 },
  });
  await StudentProfileService.addEducation(pC1a, {
    level: "DEGREE",
    status: "enrolled",
    programme: "Bachelor of Computer Science",
    fieldCategory: "computing_technology",
    studyYear: 2,
    result: { type: "PERCENTAGE", percentage: 45 },
  });
  const resC1a = await EligibilityMatchingService.evaluateProfile(pC1a);
  const statusC1a = getScholarshipStatus(resC1a, "3");
  results.push({
    id: "C1a",
    testName: 'result.type="PERCENTAGE", value=45',
    targetScholarship: titleMap.get("3") || "YSD Excellence (ID 3, minGpa 3.30)",
    scholarshipId: "3",
    actualStatus: statusC1a.status,
    expectedCurrentBugStatus: "NOT_ELIGIBLE",
    targetProductionStatus: "NOT_ELIGIBLE",
    failingRules: statusC1a.failingRules,
    notes: statusC1a.status === "NOT_ELIGIBLE" ? "FIX CONFIRMED: 45% converts to 1.80/4.0 and correctly FAILS minGpa 3.30." : "Silent bypass",
  });

  /* --------------------------------------------------------------------------
     C1b: result.type="CGPA", cgpa=3.0, maxScale=10.0 vs minGpa 2.50 (YSD Special Needs ID 46)
     -------------------------------------------------------------------------- */
  console.log("Running C1b: result.type='CGPA', cgpa=3.0/10.0 vs minGpa 2.50 (ID 46)...");
  const pC1b = await StudentProfileService.createProfile({
    personal: { nationality: "Malaysian", age: 21 },
    financial: { householdMonthlyIncome: 3000, householdSize: 4 },
  });
  await StudentProfileService.addEducation(pC1b, {
    level: "DEGREE",
    status: "enrolled",
    programme: "Bachelor of Arts",
    fieldCategory: "law_social_sciences",
    studyYear: 2,
    result: { type: "CGPA", cgpa: 3.0, maxScale: 10.0 },
  });
  const resC1b = await EligibilityMatchingService.evaluateProfile(pC1b);
  const statusC1b = getScholarshipStatus(resC1b, "46");
  results.push({
    id: "C1b",
    testName: "cgpa: 3.0, maxScale: 10.0",
    targetScholarship: titleMap.get("46") || "YSD Bursary (ID 46, minGpa 2.5)",
    scholarshipId: "46",
    actualStatus: statusC1b.status,
    expectedCurrentBugStatus: "NOT_ELIGIBLE",
    targetProductionStatus: "NOT_ELIGIBLE",
    failingRules: statusC1b.failingRules,
    notes: statusC1b.status === "NOT_ELIGIBLE" ? "FIX CONFIRMED: 3.0/10.0 normalizes to 1.20/4.0 and correctly FAILS minGpa 2.50." : "False positive active",
  });

  /* --------------------------------------------------------------------------
     C1c: Regression test: Normal Malaysian CGPA 3.85 / 4.0 vs minGpa 3.50
     Target: Agrobank SAP 2026 (ID 45, minGpa 3.50)
     -------------------------------------------------------------------------- */
  console.log("Running C1c: Regression test: CGPA 3.85 / 4.0 vs Agrobank SAP (ID 45)...");
  const pC1c = await StudentProfileService.createProfile({
    personal: { nationality: "Malaysian", age: 20 },
    financial: { householdMonthlyIncome: 3000, householdSize: 4 },
  });
  await StudentProfileService.addEducation(pC1c, {
    level: "DEGREE",
    status: "enrolled",
    programme: "Bachelor of Finance",
    fieldCategory: "business_finance_accounting",
    studyYear: 2,
    result: { type: "CGPA", cgpa: 3.85, maxScale: 4.0 },
  });
  const resC1c = await EligibilityMatchingService.evaluateProfile(pC1c);
  const statusC1c = getScholarshipStatus(resC1c, "45");
  results.push({
    id: "C1c",
    testName: "cgpa: 3.85, maxScale: 4.0",
    targetScholarship: titleMap.get("45") || "Agrobank SAP (ID 45)",
    scholarshipId: "45",
    actualStatus: statusC1c.status,
    expectedCurrentBugStatus: "ELIGIBLE",
    targetProductionStatus: "ELIGIBLE",
    failingRules: statusC1c.failingRules,
    notes: statusC1c.status === "ELIGIBLE" ? "PASSED: Normal 4.0 scale student remains ELIGIBLE." : "Failed regression",
  });

  /* --------------------------------------------------------------------------
     D1: programme="BEng Mechanical Engineering" vs Gadang (ID 54, Civil Eng only)
     -------------------------------------------------------------------------- */
  console.log("Running D1: BEng Mechanical Engineering vs Gadang (ID 54)...");
  const pD1 = await StudentProfileService.createProfile({
    personal: { nationality: "Malaysian", age: 21 },
    financial: { householdMonthlyIncome: 3000, householdSize: 4 },
  });
  await StudentProfileService.addEducation(pD1, {
    level: "DEGREE",
    status: "enrolled",
    programme: "BEng Mechanical Engineering",
    fieldCategory: "engineering_built_environment",
    studyYear: 2,
    result: { type: "CGPA", cgpa: 3.6, maxScale: 4.0 },
  });
  const resD1 = await EligibilityMatchingService.evaluateProfile(pD1);
  const statusD1 = getScholarshipStatus(resD1, "54");
  results.push({
    id: "D1",
    testName: 'programme="BEng Mechanical Engineering"',
    targetScholarship: titleMap.get("54") || "Gadang (ID 54)",
    scholarshipId: "54",
    actualStatus: statusD1.status,
    expectedCurrentBugStatus: "ELIGIBLE",
    targetProductionStatus: "NOT_ELIGIBLE",
    failingRules: statusD1.failingRules,
    notes: statusD1.status === "ELIGIBLE" ? "CONFIRMED BUG: Coarse category 'engineering_built_environment' lets Mechanical student pass Civil scholarship." : "Handled",
  });

  /* --------------------------------------------------------------------------
     D2: programme="BSc Architecture" vs Gadang (ID 54, Civil Eng only)
     -------------------------------------------------------------------------- */
  console.log("Running D2: BSc Architecture vs Gadang (ID 54)...");
  const pD2 = await StudentProfileService.createProfile({
    personal: { nationality: "Malaysian", age: 21 },
    financial: { householdMonthlyIncome: 3000, householdSize: 4 },
  });
  await StudentProfileService.addEducation(pD2, {
    level: "DEGREE",
    status: "enrolled",
    programme: "BSc Architecture",
    fieldCategory: "engineering_built_environment",
    studyYear: 2,
    result: { type: "CGPA", cgpa: 3.6, maxScale: 4.0 },
  });
  const resD2 = await EligibilityMatchingService.evaluateProfile(pD2);
  const statusD2 = getScholarshipStatus(resD2, "54");
  results.push({
    id: "D2",
    testName: 'programme="BSc Architecture"',
    targetScholarship: titleMap.get("54") || "Gadang (ID 54)",
    scholarshipId: "54",
    actualStatus: statusD2.status,
    expectedCurrentBugStatus: "ELIGIBLE",
    targetProductionStatus: "NOT_ELIGIBLE",
    failingRules: statusD2.failingRules,
    notes: statusD2.status === "ELIGIBLE" ? "CONFIRMED BUG: Architecture student passes Civil Engineering scholarship due to coarse category bucket." : "Handled",
  });

  /* --------------------------------------------------------------------------
     E1: Unlisted institution raw text vs Monash Diploma Merit Scholarship (ID 43)
     -------------------------------------------------------------------------- */
  console.log("Running E1: Unlisted institution raw text vs Monash Diploma (ID 43)...");
  const pE1 = await StudentProfileService.createProfile({
    personal: { nationality: "Malaysian", age: 19 },
    financial: { householdMonthlyIncome: 3000, householdSize: 4 },
  });
  await StudentProfileService.addEducation(pE1, {
    level: "DIPLOMA",
    status: "enrolled",
    institutionNameRaw: "Kolej Antarabangsa Komuniti XYZ", // Unlisted
    programme: "Diploma in Business Administration",
    fieldCategory: "business_finance_accounting",
    studyYear: 1,
    result: { type: "CGPA", cgpa: 3.7, maxScale: 4.0 },
  });
  const resE1 = await EligibilityMatchingService.evaluateProfile(pE1);
  const statusE1 = getScholarshipStatus(resE1, "43");
  results.push({
    id: "E1",
    testName: "unlisted institution raw text",
    targetScholarship: titleMap.get("43") || "Monash Diploma (ID 43)",
    scholarshipId: "43",
    actualStatus: statusE1.status,
    expectedCurrentBugStatus: "POTENTIAL_MATCH",
    targetProductionStatus: "POTENTIAL_MATCH",
    failingRules: statusE1.failingRules,
    notes: statusE1.status === "POTENTIAL_MATCH" ? "VERIFIED CORRECT: Generates institution_pending_verification prompt." : "Unexpected status",
  });

  /* --------------------------------------------------------------------------
     E2: Unlisted institution raw text vs Open National Scholarship (YSD Excellence ID 3)
     -------------------------------------------------------------------------- */
  console.log("Running E2: Unlisted institution raw text vs Open National (YSD ID 3)...");
  const pE2 = await StudentProfileService.createProfile({
    personal: { nationality: "Malaysian", age: 19 },
    financial: { householdMonthlyIncome: 3000, householdSize: 4 },
  });
  await StudentProfileService.addEducation(pE2, {
    level: "DEGREE",
    status: "enrolled",
    institutionNameRaw: "Kolej Swasta Tidak Tersenarai 123", // Unlisted
    programme: "Bachelor of Chemical Engineering",
    fieldCategory: "engineering_built_environment",
    studyYear: 1,
    result: { type: "CGPA", cgpa: 3.8, maxScale: 4.0 },
  });
  const resE2 = await EligibilityMatchingService.evaluateProfile(pE2);
  const statusE2 = getScholarshipStatus(resE2, "3");
  results.push({
    id: "E2",
    testName: "unlisted institution raw text",
    targetScholarship: titleMap.get("3") || "YSD Excellence (ID 3)",
    scholarshipId: "3",
    actualStatus: statusE2.status,
    expectedCurrentBugStatus: "ELIGIBLE",
    targetProductionStatus: "ELIGIBLE",
    failingRules: statusE2.failingRules,
    notes: statusE2.status === "ELIGIBLE" ? "VERIFIED CORRECT: Open national scholarship does not block unlisted institution." : "Unexpected status",
  });

  return results;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runStressTestMatrix12()
    .then((results) => {
      console.log("\n================================================================================");
      console.log("                        FINAL STRESS TEST MATRIX RESULTS");
      console.log("================================================================================\n");
      console.table(
        results.map((r) => ({
          ID: r.id,
          Profile_Input: r.testName,
          Scholarship: r.targetScholarship.slice(0, 25),
          Actual_Status: r.actualStatus,
          Target_Prod: r.targetProductionStatus,
          Verdict: r.actualStatus === r.targetProductionStatus ? "✅ PASSED TARGET" : "❌ FAILED TARGET",
        }))
      );
      process.exit(0);
    })
    .catch((err) => {
      console.error("Test execution failed:", err);
      process.exit(1);
    });
}
