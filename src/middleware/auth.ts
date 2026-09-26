import { Request, Response, NextFunction } from "express";
import jwt from "jsonwebtoken";
import { adminAuth } from "../lib/firebase-admin.ts";
import { db } from "../db/index.ts";
import { users } from "../db/schema.ts";
import { eq, or } from "drizzle-orm";

export interface AuthRequest extends Request {
  user?: {
    userId: string | number;
    email: string;
    role: string;
    name?: string;
  };
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith("Bearer ")) {
    return res.status(401).json({ message: "Unauthorized: Missing token" });
  }

  const token = authHeader.split("Bearer ")[1].trim();

  // 1. Try Firebase Auth verification first
  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.user = {
      userId: decodedToken.uid,
      email: decodedToken.email || "",
      role: "user", // Default, validated strictly against DB in requireAdmin
      name: decodedToken.name || undefined,
    };
    return next();
  } catch (firebaseErr) {
    // 2. Fallback to local JWT token
    const jwtSecret = process.env.JWT_SECRET || "0b1eed30ada570d4de4f92d24a48ea04030b3dd91540d3a74eaeca2dc6170653";
    try {
      const decoded: any = jwt.verify(token, jwtSecret);
      req.user = {
        userId: decoded.userId || decoded.id,
        email: decoded.email || "",
        role: decoded.role || "user",
        name: decoded.name || undefined,
      };
      return next();
    } catch (jwtErr) {
      return res.status(401).json({ message: "Invalid or expired token" });
    }
  }
};

export const requireAdmin = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  requireAuth(req, res, async () => {
    if (!req.user || !req.user.userId) {
      return res.status(403).json({ message: "Access denied. Valid user context required." });
    }

    try {
      // Zero-trust verification: always check database for active admin status on every admin request
      const uidCondition = eq(users.uid, String(req.user.userId));
      const isNum = typeof req.user.userId === "number" || !isNaN(Number(req.user.userId));
      const condition = isNum ? or(eq(users.id, Number(req.user.userId)), uidCondition) : uidCondition;

      const userRows = await db
        .select({ id: users.id, role: users.role })
        .from(users)
        .where(condition)
        .limit(1);

      if (userRows.length > 0 && userRows[0].role === "admin") {
        req.user.role = "admin";
        return next();
      }

      return res.status(403).json({ message: "Access denied. Admin role required." });
    } catch (dbErr) {
      console.error("Admin verification database error:", dbErr);
      return res.status(500).json({ message: "Authorization verification failed." });
    }
  });
};
