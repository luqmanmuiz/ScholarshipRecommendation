import * as crypto from "crypto";
import { db } from "../db/index.ts";
import { guestSessions } from "../db/schema.ts";
import { eq, lt } from "drizzle-orm";

export interface CreateGuestSessionResult {
  sessionId: string;
  sessionToken: string; // ONLY returned once upon creation to the client
  profileId: number;
  expiresAt: Date;
}

export class GuestSessionService {
  /**
   * Generates a SHA-256 hex digest (64 chars) from raw token string.
   */
  static hashToken(rawToken: string): string {
    return crypto.createHash("sha256").update(rawToken).digest("hex");
  }

  /**
   * Creates a new guest session and attaches it to an existing or new student profile.
   */
  static async createSession(
    profileId: number,
    durationDays = 30
  ): Promise<CreateGuestSessionResult> {
    const rawToken = crypto.randomBytes(32).toString("hex"); // 64 hex chars (32 bytes entropy)
    const tokenHash = this.hashToken(rawToken);
    const sessionId = "sess_" + crypto.randomUUID();
    const expiresAt = new Date(Date.now() + durationDays * 24 * 60 * 60 * 1000);

    await db.insert(guestSessions).values({
      sessionId,
      tokenHash,
      profileId,
      expiresAt,
    });

    return {
      sessionId,
      sessionToken: rawToken,
      profileId,
      expiresAt,
    };
  }

  /**
   * Authenticates a request using sessionId and raw secret session token.
   * Performs constant-time timingSafeEqual comparison on 32-byte SHA-256 digests.
   */
  static async authenticateSession(
    sessionId: string,
    rawToken: string
  ): Promise<{ profileId: number; sessionId: string } | null> {
    if (
      !sessionId ||
      !rawToken ||
      typeof sessionId !== "string" ||
      typeof rawToken !== "string" ||
      rawToken.length !== 64
    ) {
      return null;
    }

    const [session] = await db
      .select({
        profileId: guestSessions.profileId,
        tokenHash: guestSessions.tokenHash,
        expiresAt: guestSessions.expiresAt,
      })
      .from(guestSessions)
      .where(eq(guestSessions.sessionId, sessionId))
      .limit(1);

    if (!session) {
      return null;
    }

    // Check expiration
    const now = new Date();
    if (session.expiresAt <= now) {
      return null;
    }

    // Constant-time comparison: SHA-256 digests are exact 32 bytes (64 hex characters)
    const computedHash = this.hashToken(rawToken);
    const computedBuf = Buffer.from(computedHash, "hex");
    const storedBuf = Buffer.from(session.tokenHash, "hex");

    if (computedBuf.length !== storedBuf.length || !crypto.timingSafeEqual(computedBuf, storedBuf)) {
      return null;
    }

    return {
      profileId: session.profileId,
      sessionId,
    };
  }

  /**
   * Revokes an existing guest session
   */
  static async revokeSession(sessionId: string): Promise<boolean> {
    if (!sessionId || typeof sessionId !== "string") return false;
    await db.delete(guestSessions).where(eq(guestSessions.sessionId, sessionId));
    return true;
  }

  /**
   * Purges expired guest sessions from the database to prevent table bloat.
   */
  static async cleanupExpiredSessions(): Promise<number> {
    const now = new Date();
    const deleted = await db
      .delete(guestSessions)
      .where(lt(guestSessions.expiresAt, now));
    return typeof deleted === "object" && "rowCount" in (deleted as any) ? (deleted as any).rowCount : 0;
  }
}
