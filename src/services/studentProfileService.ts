import { db } from "../db/index.ts";
import {
  studentProfiles,
  educationRecords,
  guestSessions,
  users,
  institutions,
} from "../db/schema.ts";
import { resolveInstitutionFromRaw } from "../db/institutions.ts";
import { eq, and } from "drizzle-orm";
import {
  StudentProfile,
  EducationRecord,
  PersonalProfileSchema,
  EligibilityProfileSchema,
  FinancialProfileSchema,
  EducationRecordSchema,
  ResultDetailsSchema,
  PersonalProfile,
  EligibilityProfile,
  FinancialProfile,
} from "../domain/evaluator/types.ts";
import { z } from "zod";

export class ConflictError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ConflictError";
  }
}

export class ValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "ValidationError";
  }
}

export interface CreateProfileInput {
  userId?: number | null;
  personal?: Partial<PersonalProfile>;
  eligibility?: Partial<EligibilityProfile>;
  financial: FinancialProfile;
}

export class StudentProfileService {
  /**
   * Creates a new StudentProfile with Zod validation.
   */
  static async createProfile(input: CreateProfileInput): Promise<number> {
    // 1. Sanitize & validate inputs via Zod
    const rawPersonal = input.personal || {};
    const sanitizedPersonal = {
      nationality: (typeof rawPersonal.nationality === "string" && rawPersonal.nationality.trim()) || "Malaysian",
      stateOfOrigin: (typeof rawPersonal.stateOfOrigin === "string" && rawPersonal.stateOfOrigin.trim()) || undefined,
      age: rawPersonal.age ? Number(rawPersonal.age) : undefined,
      gender: rawPersonal.gender === "male" || rawPersonal.gender === "female" ? rawPersonal.gender : undefined,
    };
    const validatedPersonal = PersonalProfileSchema.parse(sanitizedPersonal);

    const validatedEligibility = EligibilityProfileSchema.parse({
      isBumiputera: input.eligibility?.isBumiputera ?? false,
      isOrphan: input.eligibility?.isOrphan ?? false,
      isDisabledPerson: input.eligibility?.isDisabledPerson ?? false,
      isFirstGenerationStudent: input.eligibility?.isFirstGenerationStudent ?? false,
      isRuralAreaResident: input.eligibility?.isRuralAreaResident ?? false,
    });

    const rawFin = input.financial || ({} as any);
    const sanitizedFinancial = {
      householdMonthlyIncome: Math.max(0, Number(rawFin.householdMonthlyIncome) || 0),
      householdSize: Math.max(1, Number(rawFin.householdSize) || 1),
      numberOfDependents: Math.max(0, Number(rawFin.numberOfDependents) || 0),
    };
    const validatedFinancial = FinancialProfileSchema.parse(sanitizedFinancial);

    // 2. Insert into DB
    const [inserted] = await db
      .insert(studentProfiles)
      .values({
        userId: input.userId || null,
        nationality: validatedPersonal.nationality,
        stateOfOrigin: validatedPersonal.stateOfOrigin,
        age: validatedPersonal.age,
        gender: validatedPersonal.gender,
        householdMonthlyIncome: validatedFinancial.householdMonthlyIncome,
        householdSize: validatedFinancial.householdSize,
        numberOfDependents: validatedFinancial.numberOfDependents || 0,
        isBumiputera: validatedEligibility.isBumiputera,
        isOrphan: validatedEligibility.isOrphan,
        isDisabledPerson: validatedEligibility.isDisabledPerson,
        isFirstGenerationStudent: validatedEligibility.isFirstGenerationStudent,
        isRuralAreaResident: validatedEligibility.isRuralAreaResident,
      })
      .returning({ id: studentProfiles.id });

    return inserted.id;
  }

  /**
   * Updates an existing StudentProfile
   */
  static async updateProfile(
    profileId: number,
    input: Partial<CreateProfileInput>
  ): Promise<void> {
    const updatePayload: Record<string, unknown> = {
      updatedAt: new Date(),
    };

    if (input.personal) {
      const rawPersonal = input.personal;
      const sanitizedPersonal = {
        nationality: (typeof rawPersonal.nationality === "string" && rawPersonal.nationality.trim()) || undefined,
        stateOfOrigin: (typeof rawPersonal.stateOfOrigin === "string" && rawPersonal.stateOfOrigin.trim()) || undefined,
        age: rawPersonal.age ? Number(rawPersonal.age) : undefined,
        gender: rawPersonal.gender === "male" || rawPersonal.gender === "female" ? rawPersonal.gender : undefined,
      };
      const p = PersonalProfileSchema.partial().parse(sanitizedPersonal);
      if (p.nationality !== undefined) updatePayload.nationality = p.nationality;
      if (p.stateOfOrigin !== undefined) updatePayload.stateOfOrigin = p.stateOfOrigin;
      if (p.age !== undefined) updatePayload.age = p.age;
      if (p.gender !== undefined) updatePayload.gender = p.gender;
    }

    if (input.eligibility) {
      const e = EligibilityProfileSchema.partial().parse(input.eligibility);
      if (e.isBumiputera !== undefined) updatePayload.isBumiputera = e.isBumiputera;
      if (e.isOrphan !== undefined) updatePayload.isOrphan = e.isOrphan;
      if (e.isDisabledPerson !== undefined) updatePayload.isDisabledPerson = e.isDisabledPerson;
      if (e.isFirstGenerationStudent !== undefined)
        updatePayload.isFirstGenerationStudent = e.isFirstGenerationStudent;
      if (e.isRuralAreaResident !== undefined)
        updatePayload.isRuralAreaResident = e.isRuralAreaResident;
    }

    if (input.financial) {
      const rawFin = input.financial;
      const sanitizedFinancial = {
        householdMonthlyIncome: rawFin.householdMonthlyIncome !== undefined ? Math.max(0, Number(rawFin.householdMonthlyIncome) || 0) : undefined,
        householdSize: rawFin.householdSize !== undefined ? Math.max(1, Number(rawFin.householdSize) || 1) : undefined,
        numberOfDependents: rawFin.numberOfDependents !== undefined ? Math.max(0, Number(rawFin.numberOfDependents) || 0) : undefined,
      };
      const f = FinancialProfileSchema.partial().parse(sanitizedFinancial);
      if (f.householdMonthlyIncome !== undefined)
        updatePayload.householdMonthlyIncome = f.householdMonthlyIncome;
      if (f.householdSize !== undefined) updatePayload.householdSize = f.householdSize;
      if (f.numberOfDependents !== undefined)
        updatePayload.numberOfDependents = f.numberOfDependents;
    }

    await db
      .update(studentProfiles)
      .set(updatePayload)
      .where(eq(studentProfiles.id, profileId));
  }

  /**
   * Adds an education record to the profile.
   * Enforces max 1 'enrolled' record, throwing ConflictError (409) if violated.
   */
  static async addEducation(
    profileId: number,
    recordInput: Omit<z.infer<typeof EducationRecordSchema>, "id">
  ): Promise<number> {
    // 1. Sanitize studyYear & studySemester (0 -> null)
    const rawStudyYear = recordInput.studyYear ? Number(recordInput.studyYear) : null;
    const sanitizedStudyYear = rawStudyYear && rawStudyYear >= 1 && rawStudyYear <= 10 ? rawStudyYear : null;
    const rawStudySemester = recordInput.studySemester ? Number(recordInput.studySemester) : null;
    const sanitizedStudySemester = rawStudySemester && rawStudySemester >= 1 && rawStudySemester <= 4 ? rawStudySemester : null;

    // 2. Validate resultDetails with Zod
    const validatedResult = ResultDetailsSchema.parse(recordInput.result);

    // 3. Entity Resolution for Institution
    let resolvedInstId = recordInput.institutionId || null;
    let resolvedInstName = recordInput.institution || recordInput.institutionNameRaw || null;

    if (!resolvedInstId && resolvedInstName) {
      const match = await resolveInstitutionFromRaw(resolvedInstName);
      if (match) {
        resolvedInstId = match.id;
        resolvedInstName = match.name;
      }
    }

    // 4. Pre-check if status is 'enrolled' and an enrolled record already exists (Upsert mode for Fast Calculator)
    if (recordInput.status === "enrolled") {
      const existingEnrolled = await db
        .select({ id: educationRecords.id })
        .from(educationRecords)
        .where(
          and(
            eq(educationRecords.profileId, profileId),
            eq(educationRecords.status, "enrolled")
          )
        )
        .limit(1);

      if (existingEnrolled.length > 0) {
        const existingId = existingEnrolled[0].id;
        await db
          .update(educationRecords)
          .set({
            level: recordInput.level,
            institutionId: resolvedInstId,
            institutionNameRaw: recordInput.institutionNameRaw || recordInput.institution,
            institution: resolvedInstName,
            programme: recordInput.programme || "General Studies",
            fieldCategory: recordInput.fieldCategory,
            fieldSubcategory: recordInput.fieldSubcategory,
            studyYear: sanitizedStudyYear,
            studySemester: sanitizedStudySemester,
            expectedCompletionDate: recordInput.expectedCompletionDate,
            resultType: validatedResult.type,
            resultDetails: validatedResult,
            updatedAt: new Date(),
          })
          .where(eq(educationRecords.id, existingId));

        return existingId;
      }
    }

    // 5. Insert into DB
    try {
      const [inserted] = await db
        .insert(educationRecords)
        .values({
          profileId,
          level: recordInput.level,
          status: recordInput.status,
          institutionId: resolvedInstId,
          institutionNameRaw: recordInput.institutionNameRaw || recordInput.institution,
          institution: resolvedInstName,
          programme: recordInput.programme || "General Studies",
          fieldCategory: recordInput.fieldCategory,
          fieldSubcategory: recordInput.fieldSubcategory,
          studyYear: sanitizedStudyYear,
          studySemester: sanitizedStudySemester,
          expectedCompletionDate: recordInput.expectedCompletionDate,
          resultType: validatedResult.type,
          resultDetails: validatedResult,
        })
        .returning({ id: educationRecords.id });

      return inserted.id;
    } catch (dbErr: unknown) {
      if (dbErr instanceof Error && dbErr.message.includes("uq_single_enrolled_education")) {
        throw new ConflictError("Profile already has an active enrolled education record.");
      }
      throw dbErr;
    }
  }

  /**
   * Deletes an education record belonging to the profile
   */
  static async deleteEducation(profileId: number, educationId: number): Promise<boolean> {
    const res = await db
      .delete(educationRecords)
      .where(
        and(
          eq(educationRecords.id, educationId),
          eq(educationRecords.profileId, profileId)
        )
      );
    return true;
  }

  /**
   * Loads the fully aggregated StudentProfile domain object for the Evaluator.
   */
  static async getStudentProfile(profileId: number): Promise<StudentProfile | null> {
    const [profileRow] = await db
      .select()
      .from(studentProfiles)
      .where(eq(studentProfiles.id, profileId))
      .limit(1);

    if (!profileRow) {
      return null;
    }

    const eduRows = await db
      .select({
        edu: educationRecords,
        inst: institutions,
      })
      .from(educationRecords)
      .leftJoin(institutions, eq(educationRecords.institutionId, institutions.id))
      .where(eq(educationRecords.profileId, profileId));

    const domainEducations: EducationRecord[] = eduRows.map(({ edu, inst }) => ({
      id: String(edu.id),
      level: edu.level as any,
      status: edu.status as any,
      institutionId: edu.institutionId || inst?.id || undefined,
      institutionNameRaw: edu.institutionNameRaw || undefined,
      institutionType: inst?.type || undefined,
      institutionCode: inst?.code || undefined,
      institution: inst?.name || edu.institution || edu.institutionNameRaw || undefined,
      programme: edu.programme || undefined,
      fieldCategory: edu.fieldCategory,
      fieldSubcategory: edu.fieldSubcategory || undefined,
      studyYear: edu.studyYear,
      studySemester: edu.studySemester,
      expectedCompletionDate: edu.expectedCompletionDate,
      createdAt: edu.createdAt ? edu.createdAt.toISOString() : undefined,
      result: edu.resultDetails as any,
    }));

    return {
      id: String(profileRow.id),
      userId: profileRow.userId ? String(profileRow.userId) : null,
      personal: {
        nationality: profileRow.nationality,
        stateOfOrigin: profileRow.stateOfOrigin || undefined,
        age: profileRow.age ?? undefined,
        gender: (profileRow.gender as "male" | "female") || undefined,
      },
      eligibility: {
        isBumiputera: profileRow.isBumiputera ?? undefined,
        isOrphan: profileRow.isOrphan ?? undefined,
        isDisabledPerson: profileRow.isDisabledPerson ?? undefined,
        isFirstGenerationStudent: profileRow.isFirstGenerationStudent ?? undefined,
        isRuralAreaResident: profileRow.isRuralAreaResident ?? undefined,
      },
      financial: {
        householdMonthlyIncome: profileRow.householdMonthlyIncome,
        householdSize: profileRow.householdSize,
        numberOfDependents: profileRow.numberOfDependents ?? undefined,
      },
      educations: domainEducations,
      createdAt: profileRow.createdAt.toISOString(),
      updatedAt: profileRow.updatedAt.toISOString(),
    };
  }

  /**
   * Converts a guest session profile to a registered user account.
   */
  static async linkUserToProfile(profileId: number, userId: number): Promise<void> {
    await db
      .update(studentProfiles)
      .set({ userId, updatedAt: new Date() })
      .where(eq(studentProfiles.id, profileId));
  }
}
