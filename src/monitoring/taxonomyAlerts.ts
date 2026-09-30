import {
  UnhandledCourseDisciplineError,
  UnhandledNationalityTypeError,
} from "../domain/compiler/compileScrapedToRuleTree.ts";

export interface TaxonomyAlertPayload {
  alertType: "UNMAPPED_COURSE_DISCIPLINE" | "UNMAPPED_NATIONALITY_TYPE";
  severity: "CRITICAL" | "ALERT";
  scholarshipId?: number | string;
  scholarshipTitle?: string;
  unmappedValue: string;
  timestamp: string;
  sourceContext?: string;
}

/**
 * Dispatches an operational alert when the scraper or compiler encounters
 * an unmapped course string or unclassified nationality.
 *
 * Emits high-visibility structured log markers for CloudWatch / GCP Cloud Logging / Datadog
 * and optionally POSTs to an external webhook (Slack, PagerDuty, Discord).
 */
export async function emitTaxonomyAlert(payload: TaxonomyAlertPayload): Promise<void> {
  const jsonPayload = JSON.stringify(payload);

  // 1. Structured stderr log marker for log ingestion filters & Cloud Alerting metrics
  console.error(`🚨 [OPS_ALERT:${payload.alertType}] ${jsonPayload}`);

  // 2. Optional webhook dispatch if ALERT_WEBHOOK_URL is configured
  const webhookUrl = process.env.ALERT_WEBHOOK_URL;
  if (webhookUrl) {
    try {
      await fetch(webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: `🚨 *[CRITICAL TAXONOMY ALERT]* ${payload.alertType}\n` +
                `*Scholarship:* [ID ${payload.scholarshipId || "N/A"}] "${payload.scholarshipTitle || "Unknown"}"\n` +
                `*Unmapped Value:* \`${payload.unmappedValue}\`\n` +
                `*Action Required:* Map this taxonomy item before publishing to prevent false matches or blocked students.`,
        }),
      });
    } catch (err: any) {
      console.error(`Failed to dispatch alert webhook to ${webhookUrl}:`, err.message);
    }
  }
}

/**
 * Intercepts compilation and ingestion execution to capture and alert on early-warning taxonomy errors.
 */
export async function trackTaxonomyExceptions<T>(
  context: { scholarshipId?: number | string; scholarshipTitle?: string; sourceContext?: string },
  fn: () => Promise<T> | T
): Promise<T> {
  try {
    return await fn();
  } catch (error: any) {
    if (error instanceof UnhandledCourseDisciplineError) {
      await emitTaxonomyAlert({
        alertType: "UNMAPPED_COURSE_DISCIPLINE",
        severity: "CRITICAL",
        scholarshipId: context.scholarshipId,
        scholarshipTitle: context.scholarshipTitle,
        unmappedValue: error.rawCourse,
        timestamp: new Date().toISOString(),
        sourceContext: context.sourceContext,
      });
    } else if (error instanceof UnhandledNationalityTypeError) {
      await emitTaxonomyAlert({
        alertType: "UNMAPPED_NATIONALITY_TYPE",
        severity: "CRITICAL",
        scholarshipId: error.scholarshipId,
        scholarshipTitle: error.title,
        unmappedValue: "null / unclassified",
        timestamp: new Date().toISOString(),
        sourceContext: context.sourceContext,
      });
    }
    throw error;
  }
}
