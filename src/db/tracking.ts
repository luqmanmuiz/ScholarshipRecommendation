import { db } from "./index.ts";
import { scholarshipClicks, scholarships, users } from "./schema.ts";
import { and, desc, eq, sql } from "drizzle-orm";

export async function recordClick({
  scholarshipId,
  sessionId,
  userId,
  isMatched = true,
  userAgent,
  ipAddress,
}: {
  scholarshipId: number | string;
  sessionId: string;
  userId?: string | null;
  isMatched?: boolean;
  userAgent?: string;
  ipAddress?: string;
}) {
  try {
    const numScholarshipId =
      typeof scholarshipId === "number"
        ? scholarshipId
        : parseInt(String(scholarshipId), 10);

    if (isNaN(numScholarshipId)) {
      return null;
    }

    // Verify scholarship existence to prevent FK constraint crashes
    const exists = await db
      .select({ id: scholarships.id })
      .from(scholarships)
      .where(eq(scholarships.id, numScholarshipId))
      .limit(1);

    if (exists.length === 0) {
      return null;
    }

    const rows = await db
      .insert(scholarshipClicks)
      .values({
        scholarshipId: numScholarshipId,
        sessionId,
        userId: userId || null,
        isMatched: isMatched ?? true,
        userAgent: userAgent || null,
        ipAddress: ipAddress || null,
      })
      .returning();

    return rows[0];
  } catch (error) {
    console.error("Failed to record click:", error);
    throw new Error("Database error while recording click.", { cause: error });
  }
}

export async function recordFeedback({
  sessionId,
  scholarshipId,
  response,
}: {
  sessionId: string;
  scholarshipId: number | string;
  response: string;
}) {
  try {
    const numScholarshipId =
      typeof scholarshipId === "number"
        ? scholarshipId
        : parseInt(String(scholarshipId), 10);

    const rows = await db
      .update(scholarshipClicks)
      .set({
        feedbackResponse: response,
        feedbackTimestamp: new Date(),
        updatedAt: new Date(),
      })
      .where(
        and(
          eq(scholarshipClicks.sessionId, sessionId),
          eq(scholarshipClicks.scholarshipId, numScholarshipId)
        )
      )
      .returning();

    return rows[0] || null;
  } catch (error) {
    console.error("Failed to record feedback:", error);
    throw new Error("Database error while recording feedback.", { cause: error });
  }
}

export async function getDashboardStats() {
  try {
    const totalScholarships = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(scholarships);

    const activeScholarships = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(scholarships)
      .where(eq(scholarships.status, "active"));

    const totalUsers = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users);

    const totalClicks = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(scholarshipClicks);

    return {
      totalScholarships: totalScholarships[0]?.count || 0,
      activeScholarships: activeScholarships[0]?.count || 0,
      totalUsers: totalUsers[0]?.count || 0,
      totalClicks: totalClicks[0]?.count || 0,
    };
  } catch (error) {
    console.error("Failed to get dashboard stats:", error);
    return {
      totalScholarships: 0,
      activeScholarships: 0,
      totalUsers: 0,
      totalClicks: 0,
    };
  }
}
