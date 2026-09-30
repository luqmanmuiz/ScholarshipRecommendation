import {
  StudentProfile,
  DomainSelector,
  EducationRecord,
  EducationSelector,
  EDUCATION_LEVEL_HIERARCHY,
  ActualValue,
  CollectionQuantifier,
} from "./types.ts";

export interface ResolvedSelectorValue {
  status: "FOUND" | "MISSING" | "NOT_APPLICABLE";
  value?: ActualValue | ActualValue[];
  missingField?: string;
}

/**
 * Resolves a DomainSelector against a StudentProfile
 */
export function resolveSelector(
  selector: DomainSelector,
  profile: StudentProfile
): ResolvedSelectorValue {
  switch (selector.domain) {
    case "personal": {
      const field = selector.attribute;
      const val = profile.personal?.[field];
      if (val === undefined || val === null || val === "") {
        return { status: "MISSING", missingField: `personal.${field}` };
      }
      return { status: "FOUND", value: val };
    }

    case "eligibility": {
      const field = selector.attribute;
      const val = profile.eligibility?.[field];
      if (val === undefined || val === null) {
        return { status: "MISSING", missingField: `eligibility.${field}` };
      }
      return { status: "FOUND", value: val };
    }

    case "financial": {
      const field = selector.attribute;
      if (field === "perCapitaIncome") {
        const income = profile.financial?.householdMonthlyIncome;
        const size = profile.financial?.householdSize;
        if (income === undefined || income === null || size === undefined || size === null || size <= 0) {
          return { status: "MISSING", missingField: "financial.householdMonthlyIncome/householdSize" };
        }
        return { status: "FOUND", value: Number((income / size).toFixed(2)) };
      }

      const val = profile.financial?.[field];
      if (val === undefined || val === null) {
        return { status: "MISSING", missingField: `financial.${field}` };
      }
      return { status: "FOUND", value: val };
    }

    case "education": {
      return resolveEducationSelector(selector, profile.educations || []);
    }

    default:
      return { status: "NOT_APPLICABLE" };
  }
}

/**
 * Filters and resolves education records based on selector filters and quantifier
 */
export function resolveEducationSelector(
  selector: EducationSelector,
  records: EducationRecord[]
): ResolvedSelectorValue {
  // Runtime Guard (Crack 1): Institutional rule cannot use ANY without status filter
  if (
    selector.targetType === "attribute" &&
    ["institution", "institutionId", "institutionCode", "institutionType"].includes(selector.attribute) &&
    selector.quantifier === "ANY" &&
    !selector.filters.some((f) => f.field === "status")
  ) {
    throw new Error(
      `[Runtime Integrity Error] Institutional residency rule on "${selector.attribute}" attempted execution with quantifier "ANY" without an explicit status filter. This is forbidden to prevent past completed degrees from qualifying for active scholarships.`
    );
  }

  // 1. Apply filters
  let filtered = records.filter((rec) => {
    return selector.filters.every((f) => {
      const recordVal = rec[f.field];
      if (f.operator === "EQUALS") {
        return recordVal === f.value;
      }
      if (f.operator === "IN" && Array.isArray(f.value)) {
        return f.value.includes(String(recordVal));
      }
      return false;
    });
  });

  // 2. If no records matched the filters
  if (filtered.length === 0) {
    // If quantifier is CURRENT and no record is enrolled with these filters -> NOT_APPLICABLE
    if (selector.quantifier === "CURRENT") {
      return { status: "NOT_APPLICABLE" };
    }
    // If filtering for a prerequisite (e.g. level=SPM) and user has no SPM -> MISSING
    const levelFilter = selector.filters.find((f) => f.field === "level");
    const fieldLabel = levelFilter ? `educations[level=${levelFilter.value}]` : "educations";
    return { status: "MISSING", missingField: fieldLabel };
  }

  // 3. Resolve by quantifier
  let targetRecords: EducationRecord[] = [];

  switch (selector.quantifier) {
    case "CURRENT": {
      const current = filtered.find(
        (r) => r.status === "enrolled" || r.status === "offer_received"
      );
      if (!current) {
        return { status: "NOT_APPLICABLE" };
      }
      targetRecords = [current];
      break;
    }

    case "LATEST": {
      const sorted = [...filtered].sort((a, b) => {
        // 1. Level hierarchy DESC
        const rankA = EDUCATION_LEVEL_HIERARCHY[a.level] || 0;
        const rankB = EDUCATION_LEVEL_HIERARCHY[b.level] || 0;
        if (rankA !== rankB) {
          return rankB - rankA;
        }

        // 2. expectedCompletionDate DESC NULLS LAST
        if (a.expectedCompletionDate && b.expectedCompletionDate) {
          const cmp = b.expectedCompletionDate.localeCompare(a.expectedCompletionDate);
          if (cmp !== 0) return cmp;
        } else if (a.expectedCompletionDate && !b.expectedCompletionDate) {
          return -1;
        } else if (!a.expectedCompletionDate && b.expectedCompletionDate) {
          return 1;
        }

        // 3. createdAt DESC
        if (a.createdAt && b.createdAt) {
          const cmp = b.createdAt.localeCompare(a.createdAt);
          if (cmp !== 0) return cmp;
        }

        // 4. id ASC
        return String(a.id).localeCompare(String(b.id));
      });

      targetRecords = [sorted[0]];
      break;
    }

    case "ANY":
    case "ALL":
      targetRecords = filtered;
      break;
  }

  // 4. Extract target attribute or subject grade
  const extractedValues: ActualValue[] = [];

  for (const rec of targetRecords) {
    if (selector.targetType === "subject_grade") {
      if (rec.result?.type === "SPM_GRADES") {
        const grade = rec.result.subjectGrades?.[selector.subjectName];
        if (grade !== undefined && grade !== null) {
          extractedValues.push(grade);
        } else {
          return {
            status: "MISSING",
            missingField: `educations[level=${rec.level}].result.subjectGrades.${selector.subjectName}`,
          };
        }
      } else {
        return { status: "NOT_APPLICABLE" };
      }
    } else {
      // targetType === "attribute"
      switch (selector.attribute) {
        case "cgpa": {
          if (rec.result?.type === "CGPA") {
            const maxScale = rec.result.maxScale || 4.0;
            const normalized = Number(((rec.result.cgpa / maxScale) * 4.0).toFixed(2));
            extractedValues.push(normalized);
          } else if (rec.result?.type === "PERCENTAGE") {
            const converted = Number(((rec.result.percentage / 100) * 4.0).toFixed(2));
            extractedValues.push(converted);
          } else {
            return { status: "NOT_APPLICABLE" };
          }
          break;
        }
        case "numberOfA": {
          if (rec.result?.type === "SPM_GRADES") {
            extractedValues.push(rec.result.numberOfA);
          } else {
            return { status: "NOT_APPLICABLE" };
          }
          break;
        }
        case "percentage": {
          if (rec.result?.type === "PERCENTAGE") {
            extractedValues.push(rec.result.percentage);
          } else if (rec.result?.type === "CGPA") {
            const maxScale = rec.result.maxScale || 4.0;
            const converted = Number(((rec.result.cgpa / maxScale) * 100).toFixed(1));
            extractedValues.push(converted);
          } else {
            return { status: "NOT_APPLICABLE" };
          }
          break;
        }
        case "level": {
          if (rec.level) {
            extractedValues.push(rec.level);
          } else {
            return { status: "MISSING", missingField: "educations.level" };
          }
          break;
        }
        case "fieldCategory": {
          if (rec.fieldCategory) {
            extractedValues.push(rec.fieldCategory);
          } else {
            return { status: "MISSING", missingField: "educations.fieldCategory" };
          }
          break;
        }
        case "studyYear": {
          if (rec.studyYear !== undefined && rec.studyYear !== null) {
            extractedValues.push(rec.studyYear);
          } else {
            return { status: "MISSING", missingField: `educations[${rec.level}].studyYear` };
          }
          break;
        }
        case "studySemester": {
          if (rec.studySemester !== undefined && rec.studySemester !== null) {
            extractedValues.push(rec.studySemester);
          } else {
            return { status: "MISSING", missingField: `educations[${rec.level}].studySemester` };
          }
          break;
        }
        case "institution": {
          const instVal = rec.institution || rec.institutionNameRaw;
          if (instVal) {
            extractedValues.push(instVal);
          } else {
            return { status: "MISSING", missingField: `educations[${rec.level}].institution` };
          }
          break;
        }
        case "institutionId": {
          if (rec.institutionId !== undefined && rec.institutionId !== null) {
            extractedValues.push(rec.institutionId);
          } else if (rec.institutionNameRaw || rec.institution) {
            return {
              status: "MISSING",
              missingField: `institution_pending_verification:${rec.institutionNameRaw || rec.institution}`,
            };
          } else {
            return { status: "MISSING", missingField: `educations[${rec.level}].institutionId` };
          }
          break;
        }
        case "institutionType": {
          if (rec.institutionType) {
            extractedValues.push(rec.institutionType);
          } else {
            return { status: "MISSING", missingField: `educations[${rec.level}].institutionType` };
          }
          break;
        }
        case "institutionCode": {
          if (rec.institutionCode) {
            extractedValues.push(rec.institutionCode);
          } else {
            return { status: "MISSING", missingField: `educations[${rec.level}].institutionCode` };
          }
          break;
        }
        case "programme": {
          if (rec.programme) {
            extractedValues.push(rec.programme);
          } else {
            return { status: "MISSING", missingField: `educations[${rec.level}].programme` };
          }
          break;
        }
      }
    }
  }

  if (extractedValues.length === 0) {
    return { status: "MISSING", missingField: `educations.${selector.targetType === "subject_grade" ? selector.subjectName : selector.attribute}` };
  }

  // If quantifier is CURRENT or LATEST, return singular value
  if (selector.quantifier === "CURRENT" || selector.quantifier === "LATEST") {
    return { status: "FOUND", value: extractedValues[0] };
  }

  // Return collection for ANY / ALL
  return { status: "FOUND", value: extractedValues };
}
