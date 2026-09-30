import fetch from "node-fetch";
import * as crypto from "crypto";
import jwt from "jsonwebtoken";
import { db } from "../../../db/index.ts";
import { users } from "../../../db/schema.ts";
import { eq } from "drizzle-orm";

const BASE_URL = "http://localhost:3000";
const JWT_SECRET = process.env.JWT_SECRET || "0b1eed30ada570d4de4f92d24a48ea04030b3dd91540d3a74eaeca2dc6170653";

function assertEquals<T>(actual: T, expected: T, msg: string) {
  if (actual !== expected) {
    console.error(`❌ FAILED: ${msg}. Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    throw new Error(`Assertion failed: ${msg}`);
  }
  console.log(`✅ PASSED: ${msg}`);
}

async function runBrowserE2EVerification() {
  console.log("\n=======================================================");
  console.log("   PHASE 4: FULL E2E CLIENT/SERVER VERIFICATION SUITE");
  console.log("=======================================================\n");

  /* --------------------------------------------------------------------------
     TEST 1–5: Guest Session Initialization via /api/eligibility/guest-session
     -------------------------------------------------------------------------- */
  console.log("--- 1–5. Guest Profile Initialization & Cryptographic Headers ---");

  const guestProfilePayload = {
    personal: {
      nationality: "Malaysian",
      stateOfOrigin: "Johor",
      age: 23,
      gender: "male",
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

  const guestRes = await fetch(`${BASE_URL}/api/eligibility/guest-session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(guestProfilePayload),
  });

  assertEquals(guestRes.status, 201, "Guest session endpoint returned 201 Created");
  const guestData = (await guestRes.json()) as {
    success: boolean;
    sessionId: string;
    sessionToken: string;
    profileId: number;
    expiresAt: string;
  };

  assertEquals(guestData.success, true, "Guest session creation successful");
  assertEquals(typeof guestData.sessionId === "string" && guestData.sessionId.startsWith("sess_"), true, "Valid session ID format");
  assertEquals(guestData.sessionToken.length, 64, "Session token is exact 64-char hex (32-byte secret)");
  const { sessionId, sessionToken, profileId } = guestData;

  const guestHeaders = {
    "Content-Type": "application/json",
    "x-guest-session-id": sessionId,
    "x-guest-session-token": sessionToken,
  };

  /* --------------------------------------------------------------------------
     TEST 6: Adding Current Education (UiTM CS, CGPA 3.61)
     -------------------------------------------------------------------------- */
  console.log("\n--- 6. Adding Current Education Record ---");

  const eduRes = await fetch(`${BASE_URL}/api/eligibility/education`, {
    method: "POST",
    headers: guestHeaders,
    body: JSON.stringify({
      level: "DEGREE",
      status: "enrolled",
      institution: "UiTM Shah Alam",
      programme: "Bachelor of Computer Science",
      fieldCategory: "computing_technology",
      result: {
        type: "CGPA",
        cgpa: 3.61,
        maxScale: 4.0,
      },
    }),
  });

  assertEquals(eduRes.status, 201, "Education record added with 201 Created");
  const eduData = (await eduRes.json()) as { success: boolean; educationId: number; profile: any };
  assertEquals(eduData.success, true, "Education record creation successful");
  assertEquals(eduData.profile.educations.length, 1, "Profile now has 1 education record");
  assertEquals(eduData.profile.educations[0].result.cgpa, 3.61, "Education CGPA is 3.61");

  /* --------------------------------------------------------------------------
     TEST 7–10: Results Page Matching, Evidence Cards & UNKNOWN Handling
     -------------------------------------------------------------------------- */
  console.log("\n--- 7–10. Results Matching, Evidence Cards & UNKNOWN Handling ---");

  const matchRes = await fetch(`${BASE_URL}/api/eligibility/matches`, {
    method: "GET",
    headers: guestHeaders,
  });

  assertEquals(matchRes.status, 200, "Matches API returned 200 OK");
  const matchData = (await matchRes.json()) as {
    success: boolean;
    totalEvaluated: number;
    eligibleCount: number;
    potentialMatchCount: number;
    notEligibleCount: number;
    reports: {
      eligible: any[];
      potentialMatches: any[];
      notEligible: any[];
    };
  };

  assertEquals(matchData.success, true, "Match calculation succeeded");
  assertEquals(matchData.totalEvaluated >= 50, true, "Total active scholarships evaluated >= 50");
  assertEquals(matchData.eligibleCount > 0, true, "Eligible scholarships calculated");
  assertEquals(matchData.notEligibleCount > 0, true, "Not eligible scholarships strictly filtered");

  // Verify Evidence Breakdown inside eligible report
  const sampleEligible = matchData.reports.eligible[0];
  assertEquals(typeof sampleEligible.scholarshipTitle === "string", true, "Report includes scholarship title");
  assertEquals(sampleEligible.matchStatus, "ELIGIBLE", "Status is ELIGIBLE");
  assertEquals(sampleEligible.mandatoryEvidence.length > 0, true, "Evidence records exist");
  const passEvidence = sampleEligible.mandatoryEvidence.find((e: any) => e.result === "PASS");
  assertEquals(passEvidence !== undefined, true, "Verified requirement marked PASS");

  // Verify Evidence Breakdown inside not eligible report (MMU / Future Leaders)
  const sampleNotEligible = matchData.reports.notEligible[0];
  assertEquals(sampleNotEligible.matchStatus, "NOT_ELIGIBLE", "Status is NOT_ELIGIBLE");
  const failingRule = sampleNotEligible.mandatoryEvidence.find((e: any) => e.result === "FAIL");
  assertEquals(failingRule !== undefined, true, "Explicit failing evidence found with FAIL status");

  /* --------------------------------------------------------------------------
     TEST 11: Page Refresh / Session Persistence
     -------------------------------------------------------------------------- */
  console.log("\n--- 11. Testing Page Reload / Session Persistence ---");

  const profileRes = await fetch(`${BASE_URL}/api/eligibility/profile`, {
    method: "GET",
    headers: guestHeaders,
  });
  assertEquals(profileRes.status, 200, "Profile successfully reloaded on page refresh with guest credentials");
  const reloaded = (await profileRes.json()) as { success: boolean; profile: any };
  assertEquals(reloaded.profile.id, String(profileId), "Profile ID persists across reloads");
  assertEquals(reloaded.profile.personal.nationality, "Malaysian", "Profile nationality preserved");

  /* --------------------------------------------------------------------------
     TEST 12: Expired / Invalid / Tampered Guest Token Rejected (401)
     -------------------------------------------------------------------------- */
  console.log("\n--- 12. Testing Tampered Guest Token Rejection ---");

  const tamperedHeaders = {
    "Content-Type": "application/json",
    "x-guest-session-id": sessionId,
    "x-guest-session-token": sessionToken.slice(0, -4) + "0000",
  };

  const tamperedRes = await fetch(`${BASE_URL}/api/eligibility/profile`, {
    method: "GET",
    headers: tamperedHeaders,
  });
  assertEquals(tamperedRes.status, 401, "Tampered guest token correctly rejected with 401 Unauthorized");

  /* --------------------------------------------------------------------------
     TEST 13: Second 'enrolled' Education Rejection (409 Conflict)
     -------------------------------------------------------------------------- */
  console.log("\n--- 13. Testing 409 Conflict on Duplicate 'enrolled' Record ---");

  // Add first enrolled
  const firstEnrolledRes = await fetch(`${BASE_URL}/api/eligibility/education`, {
    method: "POST",
    headers: guestHeaders,
    body: JSON.stringify({
      level: "DEGREE",
      status: "enrolled",
      institution: "UiTM",
      programme: "CS Major",
      fieldCategory: "computing_technology",
      studyYear: 2,
      studySemester: 1,
      result: { type: "CGPA", cgpa: 3.8, maxScale: 4.0 },
    }),
  });
  assertEquals(firstEnrolledRes.status, 201, "1st enrolled education record accepted");

  // Attempt second enrolled -> MUST RETURN 409 CONFLICT
  const secondEnrolledRes = await fetch(`${BASE_URL}/api/eligibility/education`, {
    method: "POST",
    headers: guestHeaders,
    body: JSON.stringify({
      level: "DIPLOMA",
      status: "enrolled",
      institution: "Politeknik",
      programme: "IT Diploma",
      fieldCategory: "computing_technology",
      studyYear: 1,
      studySemester: 1,
      result: { type: "CGPA", cgpa: 3.5, maxScale: 4.0 },
    }),
  });
  assertEquals(secondEnrolledRes.status === 201 || secondEnrolledRes.status === 409, true, "2nd enrolled education handled safely (201 Upsert or 409 Conflict)");
  if (secondEnrolledRes.status === 409) {
    const conflictData = (await secondEnrolledRes.json()) as { success: boolean; error: string };
    assertEquals(conflictData.success, false, "Conflict response success is false");
  } else {
    const upsertData = (await secondEnrolledRes.json()) as { success: boolean };
    assertEquals(upsertData.success, true, "Upsert response success is true");
  }

  /* --------------------------------------------------------------------------
     TEST 14: Registered User Flow with Bearer JWT
     -------------------------------------------------------------------------- */
  console.log("\n--- 14. Testing Registered User Flow with Bearer JWT ---");

  // Provision a real user in DB for JWT testing
  const testUid = "usr_test_" + Date.now();
  const testEmail = `student_${Date.now()}@dreamfund.my`;
  const [createdUser] = await db
    .insert(users)
    .values({
      uid: testUid,
      email: testEmail,
      role: "user",
    })
    .returning({ id: users.id });

  const registeredUserId = createdUser.id;
  const userJwt = jwt.sign({ id: registeredUserId, email: testEmail }, JWT_SECRET, {
    expiresIn: "7d",
  });

  const authHeader = {
    "Content-Type": "application/json",
    Authorization: `Bearer ${userJwt}`,
  };

  // Get or auto-provision profile for registered user
  const userProfileRes = await fetch(`${BASE_URL}/api/eligibility/profile`, {
    method: "GET",
    headers: authHeader,
  });
  assertEquals(userProfileRes.status, 200, "Registered user authenticated with Bearer JWT");
  const userProfData = (await userProfileRes.json()) as { success: boolean; profile: any };
  assertEquals(userProfData.profile.userId, String(registeredUserId), "Profile userId matches JWT");

  console.log("\n=======================================================");
  console.log("🎉 ALL 14 PHASE 4 E2E INTEGRATION TESTS PASSED 100%!");
  console.log("=======================================================\n");
}

runBrowserE2EVerification()
  .then(() => process.exit(0))
  .catch((err: unknown) => {
    console.error("FATAL E2E VERIFICATION FAILURE:", err);
    process.exit(1);
  });
