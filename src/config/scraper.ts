/**
 * Scraper Configuration & Cadence Definition
 * Single Source of Truth for recurring scrape schedules, circuit breakers, and stale data thresholds.
 */
export const SCRAPER_CONFIG = {
  // Cadence definition
  cadenceDays: 7,               // 7-day recurring cycle (Weekly)
  staleMultiplier: 2,           // 2 missed cycles = stale (14 days)

  // Circuit breaker safeguards
  minExpectedListings: 1,       // If 0 listings parsed, trip circuit breaker (DOM changed / maintenance)
  maxFailRateThreshold: 0.5,    // If >50% items fail during a run, trip circuit breaker

  // Network parameters
  requestTimeoutMs: 15000,
  minJitterDelayMs: 1000,       // Minimum throttle delay between requests
  maxJitterDelayMs: 2500,       // Maximum throttle delay with random jitter to defeat bot-fingerprinting

  // Derived cutoff date — strictly zero magic numbers in DB queries
  get staleCutoffDate(): Date {
    const staleDurationMs = this.cadenceDays * this.staleMultiplier * 24 * 60 * 60 * 1000;
    return new Date(Date.now() - staleDurationMs);
  },
};
