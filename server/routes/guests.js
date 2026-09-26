const express = require('express');
const router = express.Router();
const Guest = require('../models/Guest');
const GuestAnalytics = require('../models/GuestAnalytics');

const mongoose = require('mongoose');

// Initialize analytics singleton in database
async function initializeAnalytics() {
  if (!mongoose.connection || mongoose.connection.readyState !== 1) {
    return null;
  }
  try {
    let analytics = await GuestAnalytics.findById('guest_analytics_singleton');
    if (!analytics) {
      analytics = new GuestAnalytics({ _id: 'guest_analytics_singleton' });
      await analytics.save();
    }
    return analytics;
  } catch (error) {
    return null;
  }
}

// Helper function to generate unique share ID
function generateShareId() {
  return 'guest_' + Math.random().toString(36).substring(2, 15) + 
         Math.random().toString(36).substring(2, 15);
}

// Reset daily counter at midnight
async function resetDailyCounter() {
  if (!mongoose.connection || mongoose.connection.readyState !== 1) {
    return;
  }
  try {
    const today = new Date().toDateString();
    const analytics = await GuestAnalytics.findById('guest_analytics_singleton');
    
    if (analytics && analytics.lastResetDate !== today) {
      // Save previous day's stats to history
      await GuestAnalytics.findByIdAndUpdate(
        'guest_analytics_singleton',
        {
          createdToday: 0,
          lastResetDate: today,
          $push: {
            dailyHistory: {
              date: analytics.lastResetDate,
              created: analytics.createdToday,
              expired: 0,
              timestamp: new Date()
            }
          }
        }
      );
    }
  } catch (error) {
    // quiet catch
  }
}

// Run daily counter reset every minute
setInterval(resetDailyCounter, 60 * 1000);

const memoryGuests = new Map();

// POST /api/guests/create - Create a new guest profile
router.post('/create', async (req, res) => {
  try {
    const { name, cgpa, program } = req.body;
    
    // Generate a unique share ID
    const shareId = generateShareId();
    const guestObj = {
      shareId,
      name: name || 'Student',
      cgpa: parseFloat(cgpa) || 0,
      program: program || 'General Studies',
      expiresAt: new Date(Date.now() + (35 * 24 * 60 * 60 * 1000))
    };

    memoryGuests.set(shareId, guestObj);

    if (mongoose.connection && mongoose.connection.readyState === 1) {
      try {
        await Guest.create(guestObj);
        await GuestAnalytics.findByIdAndUpdate(
          'guest_analytics_singleton',
          { 
            $inc: { 
              totalCreated: 1,
              createdToday: 1
            }
          }
        );
      } catch (dbErr) {
        console.warn('MongoDB guest creation failed, saved to memory:', dbErr.message);
      }
    }
    
    res.json({ 
      success: true, 
      shareId,
      profile: {
        name: guestObj.name,
        cgpa: guestObj.cgpa,
        program: guestObj.program
      }
    });
  } catch (error) {
    console.error('Error creating guest profile:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to create guest profile',
      message: error.message
    });
  }
});

// GET /api/guests/:shareId - Get guest profile by shareId
router.get('/:shareId', async (req, res) => {
  try {
    const { shareId } = req.params;
    let profile = null;

    if (mongoose.connection && mongoose.connection.readyState === 1) {
      try {
        profile = await Guest.findOne({ shareId });
      } catch (dbErr) {
        // fallback
      }
    }

    if (!profile) {
      profile = memoryGuests.get(shareId);
    }
    
    if (!profile) {
      return res.status(404).json({ 
        success: false, 
        error: 'Profile not found or expired' 
      });
    }
    
    res.json({ 
      success: true, 
      profile: {
        name: profile.name,
        cgpa: profile.cgpa,
        program: profile.program
      }
    });
  } catch (error) {
    console.error('Error fetching guest profile:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to fetch guest profile',
      message: error.message
    });
  }
});

async function getGuestAnalyticsStats() {
  try {
    await resetDailyCounter();
    const analytics = await GuestAnalytics.findById('guest_analytics_singleton');
    const activeNow = await Guest.countDocuments({ 
      expiresAt: { $gt: new Date() } 
    });
    return {
      totalCreated: analytics?.totalCreated || 0,
      totalExpired: analytics?.totalExpired || 0,
      createdToday: analytics?.createdToday || 0,
      activeNow: activeNow || 0,
      lastResetDate: analytics?.lastResetDate || new Date().toDateString(),
      dailyHistory: analytics?.dailyHistory || []
    };
  } catch (err) {
    return {
      totalCreated: 0,
      totalExpired: 0,
      createdToday: 0,
      activeNow: 0,
      lastResetDate: new Date().toDateString(),
      dailyHistory: []
    };
  }
}

// GET /api/guests/analytics/stats - Get guest analytics (Admin only)
router.get('/analytics/stats', async (req, res) => {
  try {
    const stats = await getGuestAnalyticsStats();
    res.json({
      success: true,
      analytics: stats
    });
  } catch (error) {
    console.error('Error fetching guest analytics:', error);
    res.status(500).json({ 
      success: false, 
      error: 'Failed to fetch analytics',
      message: error.message
    });
  }
});

router.getGuestAnalyticsStats = getGuestAnalyticsStats;
module.exports = router;
