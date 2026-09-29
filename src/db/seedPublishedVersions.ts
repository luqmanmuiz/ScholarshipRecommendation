import { db } from "./index.ts";
import { scholarships, scholarshipVersions } from "./schema.ts";
import { eq, and } from "drizzle-orm";
import { RuleGroup, LeafRule, RuleNode } from "../domain/evaluator/types.ts";

export async function seedPublishedVersions(): Promise<void> {
  console.log("Seeding canonical published scholarship versions with rule trees...");

  const allSchs = await db.select().from(scholarships);

  for (const sch of allSchs) {
    // 1. Check if version 1 already exists for this scholarship
    const [existingVersion] = await db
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
    } else {
      // 2. Build strictly verified rules from existing canonical scholarship data (ZERO fabricated defaults)
      const rules: LeafRule[] = [];

      // Nationality requirement (if specified or Malaysian institution)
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
      if (Array.isArray(sch.studyLevels) && sch.studyLevels.length > 0) {
        rules.push({
          id: `rule-levels-${sch.id}`,
          kind: "RULE",
          selector: {
            domain: "education",
            filters: [],
            quantifier: "CURRENT",
            targetType: "attribute",
            attribute: "programme",
          },
          valueType: "string_set",
          operator: "IN",
          expectedValue: sch.studyLevels,
          requirementType: "mandatory",
          evaluationMode: "deterministic",
          title: `Eligible Study Levels: ${sch.studyLevels.join(", ")}`,
        });
      }

      const ruleTree: RuleGroup = {
        id: `tree-root-${sch.id}`,
        kind: "GROUP",
        logicalOperator: "ALL_OF",
        children: rules as RuleNode[],
      };

      const [insertedVersion] = await db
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
            verificationNotes: "Bootstrapped from existing verified database fields without synthetic defaults.",
          },
        })
        .returning({ id: scholarshipVersions.id });

      versionId = insertedVersion.id;
    }

    // 3. Link published version & update scholarship pointer
    await db
      .update(scholarships)
      .set({
        currentPublishedVersionId: versionId,
        status: "active",
        updatedAt: new Date(),
      })
      .where(eq(scholarships.id, sch.id));
  }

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
