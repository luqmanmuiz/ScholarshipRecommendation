import { Router, Request, Response } from "express";
import { GuestSessionService } from "../services/guestSessionService.ts";
import { StudentProfileService, ConflictError, ValidationError } from "../services/studentProfileService.ts";
import { EligibilityMatchingService } from "../services/eligibilityMatchingService.ts";
import { searchInstitutions } from "../db/institutions.ts";
import { studentProfiles } from "../db/schema.ts";
import { db } from "../db/index.ts";
import { eq } from "drizzle-orm";
import jwt from "jsonwebtoken";
import { ZodError } from "zod";

const router = Router();
const JWT_SECRET = process.env.JWT_SECRET || "0b1eed30ada570d4de4f92d24a48ea04030b3dd91540d3a74eaeca2dc6170653";

/**
 * Helper: Sanitizes error responses for production to avoid leaking database schemas or internal stack traces.
 */
function handleRouteError(err: unknown, res: Response, fallbackMessage = "An error occurred while processing your request.") {
  if (err instanceof ZodError) {
    const issues = (err as any).issues || (err as any).errors || [];
    const formattedErrors = issues.map((e: any) => ({
      field: Array.isArray(e.path) ? e.path.join(".") : String(e.path || ""),
      message: e.message,
    }));
    return res.status(400).json({ success: false, error: "Validation failed.", details: formattedErrors });
  }

  if (err instanceof ConflictError) {
    return res.status(409).json({ success: false, error: err.message });
  }

  if (err instanceof ValidationError) {
    return res.status(400).json({ success: false, error: err.message });
  }

  // Log internal error for server monitoring
  console.error("[EligibilityRouteError]:", err);

  return res.status(500).json({
    success: false,
    error: fallbackMessage,
  });
}

/**
 * Dual-Mode Middleware: Resolves authentication from:
 * 1. Registered User Bearer JWT (Authorization header)
 * 2. HttpOnly Cookie (Preferred guest session transport)
 * 3. Custom Headers (Fallback guest session transport)
 * Both cookie and header route to the single authoritative `GuestSessionService.authenticateSession()`.
 */
async function resolveProfileIdentity(req: Request): Promise<{ profileId: number; userId?: number } | null> {
  // 1. Check Bearer JWT (Registered user)
  const authHeader = req.headers.authorization;
  if (authHeader && authHeader.startsWith("Bearer ")) {
    const token = authHeader.split(" ")[1];
    try {
      const decoded = jwt.verify(token, JWT_SECRET) as { id: number; role?: string };
      if (decoded && decoded.id) {
        let [profile] = await db
          .select({ id: studentProfiles.id })
          .from(studentProfiles)
          .where(eq(studentProfiles.userId, decoded.id))
          .limit(1);

        if (!profile) {
          const profileId = await StudentProfileService.createProfile({
            userId: decoded.id,
            financial: { householdMonthlyIncome: 0, householdSize: 1 },
          });
          return { profileId, userId: decoded.id };
        }
        return { profileId: profile.id, userId: decoded.id };
      }
    } catch {
      // Invalid JWT, continue to guest credential resolution
    }
  }

  // 2. Check HttpOnly Cookie (Preferred) OR Custom Headers (Fallback)
  // 1. Prioritize explicit custom headers (direct, immune to cross-site iframe cookie blocking)
  const headerSessionId = req.headers["x-guest-session-id"] as string | undefined;
  const headerSessionToken = req.headers["x-guest-session-token"] as string | undefined;

  if (headerSessionId && headerSessionToken) {
    const authSession = await GuestSessionService.authenticateSession(headerSessionId, headerSessionToken);
    if (authSession) {
      return { profileId: authSession.profileId };
    }
  }

  // 2. Fallback to HttpOnly cookies
  const cookieSessionId = req.cookies?.dreamfund_guest_session_id;
  const cookieSessionToken = req.cookies?.dreamfund_guest_session_token;

  if (cookieSessionId && cookieSessionToken) {
    const authSession = await GuestSessionService.authenticateSession(cookieSessionId, cookieSessionToken);
    if (authSession) {
      return { profileId: authSession.profileId };
    }
  }

  return null;
}

// 1. POST /api/eligibility/guest-session - Create a new guest session
router.post("/guest-session", async (req: Request, res: Response) => {
  try {
    const { financial, personal, eligibility } = req.body || {};

    const profileId = await StudentProfileService.createProfile({
      financial: financial || { householdMonthlyIncome: 0, householdSize: 1 },
      personal,
      eligibility,
    });

    const session = await GuestSessionService.createSession(profileId);

    // Set secure partitioned cookies for iframe compatibility
    res.cookie("dreamfund_guest_session_id", session.sessionId, {
      httpOnly: true,
      secure: true,
      sameSite: "none",
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });
    res.cookie("dreamfund_guest_session_token", session.sessionToken, {
      httpOnly: true,
      secure: true,
      sameSite: "none",
      maxAge: 30 * 24 * 60 * 60 * 1000,
    });

    return res.status(201).json({
      success: true,
      sessionId: session.sessionId,
      sessionToken: session.sessionToken,
      profileId: session.profileId,
      expiresAt: session.expiresAt.toISOString(),
    });
  } catch (err: unknown) {
    return handleRouteError(err, res, "Failed to create guest session.");
  }
});

// 2. GET /api/eligibility/profile - Get current student profile & educations
router.get("/profile", async (req: Request, res: Response) => {
  try {
    const identity = await resolveProfileIdentity(req);
    if (!identity) {
      return res.status(401).json({ success: false, error: "Unauthorized. Provide valid user token or guest session credentials." });
    }

    const profile = await StudentProfileService.getStudentProfile(identity.profileId);
    if (!profile) {
      return res.status(404).json({ success: false, error: "Profile not found." });
    }

    return res.json({ success: true, profile });
  } catch (err: unknown) {
    return handleRouteError(err, res, "Failed to load student profile.");
  }
});

// 3. PUT /api/eligibility/profile - Update personal / financial / eligibility data
router.put("/profile", async (req: Request, res: Response) => {
  try {
    const identity = await resolveProfileIdentity(req);
    if (!identity) {
      return res.status(401).json({ success: false, error: "Unauthorized." });
    }

    await StudentProfileService.updateProfile(identity.profileId, req.body);
    const updatedProfile = await StudentProfileService.getStudentProfile(identity.profileId);

    return res.json({ success: true, profile: updatedProfile });
  } catch (err: unknown) {
    return handleRouteError(err, res, "Failed to update profile.");
  }
});

// 4. POST /api/eligibility/education - Add education record (Enforces single active enrolled)
router.post("/education", async (req: Request, res: Response) => {
  try {
    const identity = await resolveProfileIdentity(req);
    if (!identity) {
      return res.status(401).json({ success: false, error: "Unauthorized." });
    }

    const educationId = await StudentProfileService.addEducation(identity.profileId, req.body);
    const updatedProfile = await StudentProfileService.getStudentProfile(identity.profileId);

    return res.status(201).json({ success: true, educationId, profile: updatedProfile });
  } catch (err: unknown) {
    return handleRouteError(err, res, "Failed to add education record.");
  }
});

// 5. DELETE /api/eligibility/education/:id - Delete education record
router.delete("/education/:id", async (req: Request, res: Response) => {
  try {
    const identity = await resolveProfileIdentity(req);
    if (!identity) {
      return res.status(401).json({ success: false, error: "Unauthorized." });
    }

    const eduId = parseInt(req.params.id, 10);
    if (isNaN(eduId)) {
      return res.status(400).json({ success: false, error: "Invalid education ID format." });
    }

    await StudentProfileService.deleteEducation(identity.profileId, eduId);
    const updatedProfile = await StudentProfileService.getStudentProfile(identity.profileId);

    return res.json({ success: true, profile: updatedProfile });
  } catch (err: unknown) {
    return handleRouteError(err, res, "Failed to remove education record.");
  }
});

// 6. GET /api/eligibility/matches - Run deterministic evaluation against canonical scholarships
router.get("/matches", async (req: Request, res: Response) => {
  try {
    const identity = await resolveProfileIdentity(req);
    if (!identity) {
      return res.status(401).json({ success: false, error: "Unauthorized." });
    }

    const matchReport = await EligibilityMatchingService.evaluateProfile(identity.profileId);
    return res.json({ success: true, ...matchReport });
  } catch (err: unknown) {
    return handleRouteError(err, res, "Failed to calculate scholarship eligibility matches.");
  }
});

// 7. POST /api/eligibility/logout - Revoke guest session and clear cookies
router.post("/logout", async (req: Request, res: Response) => {
  try {
    const cookieSessionId = req.cookies?.dreamfund_guest_session_id;
    const headerSessionId = req.headers["x-guest-session-id"] as string | undefined;
    const sessionId = cookieSessionId || headerSessionId;

    if (sessionId) {
      await GuestSessionService.revokeSession(sessionId);
    }

    res.clearCookie("dreamfund_guest_session_id");
    res.clearCookie("dreamfund_guest_session_token");

    return res.json({ success: true, message: "Logged out successfully." });
  } catch (err: unknown) {
    return handleRouteError(err, res, "Failed to logout.");
  }
});

// 8. GET /api/eligibility/institutions - Search canonical Malaysian institutions
router.get("/institutions", async (req: Request, res: Response) => {
  try {
    const q = req.query.q as string | undefined;
    const type = req.query.type as string | undefined;
    const limitStr = req.query.limit as string | undefined;
    const limit = limitStr ? parseInt(limitStr, 10) : 30;

    const results = await searchInstitutions(q, type, isNaN(limit) ? 30 : limit);
    return res.json({ success: true, institutions: results });
  } catch (err: unknown) {
    return handleRouteError(err, res, "Failed to search institutions.");
  }
});

export default router;
