import { boolean, doublePrecision, integer, jsonb, pgTable, serial, text, timestamp, index } from "drizzle-orm/pg-core";
import { relations } from "drizzle-orm";

// Users table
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
  scholarshipMatches: jsonb("scholarship_matches").$type<any[]>().default([]),
  lastLogin: timestamp("last_login"),
  isEmailVerified: boolean("is_email_verified").default(false),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Scraping Sessions table
export const scrapingSessions = pgTable("scraping_sessions", {
  id: serial("id").primaryKey(),
  startTime: timestamp("start_time").notNull(),
  endTime: timestamp("end_time").notNull(),
  duration: integer("duration").notNull(), // in seconds
  totalProcessed: integer("total_processed").default(0).notNull(),
  successCount: integer("success_count").default(0).notNull(),
  failedCount: integer("failed_count").default(0).notNull(),
  status: text("status").notNull(), // 'success' | 'partial' | 'failed' | 'cancelled'
  errors: jsonb("errors").$type<string[]>().default([]),
  triggeredBy: integer("triggered_by").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Scholarships table
export const scholarships = pgTable("scholarships", {
  id: serial("id").primaryKey(),
  title: text("title").notNull(),
  deadline: timestamp("deadline"),
  extractedDeadline: text("extracted_deadline"),
  minGpa: doublePrecision("min_gpa").default(0).notNull(),
  providerName: text("provider_name"),
  providerWebsite: text("provider_website"),
  contactEmail: text("contact_email"),
  studyLevels: jsonb("study_levels").$type<string[]>().default([]),
  eligibleCourses: jsonb("eligible_courses").$type<string[]>().default([]),
  amount: text("amount"),
  criteriaRaw: text("criteria_raw"),
  structuredCriteria: jsonb("structured_criteria").$type<Record<string, any>>().default({}),
  status: text("status").default("active").notNull(), // 'active' | 'inactive'
  dataSource: text("data_source").default("scraped").notNull(), // 'seed' | 'scraped' | 'admin'
  lastSeenAt: timestamp("last_seen_at").defaultNow().notNull(),
  sourceUrl: text("source_url").notNull().unique(),
  scrapingSessionId: integer("scraping_session_id").references(() => scrapingSessions.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Guests table (for shared guest profiles)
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

// Audit Logs table for security and compliance
export const auditLogs = pgTable(
  "audit_logs",
  {
    id: serial("id").primaryKey(),
    eventType: text("event_type").notNull(),
    userId: integer("user_id"),
    email: text("email"),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    metadata: jsonb("metadata").$type<Record<string, any>>().default({}),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("idx_audit_logs_event_type").on(table.eventType),
    index("idx_audit_logs_created_at").on(table.createdAt),
  ]
);

// Guest Analytics singleton
export const guestAnalytics = pgTable("guest_analytics", {
  id: text("id").primaryKey().default("guest_analytics_singleton"),
  totalCreated: integer("total_created").default(0).notNull(),
  totalExpired: integer("total_expired").default(0).notNull(),
  createdToday: integer("created_today").default(0).notNull(),
  lastResetDate: text("last_reset_date").notNull(),
  dailyHistory: jsonb("daily_history").$type<any[]>().default([]),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Scholarship Clicks / Tracking
export const scholarshipClicks = pgTable("scholarship_clicks", {
  id: serial("id").primaryKey(),
  scholarshipId: integer("scholarship_id").references(() => scholarships.id).notNull(),
  sessionId: text("session_id").notNull(),
  userId: text("user_id"),
  isMatched: boolean("is_matched").default(true).notNull(),
  userAgent: text("user_agent"),
  ipAddress: text("ip_address"),
  feedbackResponse: text("feedback_response"), // 'completed' | 'not_yet' | 'dismissed' | null
  feedbackTimestamp: timestamp("feedback_timestamp"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

// Relationships
export const usersRelations = relations(users, ({ many }) => ({
  scrapingSessions: many(scrapingSessions),
}));

export const scrapingSessionsRelations = relations(scrapingSessions, ({ one, many }) => ({
  triggeredByUser: one(users, {
    fields: [scrapingSessions.triggeredBy],
    references: [users.id],
  }),
  scholarships: many(scholarships),
}));

export const scholarshipsRelations = relations(scholarships, ({ one, many }) => ({
  scrapingSession: one(scrapingSessions, {
    fields: [scholarships.scrapingSessionId],
    references: [scrapingSessions.id],
  }),
  clicks: many(scholarshipClicks),
}));

export const scholarshipClicksRelations = relations(scholarshipClicks, ({ one }) => ({
  scholarship: one(scholarships, {
    fields: [scholarshipClicks.scholarshipId],
    references: [scholarships.id],
  }),
}));
