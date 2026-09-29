import { db } from "./index.ts";
import { scholarships, scholarshipVersions } from "./schema.ts";
import { and, desc, eq, ilike, isNotNull, isNull, lt, ne, or, sql } from "drizzle-orm";
import { canonicalizeUrl, normalizeProgramTitle } from "../utils/normalizer.ts";
import { parseRawCriteria } from "../utils/criteriaParser.ts";
import { compileScrapedToRuleTree } from "../domain/compiler/compileScrapedToRuleTree.ts";

export function formatScholarship(s: any) {
  if (!s) return null;
  return {
    _id: String(s.id),
    id: s.id,
    title: s.title,
    provider: {
      name: s.providerName || "Scholarship Provider",
      website: s.providerWebsite || "",
      contact: s.contactEmail || "",
    },
    requirements: {
      minGPA: typeof s.minGpa === "number" ? s.minGpa : 0,
    },
    studyLevels: Array.isArray(s.studyLevels) ? s.studyLevels : [],
    eligibleCourses: Array.isArray(s.eligibleCourses) ? s.eligibleCourses : [],
    amount: s.amount || "",
    criteriaRaw: s.criteriaRaw || null,
    structuredCriteria: s.structuredCriteria || {},
    deadline: s.deadline ? new Date(s.deadline) : null,
    extractedDeadline: s.extractedDeadline || "",
    status: s.status || "active",
    sourceUrl: s.sourceUrl || "",
    scrapingSessionId: s.scrapingSessionId || null,
    createdAt: s.createdAt,
    updatedAt: s.updatedAt,
  };
}

export async function getScholarships({
  status,
  search,
  page = 1,
  limit = 10,
}: {
  status?: string;
  search?: string;
  page?: number;
  limit?: number;
}) {
  try {
    const conditions = [];

    if (status && status !== "All") {
      conditions.push(eq(scholarships.status, status.toLowerCase()));
    } else {
      conditions.push(ne(scholarships.status, "deleted"));
    }

    const safePage = Math.max(1, Math.floor(Number(page) || 1));
    const safeLimit = Math.min(50, Math.max(1, Math.floor(Number(limit) || 10)));
    const offset = Math.max(0, (safePage - 1) * safeLimit);

    if (search && search.trim() !== "") {
      const sanitized = search.trim().slice(0, 100);
      const q = `%${sanitized}%`;
      conditions.push(
        or(
          ilike(scholarships.title, q),
          ilike(scholarships.providerName, q)
        )
      );
    }

    const whereClause = conditions.length > 0 ? and(...conditions) : undefined;

    // Count total
    const countResult = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(scholarships)
      .where(whereClause);
    const total = countResult[0]?.count || 0;

    const rows = await db
      .select()
      .from(scholarships)
      .where(whereClause)
      .orderBy(desc(scholarships.createdAt))
      .limit(safeLimit)
      .offset(offset);

    return {
      scholarships: rows.map(formatScholarship),
      totalPages: Math.ceil(total / safeLimit) || 1,
      currentPage: safePage,
      total,
    };
  } catch (error) {
    console.error("Failed to query scholarships:", error);
    throw new Error("Database error while querying scholarships.", { cause: error });
  }
}

export async function getScholarshipById(id: number | string) {
  try {
    const numId = typeof id === "number" ? id : parseInt(String(id), 10);
    if (isNaN(numId)) return null;

    const rows = await db
      .select()
      .from(scholarships)
      .where(eq(scholarships.id, numId))
      .limit(1);

    if (rows.length === 0) return null;
    return formatScholarship(rows[0]);
  } catch (error) {
    console.error("Failed to getScholarshipById:", error);
    throw new Error("Database error while retrieving scholarship.", { cause: error });
  }
}

export async function getActiveScholarships() {
  try {
    const rows = await db
      .select()
      .from(scholarships)
      .where(eq(scholarships.status, "active"))
      .orderBy(desc(scholarships.createdAt));

    return rows.map(formatScholarship);
  } catch (error) {
    console.error("Failed to getActiveScholarships:", error);
    throw new Error("Database error while retrieving active scholarships.", { cause: error });
  }
}

export type ValidDataSource = "seed" | "scraped" | "admin" | "curated";

export interface UpsertScholarshipInput {
  title: string;
  sourceUrl: string;
  dataSource: ValidDataSource;
  deadline?: Date | string | null;
  extractedDeadline?: string | null;
  status?: "active" | "inactive";
  amount?: string | null;
  criteriaRaw?: string | null;
  structuredCriteria?: Record<string, any> | null;
  minGpa?: number;
  requirements?: { minGPA?: number };
  provider?: { name?: string; website?: string; contact?: string };
  providerName?: string;
  providerWebsite?: string;
  contactEmail?: string;
  studyLevels?: string[];
  eligibleCourses?: string[];
  scrapingSessionId?: number | null;
}

export async function upsertScholarship(data: UpsertScholarshipInput) {
  try {
    if (!data || typeof data !== "object") {
      throw new Error("Invalid payload: data object is required.");
    }

    const validSources: ValidDataSource[] = ["seed", "scraped", "admin", "curated"];
    if (!data.dataSource || !validSources.includes(data.dataSource)) {
      throw new Error(
        `[DataIntegrityViolation] 'dataSource' is mandatory and must be one of: ${validSources.join(", ")}. Received: '${data.dataSource}'`
      );
    }

    const cleanUrl = canonicalizeUrl(data.sourceUrl);
    if (!cleanUrl) {
      throw new Error("[DataIntegrityViolation] 'sourceUrl' is required and must be a valid URL.");
    }

    if (!data.title || data.title.trim() === "") {
      throw new Error("[DataIntegrityViolation] 'title' is mandatory.");
    }

    const now = new Date();
    const providerName = (data.provider?.name || data.providerName || "").trim();
    const normTitle = normalizeProgramTitle(data.title);

    // Parse incoming deadline safely (null if absent or invalid)
    let parsedIncomingDeadline: Date | null = null;
    if (data.deadline) {
      const d = new Date(data.deadline);
      if (!isNaN(d.getTime())) {
        parsedIncomingDeadline = d;
      }
    }

    // Unified Semantic + URL Matching (Single Source of Truth)
    let existingRecord: any = null;

    // Check direct URL conflict
    const rowsByUrl = await db
      .select()
      .from(scholarships)
      .where(eq(scholarships.sourceUrl, cleanUrl))
      .limit(1);

    if (rowsByUrl.length > 0) {
      existingRecord = rowsByUrl[0];
    } else if (providerName && normTitle) {
      // Secondary semantic match if URL changed upstream
      const candidates = await db
        .select()
        .from(scholarships)
        .where(ilike(scholarships.providerName, providerName));

      existingRecord =
        candidates.find((s) => normalizeProgramTitle(s.title) === normTitle) || null;
    }

    // Determine resolved deadline & defensive status (cannot be 'active' if deadline passed)
    const resolvedDeadline =
      parsedIncomingDeadline !== null
        ? parsedIncomingDeadline
        : existingRecord?.deadline
        ? new Date(existingRecord.deadline)
        : null;

    let resolvedStatus = data.status || (existingRecord ? existingRecord.status : "active");
    if (resolvedDeadline && resolvedDeadline.getTime() < now.getTime()) {
      if (resolvedStatus === "active") {
        resolvedStatus = "expired";
      }
    }

    // Non-Destructive Update (Preserve Existing Valid State)
    if (existingRecord) {
      const updatePayload: Record<string, any> = {
        title: data.title.trim(),
        sourceUrl: cleanUrl,
        dataSource: data.dataSource,
        status: resolvedStatus,
        lastSeenAt: now,
        updatedAt: now,
      };

      if (parsedIncomingDeadline !== null) {
        updatePayload.deadline = parsedIncomingDeadline;
      }
      if (data.extractedDeadline && data.extractedDeadline.trim() !== "") {
        updatePayload.extractedDeadline = data.extractedDeadline.trim();
      }

      const incomingGpa = data.requirements?.minGPA ?? data.minGpa;
      if (typeof incomingGpa === "number" && !isNaN(incomingGpa)) {
        updatePayload.minGpa = incomingGpa;
      }
      if (providerName) {
        updatePayload.providerName = providerName;
      }
      if (data.provider?.website || data.providerWebsite) {
        updatePayload.providerWebsite = data.provider?.website || data.providerWebsite;
      }
      if (data.provider?.contact || data.contactEmail) {
        updatePayload.contactEmail = data.provider?.contact || data.contactEmail;
      }
      if (Array.isArray(data.studyLevels) && data.studyLevels.length > 0) {
        updatePayload.studyLevels = data.studyLevels;
      }
      if (Array.isArray(data.eligibleCourses) && data.eligibleCourses.length > 0) {
        updatePayload.eligibleCourses = data.eligibleCourses;
      }
      if (data.amount && data.amount.trim() !== "") {
        updatePayload.amount = data.amount.trim();
      }
      if (data.criteriaRaw !== undefined) {
        const isIncomingBlank = !data.criteriaRaw || data.criteriaRaw.trim().length === 0;
        const hasExistingGoodCriteria = existingRecord.criteriaRaw && existingRecord.criteriaRaw.trim().length > 30;

        if (isIncomingBlank && hasExistingGoodCriteria) {
          // REJECT REGRESSION: Refuse to destroy existing rich criteria when a scraper returns empty
          console.warn(
            `[Scraper Integrity Guard] Refusing to overwrite existing rich criteria (${existingRecord.criteriaRaw.length} chars) for "${existingRecord.title}" with empty scrape result. Selector may have changed.`
          );
        } else {
          updatePayload.criteriaRaw = data.criteriaRaw;
          // Auto derive structured criteria if not explicitly passed
          if (!data.structuredCriteria && data.criteriaRaw) {
            const parsed = parseRawCriteria(data.criteriaRaw);
            updatePayload.structuredCriteria = parsed;
            if (parsed.minGpa !== null && parsed.minGpa !== undefined) {
              updatePayload.minGpa = parsed.minGpa;
            }
          }
        }
      }
      if (data.structuredCriteria !== undefined) {
        updatePayload.structuredCriteria = data.structuredCriteria;
      }
      if (data.scrapingSessionId !== undefined) {
        updatePayload.scrapingSessionId = data.scrapingSessionId;
      }

      const updated = await db
        .update(scholarships)
        .set(updatePayload)
        .where(eq(scholarships.id, existingRecord.id))
        .returning();

      // Automatically compile & publish AST Rule Tree for scraped updates (Elephant in the room fixed)
      await ensureScholarshipVersionPublished(updated[0].id);

      return formatScholarship(updated[0]);
    }

    // Pure Insert Path (No redundant onConflictDoUpdate)
    const insertPayload = {
      title: data.title.trim(),
      sourceUrl: cleanUrl,
      dataSource: data.dataSource,
      deadline: parsedIncomingDeadline,
      extractedDeadline: data.extractedDeadline || null,
      minGpa: data.requirements?.minGPA ?? (data.minGpa || 0),
      providerName: providerName || null,
      providerWebsite: data.provider?.website || data.providerWebsite || null,
      contactEmail: data.contactEmail || data.provider?.contact || null,
      studyLevels: data.studyLevels || [],
      eligibleCourses: data.eligibleCourses || [],
      amount: data.amount || null,
      criteriaRaw: data.criteriaRaw || null,
      structuredCriteria: data.structuredCriteria || {},
      status: resolvedStatus,
      lastSeenAt: now,
      scrapingSessionId: data.scrapingSessionId || null,
      createdAt: now,
      updatedAt: now,
    };

    const inserted = await db
      .insert(scholarships)
      .values(insertPayload)
      .returning();

    // Automatically compile & publish AST Rule Tree for new scraped inserts
    await ensureScholarshipVersionPublished(inserted[0].id);

    return formatScholarship(inserted[0]);
  } catch (error) {
    console.error("Failed to upsertScholarship:", error);
    throw error;
  }
}

/**
 * Canonical JSON serialization with recursively sorted object keys.
 * Immune to property insertion order permutations (Crack 2: Anti-Inflation Diffing).
 */
export function canonicalJson(obj: any): string {
  if (obj === null || typeof obj !== "object") {
    return JSON.stringify(obj);
  }
  if (Array.isArray(obj)) {
    return "[" + obj.map(canonicalJson).join(",") + "]";
  }
  const sortedKeys = Object.keys(obj).sort();
  const parts = sortedKeys.map((k) => `${JSON.stringify(k)}:${canonicalJson(obj[k])}`);
  return "{" + parts.join(",") + "}";
}

/**
 * Automatically compiles a scholarship's criteria into an AST Rule Tree.
 * Enforces strict audit immutability (Crack 3): Criteria modifications mid-cycle
 * never overwrite existing versions—they stamp effectiveUntil and mint Version N+1.
 */
export async function ensureScholarshipVersionPublished(scholarshipId: number): Promise<number> {
  const [sch] = await db
    .select()
    .from(scholarships)
    .where(eq(scholarships.id, scholarshipId))
    .limit(1);

  if (!sch) throw new Error(`Scholarship ${scholarshipId} not found.`);

  const compiled = compileScrapedToRuleTree({
    scholarshipId: sch.id,
    title: sch.title,
    minGpa: sch.minGpa,
    studyLevels: sch.studyLevels,
    criteriaRaw: sch.criteriaRaw,
    eligibleCourses: sch.eligibleCourses,
    amount: sch.amount,
    deadline: sch.deadline,
  });

  const now = new Date();

  // If a published version already exists, inspect it for changes (Crack 3: Audit Immutability)
  if (sch.currentPublishedVersionId) {
    const [currentVersion] = await db
      .select()
      .from(scholarshipVersions)
      .where(eq(scholarshipVersions.id, sch.currentPublishedVersionId))
      .limit(1);

    if (currentVersion) {
      // Deterministic comparison via canonical key-sorted JSON (Crack 2)
      const currentTreeCanonical = canonicalJson(currentVersion.ruleTree);
      const newTreeCanonical = canonicalJson(compiled.ruleTree);

      if (currentTreeCanonical === newTreeCanonical) {
        // Criteria has not changed. Keep existing version immutable.
        if (sch.deadline && String(currentVersion.deadline) !== String(sch.deadline)) {
          await db
            .update(scholarshipVersions)
            .set({ deadline: sch.deadline })
            .where(eq(scholarshipVersions.id, currentVersion.id));
        }
        return currentVersion.id;
      }

      // CRITERIA HAS CHANGED MID-CYCLE:
      // Archive current version (set effectiveUntil) and bump to next immutable version (Version N+1)
      await db
        .update(scholarshipVersions)
        .set({ effectiveUntil: now })
        .where(eq(scholarshipVersions.id, currentVersion.id));

      const nextVersionNumber = currentVersion.versionNumber + 1;

      const [newVersion] = await db
        .insert(scholarshipVersions)
        .values({
          scholarshipId: sch.id,
          versionNumber: nextVersionNumber,
          ruleSchemaVersion: 1,
          effectiveFrom: now,
          deadline: sch.deadline,
          ruleTree: compiled.ruleTree,
          informationalCriteria: compiled.informationalCriteria,
          audit: {
            extractedBy: "scraper_rule",
            extractionTimestamp: now.toISOString(),
            verificationNotes: `Automated mid-cycle version upgrade from v${currentVersion.versionNumber} to v${nextVersionNumber} due to criteria modification.`,
          },
        })
        .returning({ id: scholarshipVersions.id });

      await db
        .update(scholarships)
        .set({
          currentPublishedVersionId: newVersion.id,
          structuredCriteria: compiled.structuredCriteria,
          updatedAt: now,
        })
        .where(eq(scholarships.id, sch.id));

      return newVersion.id;
    }
  }

  // Initial Version 1 Creation
  const [initialVersion] = await db
    .insert(scholarshipVersions)
    .values({
      scholarshipId: sch.id,
      versionNumber: 1,
      ruleSchemaVersion: 1,
      effectiveFrom: now,
      deadline: sch.deadline,
      ruleTree: compiled.ruleTree,
      informationalCriteria: compiled.informationalCriteria,
      audit: {
        extractedBy: "scraper_rule",
        extractionTimestamp: now.toISOString(),
        verificationNotes: "Initial canonical version compiled from scraped criteria.",
      },
    })
    .returning({ id: scholarshipVersions.id });

  await db
    .update(scholarships)
    .set({
      currentPublishedVersionId: initialVersion.id,
      structuredCriteria: compiled.structuredCriteria,
      updatedAt: now,
    })
    .where(eq(scholarships.id, sch.id));

  return initialVersion.id;
}

/**
 * Sweeps all active scholarships that have no published AST version
 * and compiles them into valid canonical versions.
 */
export async function syncAllUnpublishedScholarships(): Promise<number> {
  const unlinked = await db
    .select({ id: scholarships.id })
    .from(scholarships)
    .where(
      or(
        isNull(scholarships.currentPublishedVersionId),
        eq(scholarships.currentPublishedVersionId, 0)
      )
    );

  let count = 0;
  for (const item of unlinked) {
    try {
      await ensureScholarshipVersionPublished(item.id);
      count++;
    } catch (err) {
      console.error(`Failed to publish version for scholarship ${item.id}:`, err);
    }
  }

  return count;
}

export async function updateScholarship(id: number | string, data: any) {
  try {
    const numId = typeof id === "number" ? id : parseInt(String(id), 10);
    const updatePayload: any = {
      updatedAt: new Date(),
    };
    if (data.title !== undefined) updatePayload.title = data.title;
    if (data.deadline !== undefined) updatePayload.deadline = data.deadline ? new Date(data.deadline) : null;
    if (data.status !== undefined) updatePayload.status = data.status;
    if (data.amount !== undefined) updatePayload.amount = data.amount;
    if (data.studyLevels !== undefined) updatePayload.studyLevels = data.studyLevels;
    if (data.eligibleCourses !== undefined) updatePayload.eligibleCourses = data.eligibleCourses;
    if (data.requirements?.minGPA !== undefined) updatePayload.minGpa = data.requirements.minGPA;
    if (data.provider?.name !== undefined) updatePayload.providerName = data.provider.name;
    if (data.provider?.website !== undefined) updatePayload.providerWebsite = data.provider.website;
    if (data.provider?.contact !== undefined) updatePayload.contactEmail = data.provider.contact;

    const rows = await db
      .update(scholarships)
      .set(updatePayload)
      .where(eq(scholarships.id, numId))
      .returning();

    return formatScholarship(rows[0]);
  } catch (error) {
    console.error("Failed to updateScholarship:", error);
    throw new Error("Database error while updating scholarship.", { cause: error });
  }
}

export async function deleteScholarship(id: number | string) {
  try {
    const numId = typeof id === "number" ? id : parseInt(String(id), 10);
    const rows = await db
      .update(scholarships)
      .set({
        status: "deleted",
        updatedAt: new Date(),
      })
      .where(eq(scholarships.id, numId))
      .returning();

    return rows.length > 0;
  } catch (error) {
    console.error("Failed to deleteScholarship (soft delete):", error);
    throw new Error("Database error while deleting scholarship.", { cause: error });
  }
}

export async function getStaleActiveScholarships(cutoff: Date) {
  try {
    const rows = await db
      .select()
      .from(scholarships)
      .where(
        and(
          eq(scholarships.status, "active"),
          eq(scholarships.dataSource, "scraped"),
          lt(scholarships.lastSeenAt, cutoff)
        )
      );

    return rows.map(formatScholarship);
  } catch (error) {
    console.error("Failed to query stale scholarships:", error);
    return [];
  }
}

export async function sweepExpiredScholarships(asOf: Date = new Date()) {
  try {
    const expiredRows = await db
      .update(scholarships)
      .set({
        status: "expired",
        updatedAt: asOf,
      })
      .where(
        and(
          eq(scholarships.status, "active"),
          isNotNull(scholarships.deadline),
          lt(scholarships.deadline, asOf)
        )
      )
      .returning();

    return expiredRows.map(formatScholarship);
  } catch (error) {
    console.error("Failed to sweep expired scholarships:", error);
    throw new Error("Database error during expiry sweep.", { cause: error });
  }
}

