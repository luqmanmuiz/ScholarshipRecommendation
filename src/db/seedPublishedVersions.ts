import { db } from "./index.ts";
import { scholarships, scholarshipVersions } from "./schema.ts";
import { eq, and } from "drizzle-orm";
import { RuleGroup, LeafRule, RuleNode } from "../domain/evaluator/types.ts";
import {
  detectInstitutionRestrictions,
  normalizeAndMapCourse,
} from "../domain/compiler/compileScrapedToRuleTree.ts";

/**
 * Verified corrections for scholarships misclassified as 'Degree' during ingestion.
 */
export const CORRECTED_STUDY_LEVELS: Record<number, string[]> = {
  20: ["MASTER", "PHD"], // Gates Cambridge Scholarship 2027
  21: ["MASTER", "PHD"], // Lee Kuan Yew School of Public Policy (LKYSPP)
  22: ["MASTER"], // JAPAN-IMF Scholarship Program For Asia (JISPA)
  27: ["MASTER"], // MBA Scholarship by Saito University College
  35: ["MASTER", "PHD"], // Hanns Seidel Foundation (HSF)
  36: ["MASTER", "PHD"], // Rosa Luxemburg Scholarship
  39: ["FOUNDATION", "A_LEVEL"], // UCSI College Pre-U Scholarship
  43: ["DIPLOMA"], // Monash Diploma Merit Scholarship
  48: ["PHD"], // Fulbright Malaysian Scholar Program
  51: ["MASTER"], // Asian Development Bank Japan Scholarship Program
  52: ["DIPLOMA", "DEGREE"], // UoC Nursing Scholarship with Partner Hospitals
  59: ["MASTER", "PHD"], // Multimedia University (MMU) Achievers Research Scholarship
  60: ["MASTER", "PHD"], // APU Postgraduate Scholarship 2026
};

/**
 * Explicit canonical nationality classification for all 53 scholarships in the system.
 * Throws loudly if any scholarship is not explicitly mapped.
 */
export const EXPLICIT_NATIONALITY_CONFIG: Record<
  number,
  {
    nationalityType: "MALAYSIAN_ONLY" | "FOREIGN_ONLY" | "OPEN_INTERNATIONAL";
    eligibleNationalities: string[];
  }
> = {
  // --- Category A: FOREIGN ONLY (Inbound Overseas Students) ---
  25: { nationalityType: "FOREIGN_ONLY", eligibleNationalities: ["Philippines", "Filipino"] }, // NEMSU Lianga
  28: { nationalityType: "FOREIGN_ONLY", eligibleNationalities: ["Indonesia", "Laos", "Cambodia", "Myanmar", "Vietnam"] }, // ASEAN Merit MILA

  // --- Category B: OPEN INTERNATIONAL (Both Malaysian & International Students) ---
  20: { nationalityType: "OPEN_INTERNATIONAL", eligibleNationalities: ["*"] }, // Gates Cambridge Scholarship
  21: { nationalityType: "OPEN_INTERNATIONAL", eligibleNationalities: ["*"] }, // Lee Kuan Yew School of Public Policy (LKYSPP)
  22: { nationalityType: "OPEN_INTERNATIONAL", eligibleNationalities: ["*"] }, // JAPAN-IMF Scholarship (JISPA)
  24: { nationalityType: "OPEN_INTERNATIONAL", eligibleNationalities: ["*"] }, // Universitas Esa Unggul (ASEAN excl Indonesia)
  35: { nationalityType: "OPEN_INTERNATIONAL", eligibleNationalities: ["*"] }, // Hanns Seidel Foundation (HSF)
  36: { nationalityType: "OPEN_INTERNATIONAL", eligibleNationalities: ["*"] }, // Rosa Luxemburg Scholarship
  50: { nationalityType: "OPEN_INTERNATIONAL", eligibleNationalities: ["*"] }, // Kaplan High Achievers Scholarship
  51: { nationalityType: "OPEN_INTERNATIONAL", eligibleNationalities: ["*"] }, // Asian Development Bank Japan Scholarship
  59: { nationalityType: "OPEN_INTERNATIONAL", eligibleNationalities: ["*"] }, // Multimedia University (MMU) Achievers Research

  // --- Category C: MALAYSIAN ONLY (Strictly Malaysian Citizens) ---
  1:  { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // PETRONAS PESP
  2:  { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // Maybank Group Scholarship
  3:  { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // Yayasan Sime Darby Excellence
  4:  { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // CIMB ASEAN Scholarship (Malaysian track)
  5:  { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // Kijang Undergraduate Scholarship
  6:  { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // Gamuda Scholarship
  7:  { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // The Star Education Fund
  8:  { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // Kuok Foundation Undergraduate Awards
  9:  { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // Axiata Foundation All-Star Scholarship
  10: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // Shell Malaysia Scholarship Award
  19: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // Biasiswa Siswi Safi
  23: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // The Creador Scholarship
  26: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // SMILE - MSU Mobility
  27: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // MBA Scholarship by Saito
  29: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // BAC & ZICO Trust
  30: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // Future Leaders Scholarship
  31: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // AIA Penyala Harapan
  32: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // PMG Scholarship
  33: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // TLS Rahmat Lim Scholarship
  34: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // Yayasan KLK Scholarship
  37: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // Tan Sri Lee Loy Seng Foundation
  38: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // Sunway University Undergraduate
  39: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // UCSI College Pre-U Scholarship
  40: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // UNITAR I-Future Scholarship
  41: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // UOW Malaysia High Achiever
  42: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // Raffles University Merit
  43: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // Monash Diploma Merit Scholarship
  44: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // PIDM Undergraduate Scholarship
  45: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // Agrobank Scholarship Award Program
  46: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // Yayasan Sime Darby Special Needs
  47: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // UM-Wales High Achiever
  48: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // Fulbright Malaysian Scholar Program
  49: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // Yayasan PKT Peninsula College Sports
  52: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // UoC Nursing Scholarship
  53: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // Budimas Scholarship Programme
  54: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // Gadang Scholarship Programme
  55: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // MSU SMILE
  56: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // MSU SCORE
  57: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // MSU MORE
  58: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // MSU President's
  60: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // APU Postgraduate Scholarship
  61: { nationalityType: "MALAYSIAN_ONLY", eligibleNationalities: ["Malaysian"] }, // TAR UMT Merit Scholarship
};

/**
 * Explicit gender restrictions.
 */
export const EXPLICIT_GENDER_CONFIG: Record<number, "female" | "male"> = {
  19: "female", // Biasiswa Siswi Safi 2026
};

/**
 * Explicit disability (OKU) restrictions.
 */
export const EXPLICIT_DISABILITY_CONFIG: Record<number, boolean> = {
  46: true, // Yayasan Sime Darby Special Needs Bursary 2026
};

/**
 * Explicit hard monthly household income ceilings (RM).
 */
export const EXPLICIT_INCOME_CAPS: Record<number, number> = {
  53: 4850,  // Budimas Scholarship Programme (RM4,850 / B40)
  3: 11000,  // Yayasan Sime Darby Undergraduate Excellence (RM11,000)
  19: 10000, // Biasiswa Siswi Safi 2026 (RM10,000)
  30: 20000, // Future Leaders Scholarship (RM20,000)
  31: 11000, // AIA Penyala Harapan Scholarship (RM11,000)
};

/**
 * Explicit specialized programme keyword filters.
 */
export const EXPLICIT_PROGRAMME_RESTRICTIONS: Record<number, { keywords: string; label: string }> = {
  54: { keywords: "civil|awam|structural", label: "Civil / Structural Engineering" }, // Gadang (Civil only)
};

export async function seedPublishedVersions(): Promise<void> {
  console.log("Seeding canonical published scholarship versions with rule trees...");

  const allSchs = await db.select().from(scholarships);

  // Wrap all updates inside an atomic database transaction
  await db.transaction(async (tx) => {
    for (const sch of allSchs) {
      // 1. Resolve canonical study levels
      const effectiveLevels = CORRECTED_STUDY_LEVELS[sch.id] || sch.studyLevels || [];

      // 2. Resolve canonical nationality config (Strictly explicit, no silent default!)
      const natConfig = EXPLICIT_NATIONALITY_CONFIG[sch.id];
      if (!natConfig) {
        throw new Error(
          `UnhandledNationalityTypeError: Scholarship [ID ${sch.id}] "${sch.title}" has no explicit nationality configuration in EXPLICIT_NATIONALITY_CONFIG!`
        );
      }

      // 3. Build strictly verified rules from existing canonical scholarship data
      const rules: LeafRule[] = [];

      // Institutional restriction (MSU, Budimas, Sunway, Monash, BAC, Veritas, etc.)
      const instRestriction = detectInstitutionRestrictions(
        sch.title,
        sch.providerName,
        sch.eligibleCourses,
        sch.criteriaRaw
      );

      if (instRestriction) {
        rules.push({
          id: `rule-inst-${sch.id}`,
          kind: "RULE",
          selector: {
            domain: "education",
            filters: [],
            quantifier: "CURRENT",
            targetType: "attribute",
            attribute: "institutionCode",
          },
          valueType: "string_set",
          operator: "IN",
          expectedValue: instRestriction.codes,
          requirementType: "mandatory",
          evaluationMode: "deterministic",
          title: `Eligible Institution: ${instRestriction.label}`,
        });
      }

      // Nationality requirement (Explicit based on canonical nationalityType)
      if (natConfig.nationalityType === "MALAYSIAN_ONLY") {
        rules.push({
          id: `rule-nat-${sch.id}`,
          kind: "RULE",
          selector: { domain: "personal", attribute: "nationality" },
          valueType: "string",
          operator: "EQUALS",
          expectedValue: "Malaysian",
          requirementType: "mandatory",
          evaluationMode: "deterministic",
          title: "Malaysian Citizenship",
        });
      } else if (natConfig.nationalityType === "FOREIGN_ONLY") {
        rules.push({
          id: `rule-nat-${sch.id}`,
          kind: "RULE",
          selector: { domain: "personal", attribute: "nationality" },
          valueType: "string_set",
          operator: "IN",
          expectedValue: natConfig.eligibleNationalities,
          requirementType: "mandatory",
          evaluationMode: "deterministic",
          title: `Eligible Nationalities: ${natConfig.eligibleNationalities.join(", ")}`,
        });
      } else if (natConfig.nationalityType === "OPEN_INTERNATIONAL") {
        // OPEN_INTERNATIONAL: No nationality rule compiled -> open to all nationalities
      }

      // Explicit minimum CGPA (ONLY when actually specified in database, NEVER fabricated)
      if (sch.minGpa && sch.minGpa > 0) {
        rules.push({
          id: `rule-cgpa-${sch.id}`,
          kind: "RULE",
          selector: {
            domain: "education",
            filters: [],
            quantifier: "LATEST",
            targetType: "attribute",
            attribute: "cgpa",
          },
          valueType: "number",
          operator: "GTE",
          expectedValue: sch.minGpa,
          requirementType: "mandatory",
          evaluationMode: "deterministic",
          title: `Minimum CGPA ≥ ${sch.minGpa.toFixed(2)}`,
        });
      }

      // Explicit study levels restriction (ONLY when populated in dataset)
      if (Array.isArray(effectiveLevels) && effectiveLevels.length > 0) {
        rules.push({
          id: `rule-levels-${sch.id}`,
          kind: "RULE",
          selector: {
            domain: "education",
            filters: [],
            quantifier: "CURRENT",
            targetType: "attribute",
            attribute: "level",
          },
          valueType: "string_set",
          operator: "IN",
          expectedValue: effectiveLevels,
          requirementType: "mandatory",
          evaluationMode: "deterministic",
          title: `Eligible Study Levels: ${effectiveLevels.join(", ")}`,
        });
      }

      // Explicit course disciplines restriction (ONLY when courses are specified and not open-to-all)
      if (Array.isArray(sch.eligibleCourses) && sch.eligibleCourses.length > 0) {
        const mappedCategories = new Set<string>();
        let isOpenToAll = false;

        for (const rawCourse of sch.eligibleCourses) {
          const categories = normalizeAndMapCourse(rawCourse);
          for (const cat of categories) {
            if (cat === "*") {
              isOpenToAll = true;
            } else {
              mappedCategories.add(cat);
            }
          }
        }

        if (!isOpenToAll && mappedCategories.size > 0) {
          const categoriesList = Array.from(mappedCategories);
          rules.push({
            id: `rule-field-${sch.id}`,
            kind: "RULE",
            selector: {
              domain: "education",
              filters: [],
              quantifier: "CURRENT",
              targetType: "attribute",
              attribute: "fieldCategory",
            },
            valueType: "string_set",
            operator: "IN",
            expectedValue: categoriesList,
            requirementType: "mandatory",
            evaluationMode: "deterministic",
            title: `Eligible Study Disciplines: ${sch.eligibleCourses.slice(0, 3).join(", ")}`,
          });
        }
      }

      // Explicit Gender Restriction (e.g. Siswi Safi ID 19)
      const genderReq = EXPLICIT_GENDER_CONFIG[sch.id];
      if (genderReq) {
        rules.push({
          id: `rule-gender-${sch.id}`,
          kind: "RULE",
          selector: { domain: "personal", attribute: "gender" },
          valueType: "string",
          operator: "EQUALS",
          expectedValue: genderReq,
          requirementType: "mandatory",
          evaluationMode: "deterministic",
          title: `${genderReq === "female" ? "Female" : "Male"} Students Only`,
        });
      }

      // Explicit Disability / OKU Restriction (e.g. YSD Special Needs ID 46)
      const disabilityReq = EXPLICIT_DISABILITY_CONFIG[sch.id];
      if (disabilityReq !== undefined) {
        rules.push({
          id: `rule-disability-${sch.id}`,
          kind: "RULE",
          selector: { domain: "eligibility", attribute: "isDisabledPerson" },
          valueType: "boolean",
          operator: "EQUALS",
          expectedValue: disabilityReq,
          requirementType: "mandatory",
          evaluationMode: "deterministic",
          title: "Registered OKU Cardholder Required",
        });
      }

      // Explicit Household Income Cap (e.g. Budimas, YSD, Safi, Future Leaders, AIA)
      const incomeCap = EXPLICIT_INCOME_CAPS[sch.id];
      if (incomeCap) {
        rules.push({
          id: `rule-income-${sch.id}`,
          kind: "RULE",
          selector: { domain: "financial", attribute: "householdMonthlyIncome" },
          valueType: "number",
          operator: "LTE",
          expectedValue: incomeCap,
          requirementType: "mandatory",
          evaluationMode: "deterministic",
          title: `Household Monthly Income ≤ RM ${incomeCap.toLocaleString()}`,
        });
      }

      // Explicit Specialized Programme Keywords (e.g. Gadang Civil Engineering ID 54)
      const progReq = EXPLICIT_PROGRAMME_RESTRICTIONS[sch.id];
      if (progReq) {
        rules.push({
          id: `rule-prog-${sch.id}`,
          kind: "RULE",
          selector: {
            domain: "education",
            filters: [],
            quantifier: "CURRENT",
            targetType: "attribute",
            attribute: "programme",
          },
          valueType: "string",
          operator: "CONTAINS",
          expectedValue: progReq.keywords,
          requirementType: "mandatory",
          evaluationMode: "deterministic",
          title: `Specialised Programme: ${progReq.label}`,
        });
      }

      const ruleTree: RuleGroup = {
        id: `tree-root-${sch.id}`,
        kind: "GROUP",
        logicalOperator: "ALL_OF",
        children: rules as RuleNode[],
      };

      // 3. Check if version 1 already exists for this scholarship
      const [existingVersion] = await tx
        .select({ id: scholarshipVersions.id })
        .from(scholarshipVersions)
        .where(
          and(
            eq(scholarshipVersions.scholarshipId, sch.id),
            eq(scholarshipVersions.versionNumber, 1)
          )
        )
        .limit(1);

      let versionId: number;

      if (existingVersion) {
        versionId = existingVersion.id;
        await tx
          .update(scholarshipVersions)
          .set({
            ruleTree: ruleTree,
            informationalCriteria: sch.criteriaRaw ? [sch.criteriaRaw] : [],
          })
          .where(eq(scholarshipVersions.id, versionId));
      } else {
        const [insertedVersion] = await tx
          .insert(scholarshipVersions)
          .values({
            scholarshipId: sch.id,
            versionNumber: 1,
            ruleSchemaVersion: 1,
            effectiveFrom: new Date(),
            ruleTree: ruleTree,
            informationalCriteria: sch.criteriaRaw ? [sch.criteriaRaw] : [],
            audit: {
              extractedBy: "scraper_rule",
              extractionTimestamp: new Date().toISOString(),
              verificationNotes: "Bootstrapped with institutional, level, and discipline constraints.",
            },
          })
          .returning({ id: scholarshipVersions.id });

        versionId = insertedVersion.id;
      }

      // 4. Update scholarship pointer and sync corrected studyLevels & nationalityType
      await tx
        .update(scholarships)
        .set({
          studyLevels: effectiveLevels,
          nationalityType: natConfig.nationalityType,
          eligibleNationalities: natConfig.eligibleNationalities,
          currentPublishedVersionId: versionId,
          status: sch.status === "expired" || sch.status === "inactive" ? sch.status : "active",
          updatedAt: new Date(),
        })
        .where(eq(scholarships.id, sch.id));
    }
  });

  console.log(`Successfully bootstrapped canonical versions for ${allSchs.length} scholarships.`);
}

// Auto-run if executed directly
if (import.meta.url === `file://${process.argv[1]}`) {
  seedPublishedVersions()
    .then(() => process.exit(0))
    .catch((err: unknown) => {
      console.error(err);
      process.exit(1);
    });
}
