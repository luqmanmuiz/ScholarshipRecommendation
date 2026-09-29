import { StudentProfileService } from "../../../services/studentProfileService.ts";
import { GuestSessionService } from "../../../services/guestSessionService.ts";
import { EligibilityMatchingService } from "../../../services/eligibilityMatchingService.ts";
import { db } from "../../../db/index.ts";
import { studentProfiles, guestSessions, educationRecords } from "../../../db/schema.ts";
import { eq } from "drizzle-orm";

function assertEquals<T>(actual: T, expected: T, msg: string) {
  if (actual !== expected) {
    console.error(`❌ FAILED: ${msg}. Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    throw new Error(`Assertion failed: ${msg}`);
  }
  console.log(`✅ PASSED: ${msg}`);
}

async function runE2EStressTest() {
  console.log("\n=======================================================");
  console.log("   LIVE CLOUD SQL E2E REPRODUCTION & CONCURRENCY SUITE");
  console.log("=======================================================\n");

  // 1. Reproduce User Scenario (Johor, RM1500, UiTM CS CGPA 3.61)
  console.log("--- 1. Reproducing User Scenario (Johor, RM1500, UiTM CS CGPA 3.61) ---");

  const userPayload = {
    personal: {
      nationality: "Malaysian",
      stateOfOrigin: "Johor",
      age: 23,
      gender: "male" as const,
    },
    financial: {
      householdMonthlyIncome: 1500,
      householdSize: 5,
      numberOfDependents: 1,
    },
    eligibility: {
      isBumiputera: true,
      isOrphan: false,
      isDisabledPerson: false,
      isFirstGenerationStudent: false,
      isRuralAreaResident: false,
    },
  };

  const profileId = await StudentProfileService.createProfile(userPayload);
  const guestSession = await GuestSessionService.createSession(profileId);

  // Authenticate session back from DB to verify cryptographic token resolution
  const resolvedSession = await GuestSessionService.authenticateSession(
    guestSession.sessionId,
    guestSession.sessionToken
  );
  assertEquals(resolvedSession?.profileId, profileId, "Guest session token resolves to created profile");

  // Add Education: Bachelor of Computer Science (Completed, CGPA 3.61)
  const eduId = await StudentProfileService.addEducation(profileId, {
    level: "DEGREE",
    status: "completed",
    institution: "UiTM",
    programme: "Bachelor of Computer Science",
    fieldCategory: "computing_technology",
    result: {
      type: "CGPA",
      cgpa: 3.61,
      maxScale: 4.0,
    },
  });
  console.log(`✅ PASSED: Added education record with ID: ${eduId}`);

  // Run Eligibility Matching
  const matchResults = await EligibilityMatchingService.evaluateProfile(profileId);
  console.log(`✅ Evaluated against ${matchResults.totalEvaluated} active published scholarships:`);
  console.log(`   - Eligible: ${matchResults.eligibleCount}`);
  console.log(`   - Potential Matches: ${matchResults.potentialMatchCount}`);
  console.log(`   - Not Eligible: ${matchResults.notEligibleCount}`);

  // Exact regression assertions
  assertEquals(matchResults.totalEvaluated, 51, "Exact 51 active published scholarships evaluated (2 expired excluded)");
  assertEquals(matchResults.eligibleCount, 49, "Exact 49 scholarships meet Malaysian citizenship & CGPA <= 3.61 benchmarks");
  assertEquals(matchResults.potentialMatchCount, 0, "Exact 0 potential matches (no missing info)");
  assertEquals(matchResults.notEligibleCount, 2, "Exact 2 scholarships not eligible due to higher CGPA benchmark (MMU 3.67, Future Leaders 3.75)");

  // 2. High Concurrency & Multi-Tenant Data Isolation Test
  console.log("\n--- 2. High Concurrency Isolation & Cross-Session Leakage Test (20 Workers) ---");

  interface WorkerResult {
    workerIndex: number;
    profileId: number;
    sessionId: string;
    sessionToken: string;
    submittedCgpa: number;
    educationId: number;
    evaluatedCount: number;
    eligibleCount: number;
  }

  const workerPromises = Array.from({ length: 20 }, async (_, i): Promise<WorkerResult> => {
    const workerCgpa = Number((3.0 + i * 0.05).toFixed(2));

    const pId = await StudentProfileService.createProfile({
      personal: {
        nationality: "Malaysian",
        stateOfOrigin: i % 2 === 0 ? "Selangor" : "Penang",
        age: 20 + (i % 5),
        gender: i % 2 === 0 ? "female" : "male",
      },
      financial: {
        householdMonthlyIncome: 2000 + i * 150,
        householdSize: 4,
        numberOfDependents: 2,
      },
      eligibility: {
        isBumiputera: i % 2 === 0,
      },
    });

    const session = await GuestSessionService.createSession(pId);

    const eId = await StudentProfileService.addEducation(pId, {
      level: "DEGREE",
      status: "enrolled",
      institution: `University Worker ${i}`,
      programme: `Engineering Major ${i}`,
      fieldCategory: "engineering_built_environment",
      studyYear: 2,
      studySemester: 1,
      result: {
        type: "CGPA",
        cgpa: workerCgpa,
        maxScale: 4.0,
      },
    });

    const report = await EligibilityMatchingService.evaluateProfile(pId);

    return {
      workerIndex: i,
      profileId: pId,
      sessionId: session.sessionId,
      sessionToken: session.sessionToken,
      submittedCgpa: workerCgpa,
      educationId: eId,
      evaluatedCount: report.totalEvaluated,
      eligibleCount: report.eligibleCount,
    };
  });

  const workerResults = await Promise.all(workerPromises);

  // Assertions for Concurrency & Strict Data Isolation:
  const profileIdSet = new Set(workerResults.map((r) => r.profileId));
  assertEquals(profileIdSet.size, 20, "Exact 20 distinct profile IDs created");

  const sessionIdSet = new Set(workerResults.map((r) => r.sessionId));
  assertEquals(sessionIdSet.size, 20, "Exact 20 distinct session IDs created");

  // Verify DB state for each worker: no data cross-contamination
  for (const worker of workerResults) {
    // 1. Session resolution must match worker's own profile ID
    const authRes = await GuestSessionService.authenticateSession(
      worker.sessionId,
      worker.sessionToken
    );
    assertEquals(
      authRes?.profileId,
      worker.profileId,
      `Worker ${worker.workerIndex} session resolves strictly to its own profileId ${worker.profileId}`
    );

    // 2. Education record must belong strictly to worker's own profile and CGPA
    const [eduRow] = await db
      .select()
      .from(educationRecords)
      .where(eq(educationRecords.id, worker.educationId))
      .limit(1);

    assertEquals(
      eduRow?.profileId,
      worker.profileId,
      `Worker ${worker.workerIndex} education record profileId matches in DB`
    );
    const details = eduRow?.resultDetails as { type: string; cgpa: number };
    assertEquals(
      details.cgpa,
      worker.submittedCgpa,
      `Worker ${worker.workerIndex} CGPA persisted without overwrite: ${worker.submittedCgpa}`
    );
  }

  console.log("\n=======================================================");
  console.log("🎉 ALL E2E EXACT REGRESSION & CONCURRENCY ISOLATION TESTS PASSED 100%!");
  console.log("=======================================================\n");
}

runE2EStressTest()
  .then(() => process.exit(0))
  .catch((err: unknown) => {
    console.error("FATAL STRESS TEST FAILURE:", err);
    process.exit(1);
  });
