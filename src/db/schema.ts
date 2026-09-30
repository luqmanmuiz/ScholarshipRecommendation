import {
  boolean,
  doublePrecision,
  integer,
  jsonb,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
  index,
  check,
  foreignKey,
} from "drizzle-orm/pg-core";
import { relations, sql } from "drizzle-orm";
import { RuleGroup, ScholarshipVersion } from "../domain/evaluator/types.ts";

/* ==========================================================================
   1. USER IDENTITY & LEGACY AUDIT
   ========================================================================== */

export const users = pgTable("users", {
  id: serial("id").primaryKey(),
  uid: text("uid").notNull().unique(), // Firebase Auth UID or system user ID
  name: text("name"),
  email: text("email").notNull().unique(),
  password: text("password"),
  role: text("role").default("user").notNull(), // 'user' | 'admin'
  gpa: doublePrecision("gpa").default(0),
  program: text("program").default(""),
  major: text("major").default(""),
  age: integer("age").default(0),
  financialNeed: text("financial_need").default("any"),
  extracurriculars: jsonb("extracurriculars").$type<string[]>().default([]),
  achievements: jsonb("achievements").$type<string[]>().default([]),
  scholarshipMatches: jsonb("scholarship_matches").$type<string[]>().default([]),
  lastLogin: timestamp("last_login"),
  isEmailVerified: boolean("is_email_verified").default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/* ==========================================================================
   2. STRUCTURED STUDENT PROFILES (PHASE 2 PERSISTENCE WITH DB CHECKS)
   ========================================================================== */

export const studentProfiles = pgTable(
  "student_profiles",
  {
    id: serial("id").primaryKey(),
    userId: integer("user_id").unique().references(() => users.id, { onDelete: "cascade" }), // 1 registered user = 1 student profile (Nullable for Guest)
    nationality: text("nationality").default("Malaysian").notNull(),
    stateOfOrigin: text("state_of_origin"),
    age: integer("age"),
    gender: text("gender"), // 'male' | 'female'
    householdMonthlyIncome: doublePrecision("household_monthly_income").default(0).notNull(),
    householdSize: integer("household_size").default(1).notNull(),
    numberOfDependents: integer("number_of_dependents").default(0),
    isBumiputera: boolean("is_bumiputera").default(false),
    isOrphan: boolean("is_orphan").default(false),
    isDisabledPerson: boolean("is_disabled_person").default(false), // OKU
    isFirstGenerationStudent: boolean("is_first_generation_student").default(false),
    isRuralAreaResident: boolean("is_rural_area_resident").default(false),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("idx_student_profiles_user_id").on(table.userId),
    check("chk_household_income_non_negative", sql`${table.householdMonthlyIncome} >= 0`),
    check("chk_household_size_positive", sql`${table.householdSize} >= 1`),
    check("chk_profile_age_range", sql`${table.age} IS NULL OR (${table.age} >= 10 AND ${table.age} <= 100)`),
    check("chk_dependents_non_negative", sql`${table.numberOfDependents} IS NULL OR ${table.numberOfDependents} >= 0`),
  ]
);

/* ==========================================================================
   3. INSTITUTIONS TAXONOMY & EDUCATION RECORDS
   ========================================================================== */

export const institutions = pgTable(
  "institutions",
  {
    id: serial("id").primaryKey(),
    code: text("code").notNull().unique(), // Unique identifier e.g. 'UM', 'MSU', 'UTM', 'SUNWAY'
    name: text("name").notNull(), // Official full name e.g. 'Management & Science University'
    shortName: text("short_name"), // e.g. 'MSU'
    type: text("type").notNull(), // 'PUBLIC_UNIVERSITY' | 'PRIVATE_UNIVERSITY' | 'PRIVATE_COLLEGE' | 'POLYTECHNIC' | 'COMMUNITY_COLLEGE' | 'MATRICULATION_COLLEGE' | 'SECONDARY_SCHOOL' | 'FOREIGN_UNIVERSITY'
    state: text("state"), // e.g. 'Selangor', 'Kuala Lumpur'
    aliases: jsonb("aliases").$type<string[]>().default([]), // ['MSU', 'Management & Science University', 'Kolej PTPL']
    applicableLevels: jsonb("applicable_levels").$type<string[]>().default([]), // ['DEGREE', 'DIPLOMA', 'FOUNDATION', 'MASTER', 'PHD']
    website: text("website"),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("idx_institutions_type").on(table.type),
    index("idx_institutions_code").on(table.code),
    index("idx_institutions_is_active").on(table.isActive),
  ]
);

export const educationRecords = pgTable(
  "education_records",
  {
    id: serial("id").primaryKey(),
    profileId: integer("profile_id")
      .notNull()
      .references(() => studentProfiles.id, { onDelete: "cascade" }),
    level: text("level").notNull(), // 'SPM' | 'STPM' | 'MATRICULATION' | 'FOUNDATION' | 'A_LEVEL' | 'DIPLOMA' | 'DEGREE' | 'MASTER' | 'PHD'
    status: text("status").notNull(), // 'completed' | 'enrolled' | 'offer_received'
    institutionId: integer("institution_id").references(() => institutions.id, { onDelete: "set null" }),
    institutionNameRaw: text("institution_name_raw"), // Fallback/Unlisted/OCR string
    institution: text("institution"), // Retained for backward compatibility
    programme: text("programme"),
    fieldCategory: text("field_category").notNull(), // e.g. 'computing_technology'
    fieldSubcategory: text("field_subcategory"),
    studyYear: integer("study_year"),
    studySemester: integer("study_semester"),
    expectedCompletionDate: text("expected_completion_date"), // YYYY-MM
    resultType: text("result_type").notNull(), // 'CGPA' | 'SPM_GRADES' | 'A_LEVEL_GRADES' | 'PERCENTAGE' | 'OTHER'
    resultDetails: jsonb("result_details").notNull().default({}),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    // CRITICAL PARTIAL UNIQUE INDEX: Enforces max 1 'enrolled' record per profile
    uniqueIndex("uq_single_enrolled_education")
      .on(table.profileId)
      .where(sql`${table.status} = 'enrolled'`),
    index("idx_edu_profile_level_status").on(table.profileId, table.level, table.status),
    index("idx_edu_institution_id").on(table.institutionId),
    check("chk_study_year_positive", sql`${table.studyYear} IS NULL OR ${table.studyYear} >= 1`),
    check("chk_study_sem_positive", sql`${table.studySemester} IS NULL OR ${table.studySemester} >= 1`),
  ]
);

/* ==========================================================================
   4. GUEST SESSIONS & CRYPTO OWNERSHIP (SEPARATE IDENTITY BOUNDARY)
   ========================================================================== */

export const guestSessions = pgTable(
  "guest_sessions",
  {
    id: serial("id").primaryKey(),
    sessionId: text("session_id").notNull().unique(), // Public session UUID
    tokenHash: text("token_hash").notNull().unique(), // SHA-256 hash of secret session token
    profileId: integer("profile_id")
      .notNull()
      .references(() => studentProfiles.id, { onDelete: "cascade" }),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("idx_guest_sessions_expires_at").on(table.expiresAt),
  ]
);

/* ==========================================================================
   5. SCRAPED RAW SCHOLARSHIPS (INGESTION AUDIT BOUNDARY)
   ========================================================================== */

export const scrapedRawScholarships = pgTable(
  "scraped_raw_scholarships",
  {
    id: serial("id").primaryKey(),
    sourceUrl: text("source_url").notNull().unique(),
    rawTitle: text("raw_title").notNull(),
    rawProvider: text("raw_provider"),
    rawHtmlSnapshot: text("raw_html_snapshot"),
    rawCriteria: text("raw_criteria"),
    extractionStatus: text("extraction_status").default("pending").notNull(), // 'pending' | 'drafted' | 'failed'
    lastScrapedAt: timestamp("last_scraped_at").defaultNow().notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("idx_raw_scholarships_status").on(table.extractionStatus),
  ]
);

/* ==========================================================================
   6. CANONICAL SCHOLARSHIPS & IMMUTABLE VERSION SNAPSHOTS
   ========================================================================== */

export const scholarshipVersions = pgTable(
  "scholarship_versions",
  {
    id: serial("id").primaryKey(),
    scholarshipId: integer("scholarship_id")
      .notNull()
      .references(() => scholarships.id, { onDelete: "cascade" }),
    versionNumber: integer("version_number").notNull().default(1),
    ruleSchemaVersion: integer("rule_schema_version").notNull().default(1),
    effectiveFrom: timestamp("effective_from").defaultNow().notNull(),
    effectiveUntil: timestamp("effective_until"),
    deadline: timestamp("deadline"),
    ruleTree: jsonb("rule_tree").$type<RuleGroup>().notNull(), // Strictly typed via Zod RuleGroup
    informationalCriteria: jsonb("informational_criteria").$type<string[]>().default([]),
    audit: jsonb("audit")
      .$type<{
        extractedBy: "gemini" | "admin" | "scraper_rule";
        extractionTimestamp: string;
        verifiedBy?: string | null;
        verifiedAt?: string | null;
        verificationNotes?: string;
      }>()
      .notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex("uq_scholarship_version_number").on(table.scholarshipId, table.versionNumber),
    index("idx_scholarship_versions_lookup").on(table.scholarshipId, table.effectiveFrom),
  ]
);

export const scholarships = pgTable(
  "scholarships",
  {
    id: serial("id").primaryKey(),
    title: text("title").notNull(),
    providerName: text("provider_name"),
    providerWebsite: text("provider_website"),
    contactEmail: text("contact_email"),
    sourceUrl: text("source_url").notNull().unique(),
    currentPublishedVersionId: integer("current_published_version_id"),
    status: text("status").default("active").notNull(), // 'active' | 'inactive' | 'draft'
    dataSource: text("data_source").default("scraped").notNull(), // 'seed' | 'scraped' | 'admin'
    // Legacy support fields for backward compatibility
    deadline: timestamp("deadline"),
    extractedDeadline: text("extracted_deadline"),
    minGpa: doublePrecision("min_gpa").default(0).notNull(),
    studyLevels: jsonb("study_levels").$type<string[]>().default([]),
    eligibleCourses: jsonb("eligible_courses").$type<string[]>().default([]),
    nationalityType: text("nationality_type"), // 'MALAYSIAN_ONLY' | 'FOREIGN_ONLY' | 'OPEN_INTERNATIONAL' | 'SPECIFIC_COUNTRIES' (Explicit, no silent default)
    eligibleNationalities: jsonb("eligible_nationalities").$type<string[]>(),
    amount: text("amount"),
    criteriaRaw: text("criteria_raw"),
    structuredCriteria: jsonb("structured_criteria").$type<Record<string, string | number | boolean>>().default({}),
    lastSeenAt: timestamp("last_seen_at").defaultNow().notNull(),
    scrapingSessionId: integer("scraping_session_id"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("idx_scholarships_status").on(table.status),
    // Composite foreign key: Guarantees currentPublishedVersionId MUST belong to this scholarship's ID!
    foreignKey({
      columns: [table.currentPublishedVersionId, table.id],
      foreignColumns: [scholarshipVersions.id, scholarshipVersions.scholarshipId],
      name: "fk_scholarship_same_parent_version",
    }).onDelete("set null"),
  ]
);

/* ==========================================================================
   7. CONTROLLED FIELD TAXONOMY (VERSIONED EDUCATION CLUSTERS)
   ========================================================================== */

export const fieldTaxonomies = pgTable(
  "field_taxonomies",
  {
    id: serial("id").primaryKey(),
    categoryKey: text("category_key").notNull(), // e.g. 'computing_technology'
    categoryLabel: text("category_label").notNull(), // e.g. 'Computing & Technology'
    subcategoryKey: text("subcategory_key"), // e.g. 'software_engineering'
    subcategoryLabel: text("subcategory_label"), // e.g. 'Software Engineering'
    programmeAliases: jsonb("programme_aliases").$type<string[]>().default([]),
    isActive: boolean("is_active").default(true).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("idx_field_taxonomies_category").on(table.categoryKey),
  ]
);

/* ==========================================================================
   8. AUDITING, SCRAPING & ANALYTICS SESSIONS
   ========================================================================== */

export const scrapingSessions = pgTable("scraping_sessions", {
  id: serial("id").primaryKey(),
  startTime: timestamp("start_time").notNull(),
  endTime: timestamp("end_time").notNull(),
  duration: integer("duration").notNull(),
  totalProcessed: integer("total_processed").default(0).notNull(),
  successCount: integer("success_count").default(0).notNull(),
  failedCount: integer("failed_count").default(0).notNull(),
  status: text("status").notNull(),
  errors: jsonb("errors").$type<string[]>().default([]),
  triggeredBy: integer("triggered_by").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const scholarshipClicks = pgTable("scholarship_clicks", {
  id: serial("id").primaryKey(),
  scholarshipId: integer("scholarship_id").references(() => scholarships.id).notNull(),
  sessionId: text("session_id").notNull(),
  userId: text("user_id"),
  isMatched: boolean("is_matched").default(true).notNull(),
  userAgent: text("user_agent"),
  ipAddress: text("ip_address"),
  feedbackResponse: text("feedback_response"),
  feedbackTimestamp: timestamp("feedback_timestamp"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const auditLogs = pgTable(
  "audit_logs",
  {
    id: serial("id").primaryKey(),
    eventType: text("event_type").notNull(),
    userId: integer("user_id"),
    email: text("email"),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    metadata: jsonb("metadata").$type<Record<string, string | number | boolean>>().default({}),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("idx_audit_logs_event_type").on(table.eventType),
    index("idx_audit_logs_created_at").on(table.createdAt),
  ]
);

export const guestAnalytics = pgTable("guest_analytics", {
  id: text("id").primaryKey().default("guest_analytics_singleton"),
  totalCreated: integer("total_created").default(0).notNull(),
  totalExpired: integer("total_expired").default(0).notNull(),
  createdToday: integer("created_today").default(0).notNull(),
  lastResetDate: text("last_reset_date").notNull(),
  dailyHistory: jsonb("daily_history").$type<string[]>().default([]),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

/**
 * LEGACY COMPATIBILITY BRIDGE:
 * `guests` table is strictly retained for read/write backward compatibility with legacy endpoints.
 * The new eligibility system exclusively uses `studentProfiles` + `guestSessions` + `educationRecords`.
 */
export const guests = pgTable(
  "guests",
  {
    id: serial("id").primaryKey(),
    shareId: text("shareId").notNull().unique(),
    name: text("name").default("Student").notNull(),
    cgpa: doublePrecision("cgpa").default(0).notNull(),
    program: text("program").default("General Studies").notNull(),
    expiresAt: timestamp("expires_at").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("idx_guests_created_at").on(table.createdAt),
    index("idx_guests_expires_at").on(table.expiresAt),
  ]
);

/* ==========================================================================
   9. DRIZZLE RELATIONS
   ========================================================================== */

export const usersRelations = relations(users, ({ one, many }) => ({
  studentProfile: one(studentProfiles, {
    fields: [users.id],
    references: [studentProfiles.userId],
  }),
  scrapingSessions: many(scrapingSessions),
}));

export const studentProfilesRelations = relations(studentProfiles, ({ one, many }) => ({
  user: one(users, {
    fields: [studentProfiles.userId],
    references: [users.id],
  }),
  educations: many(educationRecords),
  guestSessions: many(guestSessions),
}));

export const institutionsRelations = relations(institutions, ({ many }) => ({
  educationRecords: many(educationRecords),
}));

export const educationRecordsRelations = relations(educationRecords, ({ one }) => ({
  profile: one(studentProfiles, {
    fields: [educationRecords.profileId],
    references: [studentProfiles.id],
  }),
  institution: one(institutions, {
    fields: [educationRecords.institutionId],
    references: [institutions.id],
  }),
}));

export const guestSessionsRelations = relations(guestSessions, ({ one }) => ({
  profile: one(studentProfiles, {
    fields: [guestSessions.profileId],
    references: [studentProfiles.id],
  }),
}));

export const scholarshipsRelations = relations(scholarships, ({ one, many }) => ({
  currentPublishedVersion: one(scholarshipVersions, {
    fields: [scholarships.currentPublishedVersionId],
    references: [scholarshipVersions.id],
  }),
  versions: many(scholarshipVersions),
  clicks: many(scholarshipClicks),
}));

export const scholarshipVersionsRelations = relations(scholarshipVersions, ({ one }) => ({
  scholarship: one(scholarships, {
    fields: [scholarshipVersions.scholarshipId],
    references: [scholarships.id],
  }),
}));
