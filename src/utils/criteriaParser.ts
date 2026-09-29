/**
 * Structured Criteria Parser
 * Parses raw scholarship eligibility criteria text into strongly-typed,
 * normalized rules with scale detection for GPA, age brackets, income thresholds,
 * nationality constraints, and 3-tier evaluation classification.
 *
 * 3 Tiers:
 * - deterministic: Pure hard criteria only (CGPA, Age, Income, Nationality) with no subjective reviews.
 * - hybrid: Hard criteria present + subjective/qualitative review items (e.g. Leadership, Financial Need).
 * - qualitative: No hard gate filters; purely subjective assessment (e.g. Gates Cambridge).
 */

export interface AcademicGradeRequirement {
  level: "SPM" | "STPM" | "A-Levels" | "Degree" | "Diploma" | "General";
  detail: string;
  minGpa?: number;
}

export interface StructuredCriteria {
  evaluationTier: "deterministic" | "hybrid" | "qualitative";
  hasHardCriteria: boolean;
  minGpa?: number | null;
  gpaScale: "4.0" | "10.0" | "100%" | "non-standard" | "none";
  rawGpaStatement?: string | null;
  hasDeanListRequirement?: boolean;
  minAge?: number | null;
  maxAge?: number | null;
  nationality?: string[] | null;
  maxHouseholdIncome?: number | null;
  b40Required?: boolean;
  b40M40Eligible?: boolean;
  academicRequirements?: AcademicGradeRequirement[];
  qualitativeTerms?: string[];
}

export function parseRawCriteria(rawText: string | null | undefined): StructuredCriteria {
  if (!rawText || rawText.trim() === "") {
    return {
      evaluationTier: "qualitative",
      hasHardCriteria: false,
      minGpa: null,
      gpaScale: "none",
      hasDeanListRequirement: false,
      minAge: null,
      maxAge: null,
      nationality: null,
      maxHouseholdIncome: null,
      b40Required: false,
      b40M40Eligible: false,
      academicRequirements: [],
      qualitativeTerms: [],
    };
  }

  const text = rawText.replace(/\r\n/g, "\n");
  // Normalize concatenated numbered lists like "1. Item 12. Item 23. Item 3"
  const normalizedText = text
    .replace(/([^\n\d])(\d+[\.\)]\s+)/g, "$1\n$2")
    .replace(/([a-zA-Z])(\d+\.\s+)/g, "$1\n$2");

  const lines = normalizedText
    .split("\n")
    .map((l) => l.replace(/^\d+[\.\)]\s*/, "").trim())
    .filter(Boolean);

  let minGpa: number | null = null;
  let gpaScale: StructuredCriteria["gpaScale"] = "none";
  let rawGpaStatement: string | null = null;
  let hasDeanListRequirement = false;
  let minAge: number | null = null;
  let maxAge: number | null = null;
  let nationality: string[] | null = null;
  let maxHouseholdIncome: number | null = null;
  let b40Required = false;
  let b40M40Eligible = false;
  const academicRequirements: AcademicGradeRequirement[] = [];
  const qualitativeTerms: string[] = [];

  // ==========================================
  // 1. GPA, SCALE & ACADEMIC MERIT DETECTION
  // ==========================================

  // Check for Dean's List / Anugerah Dekan requirement (Crack 1: Academic Honor Guard)
  if (/(?:dean'?s\s*list|anugerah\s*dekan|senarai\s*dekan)/i.test(text)) {
    hasDeanListRequirement = true;
    qualitativeTerms.push("Dean's List / Anugerah Dekan Academic Excellence Verification");
  }

  // Check for non-standard scales like 8/80 out of 10/100 (Indonesian / percentage scale)
  const nonStandardScaleMatch = text.match(
    /(?:GPA|CGPA|PNGK|HPNM|score|grade)\s*(?:of\s*)?(\d+(?:\.\d+)?)\s*(?:\/\s*(\d+))?\s*out of\s*(\d+(?:\.\d+)?)\s*(?:\/\s*(\d+))?/i
  );

  const outOfScaleMatch = text.match(
    /(?:minimum|sekurang-kurangnya\s*)?(?:GPA|CGPA|PNGK|HPNM)\s*(?:of\s*|is\s*|adalah\s*)?(\d+(?:\.\d+)?)\s*(?:out of|\/)\s*(\d+(?:\.\d+)?)/i
  );

  if (nonStandardScaleMatch) {
    const rawVal = parseFloat(nonStandardScaleMatch[1]);
    const outOf = parseFloat(nonStandardScaleMatch[3]);
    rawGpaStatement = nonStandardScaleMatch[0].trim();
    if (outOf === 4 || outOf === 4.0) {
      gpaScale = "4.0";
      minGpa = rawVal;
    } else if (outOf === 10 || outOf === 100) {
      gpaScale = outOf === 10 ? "10.0" : "100%";
      // Map to 4.0 scale: (8 / 10) * 4.0 = 3.2
      minGpa = parseFloat(((rawVal / outOf) * 4.0).toFixed(2));
    } else {
      gpaScale = "non-standard";
      minGpa = rawVal;
    }
  } else if (outOfScaleMatch) {
    const rawVal = parseFloat(outOfScaleMatch[1]);
    const outOf = parseFloat(outOfScaleMatch[2]);
    rawGpaStatement = outOfScaleMatch[0].trim();
    if (outOf === 4 || outOf === 4.0) {
      gpaScale = "4.0";
      minGpa = rawVal;
    } else if (outOf === 10 || outOf === 100) {
      gpaScale = outOf === 10 ? "10.0" : "100%";
      minGpa = parseFloat(((rawVal / outOf) * 4.0).toFixed(2));
    } else {
      gpaScale = "non-standard";
      minGpa = rawVal;
    }
  } else {
    // Malaysian & Standard CGPA/PNGK/HPNM matching (e.g. "PNGK sekurang-kurangnya 3.00", "Minimum PNGK 3.50", "HPNM 3.20")
    const standardGpaMatch = text.match(
      /(?:(?:C?GPA|PNGK|HPNM)\s*(?:of\s*|is\s*|at\s*least\s*|minimum\s*|sekurang-kurangnya\s*|setinggi\s*|:|adalah\s*)?(\d\.\d{1,2})|\b(\d\.\d{1,2})\s*(?:and\s*above|above|or\s*higher|ke\s*atas)?\s*(?:C?GPA|PNGK|HPNM))/i
    );

    if (standardGpaMatch) {
      const gpaNum = parseFloat(standardGpaMatch[1] || standardGpaMatch[2]);
      if (!isNaN(gpaNum) && gpaNum <= 4.0 && gpaNum >= 1.0) {
        gpaScale = "4.0";
        minGpa = gpaNum;
        rawGpaStatement = standardGpaMatch[0].trim();
      }
    } else {
      // UK Honours Degree Classifications (e.g. First Class Honours, Second Class Upper / 2:1)
      if (/(?:first\s*class\s*hon(?:our)?s|kelas\s*pertama)/i.test(text)) {
        minGpa = 3.67;
        gpaScale = "4.0";
        rawGpaStatement = "First Class Honours (Equiv. CGPA ≥ 3.67)";
      } else if (/(?:second\s*class\s*(?:upper|\(?2:1\)?)|kelas\s*kedua\s*atas|2:1\s*honours)/i.test(text)) {
        minGpa = 3.00;
        gpaScale = "4.0";
        rawGpaStatement = "Second Class Upper (2:1 / Equiv. CGPA ≥ 3.00)";
      }
    }
  }

  // ==========================================
  // 2. AGE DETECTION
  // ==========================================

  const agedAndBelowMatch = text.match(
    /aged\s*(\d{2})\s*(?:and|or)\s*(?:below|under)/i
  );
  const underAgeMatch = text.match(
    /(?:under|below|maximum|not\s*more\s*than|aged\s*below|less\s*than)\s*(\d{2})\s*(?:years|yrs)?(?:\s*of\s*age|\s*old)?/i
  );
  const ageBetweenMatch = text.match(
    /(?:aged|between)\s*(\d{2})\s*(?:-|to|and)\s*(\d{2})\s*years\s*old/i
  );

  if (agedAndBelowMatch) {
    maxAge = parseInt(agedAndBelowMatch[1], 10);
  } else if (underAgeMatch) {
    maxAge = parseInt(underAgeMatch[1], 10);
  }

  if (ageBetweenMatch) {
    minAge = parseInt(ageBetweenMatch[1], 10);
    maxAge = parseInt(ageBetweenMatch[2], 10);
  }

  // ==========================================
  // 3. INCOME & B40/M40 THRESHOLD DETECTION (Crack 1: Bilingual Extraction)
  // ==========================================

  // Pattern A: Qualifier BEFORE numeric value (e.g. "tidak melebihi RM4,850", "income below RM 4850", "earnings under RM4,850", "income ceiling RM5,000")
  const qualifierBeforeMatch = text.match(
    /(?:pendapatan(?:\s*isi\s*rumah)?|household\s*(?:income|earnings)|gross\s*income|family\s*income|gaji(?:\s*ibu\s*bapa|\s*kasar)?)\s*(?:of\s*)?(?:tidak\s*(?:melebihi|lebih)|kurang\s*daripada|di\s*bawah|bawah|below|under|less\s*than|not\s*(?:exceeding|more\s*than)|up\s*to|maximum|ceiling(?:\s*(?:of|is))?)\s*(?:RM|MYR)?\s*([\d,]+(?:\.\d{2})?)/i
  );

  // Pattern B: Qualifier AFTER numeric value (e.g. "household income of RM 5,000 and below", "RM4,850 sebulan ke bawah")
  const qualifierAfterMatch = text.match(
    /(?:pendapatan(?:\s*isi\s*rumah)?|household\s*(?:income|earnings)|gross\s*income|family\s*income)\s*(?:of\s*)?(?:RM|MYR)?\s*([\d,]+(?:\.\d{2})?)\s*(?:sebulan\s*)?(?:dan\s*ke\s*bawah|ke\s*bawah|tidak\s*melebihi|and\s*below|or\s*less|below|under|maximum)/i
  );

  // Pattern C: Compact prefix (e.g. "≤ RM 4,850" or "<= RM5000" or "ceiling: RM5,000")
  const compactMatch = text.match(
    /(?:income|pendapatan)[^\n\r\d]{1,30}(?:<=|≤|ceiling\s*:?)\s*(?:RM|MYR)?\s*([\d,]+(?:\.\d{2})?)/i
  );

  const matchedIncome = qualifierBeforeMatch || qualifierAfterMatch || compactMatch;

  if (matchedIncome) {
    const numericStr = matchedIncome[1].replace(/,/g, "");
    const parsedIncome = parseFloat(numericStr);
    if (!isNaN(parsedIncome) && parsedIncome > 0) {
      maxHouseholdIncome = parsedIncome;
    }
  }

  if (/B40\s*(?:&|and)?\s*M40/i.test(text)) {
    b40M40Eligible = true;
  } else if (/\bB40\b/i.test(text)) {
    b40Required = true;
    // DOSM Malaysian Standard B40 household income threshold fallback if no explicit amount given
    if (!maxHouseholdIncome) {
      maxHouseholdIncome = 4850;
    }
  }

  // ==========================================
  // 4. NATIONALITY DETECTION
  // ==========================================

  if (/Malaysian\s*citizen|warganegara\s*Malaysia|Malaysian\s*resident/i.test(text)) {
    nationality = ["Malaysian"];
  } else if (/ASEAN\s*citizens?\s*\((?:excl|excluding)\s*Indonesia\)/i.test(text)) {
    nationality = ["ASEAN (excl Indonesia)"];
  } else if (/ASEAN\s*citizens?|ASEAN\s*countries/i.test(text)) {
    nationality = ["ASEAN"];
  } else if (/Nationality\s*from\s*:\s*([^\n\r]+)/i.test(text)) {
    const natMatch = text.match(/Nationality\s*from\s*:\s*([^\n\r]+)/i);
    if (natMatch) {
      nationality = natMatch[1].split(/[,/]/).map((s) => s.trim()).filter(Boolean);
    }
  }

  // ==========================================
  // 5. ACADEMIC GRADE BREAKDOWN (SPM, STPM, A-Levels)
  // ==========================================

  lines.forEach((line) => {
    if (/\bSPM\b/i.test(line)) {
      academicRequirements.push({ level: "SPM", detail: line });
    } else if (/\bSTPM\b/i.test(line)) {
      academicRequirements.push({ level: "STPM", detail: line });
    } else if (/\bA-Levels?\b/i.test(line)) {
      academicRequirements.push({ level: "A-Levels", detail: line });
    }
  });

  // ==========================================
  // 6. QUALITATIVE TERMS & 3-TIER DETERMINATION
  // ==========================================

  const qualitativeKeywords = [
    "intellectual ability",
    "leadership",
    "improving the lives of others",
    "extracurricular",
    "extra-curricular",
    "academic performance",
    "english proficiency",
    "written english",
    "verbal and written",
    "financial assistance",
    "full time",
    "not hold any other",
    "not be holding any other",
    "active in sports",
    "clean disciplinary",
    "unconditional offer",
    "interview",
    "essay",
    "personal statement",
    "community service",
  ];

  const seenTerms = new Set<string>();
  lines.forEach((line) => {
    const trimmed = line.trim();
    if (!trimmed || trimmed.length < 5) return;
    const lower = trimmed.toLowerCase();

    for (const kw of qualitativeKeywords) {
      if (lower.includes(kw)) {
        // Normalize punctuation & whitespace for strict deduplication
        const normalized = lower.replace(/[^\w\s]/g, "").replace(/\s+/g, " ").trim();
        if (!seenTerms.has(normalized)) {
          seenTerms.add(normalized);
          qualitativeTerms.push(trimmed);
        }
        break;
      }
    }
  });

  const hasHardCriteria =
    minGpa !== null ||
    maxAge !== null ||
    minAge !== null ||
    nationality !== null ||
    maxHouseholdIncome !== null ||
    b40Required ||
    b40M40Eligible;

  let evaluationTier: StructuredCriteria["evaluationTier"] = "qualitative";
  if (hasHardCriteria) {
    evaluationTier = qualitativeTerms.length > 0 ? "hybrid" : "deterministic";
  } else {
    evaluationTier = "qualitative";
  }

  return {
    evaluationTier,
    hasHardCriteria,
    minGpa,
    gpaScale,
    rawGpaStatement,
    minAge,
    maxAge,
    nationality,
    maxHouseholdIncome,
    b40Required,
    b40M40Eligible,
    academicRequirements,
    qualitativeTerms,
  };
}
