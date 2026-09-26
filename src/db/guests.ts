import { db } from "./index.ts";
import { guests, guestAnalytics } from "./schema.ts";
import { eq, sql } from "drizzle-orm";

export async function createGuestProfile({
  shareId,
  name,
  cgpa,
  program,
  expiresAt,
}: {
  shareId: string;
  name: string;
  cgpa: number;
  program: string;
  expiresAt: Date;
}) {
  try {
    const rows = await db
      .insert(guests)
      .values({
        shareId,
        name: name || "Student",
        cgpa: cgpa || 0,
        program: program || "General Studies",
        expiresAt,
      })
      .returning();

    // Increment guest analytics singleton
    try {
      await db
        .insert(guestAnalytics)
        .values({
          id: "guest_analytics_singleton",
          totalCreated: 1,
          totalExpired: 0,
          createdToday: 1,
          lastResetDate: new Date().toDateString(),
          dailyHistory: [],
        })
        .onConflictDoUpdate({
          target: guestAnalytics.id,
          set: {
            totalCreated: sql`${guestAnalytics.totalCreated} + 1`,
            createdToday: sql`CASE 
              WHEN ${guestAnalytics.lastResetDate} = CURRENT_DATE::text 
              THEN ${guestAnalytics.createdToday} + 1 
              ELSE 1 
            END`,
            lastResetDate: sql`CURRENT_DATE::text`,
            updatedAt: new Date(),
          },
        });
    } catch (analyticsErr) {
      console.warn("Guest analytics increment warning:", analyticsErr);
    }

    return rows[0];
  } catch (error) {
    console.error("Failed to create guest profile:", error);
    throw new Error("Database error while creating guest profile.", { cause: error });
  }
}

export async function getGuestProfileByShareId(shareId: string) {
  try {
    const rows = await db
      .select()
      .from(guests)
      .where(eq(guests.shareId, shareId))
      .limit(1);

    if (rows.length === 0) return null;
    const profile = rows[0];
    if (new Date(profile.expiresAt) < new Date()) {
      return null; // Expired
    }
    return profile;
  } catch (error) {
    console.error("Failed to get guest profile:", error);
    throw new Error("Database error while retrieving guest profile.", { cause: error });
  }
}

export async function getGuestStats() {
  try {
    const analyticsRows = await db
      .select()
      .from(guestAnalytics)
      .where(eq(guestAnalytics.id, "guest_analytics_singleton"))
      .limit(1);

    const activeRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(guests)
      .where(sql`${guests.expiresAt} > now()`);

    const analytics = analyticsRows[0];
    return {
      totalCreated: analytics?.totalCreated || 0,
      totalExpired: analytics?.totalExpired || 0,
      createdToday: analytics?.createdToday || 0,
      activeNow: activeRows[0]?.count || 0,
      lastResetDate: analytics?.lastResetDate || new Date().toDateString(),
      dailyHistory: analytics?.dailyHistory || [],
    };
  } catch (error) {
    console.error("Failed to get guest stats:", error);
    return {
      totalCreated: 0,
      totalExpired: 0,
      createdToday: 0,
      activeNow: 0,
      lastResetDate: new Date().toDateString(),
      dailyHistory: [],
    };
  }
}
