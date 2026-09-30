import { z } from "zod";

/* ==========================================================================
   1. EVALUATOR PRIMITIVES & OPERATORS
   ========================================================================== */

export type EvaluationResult = "PASS" | "FAIL" | "UNKNOWN" | "NOT_APPLICABLE";
export type FinalMatchStatus = "ELIGIBLE" | "POTENTIAL_MATCH" | "NOT_ELIGIBLE";
export type RequirementType = "mandatory" | "preference";
export type EvaluationMode = "deterministic" | "manual" | "informational";
export type CollectionQuantifier = "ANY" | "ALL" | "CURRENT" | "LATEST";

export type RuleValue = string | number | boolean | string[] | number[];
export type ActualValue = string | number | boolean | string[] | number[] | null | undefined;

/* ==========================================================================
   2. HIERARCHY FOR LATEST ORDERING
   ========================================================================== */

export const EDUCATION_LEVEL_HIERARCHY: Record<string, number> = {
  PHD: 10,
  MASTER: 9,
  DEGREE: 8,
  DIPLOMA: 7,
  A_LEVEL: 6,
  STPM: 5,
  MATRICULATION: 4,
  FOUNDATION: 3,
  SPM: 2,
  O_LEVEL: 1,
};

/* ==========================================================================
   3. TYPED STUDENT DOMAIN & VALIDATION CONSTRAINTS (ZOD)
   ========================================================================== */

export const EducationLevelEnum = z.enum([
  "SPM",
  "O_LEVEL",
  "STPM",
  "MATRICULATION",
  "FOUNDATION",
  "A_LEVEL",
  "DIPLOMA",
  "DEGREE",
  "MASTER",
  "PHD",
]);
export type EducationLevel = z.infer<typeof EducationLevelEnum>;

export const StudyStatusEnum = z.enum(["completed", "enrolled", "offer_received"]);
export type StudyStatus = z.infer<typeof StudyStatusEnum>;

export const SpmGradeEnum = z.enum(["A+", "A", "A-", "B+", "B", "C+", "C", "D", "E", "G"]);
export type SpmGrade = z.infer<typeof SpmGradeEnum>;

// Discriminated Union untuk ResultDetails dengan Dynamic Scale Validation
export const ResultDetailsSchema = z.discriminatedUnion("type", [
  z
    .object({
      type: z.literal("CGPA"),
      cgpa: z.number().min(0.0),
      maxScale: z.number().positive().default(4.0),
    })
    .refine((data) => data.cgpa <= data.maxScale, {
      message: "CGPA cannot exceed maxScale",
      path: ["cgpa"],
    }),
  z.object({
    type: z.literal("SPM_GRADES"),
    numberOfA: z.number().int().min(0).max(12),
    subjectGrades: z.record(z.string(), SpmGradeEnum).optional(),
  }),
  z.object({
    type: z.literal("A_LEVEL_GRADES"),
    grades: z.array(z.string().regex(/^[A-E]\*?$/)).min(1),
  }),
  z.object({
    type: z.literal("PERCENTAGE"),
    percentage: z.number().min(0.0).max(100.0),
  }),
  z.object({
    type: z.literal("OTHER"),
    rawStatement: z.string().max(255).optional(),
  }),
]);
export type ResultDetails = z.infer<typeof ResultDetailsSchema>;

export const EducationRecordSchema = z.object({
  id: z.string(),
  level: EducationLevelEnum,
  status: StudyStatusEnum,
  institutionId: z.number().int().nullable().optional(),
  institutionNameRaw: z.string().trim().max(255).optional(),
  institutionType: z.string().trim().max(100).optional(),
  institutionCode: z.string().trim().max(50).optional(),
  institution: z.string().trim().min(1).max(255).optional(),
  programme: z.string().trim().min(1).max(255).optional(),
  fieldCategory: z.string().trim().min(1).max(100),
  fieldSubcategory: z.string().trim().max(100).optional(),
  studyYear: z.number().int().min(1).max(10).nullable().optional(),
  studySemester: z.number().int().min(1).max(4).nullable().optional(),
  expectedCompletionDate: z.string().regex(/^\d{4}-\d{2}$/).nullable().optional(),
  createdAt: z.string().optional(),
  result: ResultDetailsSchema,
});
export type EducationRecord = z.infer<typeof EducationRecordSchema>;

export const PersonalProfileSchema = z.object({
  nationality: z.string().trim().min(1).default("Malaysian"),
  stateOfOrigin: z.string().trim().min(1).optional(),
  age: z.number().int().min(10).max(100).optional(),
  gender: z.enum(["male", "female"]).optional(),
});
export type PersonalProfile = z.infer<typeof PersonalProfileSchema>;

export const EligibilityProfileSchema = z.object({
  isBumiputera: z.boolean().optional(),
  isOrphan: z.boolean().optional(),
  isDisabledPerson: z.boolean().optional(), // OKU
  isFirstGenerationStudent: z.boolean().optional(),
  isRuralAreaResident: z.boolean().optional(),
});
export type EligibilityProfile = z.infer<typeof EligibilityProfileSchema>;

export const FinancialProfileSchema = z.object({
  householdMonthlyIncome: z.number().min(0.0),
  householdSize: z.number().int().min(1),
  numberOfDependents: z.number().int().min(0).optional(),
});
export type FinancialProfile = z.infer<typeof FinancialProfileSchema>;

export interface StudentProfile {
  id: string;
  userId?: string | null;
  personal: PersonalProfile;
  eligibility: EligibilityProfile;
  financial: FinancialProfile;
  educations: EducationRecord[];
  createdAt?: string;
  updatedAt?: string;
}

/* ==========================================================================
   4. STRUCTURED DOMAIN SELECTORS (ZOD & TS)
   ========================================================================== */

export const PersonalSelectorSchema = z.object({
  domain: z.literal("personal"),
  attribute: z.enum(["nationality", "stateOfOrigin", "age", "gender"]),
});
export type PersonalSelector = z.infer<typeof PersonalSelectorSchema>;

export const EligibilitySelectorSchema = z.object({
  domain: z.literal("eligibility"),
  attribute: z.enum([
    "isBumiputera",
    "isOrphan",
    "isDisabledPerson",
    "isFirstGenerationStudent",
    "isRuralAreaResident",
  ]),
});
export type EligibilitySelector = z.infer<typeof EligibilitySelectorSchema>;

export const FinancialSelectorSchema = z.object({
  domain: z.literal("financial"),
  attribute: z.enum([
    "householdMonthlyIncome",
    "householdSize",
    "numberOfDependents",
    "perCapitaIncome",
  ]),
});
export type FinancialSelector = z.infer<typeof FinancialSelectorSchema>;

export const EducationFilterSchema = z.object({
  field: z.enum(["level", "status", "fieldCategory", "fieldSubcategory"]),
  operator: z.enum(["EQUALS", "IN"]),
  value: z.union([z.string(), z.array(z.string())]),
});
export type EducationFilter = z.infer<typeof EducationFilterSchema>;

export const GeneralEducationAttributeEnum = z.enum([
  "level",
  "fieldCategory",
  "studyYear",
  "studySemester",
  "cgpa",
  "numberOfA",
  "percentage",
  "institution",
  "institutionId",
  "institutionType",
  "institutionCode",
  "programme",
]);
export type GeneralEducationAttribute = z.infer<typeof GeneralEducationAttributeEnum>;

export const EducationSelectorSchema = z
  .discriminatedUnion("targetType", [
    z.object({
      domain: z.literal("education"),
      filters: z.array(EducationFilterSchema),
      quantifier: z.enum(["ANY", "ALL", "CURRENT", "LATEST"]),
      targetType: z.literal("attribute"),
      attribute: GeneralEducationAttributeEnum,
    }),
    z.object({
      domain: z.literal("education"),
      filters: z.array(EducationFilterSchema),
      quantifier: z.enum(["ANY", "ALL", "CURRENT", "LATEST"]),
      targetType: z.literal("subject_grade"),
      subjectName: z.string().min(1),
    }),
  ])
  .superRefine((sel, ctx) => {
    // Schema-Level Enforcement for Institutional Residency (Crack 1)
    if (sel.targetType === "attribute") {
      const isInstitutionalAttr = [
        "institution",
        "institutionId",
        "institutionCode",
        "institutionType",
      ].includes(sel.attribute);

      if (isInstitutionalAttr && sel.quantifier === "ANY") {
        const hasStatusFilter = sel.filters.some((f) => f.field === "status");
        if (!hasStatusFilter) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            message: `Institutional rule on "${sel.attribute}" cannot use quantifier "ANY" without an explicit status filter (e.g. status EQUALS "enrolled" or "completed"). Use quantifier "CURRENT" for active enrollment to eliminate historical false positives.`,
            path: ["quantifier"],
          });
        }
      }
    }
  });
export type EducationSelector = z.infer<typeof EducationSelectorSchema>;

export const DomainSelectorSchema = z.union([
  PersonalSelectorSchema,
  EligibilitySelectorSchema,
  FinancialSelectorSchema,
  EducationSelectorSchema,
]);
export type DomainSelector = z.infer<typeof DomainSelectorSchema>;

/* ==========================================================================
   5. COUPLED OPERATOR & VALUE TYPE (ZERO `any` ZOD SCHEMAS & TYPES)
   ========================================================================== */

const BaseRuleMetadataSchema = z.object({
  id: z.string(),
  kind: z.literal("RULE"),
  selector: DomainSelectorSchema,
  requirementType: z.enum(["mandatory", "preference"]),
  evaluationMode: z.enum(["deterministic", "manual", "informational"]),
  title: z.string().min(1),
  sourceText: z.string().optional(),
  sourceUrl: z.string().optional(),
});
export type BaseRuleMetadata = z.infer<typeof BaseRuleMetadataSchema>;

export const NumericRuleSchema = BaseRuleMetadataSchema.extend({
  valueType: z.literal("number"),
  operator: z.enum(["GTE", "LTE", "GT", "LT", "EQUALS", "NOT_EQUALS"]),
  expectedValue: z.number(),
});
export type NumericRule = z.infer<typeof NumericRuleSchema>;

export const StringRuleSchema = BaseRuleMetadataSchema.extend({
  valueType: z.literal("string"),
  operator: z.enum(["EQUALS", "NOT_EQUALS", "CONTAINS"]),
  expectedValue: z.string(),
});
export type StringRule = z.infer<typeof StringRuleSchema>;

export const StringSetRuleSchema = BaseRuleMetadataSchema.extend({
  valueType: z.literal("string_set"),
  operator: z.enum(["IN", "NOT_IN"]),
  expectedValue: z.array(z.string()),
});
export type StringSetRule = z.infer<typeof StringSetRuleSchema>;

export const BooleanRuleSchema = BaseRuleMetadataSchema.extend({
  valueType: z.literal("boolean"),
  operator: z.literal("EQUALS"),
  expectedValue: z.boolean(),
});
export type BooleanRule = z.infer<typeof BooleanRuleSchema>;

export const LeafRuleSchema = z.discriminatedUnion("valueType", [
  NumericRuleSchema,
  StringRuleSchema,
  StringSetRuleSchema,
  BooleanRuleSchema,
]);
export type LeafRule = z.infer<typeof LeafRuleSchema>;

// Recursive RuleGroup Schema
export const RuleGroupSchema: z.ZodType<RuleGroup> = z.lazy(() =>
  z.object({
    id: z.string(),
    kind: z.literal("GROUP"),
    logicalOperator: z.enum(["ALL_OF", "ANY_OF"]),
    children: z.array(RuleNodeSchema),
  })
);

export const RuleNodeSchema: z.ZodType<RuleNode> = z.lazy(() =>
  z.union([RuleGroupSchema, LeafRuleSchema])
);

export interface RuleGroup {
  id: string;
  kind: "GROUP";
  logicalOperator: "ALL_OF" | "ANY_OF";
  children: RuleNode[];
}

export type RuleNode = RuleGroup | LeafRule;

/* ==========================================================================
   6. CANONICAL SCHOLARSHIP VERSION & AUDIT (ZOD SCHEMA)
   ========================================================================== */

export const ScholarshipVersionAuditSchema = z.object({
  extractedBy: z.enum(["gemini", "admin", "scraper_rule"]),
  extractionTimestamp: z.string(),
  verifiedBy: z.string().nullable().optional(),
  verifiedAt: z.string().nullable().optional(),
  verificationNotes: z.string().optional(),
});

export const ScholarshipVersionSchema = z.object({
  id: z.string(),
  scholarshipId: z.string(),
  versionNumber: z.number().int().min(1),
  ruleSchemaVersion: z.number().int().min(1),
  effectiveFrom: z.string(),
  effectiveUntil: z.string().nullable().optional(),
  deadline: z.string().nullable().optional(),
  ruleTree: RuleGroupSchema,
  informationalCriteria: z.array(z.string()).optional(),
  audit: ScholarshipVersionAuditSchema,
});
export type ScholarshipVersion = z.infer<typeof ScholarshipVersionSchema>;

/* ==========================================================================
   7. EXPLAINABLE MATCH EVIDENCE & EVALUATION REPORT
   ========================================================================== */

export type TypedEvaluationEvidence =
  | {
      valueType: "number";
      operator: "GTE" | "LTE" | "GT" | "LT" | "EQUALS" | "NOT_EQUALS";
      expectedValue: number;
      actualValue: number | null | undefined;
    }
  | {
      valueType: "string";
      operator: "EQUALS" | "NOT_EQUALS" | "CONTAINS";
      expectedValue: string;
      actualValue: string | null | undefined;
    }
  | {
      valueType: "string_set";
      operator: "IN" | "NOT_IN";
      expectedValue: string[];
      actualValue: string | string[] | null | undefined;
    }
  | {
      valueType: "boolean";
      operator: "EQUALS";
      expectedValue: boolean;
      actualValue: boolean | null | undefined;
    };

export type RuleEvaluationEvidence = BaseRuleMetadata &
  TypedEvaluationEvidence & {
    result: EvaluationResult;
    explanation: string;
    missingField?: string;
  };

export interface MissingInformationPrompt {
  selector: DomainSelector;
  label: string;
  reason: string;
}

export interface EvaluationReport {
  scholarshipId: string;
  versionNumber: number;
  scholarshipTitle: string;
  providerName?: string | null;
  providerWebsite?: string | null;
  sourceUrl?: string | null;
  amount?: string | null;
  deadline?: string | null;
  matchStatus: FinalMatchStatus;
  requiresManualReview: boolean;
  mandatoryEvidence: RuleEvaluationEvidence[];
  preferenceEvidence: RuleEvaluationEvidence[];
  informationalNotes: string[];
  missingInformationPrompts: MissingInformationPrompt[];
  evaluatedAt: string;
}
