/**
 * Client API Layer for DreamFund Structured Eligibility Engine
 * Handles guest session token persistence, Bearer JWT fallback, and clean API calls.
 */

const GUEST_SESSION_ID_KEY = "dreamfund_guest_session_id";
const GUEST_SESSION_TOKEN_KEY = "dreamfund_guest_session_token";
const GUEST_PROFILE_ID_KEY = "dreamfund_guest_profile_id";

export function getGuestCredentials() {
  const sessionId = localStorage.getItem(GUEST_SESSION_ID_KEY);
  const sessionToken = localStorage.getItem(GUEST_SESSION_TOKEN_KEY);
  const profileId = localStorage.getItem(GUEST_PROFILE_ID_KEY);
  if (sessionId && sessionToken && profileId && !isNaN(Number(profileId))) {
    return { sessionId, sessionToken, profileId: Number(profileId) };
  }
  return null;
}

export function setGuestCredentials(sessionId, sessionToken, profileId) {
  if (sessionId && sessionToken) {
    localStorage.setItem(GUEST_SESSION_ID_KEY, sessionId);
    localStorage.setItem(GUEST_SESSION_TOKEN_KEY, sessionToken);
    if (profileId) {
      localStorage.setItem(GUEST_PROFILE_ID_KEY, String(profileId));
    }
  }
}

export function clearGuestCredentials() {
  localStorage.removeItem(GUEST_SESSION_ID_KEY);
  localStorage.removeItem(GUEST_SESSION_TOKEN_KEY);
  localStorage.removeItem(GUEST_PROFILE_ID_KEY);
}

export function getAuthHeaders() {
  const headers = {
    "Content-Type": "application/json",
  };

  // 1. Registered user JWT check
  const token = localStorage.getItem("token");
  if (token) {
    headers["Authorization"] = `Bearer ${token}`;
    return headers;
  }

  // 2. Guest session credentials check
  const guest = getGuestCredentials();
  if (guest) {
    headers["x-guest-session-id"] = guest.sessionId;
    headers["x-guest-session-token"] = guest.sessionToken;
  }

  return headers;
}

/**
  * Safely executes fetch and parses JSON responses, preventing SyntaxError: Unexpected token '<' on non-JSON HTML error responses.
  */
async function safeFetchJson(url, options = {}, defaultErrorMessage = "Request failed.", retries = 3) {
  const method = (options.method || "GET").toUpperCase();
  // Strictly prevent duplicate mutations: only idempotent GET requests are allowed to retry
  const isIdempotent = method === "GET";
  const maxAttempts = isIdempotent ? Math.max(1, retries) : 1;

  let lastError;
  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      const mergedOptions = {
        ...options,
        headers: {
          ...(options.headers || {}),
        },
      };

      const res = await fetch(url, mergedOptions);
      const contentType = res.headers.get("content-type") || "";

      if (contentType.includes("application/json")) {
        const data = await res.json();
        if (!res.ok || data.success === false) {
          const rawErr = data.error || data.message || defaultErrorMessage;
          const errMsg = typeof rawErr === "string" ? rawErr : (rawErr?.message || defaultErrorMessage);
          const err = new Error(errMsg);
          err.status = res.status;
          err.statusCode = res.status;
          err.details = data.details;
          throw err;
        }
        return data;
      } else {
        const text = await res.text();
        const lowerText = text.toLowerCase();
        const isHtmlFallback =
          res.redirected ||
          contentType.includes("text/html") ||
          lowerText.includes("<html") ||
          lowerText.includes("<!doctype") ||
          lowerText.includes("starting server") ||
          lowerText.includes("color-scheme");

        if (isIdempotent && isHtmlFallback && attempt < maxAttempts - 1) {
          await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
          continue;
        }

        let message = defaultErrorMessage;
        if (isHtmlFallback) {
          message = "Backend server is warming up. Please click Calculate again in a moment.";
        } else {
          const cleanSnippet = text.replace(/<[^>]*>/g, " ").replace(/\{[^}]*\}/g, " ").replace(/\s+/g, " ").trim().slice(0, 100);
          message = cleanSnippet && !cleanSnippet.includes("color-scheme")
            ? `Server response (${res.status}): ${cleanSnippet}`
            : "Backend server is warming up. Please click Calculate again in a moment.";
        }

        const err = new Error(message);
        err.status = res.status;
        err.statusCode = res.status;
        throw err;
      }
    } catch (err) {
      lastError = err;
      if (isIdempotent && (err.name === "TypeError" || err.status === 502 || err.status === 503 || err.status === 504) && attempt < maxAttempts - 1) {
        await new Promise((resolve) => setTimeout(resolve, 500 * (attempt + 1)));
        continue;
      }
      throw err;
    }
  }
  throw lastError;
}

/**
 * Creates a new guest session on the server
 */
export async function createGuestSession(payload) {
  const data = await safeFetchJson(
    "/api/eligibility/guest-session",
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    },
    "Failed to initialize guest session."
  );

  setGuestCredentials(data.sessionId, data.sessionToken, data.profileId);
  return data;
}

/**
 * Retrieves the current student profile
 */
export async function fetchProfile() {
  const data = await safeFetchJson(
    "/api/eligibility/profile",
    {
      method: "GET",
      headers: getAuthHeaders(),
    },
    "Failed to load profile."
  );
  return data.profile;
}

/**
 * Updates profile metadata
 */
export async function updateProfile(payload) {
  const data = await safeFetchJson(
    "/api/eligibility/profile",
    {
      method: "PUT",
      headers: getAuthHeaders(),
      body: JSON.stringify(payload),
    },
    "Failed to update profile."
  );
  return data.profile;
}

/**
 * Adds an education record to the student profile
 */
export async function addEducation(record) {
  return await safeFetchJson(
    "/api/eligibility/education",
    {
      method: "POST",
      headers: getAuthHeaders(),
      body: JSON.stringify(record),
    },
    "Failed to add education record."
  );
}

/**
 * Deletes an education record from the profile
 */
export async function deleteEducation(educationId) {
  const data = await safeFetchJson(
    `/api/eligibility/education/${educationId}`,
    {
      method: "DELETE",
      headers: getAuthHeaders(),
    },
    "Failed to remove education record."
  );
  return data.profile;
}

/**
 * Executes deterministic scholarship evaluation
 */
export async function fetchEligibilityMatches() {
  return await safeFetchJson(
    "/api/eligibility/matches",
    {
      method: "GET",
      headers: getAuthHeaders(),
    },
    "Failed to evaluate scholarship matches."
  );
}

/**
 * Fetches canonical institution taxonomy records (supports AbortSignal)
 */
export async function fetchInstitutions(query = "", type = "", options = {}) {
  const params = new URLSearchParams();
  if (query) params.append("q", query);
  if (type) params.append("type", type);

  const data = await safeFetchJson(
    `/api/eligibility/institutions?${params.toString()}`,
    { signal: options.signal },
    "Failed to fetch institutions."
  );
  return data.institutions || [];
}

/**
 * Tracks outbound click when user visits the official scholarship portal/details
 */
export async function trackScholarshipClick(scholarshipId, isMatched = true) {
  try {
    const creds = getGuestCredentials();
    const sessionId = creds?.sessionId || "guest_" + Math.random().toString(36).substring(2, 10);
    const token = localStorage.getItem("token");
    let userId = null;
    if (token) {
      try {
        const payload = JSON.parse(atob(token.split(".")[1]));
        userId = payload.userId || null;
      } catch (e) {}
    }

    await fetch("/api/clicks/track", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        scholarshipId: Number(scholarshipId),
        sessionId,
        userId,
        isMatched,
      }),
    });
  } catch (err) {
    // Non-blocking telemetry
    console.debug("Click telemetry silent catch:", err);
  }
}
