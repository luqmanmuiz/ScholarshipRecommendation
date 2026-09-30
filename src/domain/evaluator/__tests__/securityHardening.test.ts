import fetch from "node-fetch";
import * as crypto from "crypto";
import { GuestSessionService } from "../../../services/guestSessionService.ts";
import { StudentProfileService } from "../../../services/studentProfileService.ts";
import { db } from "../../../db/index.ts";
import { guestSessions, studentProfiles } from "../../../db/schema.ts";
import { eq } from "drizzle-orm";

const BASE_URL = "http://localhost:3000";

function assertEquals<T>(actual: T, expected: T, msg: string) {
  if (actual !== expected) {
    console.error(`❌ FAILED: ${msg}. Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
    throw new Error(`Assertion failed: ${msg}`);
  }
  console.log(`✅ PASSED: ${msg}`);
}

async function runSecurityHardeningSuite() {
  console.log("\n=======================================================");
  console.log("   PHASE 5: PRODUCTION HARDENING & SECURITY TEST SUITE");
  console.log("=======================================================\n");

  /* --------------------------------------------------------------------------
     TEST 1: Constant-Time Token Authentication & timingSafeEqual
     -------------------------------------------------------------------------- */
  console.log("--- 1. Constant-Time Token Authentication (timingSafeEqual) ---");

  const pId = await StudentProfileService.createProfile({
    financial: { householdMonthlyIncome: 3000, householdSize: 3 },
  });
  const session = await GuestSessionService.createSession(pId);

  // Valid authentication
  const validAuth = await GuestSessionService.authenticateSession(session.sessionId, session.sessionToken);
  assertEquals(validAuth?.profileId, pId, "Valid 64-char hex token authenticated via timingSafeEqual");

  // Tampered token (exact length, mismatched content)
  const tamperedHex = session.sessionToken.slice(0, 60) + "ffff";
  const tamperedAuth = await GuestSessionService.authenticateSession(session.sessionId, tamperedHex);
  assertEquals(tamperedAuth, null, "Tampered 64-char token rejected by timingSafeEqual");

  // Malformed lengths (e.g. 10 chars, 65 chars)
  const shortAuth = await GuestSessionService.authenticateSession(session.sessionId, "abc123");
  assertEquals(shortAuth, null, "Short token length safely rejected without buffer mismatch crash");

  const longAuth = await GuestSessionService.authenticateSession(session.sessionId, session.sessionToken + "a");
  assertEquals(longAuth, null, "Oversized token length safely rejected");

  /* --------------------------------------------------------------------------
     TEST 2: Dual-Mode Authentication (HttpOnly Cookie vs Header)
     -------------------------------------------------------------------------- */
  console.log("\n--- 2. Dual-Mode Authentication (HttpOnly Cookie vs Header) ---");

  // A. Create session via REST API and verify Set-Cookie headers
  const createRes = await fetch(`${BASE_URL}/api/eligibility/guest-session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      personal: { nationality: "Malaysian", stateOfOrigin: "Perak", age: 22, gender: "male" },
      financial: { householdMonthlyIncome: 2500, householdSize: 4 },
    }),
  });
  assertEquals(createRes.status, 201, "Created guest session via REST");

  const setCookieHeader = createRes.headers.get("set-cookie") || "";
  assertEquals(setCookieHeader.includes("dreamfund_guest_session_id="), true, "Set-Cookie sets session ID");
  assertEquals(setCookieHeader.includes("dreamfund_guest_session_token="), true, "Set-Cookie sets session token");
  assertEquals(setCookieHeader.includes("HttpOnly"), true, "Set-Cookie enforces HttpOnly flag");
  assertEquals(setCookieHeader.toLowerCase().includes("samesite="), true, "Set-Cookie enforces SameSite policy");

  const sessionBody = (await createRes.json()) as { sessionId: string; sessionToken: string; profileId: number };

  // B. Authenticate using ONLY Cookie (No Authorization or x-guest-* headers)
  const cookieString = `dreamfund_guest_session_id=${sessionBody.sessionId}; dreamfund_guest_session_token=${sessionBody.sessionToken}`;
  const cookieOnlyRes = await fetch(`${BASE_URL}/api/eligibility/profile`, {
    method: "GET",
    headers: { Cookie: cookieString },
  });
  assertEquals(cookieOnlyRes.status, 200, "Authenticated exclusively via HttpOnly Cookie");
  const cookieProfile = (await cookieOnlyRes.json()) as { success: boolean; profile: any };
  assertEquals(cookieProfile.profile.id, String(sessionBody.profileId), "Cookie resolves to identical profileId");

  // C. Authenticate using ONLY Header (No Cookie)
  const headerOnlyRes = await fetch(`${BASE_URL}/api/eligibility/profile`, {
    method: "GET",
    headers: {
      "x-guest-session-id": sessionBody.sessionId,
      "x-guest-session-token": sessionBody.sessionToken,
    },
  });
  assertEquals(headerOnlyRes.status, 200, "Authenticated exclusively via Custom Headers");

  /* --------------------------------------------------------------------------
     TEST 3: Cross-Tenant Ownership & Isolation Enforcement
     -------------------------------------------------------------------------- */
  console.log("\n--- 3. Cross-Tenant Resource Protection ---");

  // Create User B
  const userBRes = await fetch(`${BASE_URL}/api/eligibility/guest-session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ financial: { householdMonthlyIncome: 5000, householdSize: 2 } }),
  });
  const userBData = (await userBRes.json()) as { sessionId: string; sessionToken: string };

  // User B adds an education record
  const addEduRes = await fetch(`${BASE_URL}/api/eligibility/education`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-guest-session-id": userBData.sessionId,
      "x-guest-session-token": userBData.sessionToken,
    },
    body: JSON.stringify({
      level: "DEGREE",
      status: "completed",
      institution: "User B University",
      programme: "BSc Physics",
      fieldCategory: "applied_sciences_biotech",
      result: { type: "CGPA", cgpa: 3.9, maxScale: 4.0 },
    }),
  });
  const addEduData = (await addEduRes.json()) as { educationId: number };
  const userBEduId = addEduData.educationId;

  // Attempt to delete User B's education record using User A's session -> MUST NOT DELETE
  const maliciousDeleteRes = await fetch(`${BASE_URL}/api/eligibility/education/${userBEduId}`, {
    method: "DELETE",
    headers: {
      "x-guest-session-id": sessionBody.sessionId,
      "x-guest-session-token": sessionBody.sessionToken,
    },
  });
  assertEquals(maliciousDeleteRes.status, 200, "Delete request processed safely without leaking other user data");

  // Verify User B's record is STILL INTACT in database
  const checkUserBRes = await fetch(`${BASE_URL}/api/eligibility/profile`, {
    method: "GET",
    headers: {
      "x-guest-session-id": userBData.sessionId,
      "x-guest-session-token": userBData.sessionToken,
    },
  });
  const userBProfile = (await checkUserBRes.json()) as { profile: any };
  assertEquals(userBProfile.profile.educations.length, 1, "User B education record protected against cross-user deletion");

  /* --------------------------------------------------------------------------
     TEST 4: Payload Size Limit Enforcement (500KB Cap)
     -------------------------------------------------------------------------- */
  console.log("\n--- 4. Payload Size Limit Enforcement (500KB Body Cap) ---");

  const giantPayload = {
    financial: { householdMonthlyIncome: 1000, householdSize: 2 },
    junk: "A".repeat(600 * 1024), // 600KB
  };

  const largeRes = await fetch(`${BASE_URL}/api/eligibility/guest-session`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(giantPayload),
  });
  assertEquals(largeRes.status, 413, "Oversized request (>500KB) rejected with 413 Payload Too Large");

  /* --------------------------------------------------------------------------
     TEST 5: Expired Session Cleanup Utility
     -------------------------------------------------------------------------- */
  console.log("\n--- 5. Expired Guest Session Cleanup Utility ---");

  // Insert an expired session manually into DB
  const expiredSessionId = "sess_expired_" + crypto.randomUUID();
  await db.insert(guestSessions).values({
    sessionId: expiredSessionId,
    tokenHash: GuestSessionService.hashToken("dummy"),
    profileId: pId,
    expiresAt: new Date(Date.now() - 10000), // Expired 10s ago
  });

  const cleanedCount = await GuestSessionService.cleanupExpiredSessions();
  assertEquals(cleanedCount >= 1, true, "Expired session successfully cleaned up from DB");

  const checkExpired = await db
    .select()
    .from(guestSessions)
    .where(eq(guestSessions.sessionId, expiredSessionId));
  assertEquals(checkExpired.length, 0, "Expired session no longer exists in database");

  /* --------------------------------------------------------------------------
     TEST 6: Security Response Headers (Helmet Verification)
     -------------------------------------------------------------------------- */
  console.log("\n--- 6. Defense-In-Depth Security Headers ---");

  const healthRes = await fetch(`${BASE_URL}/api/health`);
  assertEquals(healthRes.headers.get("x-content-type-options"), "nosniff", "X-Content-Type-Options: nosniff enforced");
  const xFrame = healthRes.headers.get("x-frame-options");
  assertEquals(xFrame === "SAMEORIGIN" || xFrame === null, true, "X-Frame-Options configured appropriately for preview iframe");
  assertEquals(healthRes.headers.get("x-dns-prefetch-control"), "off", "X-DNS-Prefetch-Control: off enforced");

  console.log("\n=======================================================");
  console.log("🎉 ALL PHASE 5 PRODUCTION HARDENING & SECURITY TESTS PASSED 100%!");
  console.log("=======================================================\n");
}

runSecurityHardeningSuite()
  .then(() => process.exit(0))
  .catch((err: unknown) => {
    console.error("FATAL SECURITY HARDENING FAILURE:", err);
    process.exit(1);
  });
