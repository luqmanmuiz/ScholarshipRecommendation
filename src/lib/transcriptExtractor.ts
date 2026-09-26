import { GoogleGenAI, Type } from "@google/genai";
import pdfParse from "pdf-parse";

export interface ExtractedTranscript {
  name: string | null;
  cgpa: number | null;
  program: string | null;
  institution?: string | null;
  confidence: {
    name: number;
    cgpa: number;
    program: number;
    overall: number;
  };
  extractionMethods: {
    name: string;
    cgpa: string;
    program: string;
  };
  qualityTier: "High" | "Medium" | "Manual Review";
  warning?: string | null;
}

// Initialize Gemini client on server-side
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      "User-Agent": "aistudio-build",
    },
  },
});

// Blacklist of table headers, labels, and non-name words
const NAME_BLACKLIST = new Set([
  "name",
  "nama",
  "student",
  "pelajar",
  "student name",
  "nama pelajar",
  "gender",
  "jantina",
  "sex",
  "male",
  "female",
  "lelaki",
  "perempuan",
  "address",
  "alamat",
  "permanent address",
  "alamat tetap",
  "mailing address",
  "alamat surat menyurat",
  "faculty",
  "fakulti",
  "campus",
  "kampus",
  "cawangan",
  "branch",
  "department",
  "jabatan",
  "status",
  "taraf",
  "sesi",
  "session",
  "semester",
  "part",
  "bahagian",
  "year",
  "tahun",
  "id",
  "no",
  "matric",
  "matrik",
  "cgpa",
  "hpnm",
  "pngk",
  "gpa",
  "pngs",
  "program",
  "programme",
  "course",
  "kursus",
  "kod",
  "code",
  "degree",
  "bachelor",
  "diploma",
  "master",
  "phd",
  "bachelor degree",
  "diploma degree",
  "master degree",
  "level",
  "tahap",
  "level of study",
  "tahap pengajian",
  "mode of study",
  "mod pengajian",
  "kredit",
  "credit",
  "jam",
  "hours",
  "grade",
  "gred",
  "result",
  "keputusan",
  "official",
  "rasmi",
  "slip",
  "transkrip",
  "transcript",
  "page",
  "m/s",
  "muka surat",
  "tarikh cetakan",
  "printed on",
  "not found",
  "null",
  "undefined",
]);

// Blacklist of non-program words (generic levels or organizational headers)
const PROG_BLACKLIST = new Set([
  "faculty",
  "fakulti",
  "campus",
  "kampus",
  "cawangan",
  "branch",
  "department",
  "jabatan",
  "program",
  "programme",
  "course",
  "kursus",
  "kod",
  "code",
  "status",
  "gender",
  "jantina",
  "sex",
  "male",
  "female",
  "name",
  "nama",
  "student",
  "pelajar",
  "address",
  "alamat",
  "level",
  "tahap",
  "level of study",
  "tahap pengajian",
  "mode of study",
  "mod pengajian",
  "bachelor degree",
  "diploma degree",
  "master degree",
  "degree",
  "undergraduate",
  "postgraduate",
  "ijazah",
  "sarjana muda",
  "diploma",
  "master",
  "m/s",
  "page",
  "muka surat",
  "not found",
  "null",
  "undefined",
]);

/**
 * Clean page artifacts and metadata noise from raw text
 */
export function sanitizeDocumentText(raw: string): string {
  if (!raw) return "";
  return raw
    // Remove Page numbering artifacts: "M/s 1 Dr 2", "M/s 1", "Muka Surat 1 daripada 2", "Page 1 of 2"
    .replace(/\b(?:M\/s|Muka\s*Surat)\s*\d+(\s*(?:Dr|daripada|\/)\s*\d+)?/gi, " ")
    .replace(/\bPage\s*\d+(\s*(?:of|\/)\s*\d+)?/gi, " ")
    // Remove print timestamp lines: "Tarikh Cetakan: 25/09/2026", "Printed on ..."
    .replace(/(?:Tarikh\s*Cetakan|Printed\s*on)[\s:=]+[^\n\r]+/gi, " ")
    .replace(/\r/g, "");
}

/**
 * Clean and normalize student name
 */
export function cleanName(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let clean = raw
    .replace(/(?:no\.?\s*k\/?p|no\.?\s*pelajar|ic\s*no|student\s*id|matrik|matrix)[\s:=]+[\w\-]+/gi, "")
    .replace(/[0-9]{6}\-[0-9]{2}\-[0-9]{4}/g, "") // Malaysian IC format
    .replace(/[0-9]{10,14}/g, "")
    .replace(/\b(?:universiti|kolej|university)\b.*/gi, "")
    .replace(/\b(?:M\/s|Page)\b.*/gi, "")
    .replace(/[:|_]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Remove trailing or leading non-alpha
  clean = clean.replace(/^[^a-zA-Z]+|[^a-zA-Z]+$/g, "").trim();

  if (clean.length < 3 || clean.length > 70) return null;
  if (NAME_BLACKLIST.has(clean.toLowerCase())) return null;

  // Reject page artifacts: "M/s 1 Dr", "Page 1", etc.
  if (/^m\/?s\s*\d+/i.test(clean) || /^page\s*\d+/i.test(clean)) return null;

  // Reject if it looks like an address line (e.g. contains street names, postal, lot)
  if (/\b(?:jalan|taman|lorong|kampung|kg|poskod|postcode|bandar|bl\b|lot\b|no\s*\d+)\b/i.test(clean)) {
    return null;
  }

  // Title case
  return clean
    .split(" ")
    .map((w) => {
      const lower = w.toLowerCase();
      if (lower === "bin" || lower === "binti" || lower === "bte" || lower === "bt" || lower === "a/l" || lower === "a/p") {
        return lower;
      }
      return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
    })
    .join(" ");
}

// Comprehensive Malaysian Academic Program Translation Engine
export const MALAY_ENGLISH_DISCIPLINES: Record<string, string> = {
  "sains komputer": "Computer Science",
  "kejuruteraan perisian": "Software Engineering",
  "teknologi maklumat": "Information Technology",
  "sistem maklumat": "Information Systems",
  "senibina landskap": "Landscape Architecture",
  "seni bina landskap": "Landscape Architecture",
  "senibina": "Architecture",
  "seni bina": "Architecture",
  "farmasi": "Pharmacy",
  "perakaunan": "Accounting",
  "kewangan": "Finance",
  "pengurusan perniagaan": "Business Administration",
  "pentadbiran perniagaan": "Business Administration",
  "pengajian perniagaan": "Business Studies",
  "perniagaan": "Business Administration",
  "kejuruteraan marin": "Marine Engineering",
  "kejuruteraan mekanikal": "Mechanical Engineering",
  "kejuruteraan elektrik": "Electrical Engineering",
  "kejuruteraan elektronik": "Electronic Engineering",
  "kejuruteraan awam": "Civil Engineering",
  "kejuruteraan kimia": "Chemical Engineering",
  "sains aktuari": "Actuarial Science",
  "sains data": "Data Science",
  "ukur bahan": "Quantity Surveying",
  "perubatan": "Medicine",
  "kejururawatan": "Nursing",
  "ekonomi": "Economics",
  "undang-undang": "Law",
  "komunikasi massa": "Mass Communication",
  "psikologi": "Psychology",
  "bioteknologi": "Biotechnology",
  "mikrobiologi": "Microbiology",
  "sains biologi": "Biological Sciences",
  "sains kimia": "Chemistry",
  "fizik": "Physics",
  "matematik": "Mathematics",
  "statistik": "Statistics",
};

/**
 * Standardize and translate Malaysian academic program titles into English with (Hons.)
 */
export function translateProgramToEnglish(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let clean = raw.trim();

  // If already in English (e.g. Bachelor of Computer Science)
  if (/^(?:Bachelor|Diploma|Master|Doctor)\s+(?:of|in)\s+/i.test(clean)) {
    return clean.replace(/\b(?:kepujian|\(?honours\)?)\b/gi, "(Hons.)").replace(/\s+/g, " ").trim();
  }

  const isHonours = /\b(?:kepujian|hons\.?|honours)\b/i.test(clean);

  let level = "";
  let isBachelor = false;

  if (/\b(?:sarjana\s+muda|ijazah\s+sarjana\s+muda|sarjanamuda)\b/i.test(clean)) {
    isBachelor = true;
    level = "Bachelor of";
  } else if (/\bdiploma\b/i.test(clean)) {
    level = "Diploma in";
  } else if (/\bsarjana\b/i.test(clean)) {
    level = "Master of";
  } else if (/\bbachelor\b/i.test(clean)) {
    isBachelor = true;
    level = "Bachelor of";
  }

  // Remove level words and honours words from discipline string
  let discipline = clean
    .replace(/\b(?:sarjana\s+muda|ijazah\s+sarjana\s+muda|sarjana|diploma|bachelor|master)\b/gi, "")
    .replace(/\b(?:dengan\s+kepujian|\(kepujian\)|kepujian|\(hons\.?\)|\(honours\))\b/gi, "")
    .replace(/[():\-|_]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  // Match discipline in dictionary
  const discLower = discipline.toLowerCase();
  let translatedDisc = "";

  // Check longest match first
  const sortedKeys = Object.keys(MALAY_ENGLISH_DISCIPLINES).sort((a, b) => b.length - a.length);
  for (const k of sortedKeys) {
    if (discLower.includes(k)) {
      translatedDisc = MALAY_ENGLISH_DISCIPLINES[k];
      break;
    }
  }

  // If no dictionary match, title-case the original discipline (fail-safe fallback)
  if (!translatedDisc) {
    translatedDisc = discipline
      .split(" ")
      .filter(Boolean)
      .map((w) => w.charAt(0).toUpperCase() + w.slice(1).toLowerCase())
      .join(" ");
  }

  let finalTitle = "";
  if (level) {
    finalTitle = `${level} ${translatedDisc}`;
  } else {
    finalTitle = translatedDisc;
  }

  if (isHonours && isBachelor) {
    finalTitle += " (Hons.)";
  }

  return finalTitle.replace(/\s+/g, " ").trim();
}

/**
 * Clean, normalize, and translate program of study
 */
export function cleanProgram(raw: string | null | undefined): string | null {
  if (!raw) return null;
  let clean = raw
    .replace(/[:|_]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (clean.length < 3 || clean.length > 120) return null;
  if (PROG_BLACKLIST.has(clean.toLowerCase())) return null;

  // Reject if it is only a generic level of study
  if (
    /^(?:bachelor\s+degree|diploma\s+degree|master\s+degree|degree|sarjana\s+muda|ijazah\s+sarjana\s+muda|diploma|master|undergraduate|postgraduate|tahap\s+pengajian|level\s+of\s+study)$/i.test(
      clean
    )
  ) {
    return null;
  }

  // Reject if it is only a faculty or campus declaration
  if (/^(?:fakulti|faculty|kampus|campus)\s+/i.test(clean) && !/(?:diploma|sarjana|bachelor|master|cs\d{3})/i.test(clean)) {
    return null;
  }

  // Clean trailing punctuation or delimiters
  clean = clean.replace(/^[^a-zA-Z0-9(]+|[^a-zA-Z0-9)]+$/g, "").trim();

  // Translate to standard English title with consistent (Hons.) suffix
  return translateProgramToEnglish(clean);
}

/**
 * Deterministic multi-pass parser specializing in Malaysian & international formats
 */
export function parseTranscriptText(text: string): {
  name: string | null;
  cgpa: number | null;
  program: string | null;
  methods: { name: string; cgpa: string; program: string };
} {
  let name: string | null = null;
  let cgpa: number | null = null;
  let program: string | null = null;
  let nameMethod = "none";
  let cgpaMethod = "none";
  let progMethod = "none";

  if (!text || text.trim().length === 0) {
    return { name, cgpa, program, methods: { name: nameMethod, cgpa: cgpaMethod, program: progMethod } };
  }

  // Sanitize headers/footers first
  const sanitized = sanitizeDocumentText(text);
  const lines = sanitized.split(/[\r\n]+/).map((l) => l.trim()).filter(Boolean);

  // 1. CGPA / HPNM / PNGK Extraction
  const hpnmMatches = Array.from(sanitized.matchAll(/\b(?:HPNM|PNGK|CGPA|CPA)\b[\s:=]+([0-4]\.\d{1,4})/gi));
  if (hpnmMatches.length > 0) {
    const latestMatch = hpnmMatches[hpnmMatches.length - 1];
    const val = parseFloat(latestMatch[1]);
    if (val >= 0 && val <= 4.0) {
      cgpa = Math.round(val * 100) / 100;
      cgpaMethod = `regex_${latestMatch[0].split(/[\s:=]/)[0].toUpperCase()}`;
    }
  }

  // Multi-line scan for HPNM / PNGK across line breaks (e.g. HPNM \n : \n 3.61)
  if (cgpa === null) {
    for (let i = 0; i < lines.length; i++) {
      if (/\b(?:HPNM|PNGK|CGPA|CPA)\b/i.test(lines[i])) {
        for (let j = 0; j <= 2 && i + j < lines.length; j++) {
          const numMatch = lines[i + j].match(/\b([2-4]\.\d{2,4})\b/);
          if (numMatch) {
            const val = parseFloat(numMatch[1]);
            if (val >= 1.5 && val <= 4.0) {
              cgpa = Math.round(val * 100) / 100;
              cgpaMethod = "multiline_HPNM";
              break;
            }
          }
        }
        if (cgpa !== null) break;
      }
    }
  }

  // Fallback CGPA: Full term search
  if (cgpa === null) {
    const fullTermMatch = sanitized.match(
      /(?:HIMPUNAN\s+PURATA\s+NILAI\s+MATA|PURATA\s+NILAI\s+GRED\s+KUMULATIF|CUMULATIVE\s+(?:GRADE\s+POINT\s+AVERAGE|GPA))[\s:=]+([0-4]\.\d{1,4})/i
    );
    if (fullTermMatch && fullTermMatch[1]) {
      const val = parseFloat(fullTermMatch[1]);
      if (val >= 0 && val <= 4.0) {
        cgpa = Math.round(val * 100) / 100;
        cgpaMethod = "regex_full_term";
      }
    }
  }

  // Fallback CGPA: Tabular scan where HPNM / PNGK header is above rows
  if (cgpa === null) {
    for (let i = 0; i < lines.length; i++) {
      if (/\b(?:HPNM|PNGK|CGPA)\b/i.test(lines[i])) {
        const nextLines = lines.slice(i, i + 4).join(" ");
        const nums = Array.from(nextLines.matchAll(/\b([2-4]\.\d{2,4})\b/g));
        if (nums.length > 0) {
          const val = parseFloat(nums[nums.length - 1][1]);
          if (val >= 1.5 && val <= 4.0) {
            cgpa = Math.round(val * 100) / 100;
            cgpaMethod = "table_header_scan";
            break;
          }
        }
      }
    }
  }

  // 2. Program Extraction: Broad Multi-Lingual Regex (Malay & English)
  // Handles ANY degree in Malaysia without needing hardcoded dictionaries:
  // - "Sarjana Muda Sains Komputer (Kepujian)"
  // - "Sarjana Muda Senibina Landskap (Kepujian)"
  // - "Diploma Kejuruteraan Marin"
  // - "Bachelor of Computer Science (Hons.)"
  // - "Diploma in Information Technology"
  const broadDegreePatterns = [
    // Standard Malay Degree / Diploma titles
    /\b((?:SARJANA\s+MUDA|IJAZAH\s+SARJANA\s+MUDA|DIPLOMA|SARJANA)\s+[A-Za-z\s()'\/\-]{4,80}(?:\(KEPUJIAN\)|\(HONS\))?)/i,
    // Standard English Degree / Diploma titles
    /\b((?:BACHELOR|DIPLOMA|MASTER)\s+(?:OF|IN)\s+[A-Za-z\s()'\/\-]{4,80})/i,
    // Specific program codes if present
    /\b([A-Z]{2,3}\d{3}\s*[-–]\s*[A-Za-z\s()'\/\-]+)/i,
  ];

  for (const line of lines) {
    if (/tahap\s+pengajian|level\s+of\s+study|status\s+pengajian/i.test(line)) continue;
    for (const pat of broadDegreePatterns) {
      const match = line.match(pat);
      if (match && match[1]) {
        const candidate = cleanProgram(match[1]);
        if (candidate) {
          program = candidate;
          progMethod = "pattern_match";
          break;
        }
      }
    }
    if (program) break;
  }

  // Fallback Program: Label-based matching (e.g. PROGRAM : SARJANA MUDA...)
  if (!program) {
    for (const line of lines) {
      const progMatch = line.match(
        /(?:KOD\s*PROGRAM|KETERANGAN\s*PROGRAM|NAMA\s*PROGRAM|PROGRAMME?|PROGRAM|COURSE|DEGREE|BIDANG)[\s:=]+([^\n\r]+)/i
      );
      if (progMatch && progMatch[1]) {
        const candidate = cleanProgram(progMatch[1]);
        if (candidate) {
          program = candidate;
          progMethod = "label_match";
          break;
        }
      }
    }
  }

  // Multi-line Program scan with metadata header skipping
  if (!program) {
    for (let i = 0; i < lines.length; i++) {
      const lineClean = lines[i].replace(/[:\-]/g, "").trim();
      if (/^(?:KOD\s*PROGRAM|KETERANGAN\s*PROGRAM|NAMA\s*PROGRAM|PROGRAMME?|PROGRAM|COURSE|DEGREE)$/i.test(lineClean)) {
        for (let j = 1; j <= 12 && i + j < lines.length; j++) {
          const nextLine = lines[i + j].trim();
          if (nextLine === ":" || nextLine === "-" || !nextLine) continue;
          if (PROG_BLACKLIST.has(nextLine.toLowerCase())) continue;
          const candidate = cleanProgram(nextLine);
          if (candidate) {
            program = candidate;
            progMethod = "multiline_label";
            break;
          }
        }
        if (program) break;
      }
    }
  }

  // 3. Student Name Extraction
  // Look for inline label: NAMA / NAMA PELAJAR / STUDENT NAME / NAME : LUQMAN MUIZZ
  for (const line of lines) {
    const nameMatch = line.match(
      /^(?:NAMA\s*PELAJAR|NAMA|STUDENT\s*NAME|NAME)[\s:=]+([A-Za-z\s'@\/\.\-]{3,60})/i
    );
    if (nameMatch && nameMatch[1]) {
      const stripped = nameMatch[1].replace(
        /\b(?:GENDER|JANTINA|NO\.?\s*PELAJAR|IC|NO|FACULTY|FAKULTI|PROGRAM|ADDRESS|ALAMAT|M\/S|PAGE).*/i,
        ""
      );
      const candidate = cleanName(stripped);
      if (candidate) {
        name = candidate;
        nameMethod = "label_match";
        break;
      }
    }
  }

  // Multi-line Name scan with header skipping
  if (!name) {
    for (let i = 0; i < lines.length; i++) {
      const lineClean = lines[i].replace(/[:\-]/g, "").trim();
      if (/^(?:NAMA\s*PELAJAR|NAMA|STUDENT\s*NAME|NAME)$/i.test(lineClean)) {
        for (let j = 1; j <= 12 && i + j < lines.length; j++) {
          const nextLine = lines[i + j].trim();
          if (nextLine === ":" || nextLine === "-" || !nextLine) continue;
          if (NAME_BLACKLIST.has(nextLine.toLowerCase())) continue;
          const candidate = cleanName(nextLine);
          if (candidate) {
            name = candidate;
            nameMethod = "multiline_label";
            break;
          }
        }
        if (name) break;
      }
    }
  }

  return { name, cgpa, program, methods: { name: nameMethod, cgpa: cgpaMethod, program: progMethod } };
}

/**
 * AI-Powered Multimodal Transcript Extraction via Gemini SDK
 * Passes raw PDF bytes directly to Gemini 3.1 Flash Lite (500 RPD) so it sees 2D bounding boxes
 * and spatial layout, with automatic retry and model fallback on 503 spikes.
 */
async function extractWithGemini(
  pdfBuffer: Buffer,
  rawText?: string
): Promise<{
  name: string | null;
  cgpa: number | null;
  program: string | null;
  institution: string | null;
  confidence: { name: number; cgpa: number; program: number; overall: number };
} | null> {
  // Use free-tier models: gemini-3.1-flash-lite, fallback to gemini-flash-lite-latest
  const modelsToTry = ["gemini-3.1-flash-lite", "gemini-flash-lite-latest"];

  const prompt = `You are a high-precision academic transcript parser. Analyze this academic transcript document.
Headers, page numbers, and student data in this document may be arranged in complex tables or multi-column grids.

Extract these exact fields:
1. Student Full Name ("name"): The actual person/student human name (e.g. "AHMAD LUQMAN MUIZZ BIN MOHD YUSOF").
   CRITICAL RULES FOR NAME:
   - NEVER return page markers like "M/s 1 Dr 2", "M/s 1", "Page 1".
   - NEVER return table headers or metadata like "Address", "Alamat", "Gender", "Jantina", "Faculty", "Campus", or "Status".
   - Find the actual person's legal name.

2. Overall Cumulative GPA / CGPA ("cgpa"): In Malaysian transcripts, this is labeled "HPNM" (Himpunan Purata Nilai Mata) or "PNGK" (Purata Nilai Gred Kumulatif) or "CGPA". Extract the final/latest cumulative GPA as a float number on a 4.00 scale (e.g. 3.61).

3. Program of Study ("program"): Extract the academic degree or diploma program title and standardize it into standard Malaysian/Commonwealth English with "(Hons.)" (e.g. "Sarjana Muda Sains Komputer (Kepujian)" -> "Bachelor of Computer Science (Hons.)", "Sarjana Muda Senibina (Kepujian)" -> "Bachelor of Architecture (Hons.)", "Diploma Kejuruteraan Marin" -> "Diploma in Marine Engineering").
   - Always standardize "Sarjana Muda" -> "Bachelor of", "Diploma" -> "Diploma in", "Sarjana" -> "Master of".
   - Always standardize "Kepujian" or "Honours" to "(Hons.)".
   - Do NOT return generic study levels like "Bachelor Degree", "Diploma Degree", "Degree", "Undergraduate", "Level of Study", or faculty names!

Provide confidence scores from 0.0 to 1.0 for each field.`;

  for (const modelName of modelsToTry) {
    // Attempt generation with 1 retry for 503 transient spikes
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        let contents: any;

        // If we have valid PDF buffer, ALWAYS send PDF inlineData so Gemini uses its 2D spatial vision!
        if (pdfBuffer && pdfBuffer.length > 0 && pdfBuffer.slice(0, 5).toString() === "%PDF-") {
          contents = [
            {
              inlineData: {
                mimeType: "application/pdf",
                data: pdfBuffer.toString("base64"),
              },
            },
            { text: prompt },
          ];
        } else if (rawText && rawText.trim().length > 30) {
          contents = `${prompt}\n\nExtracted Document Text:\n"""\n${rawText.slice(0, 8000)}\n"""`;
        } else {
          break;
        }

        const response = await ai.models.generateContent({
          model: modelName,
          contents,
          config: {
            responseMimeType: "application/json",
            responseSchema: {
              type: Type.OBJECT,
              properties: {
                name: { type: Type.STRING },
                cgpa: { type: Type.NUMBER },
                program: { type: Type.STRING },
                institution: { type: Type.STRING },
                confidence: {
                  type: Type.OBJECT,
                  properties: {
                    name: { type: Type.NUMBER },
                    cgpa: { type: Type.NUMBER },
                    program: { type: Type.NUMBER },
                    overall: { type: Type.NUMBER },
                  },
                  required: ["name", "cgpa", "program", "overall"],
                },
              },
              required: ["name", "cgpa", "program"],
            },
          },
        });

        if (response && response.text) {
          const parsed = JSON.parse(response.text);
          const cleanedName = cleanName(parsed.name);
          const cleanedProgram = cleanProgram(parsed.program);

          return {
            name: cleanedName,
            cgpa:
              typeof parsed.cgpa === "number" && parsed.cgpa >= 0 && parsed.cgpa <= 4.0
                ? Math.round(parsed.cgpa * 100) / 100
                : null,
            program: cleanedProgram,
            institution: parsed.institution || null,
            confidence: parsed.confidence || {
              name: cleanedName ? 0.95 : 0,
              cgpa: parsed.cgpa ? 0.98 : 0,
              program: cleanedProgram ? 0.92 : 0,
              overall: parsed.cgpa && cleanedProgram ? 0.95 : 0.5,
            },
          };
        }
      } catch (err: any) {
        const is503 = err?.status === 503 || String(err?.message || "").includes("503");
        if (is503 && attempt === 0) {
          // Wait 600ms before retry on temporary spike
          await new Promise((resolve) => setTimeout(resolve, 600));
          continue;
        }
        console.warn(`Gemini extraction attempt with ${modelName} encountered:`, err.message || err);
        break; // try next model
      }
    }
  }

  return null;
}

/**
 * Low-level text stream extractor to recover text from non-standard or damaged PDFs
 */
function extractPdfRawStrings(buffer: Buffer): string {
  try {
    const str = buffer.toString("latin1");
    const matches = Array.from(str.matchAll(/\(([^)]+)\)\s*(?:Tj|'|")/g)).map((m) => m[1]);
    if (matches.length > 0) return matches.join("\n");

    const utf8 = buffer.toString("utf-8");
    if (
      utf8.includes("UNIVERSITI") ||
      utf8.includes("NAMA") ||
      utf8.includes("NAME") ||
      utf8.includes("HPNM") ||
      utf8.includes("PNGK") ||
      utf8.includes("CGPA") ||
      utf8.includes("PROGRAM")
    ) {
      return utf8;
    }
  } catch (_) {}
  return "";
}

/**
 * Main Hybrid Extraction Pipeline (AI-First with Deterministic Multi-Pass Fallback)
 */
export async function extractTranscriptData(pdfBuffer: Buffer): Promise<ExtractedTranscript> {
  // Step 1: Extract plain text using pdfParse
  let rawText = "";
  try {
    const pdfData = await pdfParse(pdfBuffer);
    rawText = pdfData.text || "";
  } catch (parseErr: any) {
    console.warn("pdfParse failed or scanned PDF, checking raw streams:", parseErr.message);
  }

  // Fallback: If pdfParse returned empty, attempt low-level stream recovery
  if (!rawText || rawText.trim().length === 0) {
    rawText = extractPdfRawStrings(pdfBuffer);
  }

  // Sanitize text before running deterministic parser
  const sanitizedText = sanitizeDocumentText(rawText);

  // Step 2: Run deterministic parser on sanitized text
  const deterministic = parseTranscriptText(sanitizedText);

  // Step 3: Run AI extraction via Gemini (prioritizes 2D PDF visual layout)
  let aiResult: any = null;
  try {
    aiResult = await extractWithGemini(pdfBuffer, sanitizedText);
  } catch (aiErr) {
    console.warn("AI extraction failed, proceeding with deterministic results:", aiErr);
  }

  // Step 4: Merge results (AI results take precedence if available and valid)
  const finalName = aiResult?.name || deterministic.name || null;
  const finalCgpa =
    aiResult?.cgpa !== null && aiResult?.cgpa !== undefined ? aiResult.cgpa : deterministic.cgpa;
  const rawProgram = aiResult?.program || deterministic.program || null;
  const finalProgram = translateProgramToEnglish(rawProgram);
  const institution = aiResult?.institution || null;

  const hasName = Boolean(finalName);
  const hasCgpa = finalCgpa !== null && !isNaN(finalCgpa);
  const hasProgram = Boolean(finalProgram);

  const confidence = {
    name: aiResult?.confidence?.name || (hasName ? 0.95 : 0),
    cgpa: aiResult?.confidence?.cgpa || (hasCgpa ? 0.98 : 0),
    program: aiResult?.confidence?.program || (hasProgram ? 0.92 : 0),
    overall: hasCgpa && hasProgram ? 0.96 : hasCgpa || hasProgram ? 0.65 : 0.2,
  };

  const extractionMethods = {
    name: aiResult?.name ? "AI (Gemini 3.1 Flash Lite)" : deterministic.methods.name,
    cgpa: aiResult?.cgpa ? "AI (Gemini 3.1 Flash Lite)" : deterministic.methods.cgpa,
    program: aiResult?.program ? "AI (Gemini 3.1 Flash Lite)" : deterministic.methods.program,
  };

  const qualityTier: "High" | "Medium" | "Manual Review" =
    hasCgpa && hasProgram && hasName ? "High" : hasCgpa && hasProgram ? "Medium" : "Manual Review";

  const warning = !hasCgpa
    ? "Cumulative CGPA/HPNM could not be detected automatically. Please verify or input manually."
    : null;

  return {
    name: finalName,
    cgpa: finalCgpa,
    program: finalProgram,
    institution,
    confidence,
    extractionMethods,
    qualityTier,
    warning,
  };
}
