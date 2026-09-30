import {
  trackTaxonomyExceptions,
  emitTaxonomyAlert,
  TaxonomyAlertPayload,
} from "../taxonomyAlerts.ts";
import {
  UnhandledCourseDisciplineError,
  UnhandledNationalityTypeError,
} from "../../domain/compiler/compileScrapedToRuleTree.ts";

function assertEquals<T>(actual: T, expected: T, msg: string) {
  if (actual !== expected) {
    throw new Error(`Assertion failed: ${msg}. Expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }
  console.log(`✅ PASSED: ${msg}`);
}

export async function runTaxonomyAlertsTestSuite() {
  console.log("================================================================================");
  console.log("   OPERATIONAL TAXONOMY ALERTS & EARLY WARNING TEST SUITE");
  console.log("================================================================================\n");

  let interceptedAlert: TaxonomyAlertPayload | null = null;
  const originalError = console.error;
  console.error = (...args: any[]) => {
    const text = args.join(" ");
    if (text.includes("[OPS_ALERT:")) {
      const match = text.match(/\{.*\}/);
      if (match) {
        interceptedAlert = JSON.parse(match[0]);
      }
    }
  };

  try {
    // 1. Test UnhandledCourseDisciplineError interception
    console.log("--- 1. Testing UnhandledCourseDisciplineError Early Warning Alert ---");
    let caughtCourse = false;
    interceptedAlert = null;

    try {
      await trackTaxonomyExceptions(
        { scholarshipId: 9999, scholarshipTitle: "New Ingested Scholarship", sourceContext: "scraper-ingest" },
        () => {
          throw new UnhandledCourseDisciplineError("B.Sc. in Alien Linguistic Botany");
        }
      );
    } catch (err: any) {
      caughtCourse = true;
      assertEquals(err instanceof UnhandledCourseDisciplineError, true, "Rethrows UnhandledCourseDisciplineError to prevent dirty state");
    }

    assertEquals(caughtCourse, true, "Course discipline error caught");
    assertEquals(interceptedAlert !== null, true, "Dispatched taxonomy alert");
    assertEquals((interceptedAlert as any)?.alertType, "UNMAPPED_COURSE_DISCIPLINE", "Alert type is UNMAPPED_COURSE_DISCIPLINE");
    assertEquals((interceptedAlert as any)?.severity, "CRITICAL", "Alert severity is CRITICAL");
    assertEquals((interceptedAlert as any)?.unmappedValue, "B.Sc. in Alien Linguistic Botany", "Contains exact unmapped course string");

    // 2. Test UnhandledNationalityTypeError interception
    console.log("\n--- 2. Testing UnhandledNationalityTypeError Early Warning Alert ---");
    let caughtNat = false;
    interceptedAlert = null;

    try {
      await trackTaxonomyExceptions(
        { scholarshipId: 8888, scholarshipTitle: "Mystery International Award", sourceContext: "scraper-ingest" },
        () => {
          throw new UnhandledNationalityTypeError(8888, "Mystery International Award");
        }
      );
    } catch (err: any) {
      caughtNat = true;
      assertEquals(err instanceof UnhandledNationalityTypeError, true, "Rethrows UnhandledNationalityTypeError to prevent silent defaults");
    }

    assertEquals(caughtNat, true, "Nationality error caught");
    assertEquals(interceptedAlert !== null, true, "Dispatched taxonomy alert");
    assertEquals((interceptedAlert as any)?.alertType, "UNMAPPED_NATIONALITY_TYPE", "Alert type is UNMAPPED_NATIONALITY_TYPE");
    assertEquals((interceptedAlert as any)?.severity, "CRITICAL", "Alert severity is CRITICAL");
    assertEquals((interceptedAlert as any)?.scholarshipId, 8888, "Alert contains scholarshipId");

    console.log("\n🎉 ALL OPERATIONAL TAXONOMY ALERT TESTS PASSED 100%!\n");
  } finally {
    console.error = originalError;
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  runTaxonomyAlertsTestSuite()
    .then(() => process.exit(0))
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
