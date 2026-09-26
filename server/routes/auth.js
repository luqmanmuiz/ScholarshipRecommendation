const express = require("express");
const jwt = require("jsonwebtoken");
const mongoose = require("mongoose");
const User = require("../models/User");
const auth = require("../middleware/auth");
const router = express.Router();

const JWT_SECRET = process.env.JWT_SECRET || "dreamfund-jwt-secret-key-2025";

// In-memory fallback admin user
const fallbackAdmin = {
  _id: "650000000000000000000001",
  name: "System Administrator",
  email: "admin@dreamfund.com",
  role: "admin",
  lastLogin: new Date()
};

// @route   POST /api/auth/login
// @desc    Login user (Admin Only)
// @access  Public (with rate limiting)
router.post("/login", async (req, res) => {
  try {
    const { email, password } = req.body;

    // Validation
    if (!email || !password) {
      return res
        .status(400)
        .json({ message: "Please provide email and password" });
    }

    const cleanEmail = email.toLowerCase().trim();

    // Check if database is connected
    if (mongoose.connection.readyState === 1) {
      try {
        const user = await User.findOne({ email: cleanEmail });

        if (user) {
          if (user.role !== "admin") {
            return res.status(403).json({ message: "Access denied. Admin role required." });
          }

          const isMatch = await user.comparePassword(password);
          if (!isMatch) {
            return res.status(401).json({ message: "Invalid credentials" });
          }

          await user.updateLastLogin();

          const token = jwt.sign(
            { userId: user._id, email: user.email, role: user.role },
            JWT_SECRET,
            { expiresIn: "7d" }
          );

          return res.json({
            token,
            user: {
              id: user._id,
              name: user.name,
              email: user.email,
              role: user.role,
            },
          });
        }
      } catch (dbErr) {
        console.warn("User lookup error:", dbErr.message);
      }
    }

    return res.status(401).json({ message: "Invalid credentials" });
  } catch (error) {
    console.error("Login error:", error);
    res.status(500).json({ message: "Server error during login" });
  }
});

// @route   GET /api/auth/me
// @desc    Get current authenticated user
// @access  Private
router.get("/me", auth, async (req, res) => {
  try {
    if (mongoose.connection.readyState === 1) {
      try {
        const user = await User.findById(req.user.userId).select("-password");
        if (user) {
          return res.json({
            user: {
              id: user._id,
              name: user.name,
              email: user.email,
              role: user.role,
              lastLogin: user.lastLogin,
            },
          });
        }
      } catch (dbErr) {
        console.warn("MongoDB query error in /me, falling back:", dbErr.message);
      }
    }

    // Return authenticated user from token or fallback admin
    res.json({
      user: {
        id: req.user.userId || fallbackAdmin._id,
        name: fallbackAdmin.name,
        email: req.user.email || fallbackAdmin.email,
        role: req.user.role || fallbackAdmin.role,
        lastLogin: fallbackAdmin.lastLogin,
      },
    });
  } catch (error) {
    console.error("Get user error:", error);
    res.status(500).json({ message: "Server error" });
  }
});

module.exports = router;
