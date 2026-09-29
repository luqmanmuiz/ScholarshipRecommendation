import { db } from "../db/index.ts";
import { scholarships, scholarshipVersions } from "../db/schema.ts";
import { eq, and, gt, or, isNull } from "drizzle-orm";
import {
  StudentProfile,
  ScholarshipVersion,
  EvaluationReport,
  FinalMatchStatus,
  RuleGroup,
} from "../domain/evaluator/types.ts";
import { evaluateScholarship } from "../domain/evaluator/evaluateRuleTree.ts";
import { StudentProfileService } from "./studentProfileService.ts";

export interface MatchingServiceResult {
  profile: StudentProfile;
  totalEvaluated: number;
  eligibleCount: number;
  potentialMatchCount: number;
  notEligibleCount: number;
  reports: {
    eligible: EvaluationReport[];
    potentialMatches: EvaluationReport[];
    notEligible: EvaluationReport[];
  };
  globalMissingPrompts: {
    label: string;
    reason: string;
    impactedScholarshipsCount: number;
  }[];
}

export class EligibilityMatchingService {
  /**
   * Queries published scholarships from DB and evaluates against the provided StudentProfile.
   * ZERO eligibility logic in this service — purely orchestrates data & calls pure Phase 1 evaluator.
   */
  static async evaluateProfile(profileId: number): Promise<MatchingServiceResult> {
    // 1. Load Aggregated Domain Student Profile
    const profile = await StudentProfileService.getStudentProfile(profileId);
    if (!profile) {
      throw new Error(`Profile with ID ${profileId} not found.`);
    }

    // 2. Query published active scholarships with their active published version
    const now = new Date();
    const rows = await db
      .select({
        scholarshipId: scholarships.id,
        title: scholarships.title,
        providerName: scholarships.providerName,
        providerWebsite: scholarships.providerWebsite,
        sourceUrl: scholarships.sourceUrl,
        amount: scholarships.amount,
        versionId: scholarshipVersions.id,
        versionNumber: scholarshipVersions.versionNumber,
        ruleSchemaVersion: scholarshipVersions.ruleSchemaVersion,
        effectiveFrom: scholarshipVersions.effectiveFrom,
        effectiveUntil: scholarshipVersions.effectiveUntil,
        deadline: scholarshipVersions.deadline,
        ruleTree: scholarshipVersions.ruleTree,
        informationalCriteria: scholarshipVersions.informationalCriteria,
        audit: scholarshipVersions.audit,
      })
      .from(scholarships)
      .innerJoin(
        scholarshipVersions,
        eq(scholarships.currentPublishedVersionId, scholarshipVersions.id)
      )
      .where(
        and(
          eq(scholarships.status, "active"),
          or(
            isNull(scholarshipVersions.effectiveUntil),
            gt(scholarshipVersions.effectiveUntil, now)
          )
        )
      );

    // 3. Evaluate each published version against the pure evaluator
    const reports: EvaluationReport[] = [];

    for (const row of rows) {
      const scholarshipDomainVersion: ScholarshipVersion = {
        id: String(row.versionId),
        scholarshipId: String(row.scholarshipId),
        versionNumber: row.versionNumber,
        ruleSchemaVersion: row.ruleSchemaVersion,
        effectiveFrom: row.effectiveFrom.toISOString(),
        effectiveUntil: row.effectiveUntil ? row.effectiveUntil.toISOString() : null,
        deadline: row.deadline ? row.deadline.toISOString() : null,
        ruleTree: row.ruleTree as RuleGroup,
        informationalCriteria: row.informationalCriteria || [],
        audit: row.audit,
      };

      const report = evaluateScholarship(profile, scholarshipDomainVersion);
      // Attach metadata for frontend display and official portal access
      report.scholarshipTitle = row.title;
      report.providerName = row.providerName || null;
      report.providerWebsite = row.providerWebsite || null;
      report.sourceUrl = row.sourceUrl || null;
      report.amount = row.amount || null;
      report.deadline = row.deadline ? row.deadline.toISOString() : null;
      reports.push(report);
    }

    // 4. Group reports by FinalMatchStatus
    const eligible = reports.filter((r) => r.matchStatus === "ELIGIBLE");
    const potentialMatches = reports.filter((r) => r.matchStatus === "POTENTIAL_MATCH");
    const notEligible = reports.filter((r) => r.matchStatus === "NOT_ELIGIBLE");

    // 5. Aggregate missing information prompts across potential matches
    const promptMap = new Map<string, { label: string; reason: string; count: number }>();
    for (const pm of potentialMatches) {
      for (const prompt of pm.missingInformationPrompts) {
        const key = prompt.label;
        const existing = promptMap.get(key);
        if (existing) {
          existing.count += 1;
        } else {
          promptMap.set(key, {
            label: prompt.label,
            reason: prompt.reason,
            count: 1,
          });
        }
      }
    }

    const globalMissingPrompts = Array.from(promptMap.values())
      .sort((a, b) => b.count - a.count)
      .map((item) => ({
        label: item.label,
        reason: item.reason,
        impactedScholarshipsCount: item.count,
      }));

    return {
      profile,
      totalEvaluated: reports.length,
      eligibleCount: eligible.length,
      potentialMatchCount: potentialMatches.length,
      notEligibleCount: notEligible.length,
      reports: {
        eligible,
        potentialMatches,
        notEligible,
      },
      globalMissingPrompts,
    };
  }
}
