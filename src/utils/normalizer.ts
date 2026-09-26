/**
 * Strict URL Canonicalizer & Semantic Program Normalizer
 */

export function canonicalizeUrl(rawUrl: string): string {
  if (!rawUrl) return "";
  try {
    let href = rawUrl.trim();
    if (!href.startsWith("http://") && !href.startsWith("https://")) {
      href = `https://${href}`;
    }
    const u = new URL(href);
    // Force HTTPS
    u.protocol = "https:";
    // Lowercase hostname & path
    u.hostname = u.hostname.toLowerCase();
    u.pathname = u.pathname.toLowerCase().replace(/\/+$/, ""); // strip trailing slashes
    
    // Retain page pagination parameter if present, drop tracking/UTM/session params
    const page = u.searchParams.get("page");
    u.search = page ? `?page=${page}` : "";
    u.hash = "";
    
    return u.toString();
  } catch {
    return rawUrl.trim().toLowerCase().replace(/\/+$/, "");
  }
}

/**
 * Normalizes title for secondary semantic deduplication.
 * IMPORTANT: Does NOT strip core product terms (scholarship, bursary, award, fellowship)
 * to avoid false positive collapsing between distinct programs from the same provider!
 */
export function normalizeProgramTitle(title: string): string {
  if (!title) return "";
  return title
    .toLowerCase()
    // Strip year patterns (e.g. 2024, 2025, 2026, 2025/2026, 2025-26, 25/26)
    .replace(/\b20\d{2}(?:\s*[\/-]\s*(?:20)?\d{2})?\b/g, "")
    // Strip intake cycle numbers/words (e.g. intake 1, cycle 2, session 2025)
    .replace(/\b(?:intake|cycle|session|batch)\s*\d*\b/g, "")
    // Strip extra whitespace and non-alphanumeric chars
    .replace(/[^a-z0-9]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
