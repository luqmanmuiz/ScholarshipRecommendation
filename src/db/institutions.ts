import { eq, ilike, isNull, isNotNull, or, and, sql, count, desc } from "drizzle-orm";
import { db } from "./index.ts";
import { institutions, educationRecords } from "./schema.ts";
import { z } from "zod";

export const PromoteInstitutionInputSchema = z.object({
  rawName: z.string().trim().min(2, "Raw institution name must be at least 2 characters").max(255),
  code: z.string().trim().regex(/^[A-Z0-9_-]{2,20}$/, "Code must be 2-20 uppercase alphanumeric characters (e.g. MSU, UM, PUO)"),
  name: z.string().trim().min(3, "Official name must be at least 3 characters").max(255),
  shortName: z.string().trim().max(50).optional(),
  type: z.enum([
    "PUBLIC_UNIVERSITY",
    "PRIVATE_UNIVERSITY",
    "PRIVATE_COLLEGE",
    "POLYTECHNIC",
    "COMMUNITY_COLLEGE",
    "MATRICULATION_COLLEGE",
    "SECONDARY_SCHOOL",
    "FOREIGN_UNIVERSITY",
  ]),
  state: z.string().trim().max(100).optional(),
  aliases: z.array(z.string().trim()).optional(),
  applicableLevels: z.array(z.string().trim()).optional(),
  forceOverride: z.boolean().optional(),
  overrideReason: z.string().trim().max(255).optional(),
});
export type PromoteInstitutionInput = z.infer<typeof PromoteInstitutionInputSchema>;

export interface SeedInstitution {
  code: string;
  name: string;
  shortName: string;
  type: "PUBLIC_UNIVERSITY" | "PRIVATE_UNIVERSITY" | "PRIVATE_COLLEGE" | "POLYTECHNIC" | "COMMUNITY_COLLEGE" | "MATRICULATION_COLLEGE" | "SECONDARY_SCHOOL" | "FOREIGN_UNIVERSITY";
  state: string;
  aliases: string[];
  applicableLevels: string[];
  website?: string;
}

export const INITIAL_INSTITUTIONS: SeedInstitution[] = [
  // --- PUBLIC UNIVERSITIES (IPTA) ---
  {
    code: "UM",
    name: "Universiti Malaya",
    shortName: "UM",
    type: "PUBLIC_UNIVERSITY",
    state: "Kuala Lumpur",
    aliases: ["UM", "Universiti Malaya", "University of Malaya"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.um.edu.my",
  },
  {
    code: "USM",
    name: "Universiti Sains Malaysia",
    shortName: "USM",
    type: "PUBLIC_UNIVERSITY",
    state: "Pulau Pinang",
    aliases: ["USM", "Universiti Sains Malaysia", "University of Science Malaysia"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.usm.my",
  },
  {
    code: "UKM",
    name: "Universiti Kebangsaan Malaysia",
    shortName: "UKM",
    type: "PUBLIC_UNIVERSITY",
    state: "Selangor",
    aliases: ["UKM", "Universiti Kebangsaan Malaysia", "National University of Malaysia"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.ukm.my",
  },
  {
    code: "UPM",
    name: "Universiti Putra Malaysia",
    shortName: "UPM",
    type: "PUBLIC_UNIVERSITY",
    state: "Selangor",
    aliases: ["UPM", "Universiti Putra Malaysia"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.upm.edu.my",
  },
  {
    code: "UTM",
    name: "Universiti Teknologi Malaysia",
    shortName: "UTM",
    type: "PUBLIC_UNIVERSITY",
    state: "Johor",
    aliases: ["UTM", "Universiti Teknologi Malaysia"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.utm.my",
  },
  {
    code: "UITM",
    name: "Universiti Teknologi MARA",
    shortName: "UiTM",
    type: "PUBLIC_UNIVERSITY",
    state: "Selangor",
    aliases: ["UiTM", "Universiti Teknologi MARA", "ITM", "Institut Teknologi MARA", "Mara Institute of Technology"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.uitm.edu.my",
  },
  {
    code: "IIUM",
    name: "International Islamic University Malaysia",
    shortName: "IIUM",
    type: "PUBLIC_UNIVERSITY",
    state: "Selangor",
    aliases: [
      "IIUM",
      "UIAM",
      "International Islamic University Malaysia",
      "Universiti Islam Antarabangsa Malaysia",
      "UIA",
      "International Islamic University",
    ],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.iium.edu.my",
  },
  {
    code: "UTHM",
    name: "Universiti Tun Hussein Onn Malaysia",
    shortName: "UTHM",
    type: "PUBLIC_UNIVERSITY",
    state: "Johor",
    aliases: [
      "UTHM",
      "Universiti Tun Hussein Onn Malaysia",
      "KUiTTHO",
      "Kolej Universiti Teknologi Tun Hussein Onn",
      "Tun Hussein Onn University of Technology",
    ],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.uthm.edu.my",
  },
  {
    code: "UUM",
    name: "Universiti Utara Malaysia",
    shortName: "UUM",
    type: "PUBLIC_UNIVERSITY",
    state: "Kedah",
    aliases: ["UUM", "Universiti Utara Malaysia", "Northern University of Malaysia"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.uum.edu.my",
  },
  {
    code: "UNIMAS",
    name: "Universiti Malaysia Sarawak",
    shortName: "UNIMAS",
    type: "PUBLIC_UNIVERSITY",
    state: "Sarawak",
    aliases: ["UNIMAS", "Universiti Malaysia Sarawak", "University of Malaysia Sarawak"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.unimas.my",
  },
  {
    code: "UMS",
    name: "Universiti Malaysia Sabah",
    shortName: "UMS",
    type: "PUBLIC_UNIVERSITY",
    state: "Sabah",
    aliases: ["UMS", "Universiti Malaysia Sabah", "University of Malaysia Sabah"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.ums.edu.my",
  },
  {
    code: "UPSI",
    name: "Universiti Pendidikan Sultan Idris",
    shortName: "UPSI",
    type: "PUBLIC_UNIVERSITY",
    state: "Perak",
    aliases: ["UPSI", "Universiti Pendidikan Sultan Idris", "Sultan Idris Education University"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.upsi.edu.my",
  },
  {
    code: "UTEM",
    name: "Universiti Teknikal Malaysia Melaka",
    shortName: "UTeM",
    type: "PUBLIC_UNIVERSITY",
    state: "Melaka",
    aliases: ["UTeM", "Universiti Teknikal Malaysia Melaka", "KUTKM", "Kolej Universiti Teknikal Kebangsaan Malaysia"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.utem.edu.my",
  },
  {
    code: "USIM",
    name: "Universiti Sains Islam Malaysia",
    shortName: "USIM",
    type: "PUBLIC_UNIVERSITY",
    state: "Negeri Sembilan",
    aliases: ["USIM", "Universiti Sains Islam Malaysia", "KUIM", "Kolej Universiti Islam Malaysia"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.usim.edu.my",
  },
  {
    code: "UMPSA",
    name: "Universiti Malaysia Pahang Al-Sultan Abdullah",
    shortName: "UMPSA",
    type: "PUBLIC_UNIVERSITY",
    state: "Pahang",
    aliases: ["UMPSA", "UMP", "Universiti Malaysia Pahang", "Universiti Malaysia Pahang Al-Sultan Abdullah", "KUKTEM"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.umpsa.edu.my",
  },
  {
    code: "UNIMAP",
    name: "Universiti Malaysia Perlis",
    shortName: "UniMAP",
    type: "PUBLIC_UNIVERSITY",
    state: "Perlis",
    aliases: ["UniMAP", "Universiti Malaysia Perlis", "KUKUM", "Kolej Universiti Kejuruteraan Utara Malaysia"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.unimap.edu.my",
  },
  {
    code: "UMT",
    name: "Universiti Malaysia Terengganu",
    shortName: "UMT",
    type: "PUBLIC_UNIVERSITY",
    state: "Terengganu",
    aliases: ["UMT", "Universiti Malaysia Terengganu", "KUSTEM", "Kolej Universiti Sains dan Teknologi Malaysia"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.umt.edu.my",
  },
  {
    code: "UNISZA",
    name: "Universiti Sultan Zainal Abidin",
    shortName: "UniSZA",
    type: "PUBLIC_UNIVERSITY",
    state: "Terengganu",
    aliases: ["UniSZA", "Universiti Sultan Zainal Abidin", "KUSZA", "Kolej Ugama Sultan Zainal Abidin"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.unisza.edu.my",
  },
  {
    code: "UMK",
    name: "Universiti Malaysia Kelantan",
    shortName: "UMK",
    type: "PUBLIC_UNIVERSITY",
    state: "Kelantan",
    aliases: ["UMK", "Universiti Malaysia Kelantan", "University of Malaysia Kelantan"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.umk.edu.my",
  },
  {
    code: "UPNM",
    name: "Universiti Pertahanan Nasional Malaysia",
    shortName: "UPNM",
    type: "PUBLIC_UNIVERSITY",
    state: "Kuala Lumpur",
    aliases: ["UPNM", "Universiti Pertahanan Nasional Malaysia", "National Defence University of Malaysia", "ATMA", "Akademi Tentera Malaysia"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.upnm.edu.my",
  },

  // --- PRIVATE UNIVERSITIES & COLLEGES (IPTS) ---
  {
    code: "MSU",
    name: "Management & Science University",
    shortName: "MSU",
    type: "PRIVATE_UNIVERSITY",
    state: "Selangor",
    aliases: ["MSU", "Management & Science University", "Management and Science University", "Kolej PTPL", "PTPL"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.msu.edu.my",
  },
  {
    code: "SUNWAY",
    name: "Sunway University & Colleges",
    shortName: "Sunway",
    type: "PRIVATE_UNIVERSITY",
    state: "Selangor",
    aliases: ["Sunway", "Sunway University", "Sunway College"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "A_LEVEL", "MASTER", "PHD"],
    website: "https://university.sunway.edu.my",
  },
  {
    code: "TAYLORS",
    name: "Taylor's University",
    shortName: "Taylor's",
    type: "PRIVATE_UNIVERSITY",
    state: "Selangor",
    aliases: ["Taylors", "Taylor's", "Taylor's University", "Taylors College"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "A_LEVEL", "MASTER", "PHD"],
    website: "https://university.taylors.edu.my",
  },
  {
    code: "UTAR",
    name: "Universiti Tunku Abdul Rahman",
    shortName: "UTAR",
    type: "PRIVATE_UNIVERSITY",
    state: "Selangor",
    aliases: ["UTAR", "Universiti Tunku Abdul Rahman"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.utar.edu.my",
  },
  {
    code: "TARUMT",
    name: "Tunku Abdul Rahman University of Management and Technology",
    shortName: "TAR UMT",
    type: "PRIVATE_UNIVERSITY",
    state: "Kuala Lumpur",
    aliases: ["TARUMT", "TAR UMT", "TAR College", "TARC", "Tunku Abdul Rahman University College"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER"],
    website: "https://www.tarc.edu.my",
  },
  {
    code: "INTI",
    name: "INTI International University & Colleges",
    shortName: "INTI",
    type: "PRIVATE_UNIVERSITY",
    state: "Negeri Sembilan",
    aliases: ["INTI", "INTI University", "INTI College"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "A_LEVEL"],
    website: "https://newinti.edu.my",
  },
  {
    code: "MONASH",
    name: "Monash University Malaysia",
    shortName: "Monash",
    type: "FOREIGN_UNIVERSITY",
    state: "Selangor",
    aliases: ["Monash", "Monash University", "Monash Malaysia"],
    applicableLevels: ["DEGREE", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.monash.edu.my",
  },
  {
    code: "NOTTINGHAM",
    name: "University of Nottingham Malaysia",
    shortName: "Nottingham",
    type: "FOREIGN_UNIVERSITY",
    state: "Selangor",
    aliases: ["Nottingham", "Nottingham Malaysia", "University of Nottingham"],
    applicableLevels: ["DEGREE", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.nottingham.edu.my",
  },
  {
    code: "APU",
    name: "Asia Pacific University of Technology & Innovation",
    shortName: "APU",
    type: "PRIVATE_UNIVERSITY",
    state: "Kuala Lumpur",
    aliases: ["APU", "Asia Pacific University", "APIIT"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER"],
    website: "https://www.apu.edu.my",
  },
  {
    code: "MMU",
    name: "Multimedia University",
    shortName: "MMU",
    type: "PRIVATE_UNIVERSITY",
    state: "Selangor",
    aliases: ["MMU", "Multimedia University"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.mmu.edu.my",
  },
  {
    code: "UNIKL",
    name: "Universiti Kuala Lumpur",
    shortName: "UniKL",
    type: "PRIVATE_UNIVERSITY",
    state: "Kuala Lumpur",
    aliases: ["UniKL", "Universiti Kuala Lumpur"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.unikl.edu.my",
  },
  {
    code: "UNITEN",
    name: "Universiti Tenaga Nasional",
    shortName: "UNITEN",
    type: "PRIVATE_UNIVERSITY",
    state: "Selangor",
    aliases: ["UNITEN", "Universiti Tenaga Nasional"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://www.uniten.edu.my",
  },
  {
    code: "MAHSA",
    name: "MAHSA University",
    shortName: "MAHSA",
    type: "PRIVATE_UNIVERSITY",
    state: "Selangor",
    aliases: ["MAHSA", "MAHSA University", "Kolej MAHSA"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER", "PHD"],
    website: "https://mahsa.edu.my",
  },
  {
    code: "UPTM",
    name: "Universiti Poly-Tech Malaysia",
    shortName: "UPTM",
    type: "PRIVATE_UNIVERSITY",
    state: "Kuala Lumpur",
    aliases: ["UPTM", "Universiti Poly-Tech Malaysia", "KUPTM", "Kolej Universiti Poly-Tech MARA"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER"],
    website: "https://www.uptm.edu.my",
  },
  {
    code: "GEOMATIKA",
    name: "Geomatika University College",
    shortName: "Geomatika",
    type: "PRIVATE_COLLEGE",
    state: "Kuala Lumpur",
    aliases: ["Geomatika", "Geomatika University College", "GUC"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION"],
    website: "https://geomatika.edu.my",
  },
  {
    code: "IMPERIUM",
    name: "Imperium International College",
    shortName: "Imperium",
    type: "PRIVATE_COLLEGE",
    state: "Kuala Lumpur",
    aliases: ["Imperium", "Imperium International College", "HELP Academy"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "A_LEVEL"],
    website: "https://imperium.edu.my",
  },
  {
    code: "UOC",
    name: "University of Cyberjaya",
    shortName: "UoC",
    type: "PRIVATE_UNIVERSITY",
    state: "Selangor",
    aliases: ["UoC", "University of Cyberjaya", "CUCMS", "Cyberjaya University College of Medical Sciences"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER"],
    website: "https://cyberjaya.edu.my",
  },
  {
    code: "UCSI",
    name: "UCSI University",
    shortName: "UCSI",
    type: "PRIVATE_UNIVERSITY",
    state: "Kuala Lumpur",
    aliases: ["UCSI", "UCSI University", "UCSI College"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "A_LEVEL", "MASTER", "PHD"],
    website: "https://www.ucsiuniversity.edu.my",
  },
  {
    code: "UNITAR",
    name: "UNITAR International University",
    shortName: "UNITAR",
    type: "PRIVATE_UNIVERSITY",
    state: "Selangor",
    aliases: ["UNITAR", "UNITAR International University"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION", "MASTER"],
    website: "https://www.unitar.my",
  },
  {
    code: "UOW",
    name: "UOW Malaysia KDU",
    shortName: "UOW Malaysia",
    type: "PRIVATE_UNIVERSITY",
    state: "Selangor",
    aliases: ["UOW", "UOW Malaysia", "UOW Malaysia KDU", "KDU"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION"],
    website: "https://www.uow.edu.my",
  },
  {
    code: "RAFFLES",
    name: "Raffles University",
    shortName: "Raffles",
    type: "PRIVATE_UNIVERSITY",
    state: "Johor",
    aliases: ["Raffles", "Raffles University"],
    applicableLevels: ["DEGREE", "DIPLOMA", "FOUNDATION"],
    website: "https://raffles-university.edu.my",
  },
  {
    code: "IUMW",
    name: "International University of Malaya-Wales",
    shortName: "UM-Wales",
    type: "PRIVATE_UNIVERSITY",
    state: "Kuala Lumpur",
    aliases: ["IUMW", "UM-Wales", "International University of Malaya-Wales"],
    applicableLevels: ["DEGREE", "FOUNDATION", "MASTER"],
    website: "https://www.iumw.edu.my",
  },
  {
    code: "PENINSULA",
    name: "Peninsula College Malaysia",
    shortName: "Peninsula College",
    type: "PRIVATE_COLLEGE",
    state: "Pulau Pinang",
    aliases: ["Peninsula", "Peninsula College", "PKT Peninsula College"],
    applicableLevels: ["DEGREE", "DIPLOMA", "CERTIFICATE"],
    website: "https://peninsulacollege.edu.my",
  },
  {
    code: "SAITO",
    name: "Saito University College",
    shortName: "Saito",
    type: "PRIVATE_COLLEGE",
    state: "Selangor",
    aliases: ["Saito", "Saito University College", "Saito College"],
    applicableLevels: ["DEGREE", "DIPLOMA"],
    website: "https://saito.edu.my",
  },

  // --- POLYTECHNICS ---
  {
    code: "PUO",
    name: "Politeknik Ungku Omar",
    shortName: "PUO",
    type: "POLYTECHNIC",
    state: "Perak",
    aliases: ["PUO", "Politeknik Ungku Omar"],
    applicableLevels: ["DIPLOMA", "DEGREE"],
    website: "https://www.puo.edu.my",
  },
  {
    code: "PSA",
    name: "Politeknik Sultan Salahuddin Abdul Aziz Shah",
    shortName: "PSA",
    type: "POLYTECHNIC",
    state: "Selangor",
    aliases: ["PSA", "Politeknik Shah Alam"],
    applicableLevels: ["DIPLOMA", "DEGREE"],
  },
  {
    code: "POLY_GENERIC",
    name: "Politeknik Malaysia (General / Other)",
    shortName: "Politeknik",
    type: "POLYTECHNIC",
    state: "National",
    aliases: ["Politeknik", "Polytechnic"],
    applicableLevels: ["DIPLOMA", "CERTIFICATE"],
  },

  // --- MATRICULATION COLLEGES ---
  {
    code: "KMS",
    name: "Kolej Matrikulasi Selangor",
    shortName: "KMS",
    type: "MATRICULATION_COLLEGE",
    state: "Selangor",
    aliases: ["KMS", "Kolej Matrikulasi Selangor"],
    applicableLevels: ["MATRICULATION"],
  },
  {
    code: "MATRIC_GENERIC",
    name: "Kolej Matrikulasi KPM (General / Other)",
    shortName: "Matrikulasi",
    type: "MATRICULATION_COLLEGE",
    state: "National",
    aliases: ["Matrikulasi", "Kolej Matrikulasi", "Matriculation College"],
    applicableLevels: ["MATRICULATION"],
  },

  {
    code: "BAC",
    name: "Brickfields Asia College",
    shortName: "BAC",
    type: "PRIVATE_COLLEGE",
    state: "Kuala Lumpur",
    aliases: ["BAC", "Brickfields Asia College", "BAC Education Group", "BAC College"],
    applicableLevels: ["DEGREE", "DIPLOMA", "A_LEVEL"],
  },
  {
    code: "VERITAS",
    name: "Veritas University College",
    shortName: "Veritas",
    type: "PRIVATE_COLLEGE",
    state: "Kuala Lumpur",
    aliases: ["Veritas", "Veritas University College", "Veritas College"],
    applicableLevels: ["DEGREE", "DIPLOMA"],
  },

  // --- SECONDARY / PRE-U SCHOOLS ---
  {
    code: "SEC_GENERIC",
    name: "Malaysian Secondary School / Form 6 Centre",
    shortName: "Sekolah Menengah / Tingkatan 6",
    type: "SECONDARY_SCHOOL",
    state: "National",
    aliases: ["SMK", "Sekolah Menengah", "Pusat Tingkatan 6", "STPM Centre"],
    applicableLevels: ["SPM", "STPM"],
  },
];

/**
 * Seed initial institutions table if empty.
 */
export async function seedInstitutionsIfEmpty(): Promise<number> {
  const countResult = await db.select({ count: sql<number>`count(*)` }).from(institutions);
  const count = Number(countResult[0]?.count || 0);

  if (count > 0) {
    return count;
  }

  console.log("Seeding initial Malaysian Institutions taxonomy...");
  for (const item of INITIAL_INSTITUTIONS) {
    await db.insert(institutions).values({
      code: item.code,
      name: item.name,
      shortName: item.shortName,
      type: item.type,
      state: item.state,
      aliases: item.aliases,
      applicableLevels: item.applicableLevels,
      website: item.website || null,
      isActive: true,
    }).onConflictDoNothing();
  }

  const newCountResult = await db.select({ count: sql<number>`count(*)` }).from(institutions);
  return Number(newCountResult[0]?.count || INITIAL_INSTITUTIONS.length);
}

/**
 * Search institutions by search string or type.
 */
export async function searchInstitutions(query?: string, type?: string, limit: number = 30) {
  await seedInstitutionsIfEmpty();

  const conditions = [eq(institutions.isActive, true)];

  if (type) {
    conditions.push(eq(institutions.type, type));
  }

  if (query && query.trim().length > 0) {
    const q = `%${query.trim()}%`;
    conditions.push(
      or(
        ilike(institutions.name, q),
        ilike(institutions.code, q),
        ilike(institutions.shortName, q)
      )!
    );
  }

  return await db.select().from(institutions).where(sql`${sql.join(conditions, sql` AND `)}`).limit(limit);
}

/**
 * Match raw string to an institution by code, name, or alias.
 * Concurrency-safe and collision-hardened (Crack 4: Ambiguity Guard).
 */
export async function resolveInstitutionFromRaw(rawName: string) {
  if (!rawName || !rawName.trim()) return null;

  await seedInstitutionsIfEmpty();

  const clean = rawName.trim();
  const cleanLower = clean.toLowerCase();
  const allInstitutions = await db.select().from(institutions).where(eq(institutions.isActive, true));

  // 1. Exact match by unique code or official name
  const exactMatches = allInstitutions.filter(
    (i) => i.code.toLowerCase() === cleanLower || i.name.toLowerCase() === cleanLower
  );
  if (exactMatches.length === 1) return exactMatches[0];
  if (exactMatches.length > 1) {
    console.warn(`[Ambiguity Guard] Multiple entities match code/name "${clean}". Refusing to guess.`);
    return null;
  }

  // 2. Exact match against registered aliases (case-insensitive)
  const exactAliasMatches = allInstitutions.filter((inst) => {
    const aliases = (inst.aliases || []).map((a) => a.toLowerCase().trim());
    return aliases.includes(cleanLower);
  });

  if (exactAliasMatches.length === 1) return exactAliasMatches[0];
  if (exactAliasMatches.length > 1) {
    // Collision detected (e.g., historical abbreviation matching multiple entities)
    console.warn(
      `[Ambiguity Guard] Input "${clean}" matches multiple institutions via alias (${exactAliasMatches
        .map((m) => m.code)
        .join(", ")}). Storing as unlisted rawName for explicit user/admin clarification.`
    );
    return null;
  }

  // 3. Full-phrase containment match (ONLY for strings >= 10 chars to avoid short acronym collisions)
  if (cleanLower.length >= 10) {
    const phraseMatches = allInstitutions.filter((inst) => {
      const instNameLower = inst.name.toLowerCase();
      return instNameLower.includes(cleanLower) || cleanLower.includes(instNameLower);
    });

    if (phraseMatches.length === 1) return phraseMatches[0];
    if (phraseMatches.length > 1) {
      console.warn(`[Ambiguity Guard] Phrase "${clean}" matches multiple institutions (${phraseMatches.map((m) => m.code).join(", ")}).`);
      return null;
    }
  }

  return null;
}

/**
 * Bilingual synonym mappings (Malay <-> English canonical stems)
 */
const BILINGUAL_SYNONYMS: Record<string, string> = {
  teknologi: "tech",
  technology: "tech",
  sains: "science",
  science: "science",
  kebangsaan: "national",
  national: "national",
  pendidikan: "education",
  education: "education",
  antarabangsa: "international",
  international: "international",
  islam: "islamic",
  islamic: "islamic",
  pertanian: "agriculture",
  agriculture: "agriculture",
  pengurusan: "management",
  management: "management",
  perubatan: "medical",
  medical: "medical",
  kolej: "college",
  college: "college",
  institut: "institute",
  institute: "institute",
  kejuruteraan: "engineering",
  engineering: "engineering",
};

/**
 * Tokenize string, normalize bilingual terms, and strip common stopwords.
 */
function tokenizeInstitutionName(str: string): Set<string> {
  const stopWords = new Set(["universiti", "university", "of", "and", "dan", "malaysia", "the", "cawangan", "kampus", "branch"]);
  const tokens = str
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((t) => t.length > 1 && !stopWords.has(t))
    .map((t) => BILINGUAL_SYNONYMS[t] || t);
  return new Set(tokens);
}

/**
 * Similarity check against all existing canonical institutions.
 * Detects duplicate entities, bilingual aliases, branch campuses, and historical acronyms (Crack 3).
 */
export async function checkInstitutionSimilarity(proposedName: string, proposedCode?: string) {
  const allInstitutions = await db.select().from(institutions).where(eq(institutions.isActive, true));
  const proposedTokens = tokenizeInstitutionName(proposedName);
  const cleanProposedName = proposedName.toLowerCase().trim();
  const cleanProposedCode = proposedCode?.toUpperCase().trim();

  for (const inst of allInstitutions) {
    const existingName = inst.name.toLowerCase().trim();
    const existingCode = inst.code.toUpperCase().trim();
    const existingAliases = (inst.aliases || []).map((a) => a.toLowerCase().trim());

    // 1. Direct acronym or code match
    if (cleanProposedCode && (cleanProposedCode === existingCode || existingAliases.includes(cleanProposedCode.toLowerCase()))) {
      return {
        isSimilar: true,
        candidate: inst,
        score: 1.0,
        reason: `Matches canonical code or registered acronym [${inst.code}] for ${inst.name}.`,
      };
    }

    // 2. Direct bilingual alias match (e.g. UIAM matching IIUM, or KUiTTHO matching UTHM)
    const exactAliasMatch = existingAliases.find(
      (a) => a === cleanProposedName || (cleanProposedCode && a === cleanProposedCode.toLowerCase())
    );
    if (exactAliasMatch) {
      return {
        isSimilar: true,
        candidate: inst,
        score: 1.0,
        reason: `Matches known bilingual or historical alias "${exactAliasMatch}" of [${inst.code}] ${inst.name}.`,
      };
    }

    // 3. Branch campus pattern (e.g., "UiTM Cawangan Sarawak", "UTM Kampus KL")
    const isBranch =
      (cleanProposedName.includes("cawangan") || cleanProposedName.includes("kampus") || cleanProposedName.includes("branch")) &&
      (cleanProposedName.includes(existingName) ||
        (cleanProposedCode && cleanProposedName.includes(existingCode.toLowerCase())) ||
        existingAliases.some((a) => a.length > 3 && cleanProposedName.includes(a)));

    if (isBranch) {
      return {
        isSimilar: true,
        candidate: inst,
        score: 0.95,
        reason: `Appears to be a branch campus of existing institution: [${inst.code}] ${inst.name}. Map as an alias or branch campus instead of creating a splinter entity.`,
      };
    }

    // 4. Bilingual Token Jaccard Overlap against Name & Aliases
    const candidatesToCompare = [inst.name, ...(inst.aliases || [])];
    for (const textToCompare of candidatesToCompare) {
      const existingTokens = tokenizeInstitutionName(textToCompare);
      if (proposedTokens.size > 0 && existingTokens.size > 0) {
        const intersection = new Set([...proposedTokens].filter((x) => existingTokens.has(x)));
        const union = new Set([...proposedTokens, ...existingTokens]);
        const jaccard = intersection.size / union.size;
        const containment = intersection.size / Math.min(proposedTokens.size, existingTokens.size);

        if (containment >= 0.75 || jaccard >= 0.65) {
          return {
            isSimilar: true,
            candidate: inst,
            score: Math.max(jaccard, containment),
            reason: `High bilingual token similarity (${Math.round(Math.max(jaccard, containment) * 100)}%) to existing institution: [${inst.code}] ${inst.name} ("${textToCompare}").`,
          };
        }
      }
    }
  }

  return { isSimilar: false };
}

/**
 * Get aggregated list of unresolved raw institution strings with SLA tracking.
 */
export async function getUnresolvedInstitutions() {
  const unresolved = await db
    .select({
      rawName: educationRecords.institutionNameRaw,
      studentCount: count(educationRecords.id),
      sampleLevel: sql<string>`MAX(${educationRecords.level})`,
      sampleProgramme: sql<string>`MAX(${educationRecords.programme})`,
      firstReportedAt: sql<string>`MIN(${educationRecords.createdAt})`,
      daysPending: sql<number>`COALESCE(ROUND(EXTRACT(EPOCH FROM (NOW() - MIN(${educationRecords.createdAt}))) / 86400), 0)::integer`,
    })
    .from(educationRecords)
    .where(
      and(
        isNull(educationRecords.institutionId),
        isNotNull(educationRecords.institutionNameRaw),
        sql`TRIM(${educationRecords.institutionNameRaw}) != ''`
      )
    )
    .groupBy(educationRecords.institutionNameRaw)
    .orderBy(
      desc(sql`COALESCE(ROUND(EXTRACT(EPOCH FROM (NOW() - MIN(${educationRecords.createdAt}))) / 86400), 0)::integer`),
      desc(count(educationRecords.id))
    );

  return unresolved.map((row) => ({
    ...row,
    urgency: row.daysPending >= 7 ? "CRITICAL" : row.daysPending >= 3 ? "WARNING" : "NORMAL",
  }));
}

/**
 * Admin promotes a raw unresolved string into a brand-new canonical institution
 * and bulk updates all matching education records.
 * Transactional & concurrency-safe.
 */
export async function promoteUnresolvedToCanonical(rawInput: unknown) {
  // 1. Strict Zod Validation (Crack 4)
  const validated = PromoteInstitutionInputSchema.parse(rawInput);
  const cleanCode = validated.code.toUpperCase().trim();
  const cleanName = validated.name.trim();
  const cleanRaw = validated.rawName.trim();

  return await db.transaction(async (tx) => {
    // 2. Duplicate Detection
    const existing = await tx
      .select({ id: institutions.id, code: institutions.code, name: institutions.name })
      .from(institutions)
      .where(
        or(
          eq(institutions.code, cleanCode),
          ilike(institutions.name, cleanName)
        )
      )
      .limit(1);

    if (existing.length > 0) {
      throw new Error(`An institution with code "${cleanCode}" or name "${cleanName}" already exists (ID: ${existing[0].id}). Use mapping instead.`);
    }

    // 3. Similarity & Branch Campus Guard (Crack 2)
    if (!validated.forceOverride) {
      const similarity = await checkInstitutionSimilarity(cleanName, cleanCode);
      if (similarity.isSimilar && similarity.candidate) {
        const err = new Error(
          `Similarity Guard: ${similarity.reason} Map this entry as an alias of [${similarity.candidate.code}] ${similarity.candidate.name} or enable 'forceOverride' to create as a separate autonomous entity.`
        );
        (err as any).candidate = similarity.candidate;
        (err as any).code = "SIMILAR_INSTITUTION_EXISTS";
        throw err;
      }
    }

    // 4. Insert Canonical Institution
    const [newInst] = await tx
      .insert(institutions)
      .values({
        code: cleanCode,
        name: cleanName,
        shortName: validated.shortName?.trim() || null,
        type: validated.type,
        state: validated.state?.trim() || null,
        aliases: Array.from(new Set([...(validated.aliases || []), cleanRaw, cleanName])),
        applicableLevels: validated.applicableLevels || ["DEGREE", "DIPLOMA", "FOUNDATION"],
        isActive: true,
      })
      .returning();

    // 4. Bulk update all matching education records and collect IDs
    const updatedRows = await tx
      .update(educationRecords)
      .set({
        institutionId: newInst.id,
        institution: newInst.name,
        updatedAt: new Date(),
      })
      .where(
        or(
          eq(educationRecords.institutionNameRaw, cleanRaw),
          eq(educationRecords.institution, cleanRaw)
        )
      )
      .returning({ id: educationRecords.id });

    return {
      newInstitution: newInst,
      affectedCount: updatedRows.length,
      affectedRecordIds: updatedRows.map((r) => r.id),
    };
  });
}

/**
 * Admin maps an unresolved raw string to an existing canonical institution
 * and updates matching education records and alias list.
 * Transactional & concurrency-safe with row lock (Crack 5).
 */
export async function mapUnresolvedToExisting(rawName: string, targetInstitutionId: number) {
  const cleanRaw = rawName.trim();
  if (!cleanRaw) {
    throw new Error("Raw institution name cannot be blank.");
  }

  return await db.transaction(async (tx) => {
    // 1. Concurrency lock on target institution row to eliminate race conditions
    const [targetInst] = await tx
      .select()
      .from(institutions)
      .where(eq(institutions.id, targetInstitutionId))
      .for("update");

    if (!targetInst) {
      throw new Error(`Target institution with ID ${targetInstitutionId} does not exist.`);
    }

    // 2. Append rawName to aliases if not already present (atomic within row lock)
    const currentAliases = (targetInst.aliases as string[]) || [];
    const exists = currentAliases.some((a) => a.toLowerCase() === cleanRaw.toLowerCase());

    if (!exists) {
      const updatedAliases = [...currentAliases, cleanRaw];
      await tx
        .update(institutions)
        .set({ aliases: updatedAliases, updatedAt: new Date() })
        .where(eq(institutions.id, targetInstitutionId));
      targetInst.aliases = updatedAliases;
    }

    // 3. Bulk update education records and collect IDs
    const updatedRows = await tx
      .update(educationRecords)
      .set({
        institutionId: targetInst.id,
        institution: targetInst.name,
        updatedAt: new Date(),
      })
      .where(
        or(
          eq(educationRecords.institutionNameRaw, cleanRaw),
          eq(educationRecords.institution, cleanRaw)
        )
      )
      .returning({ id: educationRecords.id });

    return {
      mappedTo: targetInst,
      affectedCount: updatedRows.length,
      affectedRecordIds: updatedRows.map((r) => r.id),
    };
  });
}
