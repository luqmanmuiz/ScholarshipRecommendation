import { db } from "./index.ts";
import { users } from "./schema.ts";
import { eq, or } from "drizzle-orm";

export async function getOrCreateUser(uid: string, email: string, name?: string) {
  try {
    const cleanEmail = email.toLowerCase().trim();
    const result = await db
      .insert(users)
      .values({
        uid,
        email: cleanEmail,
        name: name || null,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email: cleanEmail,
          ...(name ? { name } : {}),
          updatedAt: new Date(),
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error("Failed to getOrCreateUser:", error);
    throw new Error("Database error while retrieving or creating user.", { cause: error });
  }
}

export async function getUserByEmail(email: string) {
  try {
    const cleanEmail = email.toLowerCase().trim();
    const rows = await db.select().from(users).where(eq(users.email, cleanEmail)).limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error("Failed to getUserByEmail:", error);
    throw new Error("Database error while querying user by email.", { cause: error });
  }
}

export async function getUserByUid(uid: string) {
  try {
    const rows = await db.select().from(users).where(eq(users.uid, uid)).limit(1);
    return rows[0] || null;
  } catch (error) {
    console.error("Failed to getUserByUid:", error);
    throw new Error("Database error while querying user by UID.", { cause: error });
  }
}

export async function getUserById(id: number | string) {
  try {
    const numId = typeof id === "number" ? id : parseInt(id, 10);
    if (!isNaN(numId)) {
      const rows = await db.select().from(users).where(eq(users.id, numId)).limit(1);
      if (rows[0]) return rows[0];
    }
    // Also try by uid if id is non-numeric string
    const byUid = await db.select().from(users).where(eq(users.uid, String(id))).limit(1);
    return byUid[0] || null;
  } catch (error) {
    console.error("Failed to getUserById:", error);
    throw new Error("Database error while querying user by ID.", { cause: error });
  }
}

export async function updateUser(id: number, data: Partial<typeof users.$inferInsert>) {
  try {
    const rows = await db
      .update(users)
      .set({
        ...data,
        updatedAt: new Date(),
      })
      .where(eq(users.id, id))
      .returning();
    return rows[0] || null;
  } catch (error) {
    console.error("Failed to updateUser:", error);
    throw new Error("Database error while updating user.", { cause: error });
  }
}

export async function getAllUsers() {
  try {
    return await db.select().from(users);
  } catch (error) {
    console.error("Failed to getAllUsers:", error);
    throw new Error("Database error while fetching users.", { cause: error });
  }
}
