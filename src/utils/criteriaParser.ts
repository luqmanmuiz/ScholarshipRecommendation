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
  let minAge: number | null = null;
  let maxAge: number | null = null;
  let nationality: string[] | null = null;
  let maxHouseholdIncome: number | null = null;
  let b40Required = false;
  let b40M40Eligible = false;
  const academicRequirements: AcademicGradeRequirement[] = [];
  const qualitativeTerms: string[] = [];

  // ==========================================
  // 1. GPA & SCALE DETECTION
  // ==========================================

  // Check for non-standard scales like 8/80 out of 10/100 (Indonesian / percentage scale)
  const nonStandardScaleMatch = text.match(
    /(?:GPA|CGPA|score|grade)\s*(?:of\s*)?(\d+(?:\.\d+)?)\s*(?:\/\s*(\d+))?\s*out of\s*(\d+(?:\.\d+)?)\s*(?:\/\s*(\d+))?/i
  );

  const outOfScaleMatch = text.match(
    /(?:minimum\s*)?(?:GPA|CGPA)\s*(?:of\s*)?(\d+(?:\.\d+)?)\s*(?:out of|\/)\s*(\d+(?:\.\d+)?)/i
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
    // Standard CGPA match (e.g. CGPA 3.50 Above, minimum CGPA of 3.0)
    const standardGpaMatch = text.match(
      /(?:(?:C?GPA|PNGK)\s*(?:of\s*|is\s*|at\s*least\s*|minimum\s*)?(\d\.\d{1,2})|\b(\d\.\d{1,2})\s*(?:and\s*above|above|or\s*higher)?\s*(?:C?GPA|PNGK))/i
    );

    if (standardGpaMatch) {
      const gpaNum = parseFloat(standardGpaMatch[1] || standardGpaMatch[2]);
      if (!isNaN(gpaNum) && gpaNum <= 4.0 && gpaNum >= 1.0) {
        gpaScale = "4.0";
        minGpa = gpaNum;
        rawGpaStatement = standardGpaMatch[0].trim();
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
  // 3. INCOME & B40/M40 THRESHOLD DETECTION
  // ==========================================

  const incomeMatch = text.match(
    /(?:household\s*income|gross\s*income|pendapatan|income)\s*(?:of\s*)?(?:RM|MYR)?\s*([\d,]+(?:\.\d{2})?)\s*(?:and\s*below|or\s*less|below|maximum)/i
  );
  if (incomeMatch) {
    const numericStr = incomeMatch[1].replace(/,/g, "");
    const parsedIncome = parseFloat(numericStr);
    if (!isNaN(parsedIncome) && parsedIncome > 0) {
      maxHouseholdIncome = parsedIncome;
    }
  }

  if (/B40\s*(?:&|and)?\s*M40/i.test(text)) {
    b40M40Eligible = true;
  } else if (/\bB40\b/i.test(text)) {
    b40Required = true;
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
