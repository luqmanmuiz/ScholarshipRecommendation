import React, { useState, useEffect, useRef } from "react";
import { fetchInstitutions } from "../utils/eligibilityApi";
import { Building2, Search, Check, Plus, Loader2 } from "lucide-react";

/**
 * Searchable Autocomplete for Canonical Institutions
 * - Queries GET /api/eligibility/institutions?q=...
 * - Returns canonical match -> sets institutionId
 * - Falls back to institutionNameRaw silently if no match selected
 */
const InstitutionAutocomplete = ({
  institutionId = null,
  institutionName = "",
  institutionNameRaw = "",
  onChange,
  placeholder = "Search institution e.g. Universiti Malaya, MSU, Sunway...",
  disabled = false,
}) => {
  const [query, setQuery] = useState(institutionName || institutionNameRaw || "");
  const [results, setResults] = useState([]);
  const [loading, setLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [selectedMatch, setSelectedMatch] = useState(
    institutionId ? { id: institutionId, name: institutionName } : null
  );
  const containerRef = useRef(null);
  const debounceTimerRef = useRef(null);
  const abortControllerRef = useRef(null);
  const activeQueryRef = useRef(query);

  // Synchronize internal query state if props change externally
  useEffect(() => {
    if (institutionName || institutionNameRaw) {
      setQuery(institutionName || institutionNameRaw);
      activeQueryRef.current = institutionName || institutionNameRaw;
    }
  }, [institutionName, institutionNameRaw]);

  // Clean up any in-flight requests on unmount
  useEffect(() => {
    return () => {
      if (abortControllerRef.current) {
        abortControllerRef.current.abort();
      }
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
    };
  }, []);

  // Handle outside click to close dropdown
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (containerRef.current && !containerRef.current.contains(event.target)) {
        setIsOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  // Debounced API search handler with AbortController & Stale Response Guard (Crack 1)
  const handleInputChange = (e) => {
    const val = e.target.value;
    const cleanVal = val.trim();
    setQuery(val);
    activeQueryRef.current = cleanVal;
    setSelectedMatch(null);

    // Cancel in-flight network requests immediately on every keystroke
    if (abortControllerRef.current) {
      abortControllerRef.current.abort();
      abortControllerRef.current = null;
    }

    // Default payload if user leaves as free text
    onChange({
      institutionId: null,
      institutionNameRaw: cleanVal,
      institutionName: cleanVal,
    });

    if (debounceTimerRef.current) {
      clearTimeout(debounceTimerRef.current);
    }

    if (!cleanVal) {
      setResults([]);
      setIsOpen(false);
      setLoading(false);
      return;
    }

    setLoading(true);
    setIsOpen(true);

    debounceTimerRef.current = setTimeout(async () => {
      // Create new abort controller for this specific request
      const controller = new AbortController();
      abortControllerRef.current = controller;

      try {
        const items = await fetchInstitutions(cleanVal, "", { signal: controller.signal });
        // Stale Response Guard: Only commit results if this response corresponds to current input
        if (activeQueryRef.current === cleanVal) {
          setResults(items);
          setLoading(false);
        }
      } catch (err) {
        // Discard aborted request errors silently
        if (err.name === "AbortError" || err.message?.includes("aborted")) {
          return;
        }
        console.error("Failed to fetch institutions:", err);
        if (activeQueryRef.current === cleanVal) {
          setResults([]);
          setLoading(false);
        }
      }
    }, 250);
  };

  // Select canonical institution from dropdown
  const handleSelectCanonical = (inst) => {
    setSelectedMatch(inst);
    setQuery(inst.name);
    setIsOpen(false);
    setResults([]);

    onChange({
      institutionId: inst.id,
      institutionNameRaw: null,
      institutionName: inst.name,
      institutionCode: inst.code,
      institutionType: inst.type,
    });
  };

  // Handle custom unlisted institution selection
  const handleSelectCustom = () => {
    setSelectedMatch(null);
    setIsOpen(false);
    onChange({
      institutionId: null,
      institutionNameRaw: query.trim(),
      institutionName: query.trim(),
    });
  };

  // Format type labels neatly
  const getTypeLabel = (type) => {
    switch (type) {
      case "PUBLIC_UNIVERSITY":
        return "Public University (IPTA)";
      case "PRIVATE_UNIVERSITY":
        return "Private University (IPTS)";
      case "PRIVATE_COLLEGE":
        return "Private College";
      case "POLYTECHNIC":
        return "Politeknik";
      case "COMMUNITY_COLLEGE":
        return "Kolej Komuniti";
      case "MATRICULATION_COLLEGE":
        return "Kolej Matrikulasi";
      case "SECONDARY_SCHOOL":
        return "Tingkatan 6 / School";
      case "FOREIGN_UNIVERSITY":
        return "Foreign Branch Campus";
      default:
        return type || "Institution";
    }
  };

  return (
    <div ref={containerRef} className="relative w-full space-y-1.5">
      <div className="relative flex items-center">
        <div className="absolute left-3.5 text-slate-400 pointer-events-none">
          <Building2 className="w-4 h-4" />
        </div>

        <input
          type="text"
          value={query}
          onChange={handleInputChange}
          onFocus={() => {
            if (query.trim() && results.length > 0) setIsOpen(true);
          }}
          placeholder={placeholder}
          disabled={disabled}
          className={`w-full pl-10 pr-10 py-2.5 rounded-lg border text-sm transition-colors focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 ${
            selectedMatch
              ? "border-emerald-300 bg-emerald-50/30 text-slate-900 font-medium"
              : "border-slate-300 bg-slate-50 text-slate-900"
          }`}
        />

        <div className="absolute right-3.5 flex items-center gap-1">
          {loading ? (
            <Loader2 className="w-4 h-4 text-blue-600 animate-spin" />
          ) : selectedMatch ? (
            <Check className="w-4 h-4 text-emerald-600" />
          ) : (
            <Search className="w-4 h-4 text-slate-400 pointer-events-none" />
          )}
        </div>
      </div>

      {/* Autocomplete Results Panel */}
      {isOpen && (
        <div className="absolute z-50 left-0 right-0 mt-1 max-h-64 overflow-y-auto bg-white rounded-xl border border-slate-200 shadow-lg py-1.5 divide-y divide-slate-100 text-sm">
          {results.length > 0 ? (
            <div className="py-1">
              <div className="px-3 py-1 text-2xs font-bold uppercase tracking-wider text-slate-400">
                Matched Institutions
              </div>
              {results.map((inst) => (
                <button
                  key={inst.id}
                  type="button"
                  onClick={() => handleSelectCanonical(inst)}
                  className="w-full text-left px-3.5 py-2.5 hover:bg-blue-50/70 transition-colors flex items-start justify-between gap-3 group"
                >
                  <div className="min-w-0 flex-1">
                    <div className="font-semibold text-slate-900 group-hover:text-blue-700 truncate">
                      {inst.name}
                    </div>
                    <div className="flex items-center gap-2 text-xs text-slate-500 mt-0.5">
                      <span>{getTypeLabel(inst.type)}</span>
                      {inst.state && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>{inst.state}</span>
                        </>
                      )}
                    </div>
                  </div>
                  {inst.shortName && (
                    <span className="shrink-0 px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-xs font-mono font-bold">
                      {inst.shortName}
                    </span>
                  )}
                </button>
              ))}
            </div>
          ) : (
            !loading && query.trim() && (
              <div className="p-3 text-center">
                <p className="text-xs text-slate-500">No canonical institution matched "{query}"</p>
              </div>
            )
          )}

          {/* Fallback Option */}
          {query.trim() && (
            <div className="py-1">
              <button
                type="button"
                onClick={handleSelectCustom}
                className="w-full text-left px-3.5 py-2 hover:bg-slate-50 text-xs text-slate-700 font-medium flex items-center gap-2"
              >
                <Plus className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                <span>Use custom input: <strong className="text-slate-900">"{query.trim()}"</strong></span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Unlisted Fallback Indicator (Crack 2: Anti-Panic) */}
      {!selectedMatch && query.trim() && (
        <div className="text-2xs text-slate-500 flex items-center gap-1.5 px-1">
          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0" />
          <span>Your institution is recorded and will be verified shortly — no action needed.</span>
        </div>
      )}
    </div>
  );
};

export default InstitutionAutocomplete;
