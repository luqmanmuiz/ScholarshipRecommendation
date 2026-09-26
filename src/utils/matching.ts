import { parseRawCriteria, StructuredCriteria } from "./criteriaParser.ts";

export function normalize(text: string): string {
  if (!text) return "";
  return String(text).toLowerCase().trim();
}

export function filterValidCourses(courses: string[]): string[] {
  if (!Array.isArray(courses)) return [];
  return courses
    .map((c) => String(c).trim())
    .filter((c) => c.length > 0 && !c.toLowerCase().includes("http"));
}

export interface StudentProfileInput {
  cgpa: number;
  program?: string;
  age?: number;
  nationality?: string;
  householdCategory?: "B40" | "M40" | "T20" | "All" | "";
  householdIncome?: number;
}

export interface MatchResult {
  isMatch: boolean;
  tier: "deterministic" | "hybrid" | "qualitative";
  matchScore: number;
  positiveReasons: string[];
  disqualifiers: string[];
  qualitativeTerms: string[];
  reason?: string;
  reasons: string[];
  scholarship: any;
}

export function matchScholarship(
  scholarship: any,
  studentOrCgpa: number | StudentProfileInput,
  legacyProgram?: string
): MatchResult {
  // Support both legacy signature (scholarship, cgpa, program) and new signature (scholarship, studentProfile)
  let student: StudentProfileInput;
  if (typeof studentOrCgpa === "number") {
    student = {
      cgpa: studentOrCgpa,
      program: legacyProgram || "",
      age: 21,
      nationality: "Malaysian",
      householdCategory: "All",
    };
  } else {
    student = {
      cgpa: Number(studentOrCgpa.cgpa) || 0,
      program: studentOrCgpa.program || "",
      age: studentOrCgpa.age !== undefined && studentOrCgpa.age !== null ? Number(studentOrCgpa.age) : 21,
      nationality: studentOrCgpa.nationality || "Malaysian",
      householdCategory: studentOrCgpa.householdCategory || "All",
      householdIncome: studentOrCgpa.householdIncome ? Number(studentOrCgpa.householdIncome) : undefined,
    };
  }

  const normProgram = normalize(student.program || "");
  const positiveReasons: string[] = [];
  const disqualifiers: string[] = [];

  // Extract structured criteria
  const sc: StructuredCriteria =
    scholarship.structuredCriteria && Object.keys(scholarship.structuredCriteria).length > 0
      ? scholarship.structuredCriteria
      : parseRawCriteria(scholarship.criteriaRaw);

  // 1. Deadline Check
  const now = new Date();
  const hasDeadline = scholarship.deadline != null && scholarship.deadline !== "";
  const deadlineDate = hasDeadline ? new Date(scholarship.deadline) : null;
  const isExpired = deadlineDate ? deadlineDate < now : false;

  if (isExpired) {
    const dlStr = deadlineDate ? deadlineDate.toLocaleDateString("en-MY") : "passed";
    disqualifiers.push(`Application deadline has expired (${dlStr})`);
    return {
      isMatch: false,
      tier: sc.evaluationTier || "deterministic",
      matchScore: 0,
      positiveReasons: [],
      disqualifiers,
      qualitativeTerms: sc.qualitativeTerms || [],
      reason: "expired",
      reasons: disqualifiers,
      scholarship,
    };
  }

  // 2. Study Levels Check
  const studyLevels = Array.isArray(scholarship.studyLevels) ? scholarship.studyLevels : [];
  const hasValidStudyLevel =
    studyLevels.length === 0 ||
    studyLevels.some((level: string) => {
      const l = String(level).toLowerCase();
      return (
        l.includes("diploma") ||
        l.includes("degree") ||
        l.includes("bachelor") ||
        l.includes("undergraduate") ||
        l.includes("pre-university") ||
        l.includes("foundation") ||
        l.includes("all")
      );
    });

  if (!hasValidStudyLevel) {
    disqualifiers.push(
      `Study level mismatch (Requires: ${studyLevels.join(", ") || "Postgraduate/Other"})`
    );
  } else if (studyLevels.length > 0) {
    positiveReasons.push(`Open to tertiary level (${studyLevels.slice(0, 2).join(", ")})`);
  }

  // 3. GPA & Scale Check
  const targetMinGpa =
    sc.minGpa !== undefined && sc.minGpa !== null
      ? sc.minGpa
      : typeof scholarship.minGpa === "number"
      ? scholarship.minGpa
      : 0;

  if (targetMinGpa > 0) {
    if (student.cgpa >= targetMinGpa) {
      positiveReasons.push(
        `CGPA ${student.cgpa.toFixed(2)} meets academic benchmark (min ${targetMinGpa.toFixed(2)})`
      );
    } else {
      disqualifiers.push(
        `CGPA ${student.cgpa.toFixed(2)} is below minimum requirement (${targetMinGpa.toFixed(2)})`
      );
    }
  } else {
    positiveReasons.push(`No strict minimum CGPA barrier specified`);
  }

  // 4. Age Check
  if (student.age !== undefined && student.age !== null) {
    if (sc.maxAge && student.age > sc.maxAge) {
      disqualifiers.push(
        `Age ${student.age} exceeds maximum age limit (${sc.maxAge} years old)`
      );
    } else if (sc.maxAge && student.age <= sc.maxAge) {
      positiveReasons.push(`Age ${student.age} is within eligible limit (≤ ${sc.maxAge} years)`);
    }

    if (sc.minAge && student.age < sc.minAge) {
      disqualifiers.push(
        `Age ${student.age} is below minimum age requirement (${sc.minAge} years old)`
      );
    }
  }

  // 5. Nationality Check
  if (sc.nationality && sc.nationality.length > 0 && student.nationality) {
    const studentNatLower = student.nationality.toLowerCase();
    const isMalaysianOnly = sc.nationality.some((n) => n.toLowerCase().includes("malaysian"));
    const isAsean = sc.nationality.some((n) => n.toLowerCase().includes("asean"));

    if (isMalaysianOnly && studentNatLower !== "malaysian") {
      disqualifiers.push(`Restricted to Malaysian citizens only`);
    } else if (isAsean && !["malaysian", "asean", "indonesia", "singapore", "thailand", "vietnam"].includes(studentNatLower)) {
      disqualifiers.push(`Restricted to ASEAN citizens`);
    } else {
      positiveReasons.push(`Citizenship requirement satisfied (${student.nationality})`);
    }
  }

  // 6. Household Income / B40 Check
  if (sc.b40Required) {
    if (student.householdCategory === "M40" || student.householdCategory === "T20" || (student.householdIncome && student.householdIncome > 5250)) {
      disqualifiers.push(`Strictly restricted to B40 household category`);
    } else if (student.householdCategory === "B40" || (student.householdIncome && student.householdIncome <= 5250)) {
      positiveReasons.push(`B40 household requirement verified`);
    }
  } else if (sc.b40M40Eligible) {
    if (student.householdCategory === "T20" || (student.householdIncome && student.householdIncome > 11819)) {
      disqualifiers.push(`Restricted to B40/M40 income brackets (T20 excluded)`);
    } else if (student.householdCategory === "B40" || student.householdCategory === "M40") {
      positiveReasons.push(`Household income bracket (${student.householdCategory}) is eligible`);
    }
  }

  if (sc.maxHouseholdIncome && student.householdIncome) {
    if (student.householdIncome > sc.maxHouseholdIncome) {
      disqualifiers.push(
        `Household income RM${student.householdIncome.toLocaleString()} exceeds ceiling (max RM${sc.maxHouseholdIncome.toLocaleString()})`
      );
    } else {
      positiveReasons.push(
        `Household income RM${student.householdIncome.toLocaleString()} within cap (≤ RM${sc.maxHouseholdIncome.toLocaleString()})`
      );
    }
  }

  // 7. Program / Eligible Courses Check
  const courses = Array.isArray(scholarship.eligibleCourses)
    ? scholarship.eligibleCourses
    : Array.isArray(scholarship.eligible_courses)
    ? scholarship.eligible_courses
    : [];
  const validCourses = filterValidCourses(courses);
  const hasCourseConstraint = validCourses.length > 0;

  const isOpenToAll =
    !hasCourseConstraint ||
    validCourses.every((c) => {
      const cc = normalize(c);
      return (
        cc === "all disciplines / general" ||
        cc === "all disciplines" ||
        cc === "all fields" ||
        cc === "all fields of study" ||
        cc === "all programmes" ||
        cc === "all courses" ||
        cc === "general"
      );
    });

  let programOk = isOpenToAll || !normProgram;

  if (!programOk) {
    const cleanStudentField = normProgram
      .replace(/bachelor(\s+of)?/g, "")
      .replace(/diploma(\s+in)?/g, "")
      .replace(/\(hons\.?\)/g, "")
      .replace(/degree/g, "")
      .trim();

    const studentWords = cleanStudentField.split(/\s+/).filter((w) => w.length > 2);

    programOk = validCourses.some((c) => {
      const cc = normalize(c);
      if (!cc) return false;
      if (cc === normProgram || cc === cleanStudentField) return true;

      // Clean course entry from common generic tokens (like diploma, degree)
      const cleanCourse = cc
        .replace(/bachelor(\s+of)?/g, "")
        .replace(/diploma(\s+in)?/g, "")
        .replace(/\(hons\.?\)/g, "")
        .replace(/degree/g, "")
        .trim();

      const courseParts = cleanCourse.split(/[\/,]/).map((p) => p.trim()).filter((p) => p.length > 2);
      for (const part of courseParts) {
        if (part === normProgram || part === cleanStudentField) return true;
        if (cleanStudentField.includes(part) || part.includes(cleanStudentField)) return true;

        const partWords = part.split(/\s+/).filter((w) => w.length > 2);
        const hasOverlap = studentWords.some((w) => partWords.includes(w));
        if (hasOverlap) return true;
      }
      return false;
    });
  }

  if (!programOk) {
    const sampleRequired = validCourses.slice(0, 3).join(", ");
    disqualifiers.push(
      `Program does not match eligible courses (requires: ${sampleRequired}${
        validCourses.length > 3 ? "..." : ""
      })`
    );
  } else if (normProgram) {
    positiveReasons.push(`Field of study matched (${student.program})`);
  }

  const isMatch = disqualifiers.length === 0;
  const isQualitative = sc.evaluationTier === "qualitative";

  // Calculate dynamic match score
  let matchScore = 0;
  if (isMatch) {
    if (isQualitative) {
      matchScore = 85; // Open / Qualitative Assessment Score
    } else {
      matchScore = Math.min(100, 90 + Math.min(10, positiveReasons.length * 2));
    }
  } else {
    matchScore = Math.max(10, 60 - disqualifiers.length * 15);
  }

  return {
    isMatch,
    tier: sc.evaluationTier || (isQualitative ? "qualitative" : "deterministic"),
    matchScore,
    positiveReasons,
    disqualifiers,
    qualitativeTerms: sc.qualitativeTerms || [],
    reason: disqualifiers.length > 0 ? disqualifiers[0] : undefined,
    reasons: isMatch ? positiveReasons : disqualifiers,
    scholarship,
  };
}
