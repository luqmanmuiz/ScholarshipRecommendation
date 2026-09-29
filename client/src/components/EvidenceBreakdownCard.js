import React from "react";
import { CheckCircle2, XCircle, HelpCircle, MinusCircle, AlertCircle } from "lucide-react";

/**
 * Evidence Breakdown Card
 * Displays structured evidence per scholarship requirement according to the locked 4-state algebra.
 * UNKNOWN is explicitly translated as "More Information Needed" (never as FAIL / Not Eligible).
 */
const EvidenceBreakdownCard = ({ report }) => {
  if (!report) return null;

  const {
    scholarshipTitle,
    matchStatus,
    requiresManualReview,
    mandatoryEvidence = [],
    preferenceEvidence = [],
    informationalNotes = [],
    missingInformationPrompts = [],
  } = report;

  const getStatusBadge = (status) => {
    switch (status) {
      case "PASS":
        return {
          icon: <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />,
          text: "Verified",
          className: "bg-emerald-50 text-emerald-700 border-emerald-200",
        };
      case "FAIL":
        return {
          icon: <XCircle className="w-4 h-4 text-rose-600 shrink-0" />,
          text: "Not Met",
          className: "bg-rose-50 text-rose-700 border-rose-200",
        };
      case "UNKNOWN":
        return {
          icon: <HelpCircle className="w-4 h-4 text-amber-600 shrink-0" />,
          text: "Info Needed",
          className: "bg-amber-50 text-amber-700 border-amber-200",
        };
      case "NOT_APPLICABLE":
      default:
        return {
          icon: <MinusCircle className="w-4 h-4 text-slate-400 shrink-0" />,
          text: "Not Applicable",
          className: "bg-slate-50 text-slate-600 border-slate-200",
        };
    }
  };

  const formatExpected = (ev) => {
    if (ev.operator === "GTE") return `≥ ${ev.expectedValue}`;
    if (ev.operator === "LTE") return `≤ ${ev.expectedValue}`;
    if (ev.operator === "GT") return `> ${ev.expectedValue}`;
    if (ev.operator === "LT") return `< ${ev.expectedValue}`;
    if (ev.operator === "EQUALS") return `= ${ev.expectedValue}`;
    if (ev.operator === "IN" && Array.isArray(ev.expectedValue)) {
      return `One of [${ev.expectedValue.join(", ")}]`;
    }
    return String(ev.expectedValue ?? "Specified criteria");
  };

  const formatActual = (actual) => {
    if (actual === undefined || actual === null) {
      return <span className="text-amber-600 italic font-normal">Not provided</span>;
    }
    if (typeof actual === "boolean") {
      return actual ? "Yes" : "No";
    }
    if (Array.isArray(actual)) {
      return actual.join(", ");
    }
    return String(actual);
  };

  return (
    <div className="space-y-4">
      {/* Manual Review Callout Banner if Applicable */}
      {requiresManualReview && matchStatus === "ELIGIBLE" && (
        <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-800 text-xs flex items-start gap-2.5">
          <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold">Additional Subjective Assessment Required</p>
            <p className="mt-0.5 text-amber-700">
              You meet all deterministic academic and financial benchmarks. The provider may require essays, extracurricular portfolios, or interview verification.
            </p>
          </div>
        </div>
      )}

      {/* Mandatory Requirements Evidence Table */}
      <div className="space-y-2">
        <h4 className="text-xs font-bold uppercase tracking-wider text-slate-500">
          Mandatory Requirements Breakdown
        </h4>

        {mandatoryEvidence.length === 0 ? (
          <p className="text-xs text-slate-500 italic">No specific hard restrictions recorded.</p>
        ) : (
          <div className="divide-y divide-slate-100 border border-slate-200 rounded-lg bg-white overflow-hidden">
            {mandatoryEvidence.map((ev, idx) => {
              const meta = getStatusBadge(ev.result);
              return (
                <div key={idx} className="p-3.5 sm:p-4 hover:bg-slate-50/60 transition-colors">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      {meta.icon}
                      <div>
                        <p className="text-sm font-semibold text-slate-900 leading-snug">
                          {ev.title}
                        </p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {ev.explanation}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 self-start sm:self-auto shrink-0 pt-1 sm:pt-0">
                      <span className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-semibold border ${meta.className}`}>
                        {meta.text}
                      </span>
                    </div>
                  </div>

                  {/* Benchmark vs Actual Comparison Row */}
                  <div className="mt-2.5 pt-2 border-t border-slate-100 grid grid-cols-2 gap-4 text-xs">
                    <div>
                      <span className="text-slate-400 block text-2xs uppercase tracking-wider font-semibold">Requirement</span>
                      <span className="font-medium text-slate-700">{formatExpected(ev)}</span>
                    </div>
                    <div>
                      <span className="text-slate-400 block text-2xs uppercase tracking-wider font-semibold">Your Profile</span>
                      <span className="font-medium text-slate-900">{formatActual(ev.actualValue)}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Missing Information Callout */}
      {missingInformationPrompts.length > 0 && (
        <div className="p-4 rounded-lg bg-amber-50/70 border border-amber-200/80 space-y-2">
          <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800 uppercase tracking-wider">
            <HelpCircle className="w-4 h-4 text-amber-600" />
            <span>Information Needed For Verification</span>
          </div>
          <ul className="space-y-1.5 text-xs text-amber-900">
            {missingInformationPrompts.map((p, i) => (
              <li key={i} className="flex items-start gap-2">
                <span className="text-amber-500 font-bold">·</span>
                <span>{p.reason}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* Informational / Subjective Notes */}
      {informationalNotes.length > 0 && (
        <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1.5">
          <p className="font-semibold text-slate-800">Additional Provider Notes:</p>
          <ul className="list-disc list-inside space-y-1 text-slate-600">
            {informationalNotes.map((note, idx) => (
              <li key={idx}>{note}</li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
};

export default EvidenceBreakdownCard;
