import express, { Request, Response, NextFunction } from "express";
import rateLimit from "express-rate-limit";
import cors from "cors";
import helmet from "helmet";
import cookieParser from "cookie-parser";
import path from "path";
import fs from "fs";
import jwt from "jsonwebtoken";
import multer from "multer";
import pdfParse from "pdf-parse";
import dotenv from "dotenv";
import bcrypt from "bcryptjs";

import { requireAuth, requireAdmin, AuthRequest } from "./src/middleware/auth.ts";
import { adminAuth } from "./src/lib/firebase-admin.ts";
import { db } from "./src/db/index.ts";
import { auditLogs, scrapingSessions } from "./src/db/schema.ts";
import { timingSafeEqual } from "crypto";
import axios from "axios";
import * as cheerio from "cheerio";
import { SCRAPER_CONFIG } from "./src/config/scraper.ts";
import scrapedTargets from "./src/config/scrapedTargets.json";
import {
  getOrCreateUser,
  getUserByEmail,
  getUserById,
  updateUser,
  getAllUsers,
} from "./src/db/users.ts";
import {
  getScholarships,
  getScholarshipById,
  getActiveScholarships,
  getStaleActiveScholarships,
  sweepExpiredScholarships,
  upsertScholarship,
  updateScholarship,
  deleteScholarship,
  syncAllUnpublishedScholarships,
} from "./src/db/scholarships.ts";
import {
  createGuestProfile,
  getGuestProfileByShareId,
  getGuestStats,
} from "./src/db/guests.ts";
import {
  recordClick,
  recordFeedback,
  getDashboardStats,
} from "./src/db/tracking.ts";
import { matchScholarship } from "./src/utils/matching.ts";
import { extractTranscriptData } from "./src/lib/transcriptExtractor.ts";
import {
  getUnresolvedInstitutions,
  promoteUnresolvedToCanonical,
  mapUnresolvedToExisting,
} from "./src/db/institutions.ts";
import eligibilityRouter from "./src/routes/eligibilityRoutes.ts";
import { GuestSessionService } from "./src/services/guestSessionService.ts";

dotenv.config();

const app = express();
const PORT = 3000;
const JWT_SECRET = process.env.JWT_SECRET || "0b1eed30ada570d4de4f92d24a48ea04030b3dd91540d3a74eaeca2dc6170653";

app.set("trust proxy", 1);

// Security & Transport Hardening
app.use(
  helmet({
    contentSecurityPolicy: false, // Required for development/preview iframe environment
    crossOriginEmbedderPolicy: false,
    crossOriginOpenerPolicy: false, // Required for iframe environment
    frameguard: false, // Required so AI Studio preview iframe can embed port 3000
  })
);
app.use(cors({ origin: true, credentials: true }));
app.use(cookieParser());
app.use(express.json({ limit: "500kb" }));
app.use(express.urlencoded({ extended: true, limit: "500kb" }));

// ==========================================
// Rate Limiting Protection (Anti-Spam & DDoS)
// ==========================================
const isDevEnv = process.env.NODE_ENV !== "production";

// Global API Limiter: 1000 requests per 15 minutes per IP
const apiLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isDevEnv ? 5000 : 1000,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many requests from this IP, please try again after 15 minutes." },
});
app.use("/api/", apiLimiter);

// Dedicated Rate Limiter for Guest Session Creation
const guestSessionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: isDevEnv ? 1000 : 100,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many guest sessions created. Please wait before creating a new session." },
});
app.use("/api/eligibility/guest-session", guestSessionLimiter);

// Dedicated Rate Limiter for Evaluator Matching
const evaluatorLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: isDevEnv ? 500 : 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Evaluator rate limit exceeded. Please wait a moment before re-calculating." },
});
app.use("/api/eligibility/matches", evaluatorLimiter);

// Periodic expired guest session garbage collection & Institution SLA monitoring (Every 1 hour)
setInterval(async () => {
  GuestSessionService.cleanupExpiredSessions().catch((err) => {
    console.error("[Maintenance] Expired guest session cleanup error:", err);
  });

  try {
    const unresolved = await getUnresolvedInstitutions();
    const criticalBreaches = unresolved.filter((u) => u.urgency === "CRITICAL");
    if (criticalBreaches.length > 0) {
      console.warn(`[SLA Alert] ${criticalBreaches.length} institution entries exceeded 7-day review SLA!`);
      void logAuditEvent("INSTITUTION_SLA_BREACH_ALERT", {
        metadata: {
          criticalCount: criticalBreaches.length,
          criticalItems: criticalBreaches.map((b) => ({
            rawName: b.rawName,
            daysPending: b.daysPending,
            affectedStudentCount: b.studentCount,
          })),
        },
      });
    }
  } catch (slaErr) {
    console.error("[Maintenance] Institution SLA heartbeat error:", slaErr);
  }
}, 60 * 60 * 1000);

// Strict Limiter for Resource-Intensive Public Matching: 40 requests per minute per IP
const matchingLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 40,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Too many matching requests. Please wait a moment before searching again." },
});
app.use("/api/scholarships/public-matches", matchingLimiter);

// Strict Limiter for AI / PDF Transcript Upload: 15 uploads per 10 minutes per IP
const extractionLimiter = rateLimit({
  windowMs: 10 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: { error: "Upload limit reached for transcript processing. Please try again later." },
});
app.use("/api/extract-transcript-stream", extractionLimiter);

// Upload directory setup
const uploadsDir = path.resolve("./uploads");
if (!fs.existsSync(uploadsDir)) {
  fs.mkdirSync(uploadsDir, { recursive: true });
}
app.use("/uploads", express.static(uploadsDir));

// Multer storage
const uploadStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, uploadsDir),
  filename: (req, file, cb) => {
    const uniqueSuffix = Date.now() + "-" + Math.round(Math.random() * 1e9);
    cb(null, "document-" + uniqueSuffix + path.extname(file.originalname));
  },
});
const upload = multer({
  storage: uploadStorage,
  limits: { fileSize: 10 * 1024 * 1024 },
});

// In-memory upload for direct single-step parsing (stateless & multi-replica safe)
const memoryUpload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 10 * 1024 * 1024 },
});

// Centralized Audit Logging
app.use("/api/eligibility", eligibilityRouter);

async function logAuditEvent(
  eventType: string,
  details: {
    userId?: number;
    email?: string;
    ipAddress?: string;
    userAgent?: string;
    metadata?: Record<string, any>;
  }
) {
  try {
    await db.insert(auditLogs).values({
      eventType,
      userId: details.userId,
      email: details.email,
      ipAddress: details.ipAddress,
      userAgent: details.userAgent,
      metadata: details.metadata || {},
    });
  } catch (err) {
    console.error("Failed to write audit log:", err);
  }
}

// ==========================================
// Health & Diagnostic API
// ==========================================
app.get(["/health", "/_health"], (req, res) => {
  res.status(200).json({ status: "OK", timestamp: new Date().toISOString() });
});

app.get("/api/health", (req, res) => {
  res.json({
    status: "OK",
    database: "PostgreSQL (Cloud SQL)",
    timestamp: new Date().toISOString(),
  });
});

// ==========================================
// Auth API
// ==========================================
app.post("/api/auth/login", async (req, res) => {
  try {
    const { email, password } = req.body;
    if (!email || !password) {
      return res.status(400).json({ message: "Please provide email and password" });
    }

    const cleanEmail = email.toLowerCase().trim();
    const user = await getUserByEmail(cleanEmail);

    if (!user) {
      void logAuditEvent("LOGIN_FAILED_NOT_FOUND", {
        email: cleanEmail,
        ipAddress: req.ip,
        userAgent: req.headers["user-agent"],
      });
      return res.status(401).json({ message: "Invalid credentials" });
    }

    if (user.role !== "admin") {
      void logAuditEvent("LOGIN_FAILED_FORBIDDEN_ROLE", {
        userId: user.id,
        email: user.email,
        ipAddress: req.ip,
        userAgent: req.headers["user-agent"],
      });
      return res.status(403).json({ message: "Access denied. Admin role required." });
    }

    // Verify password strictly against database hash using bcrypt
    const passwordMatch = user.password ? await bcrypt.compare(password, user.password) : false;
    if (!passwordMatch) {
      void logAuditEvent("LOGIN_FAILED_BAD_PASSWORD", {
        userId: user.id,
        email: user.email,
        ipAddress: req.ip,
        userAgent: req.headers["user-agent"],
      });
      return res.status(401).json({ message: "Invalid credentials" });
    }

    void logAuditEvent("LOGIN_SUCCESS", {
      userId: user.id,
      email: user.email,
      ipAddress: req.ip,
      userAgent: req.headers["user-agent"],
    });

    const token = jwt.sign(
      { userId: user.id, email: user.email, role: user.role, name: user.name },
      JWT_SECRET,
      { expiresIn: "24h" }
    );

    return res.json({
      token,
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error: any) {
    console.error("Login error:", error);
    res.status(500).json({ message: "Server error during login" });
  }
});

app.post("/api/auth/firebase-login", async (req, res) => {
  try {
    const { idToken } = req.body;
    if (!idToken) {
      return res.status(400).json({ message: "Missing Firebase idToken" });
    }

    const decoded = await adminAuth.verifyIdToken(idToken);
    const user = await getOrCreateUser(decoded.uid, decoded.email || "", decoded.name);

    void logAuditEvent("FIREBASE_LOGIN_SUCCESS", {
      userId: user.id,
      email: user.email,
      ipAddress: req.ip,
      userAgent: req.headers["user-agent"],
      metadata: { uid: decoded.uid },
    });

    const token = jwt.sign(
      { userId: user.id, uid: user.uid, email: user.email, role: user.role, name: user.name },
      JWT_SECRET,
      { expiresIn: "24h" }
    );

    res.json({
      token,
      user: {
        id: user.id,
        uid: user.uid,
        name: user.name,
        email: user.email,
        role: user.role,
      },
    });
  } catch (error: any) {
    console.error("Firebase login error:", error);
    res.status(401).json({ message: "Invalid Firebase token" });
  }
});

app.get("/api/auth/me", requireAuth, async (req: AuthRequest, res) => {
  try {
    if (!req.user) {
      return res.status(401).json({ message: "Unauthorized" });
    }

    const user = await getUserById(req.user.userId);
    if (user) {
      return res.json({
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          profile: {
            gpa: user.gpa,
            program: user.program,
            major: user.major,
            age: user.age,
            financialNeed: user.financialNeed,
            extracurriculars: user.extracurriculars || [],
            achievements: user.achievements || [],
          },
        },
      });
    }

    res.json({
      user: {
        id: req.user.userId,
        name: req.user.name || "User",
        email: req.user.email,
        role: req.user.role,
      },
    });
  } catch (error: any) {
    console.error("Error fetching user profile:", error);
    res.status(500).json({ message: "Server error fetching user" });
  }
});

app.put("/api/auth/profile", requireAuth, async (req: AuthRequest, res) => {
  try {
    const numId = typeof req.user?.userId === "number" ? req.user.userId : parseInt(String(req.user?.userId), 10);
    if (isNaN(numId)) {
      return res.status(400).json({ message: "Invalid user identifier" });
    }

    const updated = await updateUser(numId, req.body);
    res.json({ success: true, user: updated });
  } catch (error: any) {
    console.error("Profile update error:", error);
    res.status(500).json({ message: "Failed to update profile" });
  }
});

// ==========================================
// Scholarship API (Cloud SQL PostgreSQL)
// ==========================================
app.get("/api/scholarships", async (req, res) => {
  try {
    const { status, search, page = "1", limit = "10" } = req.query;
    const result = await getScholarships({
      status: typeof status === "string" ? status : undefined,
      search: typeof search === "string" ? search : undefined,
      page: parseInt(String(page), 10) || 1,
      limit: parseInt(String(limit), 10) || 10,
    });
    res.json(result);
  } catch (error: any) {
    console.error("Get scholarships error:", error);
    res.status(500).json({ message: "Failed to load scholarships" });
  }
});

app.get("/api/scholarships/:id", async (req, res) => {
  try {
    const item = await getScholarshipById(req.params.id);
    if (!item) {
      return res.status(404).json({ message: "Scholarship not found" });
    }
    res.json(item);
  } catch (error: any) {
    console.error("Get scholarship by id error:", error);
    res.status(500).json({ message: "Failed to load scholarship details" });
  }
});

app.post("/api/scholarships", requireAdmin, async (req, res) => {
  try {
    const created = await upsertScholarship({
      ...req.body,
      dataSource: "admin",
    });
    res.status(201).json(created);
  } catch (error: any) {
    console.error("Create scholarship error:", error);
    res.status(500).json({ message: error.message || "Failed to create scholarship" });
  }
});

app.put("/api/scholarships/:id", requireAdmin, async (req, res) => {
  try {
    const updated = await updateScholarship(req.params.id, req.body);
    if (!updated) {
      return res.status(404).json({ message: "Scholarship not found" });
    }
    res.json(updated);
  } catch (error: any) {
    console.error("Update scholarship error:", error);
    res.status(500).json({ message: "Failed to update scholarship" });
  }
});

app.delete("/api/scholarships/:id", requireAdmin, async (req: AuthRequest, res) => {
  try {
    const scholarshipId = parseInt(req.params.id, 10);
    const existing = await getScholarshipById(scholarshipId);
    if (!existing) {
      return res.status(404).json({ message: "Scholarship not found" });
    }

    await deleteScholarship(scholarshipId);

    // Audit trail with actor identity
    try {
      await db.insert(auditLogs).values({
        eventType: "SCHOLARSHIP_DELETED",
        userId: req.user?.userId && !isNaN(Number(req.user.userId)) ? Number(req.user.userId) : null,
        email: req.user?.email || null,
        ipAddress: req.ip,
        userAgent: (req.headers["user-agent"] as string) || "Admin-Client",
        metadata: {
          scholarshipId,
          title: existing.title,
          previousStatus: existing.status,
          softDeleted: true,
          deletedBy: req.user?.email || req.user?.userId,
        },
      });
    } catch (auditErr) {
      console.error("Failed to write audit log for scholarship deletion:", auditErr);
    }

    res.json({ success: true, message: "Scholarship soft-deleted successfully" });
  } catch (error: any) {
    console.error("Delete scholarship error:", error);
    res.status(500).json({ message: "Failed to delete scholarship" });
  }
});

app.post("/api/scholarships/public-matches", async (req, res) => {
  try {
    const { cgpa, program, age, nationality, householdCategory, householdIncome } = req.body;
    const studentProfile = {
      cgpa: parseFloat(cgpa) || 0,
      program: String(program || "").trim(),
      age: age !== undefined && age !== null && age !== "" ? Number(age) : 21,
      nationality: nationality || "Malaysian",
      householdCategory: householdCategory || "All",
      householdIncome: householdIncome ? Number(householdIncome) : undefined,
    };

    const activeScholarships = await getActiveScholarships();
    const matches: any[] = [];
    const nonMatches: any[] = [];

    for (const s of activeScholarships) {
      const matchResult = matchScholarship(s, studentProfile);
      if (matchResult.isMatch) {
        matches.push({
          scholarship: s,
          tier: matchResult.tier,
          matchScore: matchResult.matchScore,
          positiveReasons: matchResult.positiveReasons,
          qualitativeTerms: matchResult.qualitativeTerms,
        });
      } else if (matchResult.reason !== "expired") {
        nonMatches.push({
          scholarship: s,
          tier: matchResult.tier,
          reason: matchResult.reason || "Qualifications not met",
          reasons: matchResult.disqualifiers.length > 0 ? matchResult.disqualifiers : ["Qualifications not met"],
          disqualifiers: matchResult.disqualifiers,
        });
      }
    }

    res.json({ matches, nonMatches, studentProfile });
  } catch (error: any) {
    console.error("Public match error:", error);
    res.status(500).json({ message: "Matching failed" });
  }
});

app.get("/api/scholarships/matches/:userId", requireAuth, async (req, res) => {
  try {
    const user = await getUserById(req.params.userId);
    const studentProfile = {
      cgpa: user?.gpa || 0,
      program: user?.program || user?.major || "",
      age: 21,
      nationality: "Malaysian",
      householdCategory: "All" as const,
    };

    const activeScholarships = await getActiveScholarships();
    const matches: any[] = [];

    for (const s of activeScholarships) {
      const matchResult = matchScholarship(s, studentProfile);
      if (matchResult.isMatch) {
        matches.push({
          scholarship: s,
          tier: matchResult.tier,
          matchScore: matchResult.matchScore,
          positiveReasons: matchResult.positiveReasons,
          qualitativeTerms: matchResult.qualitativeTerms,
        });
      }
    }

    res.json(matches);
  } catch (error: any) {
    console.error("User matches error:", error);
    res.status(500).json({ message: "Failed to get user matches" });
  }
});

// ==========================================
// Guest Profiles & Analytics API (PostgreSQL)
// ==========================================
function generateShareId() {
  return "guest_" + Math.random().toString(36).substring(2, 12) + Math.random().toString(36).substring(2, 12);
}

app.post("/api/guests/create", async (req, res) => {
  try {
    const { name, cgpa, program } = req.body;
    const shareId = generateShareId();
    const expiresAt = new Date(Date.now() + 35 * 24 * 60 * 60 * 1000); // 35 days

    const profile = await createGuestProfile({
      shareId,
      name: name || "Student",
      cgpa: parseFloat(cgpa) || 0,
      program: program || "General Studies",
      expiresAt,
    });

    res.json({
      success: true,
      shareId,
      profile: {
        name: profile.name,
        cgpa: profile.cgpa,
        program: profile.program,
      },
    });
  } catch (error: any) {
    console.error("Create guest error:", error);
    res.status(500).json({ success: false, message: "Failed to create guest profile" });
  }
});

app.get("/api/guests/analytics/stats", async (req, res) => {
  try {
    const stats = await getGuestStats();
    res.json({ success: true, analytics: stats });
  } catch (error: any) {
    console.error("Guest analytics error:", error);
    res.status(500).json({ success: false, message: "Failed to load guest stats" });
  }
});

app.get("/api/guests/:shareId", async (req, res) => {
  try {
    const profile = await getGuestProfileByShareId(req.params.shareId);
    if (!profile) {
      return res.status(404).json({ success: false, message: "Guest profile not found or expired" });
    }
    res.json({
      success: true,
      profile: {
        name: profile.name,
        cgpa: profile.cgpa,
        program: profile.program,
      },
    });
  } catch (error: any) {
    console.error("Get guest profile error:", error);
    res.status(500).json({ success: false, message: "Failed to retrieve guest profile" });
  }
});

// ==========================================
// Click Tracking & Feedback (PostgreSQL)
// ==========================================
app.post("/api/clicks/track", async (req, res) => {
  try {
    const { scholarshipId, sessionId, userId, isMatched } = req.body;
    if (!scholarshipId || !sessionId) {
      return res.status(400).json({ message: "Missing required fields" });
    }

    await recordClick({
      scholarshipId,
      sessionId,
      userId,
      isMatched,
      userAgent: req.headers["user-agent"],
      ipAddress: req.ip,
    });

    res.json({ success: true });
  } catch (error: any) {
    console.error("Track click error:", error);
    res.status(500).json({ success: false });
  }
});

app.post("/api/clicks/feedback", async (req, res) => {
  try {
    const { sessionId, scholarshipId, response } = req.body;
    if (!sessionId || !scholarshipId || !response) {
      return res.status(400).json({ message: "Missing required feedback fields" });
    }

    await recordFeedback({ sessionId, scholarshipId, response });
    res.json({ success: true });
  } catch (error: any) {
    console.error("Feedback error:", error);
    res.status(500).json({ success: false });
  }
});

function extractCriteriaRawFromPage(html: string, $: cheerio.CheerioAPI): string {
  // Method 1: Embedded JSON criteria field
  const criteriaJsonMatch = html.match(/"criteria"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (criteriaJsonMatch) {
    try {
      const rawString = JSON.parse(`"${criteriaJsonMatch[1]}"`);
      const $c = cheerio.load(rawString);
      const items: string[] = [];
      $c("li, p, div, span").each((_, el) => {
        const text = $c(el).clone().children().remove().end().text().trim() || $c(el).text().trim();
        const clean = text.replace(/\s+/g, " ").trim();
        if (clean.length > 5 && !items.includes(clean)) {
          items.push(clean);
        }
      });
      if (items.length > 0) {
        return items.join("\n");
      }
      const plain = $c.text().replace(/\s+/g, " ").trim();
      if (plain.length > 10) return plain;
    } catch (e) {}
  }

  // Method 2: DOM selector search for accordion / criteria containers
  const domItems: string[] = [];
  $(".criteria, #criteria, .elementor-tab-content, .scholarship-criteria, [data-id=\"criteria\"]").each((_, el) => {
    $(el).find("li, p, span").each((_, li) => {
      const t = $(li).text().replace(/\s+/g, " ").trim();
      if (t.length > 5 && !domItems.includes(t)) domItems.push(t);
    });
  });
  if (domItems.length > 0) return domItems.join("\n");

  // Method 3: Headings inspection
  let headingText = "";
  $("h2, h3, h4, strong").each((_, el) => {
    const heading = $(el).text().trim().toLowerCase();
    if (heading === "criteria" || heading === "eligibility" || heading.includes("eligibility criteria")) {
      const parent = $(el).parent();
      const items: string[] = [];
      parent.find("li, p").each((_, item) => {
        const t = $(item).text().replace(/\s+/g, " ").trim();
        if (t.length > 5 && !items.includes(t)) items.push(t);
      });
      if (items.length > 0) {
        headingText = items.join("\n");
        return false;
      }
    }
  });
  if (headingText) return headingText;

  // Method 4: Embedded overview field if it contains requirement keywords
  const overviewMatch = html.match(/"overview"\s*:\s*"((?:[^"\\]|\\.)*)"/);
  if (overviewMatch) {
    try {
      const rawOverview = JSON.parse(`"${overviewMatch[1]}"`);
      const $o = cheerio.load(rawOverview);
      const oText = $o.text().replace(/\s+/g, " ").trim();
      if (
        oText.toLowerCase().includes("eligib") ||
        oText.toLowerCase().includes("criteri") ||
        oText.toLowerCase().includes("require")
      ) {
        return oText;
      }
    } catch (e) {}
  }

  return "";
}

function extractEligibleCoursesFromPage(html: string, $: cheerio.CheerioAPI): string[] {
  const courses: string[] = [];

  const parseCourseNodes = ($root: cheerio.CheerioAPI) => {
    $root("li, p, div, span").each((_, el) => {
      const text = $root(el).clone().children().remove().end().text().trim() || $root(el).text().trim();
      const clean = text.replace(/\s+/g, " ").trim();
      
      // Garbage & disclaimer filter
      const isGarbage =
        clean.length < 3 ||
        /http|www|\.com|\.my|available at|click here|all discipline|any field|following disciplines?:?$/i.test(clean);

      if (!isGarbage && !courses.includes(clean)) {
        courses.push(clean);
      }
    });
  };

  // Method 1: Embedded JSON preferred_discipline field (e.g. Gadang, Sime Darby, YTM, etc.)
  const disciplineJsonMatch =
    html.match(/"preferred_discipline"\s*:\s*"((?:[^"\\]|\\.)*)"/i) ||
    html.match(/"preferred_disciplines"\s*:\s*"((?:[^"\\]|\\.)*)"/i) ||
    html.match(/"discipline"\s*:\s*"((?:[^"\\]|\\.)*)"/i);

  if (disciplineJsonMatch) {
    try {
      const rawHtml = JSON.parse(`"${disciplineJsonMatch[1]}"`);
      const $d = cheerio.load(rawHtml);
      parseCourseNodes($d);
      if (courses.length > 0) return courses;
    } catch (e) {}
  }

  // Method 2: DOM selector search for accordion / preferred discipline container
  const headings = ["preferred discipline", "preferred disciplines", "eligible courses", "fields of study", "areas of study"];
  $("h2, h3, h4, h5, strong, button, div.MuiAccordionSummary-content").each((_, el) => {
    const text = $(el).text().trim().toLowerCase();
    if (headings.some((h) => text.includes(h))) {
      const parent = $(el).closest(".MuiAccordion-root, section, div.card, article").length
        ? $(el).closest(".MuiAccordion-root, section, div.card, article")
        : $(el).parent();

      parent.find("li, p").each((_, li) => {
        const t = $(li).text().replace(/\s+/g, " ").trim();
        const isGarbage =
          t.length < 3 ||
          /http|www|\.com|\.my|available at|click here|all discipline|any field/i.test(t);
        if (!isGarbage && !courses.includes(t)) {
          courses.push(t);
        }
      });
      if (courses.length > 0) return false;
    }
  });

  return courses;
}

// ==========================================
// Automated Cron Scraper & Heartbeat API
// ==========================================
app.post("/api/internal/cron/scrape", async (req: Request, res: Response) => {
  try {
    const cronSecret = process.env.INTERNAL_CRON_SECRET;
    if (!cronSecret) {
      console.error("FATAL: INTERNAL_CRON_SECRET is not configured in environment variables.");
      return res.status(500).json({
        error: "Server configuration error: INTERNAL_CRON_SECRET is not set.",
      });
    }
    const incomingAuth = req.headers.authorization ?? "";
    const expectedAuth = `Bearer ${cronSecret}`;

    const incomingBuf = Buffer.from(incomingAuth);
    const expectedBuf = Buffer.from(expectedAuth);

    // Constant-time comparison to mitigate timing attacks
    if (
      incomingBuf.length !== expectedBuf.length ||
      !timingSafeEqual(incomingBuf, expectedBuf)
    ) {
      return res.status(401).json({
        error: "Unauthorized: Invalid or missing cron authentication token.",
      });
    }

    const startTime = new Date();
    // Use comprehensive scrapedTargets (46 listings) from afterschool.my with baseline fallback
    const targetList: Array<{ title: string; url: string; [key: string]: any }> =
      Array.isArray(scrapedTargets) && scrapedTargets.length > 0
        ? scrapedTargets
        : [
            {
              title: "Yayasan Sime Darby Undergraduate Excellence Scholarship",
              url: "https://afterschool.my/scholarship/yayasan-sime-darby-undergraduate-excellence-scholarship",
            },
            {
              title: "CIMB ASEAN Scholarship",
              url: "https://afterschool.my/scholarship/cimb-asean-scholarship",
            },
            {
              title: "Kijang Undergraduate Scholarship",
              url: "https://afterschool.my/scholarship/kijang-undergraduate-scholarship",
            },
            {
              title: "Gamuda Scholarship",
              url: "https://afterschool.my/scholarship/gamuda-scholarship",
            },
          ];

    let successCount = 0;
    let failedCount = 0;
    const errors: string[] = [];
    const processedItems: any[] = [];

    for (let i = 0; i < targetList.length; i++) {
      const item = targetList[i];

      // Throttling: Random jitter delay between requests (1.0s to 2.5s) to defeat bot-fingerprinting
      if (i > 0) {
        const jitterDelay =
          Math.floor(
            Math.random() * (SCRAPER_CONFIG.maxJitterDelayMs - SCRAPER_CONFIG.minJitterDelayMs + 1)
          ) + SCRAPER_CONFIG.minJitterDelayMs;
        await new Promise((resolve) => setTimeout(resolve, jitterDelay));
      }

      try {
        const response = await axios.get(item.url, {
          headers: {
            "User-Agent":
              "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/128.0.0.0 Safari/537.36",
            Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": "en-US,en;q=0.9",
          },
          timeout: SCRAPER_CONFIG.requestTimeoutMs,
          validateStatus: () => true,
        });

        if (response.status !== 200) {
          throw new Error(`HTTP ${response.status} returned for ${item.url}`);
        }

        const $ = cheerio.load(response.data);
        const bodyText = $("body").text();
        if (
          bodyText.includes("Oops! The page you're looking for doesn't exist") ||
          bodyText.includes("404 Not Found")
        ) {
          throw new Error(`Soft 404 detected on ${item.url}`);
        }

        const deadlineMatch =
          bodyText.match(/(\d{1,2}-\d{1,2}-\d{4})\s*Deadline/i) ||
          bodyText.match(/Deadline\s*[:\-]?\s*(\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4})/i) ||
          bodyText.match(/(\d{1,2}-\d{1,2}-\d{4})/);

        let parsedDeadline: Date | null = null;
        let extractedDeadlineStr: string | null = null;

        if (deadlineMatch) {
          extractedDeadlineStr = deadlineMatch[1];
          const parts = extractedDeadlineStr.split(/[\/\-]/).map(Number);
          if (parts.length === 3) {
            const [d, m, y] = parts;
            if (d && m && y) {
              parsedDeadline = new Date(Date.UTC(y, m - 1, d, 23, 59, 59));
            }
          }
        }

        // Dynamic Study Levels Extraction
        const detectedLevels: string[] = [];
        ["PhD", "Master", "Degree", "Diploma", "Pre-University", "Foundation"].forEach((lvl) => {
          if (new RegExp(`\\b${lvl}\\b`, "i").test(bodyText)) {
            detectedLevels.push(lvl);
          }
        });

        // Dynamic Amount Extraction
        let resolvedAmount = item.amount || "Full / Partial Financial Support";
        if (bodyText.includes("Full Tuition Fees + Living Allowance")) {
          resolvedAmount = "Full Tuition Fees + Living Allowance";
        } else if (bodyText.includes("Full Tuition") || bodyText.includes("Tuition Fees")) {
          resolvedAmount = "Tuition Fees & Allowances";
        }

        // Title Fallback
        const h1Title = $("h1").first().text().trim();
        const resolvedTitle = h1Title && h1Title.length > 2 ? h1Title : item.title;

        // Raw Criteria Extraction
        const rawCriteria = extractCriteriaRawFromPage(response.data, $);

        // Dynamic Preferred Discipline / Courses Extraction
        const extractedCourses = extractEligibleCoursesFromPage(response.data, $);
        const resolvedCourses =
          extractedCourses.length > 0
            ? extractedCourses
            : item.eligibleCourses || ["All Disciplines / General"];

        const upserted = await upsertScholarship({
          title: resolvedTitle,
          sourceUrl: item.url,
          dataSource: "scraped",
          deadline: parsedDeadline,
          extractedDeadline: extractedDeadlineStr,
          status: "active",
          amount: resolvedAmount,
          criteriaRaw: rawCriteria || null,
          minGpa: item.minGpa || null,
          provider: item.provider || { name: resolvedTitle.split(" ")[0] || "Provider" },
          studyLevels: detectedLevels.length > 0 ? detectedLevels : (item.studyLevels || ["Degree"]),
          eligibleCourses: resolvedCourses,
        });

        successCount++;
        const criteriaLen = (rawCriteria || "").trim().length;
        processedItems.push({
          id: upserted?.id,
          title: upserted?.title,
          url: item.url,
          criteriaLength: criteriaLen,
          hasCriteria: criteriaLen > 0,
          detectedLevels,
          status: criteriaLen === 0 ? "EMPTY_CRITERIA_ANOMALY" : "SUCCESS",
        });
      } catch (err: any) {
        failedCount++;
        const errMsg = `[${item.title}] ${err.message}`;
        errors.push(errMsg);
        processedItems.push({
          title: item.title,
          url: item.url,
          status: "FAILED",
          error: err.message,
        });
        console.error("Cron scraper item error:", errMsg);
      }
    }

    const endTime = new Date();
    const durationSec = Math.max(1, Math.round((endTime.getTime() - startTime.getTime()) / 1000));
    const totalProcessed = successCount + failedCount;

    // Quality Anomaly Guard: Count empty criteria occurrences
    const emptyCriteriaAnomalies = processedItems.filter(
      (p) => p.status === "EMPTY_CRITERIA_ANOMALY"
    );
    const emptyCriteriaRate =
      totalProcessed > 0 ? emptyCriteriaAnomalies.length / totalProcessed : 0;

    // Circuit breaker evaluation
    const failRate = totalProcessed > 0 ? failedCount / totalProcessed : 1;
    const isCircuitBroken =
      totalProcessed < SCRAPER_CONFIG.minExpectedListings ||
      failRate > SCRAPER_CONFIG.maxFailRateThreshold;

    const sessionStatus = isCircuitBroken
      ? failedCount === totalProcessed
        ? "failed"
        : "partial"
      : emptyCriteriaRate > 0.3
      ? "degraded_quality"
      : "success";

    // Record session in database
    let sessionId: number | null = null;
    try {
      const sessionRows = await db
        .insert(scrapingSessions)
        .values({
          startTime,
          endTime,
          duration: durationSec,
          totalProcessed,
          successCount,
          failedCount,
          status: sessionStatus,
          errors,
        })
        .returning();
      sessionId = sessionRows[0]?.id || null;
    } catch (dbErr: any) {
      console.error("Failed to record scraping session:", dbErr);
    }

    // Audit log for security & observability with per-target telemetry
    try {
      await db.insert(auditLogs).values({
        eventType:
          emptyCriteriaRate > 0.3
            ? "SCRAPER_DOM_STRUCTURE_ANOMALY"
            : sessionStatus === "failed"
            ? "SCRAPER_FAILURE"
            : "SCRAPER_CRON_COMPLETED",
        ipAddress: req.ip,
        userAgent: (req.headers["user-agent"] as string) || "Cloud-Scheduler",
        metadata: {
          sessionId,
          status: sessionStatus,
          totalProcessed,
          successCount,
          failedCount,
          emptyCriteriaAnomaliesCount: emptyCriteriaAnomalies.length,
          emptyCriteriaRate: Number(emptyCriteriaRate.toFixed(2)),
          errors,
          durationSec,
          targetTelemetry: processedItems,
        },
      });
    } catch (auditErr: any) {
      console.error("Failed to log audit event:", auditErr);
    }

    // Expiry sweep step: automatically transition any passed deadlines to 'expired'
    const sweptExpired = await sweepExpiredScholarships(startTime);

    // Stale detection heartbeat query (derived dynamically from SCRAPER_CONFIG)
    const staleScholarships = await getStaleActiveScholarships(SCRAPER_CONFIG.staleCutoffDate);

    const responsePayload = {
      success: sessionStatus !== "failed",
      status: sessionStatus,
      sessionId,
      cadenceDays: SCRAPER_CONFIG.cadenceDays,
      staleCutoff: SCRAPER_CONFIG.staleCutoffDate.toISOString(),
      metrics: {
        totalProcessed,
        successCount,
        failedCount,
        durationSec,
        sweptExpiredCount: sweptExpired.length,
      },
      expirySweep: {
        sweptCount: sweptExpired.length,
        sweptItems: sweptExpired.map((s: any) => ({
          id: s.id,
          title: s.title,
          deadline: s.deadline,
          status: s.status,
        })),
      },
      processedItems,
      errors,
      staleAlert: {
        hasStaleRecords: staleScholarships.length > 0,
        staleCount: staleScholarships.length,
        staleItems: staleScholarships.map((s: any) => ({
          id: s.id,
          title: s.title,
          lastSeenAt: s.lastSeenAt,
        })),
      },
    };

    if (sessionStatus === "failed") {
      return res.status(500).json({
        ...responsePayload,
        message: "Scraping cycle failed circuit breaker check. Existing active data was preserved untouched.",
      });
    }

    return res.json(responsePayload);
  } catch (error: any) {
    console.error("Fatal error in cron scrape endpoint:", error);
    return res.status(500).json({
      success: false,
      message: "Internal server error executing cron scrape cycle.",
      error: error.message,
    });
  }
});

app.post("/api/internal/cron/sweep-expired", async (req: Request, res: Response) => {
  try {
    const cronSecret = process.env.INTERNAL_CRON_SECRET;
    if (!cronSecret) {
      return res.status(500).json({ error: "Server configuration error: INTERNAL_CRON_SECRET is not set." });
    }
    const incomingAuth = req.headers.authorization ?? "";
    const expectedAuth = `Bearer ${cronSecret}`;
    const incomingBuf = Buffer.from(incomingAuth);
    const expectedBuf = Buffer.from(expectedAuth);

    if (incomingBuf.length !== expectedBuf.length || !timingSafeEqual(incomingBuf, expectedBuf)) {
      return res.status(401).json({ error: "Unauthorized: Invalid or missing cron authentication token." });
    }

    const swept = await sweepExpiredScholarships();
    return res.json({
      success: true,
      timestamp: new Date().toISOString(),
      sweptCount: swept.length,
      sweptScholarships: swept.map((s: any) => ({
        id: s.id,
        title: s.title,
        deadline: s.deadline,
        status: s.status,
      })),
    });
  } catch (error: any) {
    console.error("Error executing manual expiry sweep:", error);
    return res.status(500).json({ success: false, error: error.message });
  }
});

// ==========================================
// Reports API (PostgreSQL)
// ==========================================
app.get("/api/admin/scraper/telemetry", requireAdmin, async (req: Request, res: Response) => {
  try {
    const latestAudit = await db
      .select()
      .from(auditLogs)
      .where(
        or(
          eq(auditLogs.eventType, "SCRAPER_CRON_COMPLETED"),
          eq(auditLogs.eventType, "SCRAPER_DOM_STRUCTURE_ANOMALY"),
          eq(auditLogs.eventType, "SCRAPER_FAILURE")
        )
      )
      .orderBy(desc(auditLogs.createdAt))
      .limit(1);

    if (!latestAudit || latestAudit.length === 0) {
      return res.json({
        hasRun: false,
        message: "No scraping cycles have been recorded yet.",
      });
    }

    const row = latestAudit[0];
    const meta: any = row.metadata || {};

    return res.json({
      hasRun: true,
      lastRunAt: row.createdAt,
      eventType: row.eventType,
      status: meta.status || "unknown",
      totalProcessed: meta.totalProcessed || 0,
      successCount: meta.successCount || 0,
      failedCount: meta.failedCount || 0,
      emptyCriteriaAnomaliesCount: meta.emptyCriteriaAnomaliesCount || 0,
      emptyCriteriaRate: meta.emptyCriteriaRate || 0,
      durationSec: meta.durationSec || 0,
      targetTelemetry: meta.targetTelemetry || [],
    });
  } catch (error: any) {
    console.error("Failed to fetch scraper telemetry:", error);
    return res.status(500).json({ error: "Failed to fetch scraper telemetry" });
  }
});

app.get("/api/reports/stats", requireAdmin, async (req, res) => {
  try {
    const stats = await getDashboardStats();
    const guestStats = await getGuestStats();
    res.json({
      success: true,
      stats: {
        ...stats,
        guestStats,
      },
    });
  } catch (error: any) {
    console.error("Reports stats error:", error);
    res.status(500).json({ message: "Failed to fetch dashboard stats" });
  }
});

app.get("/api/reports/users", requireAdmin, async (req, res) => {
  try {
    const users = await getAllUsers();
    res.json(users);
  } catch (error: any) {
    console.error("Reports users error:", error);
    res.status(500).json({ message: "Failed to fetch users" });
  }
});

// Admin Unresolved Institutions Governance
app.get("/api/admin/institutions/unresolved", requireAdmin, async (req, res) => {
  try {
    const list = await getUnresolvedInstitutions();
    res.json({ success: true, unresolved: list });
  } catch (error: any) {
    console.error("Admin unresolved institutions error:", error);
    res.status(500).json({ success: false, message: "Failed to fetch unresolved institutions" });
  }
});

app.post("/api/admin/institutions/promote", requireAdmin, async (req: AuthRequest, res) => {
  try {
    const result = await promoteUnresolvedToCanonical(req.body);

    // Audit log for legal provenance and student record tracking (Crack 3)
    void logAuditEvent("INSTITUTION_PROMOTED_TO_CANONICAL", {
      userId: req.user?.userId,
      email: req.user?.email,
      ipAddress: req.ip,
      userAgent: req.headers["user-agent"],
      metadata: {
        rawName: req.body.rawName,
        newInstitutionId: result.newInstitution.id,
        newInstitutionCode: result.newInstitution.code,
        newInstitutionName: result.newInstitution.name,
        type: result.newInstitution.type,
        affectedCount: result.affectedCount,
        affectedRecordIds: result.affectedRecordIds,
      },
    });

    res.json({ success: true, ...result });
  } catch (error: any) {
    console.error("Admin promote institution error:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to promote institution" });
  }
});

app.post("/api/admin/institutions/map", requireAdmin, async (req: AuthRequest, res) => {
  try {
    const { rawName, targetInstitutionId } = req.body;
    if (!rawName || !targetInstitutionId) {
      return res.status(400).json({ success: false, message: "Missing required fields: rawName, targetInstitutionId" });
    }

    const result = await mapUnresolvedToExisting(rawName, Number(targetInstitutionId));

    // Audit log for legal provenance and student record tracking (Crack 3)
    void logAuditEvent("INSTITUTION_BULK_MAPPED", {
      userId: req.user?.userId,
      email: req.user?.email,
      ipAddress: req.ip,
      userAgent: req.headers["user-agent"],
      metadata: {
        rawName,
        targetInstitutionId: result.mappedTo.id,
        targetInstitutionCode: result.mappedTo.code,
        targetInstitutionName: result.mappedTo.name,
        affectedCount: result.affectedCount,
        affectedRecordIds: result.affectedRecordIds,
      },
    });

    res.json({ success: true, ...result });
  } catch (error: any) {
    console.error("Admin map institution error:", error);
    res.status(400).json({ success: false, message: error.message || "Failed to map institution" });
  }
});

// ==========================================
// Upload & Transcript Extraction
// ==========================================
app.post("/api/upload", upload.single("document"), (req, res) => {
  if (!req.file) {
    return res.status(400).json({ error: "No document file uploaded" });
  }
  res.json({
    message: "File uploaded successfully",
    fileId: req.file.filename,
    originalName: req.file.originalname,
    filename: req.file.filename,
    path: `/uploads/${req.file.filename}`,
  });
});

app.post("/api/extract", memoryUpload.single("document"), async (req, res) => {
  try {
    let pdfBuffer: Buffer | null = null;

    // Protocol A: Direct in-memory buffer (stateless & multi-replica safe)
    if (req.file && req.file.buffer) {
      pdfBuffer = req.file.buffer;
    } else {
      // Protocol B: Backward-compatibility for in-flight requests with fileId/filePath
      const { fileId, fileName, filePath: rawPath } = req.body || {};
      let targetPath = "";
      if (rawPath) {
        targetPath = path.isAbsolute(rawPath) ? rawPath : path.join(process.cwd(), rawPath);
      } else if (fileId) {
        targetPath = path.join(uploadsDir, fileId);
      } else if (fileName) {
        targetPath = path.join(uploadsDir, fileName);
      }

      if (targetPath && fs.existsSync(targetPath)) {
        try {
          pdfBuffer = fs.readFileSync(targetPath);
          try {
            fs.unlinkSync(targetPath);
          } catch (_) {}
        } catch (readErr: any) {
          return res.status(422).json({
            error: "Uploaded file could not be read. Please re-upload your PDF transcript.",
          });
        }
      } else {
        return res.status(422).json({
          error: "Upload session expired or file not found on instance. Please re-select your PDF transcript.",
          code: "SESSION_EXPIRED",
        });
      }
    }

    if (!pdfBuffer || pdfBuffer.length === 0) {
      return res.status(400).json({
        error: "No PDF file data provided for extraction.",
      });
    }

    // Call Hybrid AI & Deterministic Extraction Engine
    const extractionResult = await extractTranscriptData(pdfBuffer);
    res.json(extractionResult);
  } catch (error: any) {
    console.error("Extraction error:", error);
    res.status(500).json({
      error: "Extraction failed due to an unexpected error. Please input your details manually.",
    });
  }
});

// Centralized Database & System Error Handler with Audit & Observability Telemetry
app.use((err: any, req: Request, res: Response, next: NextFunction) => {
  const errorContext = {
    method: req.method,
    path: req.originalUrl,
    ip: req.ip,
    userAgent: req.headers["user-agent"],
    errorCode: err.code || "UNKNOWN",
    errorMessage: err.message,
    stack: process.env.NODE_ENV !== "production" ? err.stack : undefined,
    timestamp: new Date().toISOString(),
  };

  // Structured Logging for Cloud Logging (GCP / stdout)
  console.error("🚨 [PRODUCTION UNHANDLED EXCEPTION]", JSON.stringify(errorContext, null, 2));

  // Persist critical 500 exceptions to audit_logs for observability
  void logAuditEvent("SYSTEM_UNHANDLED_EXCEPTION", {
    ipAddress: req.ip,
    userAgent: req.headers["user-agent"] as string,
    metadata: {
      path: req.originalUrl,
      method: req.method,
      errorName: err.name,
      errorMessage: err.message,
      code: err.code,
    },
  });

  if (err.type === "entity.too.large" || err.status === 413) {
    return res.status(413).json({
      error: "Payload too large. Maximum allowed size is 500KB.",
      code: "PAYLOAD_TOO_LARGE",
    });
  }

  if (err.code === "57014") {
    // PostgreSQL statement_timeout exceeded
    return res.status(504).json({
      error: "Query execution timed out. Please refine your search filters.",
      code: "QUERY_TIMEOUT",
    });
  }

  if (err.code === "23503") {
    // Foreign key violation
    return res.status(404).json({
      error: "Referenced resource does not exist.",
      code: "NOT_FOUND",
    });
  }

  if (err.code === "23505") {
    // Unique violation
    return res.status(409).json({
      error: "Resource already exists.",
      code: "CONFLICT",
    });
  }

  res.status(500).json({
    error: "An unexpected server error occurred. Our team has been notified.",
    code: "INTERNAL_SERVER_ERROR",
  });
});

// ==========================================
// Vite Middleware / Static Serve
// ==========================================
async function startServer() {
  const isDev = process.env.NODE_ENV !== "production";
  const clientDir = path.resolve("./client");
  const distDir = path.resolve(clientDir, "dist");

  // Explicit API 404 Handler - MUST be placed before Vite / static middlewares to prevent HTML fallthrough
  app.use("/api", (req, res) => {
    res.status(404).json({ success: false, error: "API route not found", path: req.originalUrl });
  });

  let viteInstance: any = null;
  if (isDev) {
    try {
      const { createServer: createViteServer } = await import("vite");
      viteInstance = await createViteServer({
        server: { middlewareMode: true, hmr: false },
        appType: "spa",
        root: clientDir,
      });
      app.use(viteInstance.middlewares);
      console.log("⚡ Vite dev middleware mounted");
    } catch (viteError: any) {
      console.warn("Vite middleware failed, falling back to static files:", viteError.message);
      if (fs.existsSync(distDir)) {
        app.use(express.static(distDir));
        app.get("*", (req, res, next) => {
          if (req.path.startsWith("/api")) return next();
          res.sendFile(path.resolve(distDir, "index.html"));
        });
      }
    }
  } else {
    if (fs.existsSync(distDir)) {
      app.use(express.static(distDir));
      app.get("*", (req, res, next) => {
        if (req.path.startsWith("/api")) return next();
        res.sendFile(path.resolve(distDir, "index.html"));
      });
    }
  }

  // Bind HTTP server immediately so port 3000 opens and health checks pass without delay (Crack 2: Zero-Blocking Boot)
  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`🚀 DreamFund Server with Cloud SQL (PostgreSQL) running on http://0.0.0.0:${PORT}`);

    // Asynchronous background boot reconciliation (Non-blocking)
    setImmediate(async () => {
      // 1. Reconcile past deadlines
      try {
        const initialSwept = await sweepExpiredScholarships();
        if (initialSwept.length > 0) {
          console.log(`🧹 [Expiry Sweep Engine] Boot sweep transitioned ${initialSwept.length} expired scholarship(s) to 'expired'.`);
        }
      } catch (sweepErr: any) {
        console.error("[Expiry Sweep Engine] Boot sweep error:", sweepErr.message);
      }

      // 2. Compile & publish AST versions for any unlinked scholarships
      try {
        const publishedCount = await syncAllUnpublishedScholarships();
        if (publishedCount > 0) {
          console.log(`📜 [AST Rule Compiler] Boot sync compiled & published AST rule trees for ${publishedCount} scraped scholarship(s).`);
        }
      } catch (syncErr: any) {
        console.error("CRITICAL: [AST Rule Compiler] Boot sync error:", syncErr);
        try {
          await db.insert(auditLogs).values({
            eventType: "BOOT_AST_COMPILATION_FAILURE",
            metadata: {
              error: syncErr.message,
              stack: syncErr.stack,
              timestamp: new Date().toISOString(),
              severity: "CRITICAL",
              impact: "Scraped scholarships may remain in uncompiled legacy state.",
            },
          });
        } catch (logErr: any) {
          console.error("FATAL: Failed to write boot failure to audit_logs:", logErr.message);
        }
      }
    });
  });

  server.on("error", (err: any) => {
    if (err.code === "EADDRINUSE") {
      console.error(`FATAL: Port ${PORT} already in use. Exiting cleanly to allow supervisor restart.`);
      process.exit(1);
    }
  });

  const handleShutdown = async (signal: string) => {
    console.log(`[PID:${process.pid}] Received ${signal}. Stopping new requests on port ${PORT} and allowing in-flight requests to drain...`);

    // 1. Close Vite dev server if active
    if (viteInstance && typeof viteInstance.close === "function") {
      try {
        await viteInstance.close();
      } catch (err: any) {
        console.warn(`[PID:${process.pid}] Error closing Vite server:`, err.message);
      }
    }

    // 2. Stop accepting new HTTP requests, but allow current in-flight requests to finish cleanly
    server.close(() => {
      console.log(`[PID:${process.pid}] All in-flight requests completed. HTTP server closed cleanly.`);
      process.exit(0);
    });

    // 3. Graceful 5-second drain window: only force-destroy connections if in-flight operations hang
    setTimeout(() => {
      console.warn(`[PID:${process.pid}] Drain window reached (5s). Force-terminating remaining connections.`);
      if (typeof server.closeAllConnections === "function") {
        server.closeAllConnections();
      }
      process.exit(0);
    }, 5000).unref();
  };

  process.on("SIGTERM", () => handleShutdown("SIGTERM"));
  process.on("SIGINT", () => handleShutdown("SIGINT"));

  process.on("uncaughtException", (err) => {
    console.error(`[PID:${process.pid}] CRITICAL UNCAUGHT EXCEPTION:`, err.message, err.stack);
    process.exit(1);
  });

  process.on("unhandledRejection", (reason: any) => {
    console.error(`[PID:${process.pid}] CRITICAL UNHANDLED REJECTION:`, reason?.message || reason, reason?.stack);
    process.exit(1);
  });
}

startServer();

export default app;
