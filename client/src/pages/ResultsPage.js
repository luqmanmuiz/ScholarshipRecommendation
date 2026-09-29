import React, { useState, useEffect } from "react";
import { Link, useNavigate } from "react-router-dom";
import Header from "../components/Header";
import { fetchEligibilityMatches, getGuestCredentials, trackScholarshipClick } from "../utils/eligibilityApi";
import EvidenceBreakdownCard from "../components/EvidenceBreakdownCard";
import {
  CheckCircle2,
  HelpCircle,
  XCircle,
  ExternalLink,
  Sparkles,
  ChevronDown,
  ChevronUp,
  ChevronLeft,
  ChevronRight,
  Loader2,
  AlertCircle,
  PlusCircle,
  ArrowRight,
  ShieldCheck,
  RefreshCw,
  Building2,
  Calendar,
  Award,
  Globe,
  Search,
} from "lucide-react";
import confetti from "canvas-confetti";

function getOutboundDetails(report) {
  const rawUrl = report.providerWebsite || report.sourceUrl;
  if (!rawUrl || typeof rawUrl !== "string") {
    return null;
  }
  const cleanUrl = rawUrl.trim();
  if (!cleanUrl.startsWith("http://") && !cleanUrl.startsWith("https://")) {
    return null;
  }

  try {
    const parsed = new URL(cleanUrl);
    const host = parsed.hostname.toLowerCase();
    const isAggregator =
      host.includes("afterschool.my") ||
      host.includes("studymalaysia") ||
      host.includes("studyadvisor") ||
      host.includes("malaysiascholarships");

    return {
      url: cleanUrl,
      isOfficial: !isAggregator,
      label: isAggregator ? "View Application Guide & Source" : "Official Scholarship Portal",
      host: parsed.hostname.replace(/^www\./, ""),
    };
  } catch (e) {
    return {
      url: cleanUrl,
      isOfficial: false,
      label: "View Application Details",
      host: "External Website",
    };
  }
}

const ResultsPage = () => {
  const navigate = useNavigate();
  const [loading, setLoading] = useState(true);
  const [errorMessage, setErrorMessage] = useState("");
  const [matchingData, setMatchingData] = useState(null);
  const [activeTab, setActiveTab] = useState("eligible"); // 'eligible' | 'potential' | 'not_eligible'
  const [expandedCards, setExpandedCards] = useState({});
  const [currentPage, setCurrentPage] = useState(1);
  const [itemsPerPage, setItemsPerPage] = useState(10);
  const [searchQuery, setSearchQuery] = useState("");

  const loadMatches = async () => {
    setLoading(true);
    setErrorMessage("");
    try {
      const data = await fetchEligibilityMatches();
      setMatchingData(data);

      // Deadline Check Before Celebration (Crack 1: Anti-Salt-in-the-Wound)
      const now = new Date();
      const openActiveEligible = (data.reports?.eligible || []).filter((item) => {
        if (!item.deadline) return true;
        return new Date(item.deadline) >= now;
      });

      if (openActiveEligible.length > 0) {
        try {
          confetti({
            particleCount: 50,
            spread: 60,
            origin: { y: 0.6 },
            colors: ["#2563EB", "#059669", "#D97706", "#DC2626"],
          });
        } catch (e) {}
      }
    } catch (err) {
      console.error("Failed to fetch matches:", err);
      setErrorMessage(err.message || "Could not load matches. Please complete your academic profile.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadMatches();
  }, []);

  const handleTabChange = (tab) => {
    setActiveTab(tab);
    setCurrentPage(1);
  };

  const handleSearchChange = (e) => {
    setSearchQuery(e.target.value);
    setCurrentPage(1);
  };

  const toggleExpand = (scholarshipId) => {
    setExpandedCards((prev) => ({
      ...prev,
      [scholarshipId]: !prev[scholarshipId],
    }));
  };

  const reports = matchingData?.reports || {
    eligible: [],
    potentialMatches: [],
    notEligible: [],
  };

  const currentList =
    activeTab === "eligible"
      ? reports.eligible
      : activeTab === "potential"
      ? reports.potentialMatches
      : reports.notEligible;

  // Filter list by keyword (title or provider name)
  const filteredList = currentList.filter((item) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    const title = (item.scholarshipTitle || "").toLowerCase();
    const provider = (item.providerName || "").toLowerCase();
    return title.includes(q) || provider.includes(q);
  });

  const totalItems = filteredList.length;
  const totalPages = Math.max(1, Math.ceil(totalItems / itemsPerPage));
  const safeCurrentPage = Math.min(Math.max(1, currentPage), totalPages);

  const startIndex = (safeCurrentPage - 1) * itemsPerPage;
  const endIndex = Math.min(startIndex + itemsPerPage, totalItems);
  const paginatedList = filteredList.slice(startIndex, endIndex);

  const goToPage = (pageNumber) => {
    const target = Math.min(Math.max(1, pageNumber), totalPages);
    setCurrentPage(target);
    const listElement = document.getElementById("scholarship-results-container");
    if (listElement) {
      listElement.scrollIntoView({ behavior: "smooth", block: "start" });
    }
  };

  // Generate visible page numbers for pagination bar
  const getPageNumbers = () => {
    const pages = [];
    if (totalPages <= 5) {
      for (let i = 1; i <= totalPages; i++) pages.push(i);
    } else {
      if (safeCurrentPage <= 3) {
        pages.push(1, 2, 3, 4, "...", totalPages);
      } else if (safeCurrentPage >= totalPages - 2) {
        pages.push(1, "...", totalPages - 3, totalPages - 2, totalPages - 1, totalPages);
      } else {
        pages.push(1, "...", safeCurrentPage - 1, safeCurrentPage, safeCurrentPage + 1, "...", totalPages);
      }
    }
    return pages;
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-900">
      <Header navItems={[{ to: "/", label: "Home" }, { to: "/upload", label: "Edit Profile" }]} />

      <main className="flex-1 py-10 sm:py-14">
        <div className="max-w-7xl xl:max-w-[1600px] 2xl:max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-12">

          {/* Intro Heading */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
            <div>
              <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
                Deterministic Eligibility Report
              </span>
              <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
                Scholarship Opportunities
              </h1>
              <p className="mt-1.5 text-sm text-slate-600">
                Evaluated against verified criteria from Malaysian foundations, JPA, GLCs, and private universities.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <button
                onClick={loadMatches}
                disabled={loading}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-white border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
                <span>Refresh Matches</span>
              </button>
              <Link
                to="/upload"
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-blue-600 text-xs font-semibold text-white hover:bg-blue-700 transition-colors"
              >
                <span>Edit Profile</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </Link>
            </div>
          </div>

          {/* Loading State */}
          {loading && (
            <div className="bg-white rounded-xl border border-slate-200 p-12 text-center space-y-3">
              <Loader2 className="w-8 h-8 text-blue-600 animate-spin mx-auto" />
              <p className="text-sm font-semibold text-slate-900">Running Deterministic Rule Engine...</p>
              <p className="text-xs text-slate-500 max-w-sm mx-auto">
                Comparing your CGPA, course category, household income, and SPM prerequisites against canonical scholarship requirements.
              </p>
            </div>
          )}

          {/* Error / Empty Session State */}
          {!loading && errorMessage && (
            <div className="bg-white rounded-xl border border-slate-200 p-8 sm:p-10 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-amber-50 text-amber-600 border border-amber-200 flex items-center justify-center mx-auto">
                <AlertCircle className="w-6 h-6" />
              </div>
              <div className="space-y-1">
                <h3 className="text-base font-bold text-slate-900">Profile Incomplete or Session Missing</h3>
                <p className="text-xs text-slate-600 max-w-md mx-auto">{errorMessage}</p>
              </div>
              <Link
                to="/upload"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-blue-600 text-white text-xs font-bold shadow-sm hover:bg-blue-700 transition-colors"
              >
                <span>Fill Academic & Financial Details</span>
                <ArrowRight className="w-4 h-4" />
              </Link>
            </div>
          )}

          {!loading && !errorMessage && matchingData && (
            <div className="space-y-6">

              {/* Top Summary Banner: Clean, Human, Showing Count & Value */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200">
                  <span className="text-2xs font-bold uppercase tracking-wider text-emerald-700">You Qualify For</span>
                  <p className="text-2xl font-black text-emerald-950 mt-0.5">
                    {matchingData.eligibleCount} {matchingData.eligibleCount === 1 ? "Scholarship" : "Scholarships"}
                  </p>
                  <p className="text-xs text-emerald-700 mt-0.5 font-medium">Ready for your application</p>
                </div>
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200">
                  <span className="text-2xs font-bold uppercase tracking-wider text-amber-700">Almost There</span>
                  <p className="text-2xl font-black text-amber-950 mt-0.5">
                    {matchingData.potentialMatchCount} {matchingData.potentialMatchCount === 1 ? "Scholarship" : "Scholarships"}
                  </p>
                  <p className="text-xs text-amber-700 mt-0.5 font-medium">Needs 1 more detail to unlock</p>
                </div>
                <div className="p-4 rounded-xl bg-slate-100 border border-slate-200">
                  <span className="text-2xs font-bold uppercase tracking-wider text-slate-500">Doesn't Match</span>
                  <p className="text-2xl font-black text-slate-800 mt-0.5">
                    {matchingData.notEligibleCount} {matchingData.notEligibleCount === 1 ? "Scholarship" : "Scholarships"}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5 font-medium">Clear breakdown of cutoffs</p>
                </div>
              </div>

              {/* Global Missing Information Banner (if any potential matches need data) */}
              {matchingData.globalMissingPrompts && matchingData.globalMissingPrompts.length > 0 && (
                <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-start gap-2.5">
                    <HelpCircle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
                    <div>
                      <p className="text-xs font-bold text-amber-900">
                        Unlock {matchingData.potentialMatchCount} More Opportunity{matchingData.potentialMatchCount > 1 ? "ies" : ""}
                      </p>
                      <p className="text-xs text-amber-700 mt-0.5">
                        {matchingData.globalMissingPrompts[0]?.reason}
                      </p>
                    </div>
                  </div>
                  <Link
                    to="/upload"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-amber-600 text-white text-xs font-bold hover:bg-amber-700 transition-colors self-start sm:self-auto shrink-0"
                  >
                    <span>Update Info</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </Link>
                </div>
              )}

              {/* 3-State Category Tabs (Strictly Aligned with Locked Contract - Zero Jargon) */}
              <div className="flex items-center gap-2 p-1.5 bg-slate-200/80 rounded-xl">
                <button
                  onClick={() => handleTabChange("eligible")}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    activeTab === "eligible"
                      ? "bg-white text-emerald-800 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-600" />
                  <span>Eligible ({matchingData.eligibleCount})</span>
                </button>

                <button
                  onClick={() => handleTabChange("potential")}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    activeTab === "potential"
                      ? "bg-white text-amber-800 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <HelpCircle className="w-4 h-4 text-amber-600" />
                  <span>Needs 1 More Thing ({matchingData.potentialMatchCount})</span>
                </button>

                <button
                  onClick={() => handleTabChange("not_eligible")}
                  className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                    activeTab === "not_eligible"
                      ? "bg-white text-slate-800 shadow-sm"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <XCircle className="w-4 h-4 text-slate-400" />
                  <span>Doesn't Match — Here's Why ({matchingData.notEligibleCount})</span>
                </button>
              </div>

              {/* Search & Filter Toolbar */}
              <div id="scholarship-results-container" className="pt-2 scroll-mt-6">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 bg-white p-3 sm:p-4 rounded-xl border border-slate-200 shadow-sm">
                  {/* Search Input */}
                  <div className="relative flex-1">
                    <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      value={searchQuery}
                      onChange={handleSearchChange}
                      placeholder="Search by scholarship title or provider (e.g. PETRONAS, JPA, Maybank)..."
                      className="w-full pl-9 pr-4 py-2 rounded-lg border border-slate-200 text-xs sm:text-sm bg-slate-50/50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent transition-all"
                    />
                    {searchQuery && (
                      <button
                        onClick={() => {
                          setSearchQuery("");
                          setCurrentPage(1);
                        }}
                        className="absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-400 hover:text-slate-600 cursor-pointer"
                      >
                        Clear
                      </button>
                    )}
                  </div>

                  {/* Items Per Page Selector & Summary Count */}
                  <div className="flex items-center justify-between sm:justify-end gap-3 text-xs text-slate-500">
                    <span>
                      {totalItems === 0
                        ? "0 items"
                        : `Showing ${startIndex + 1}–${endIndex} of ${totalItems}`}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <label htmlFor="items-per-page" className="font-medium text-slate-600">Per page:</label>
                      <select
                        id="items-per-page"
                        value={itemsPerPage}
                        onChange={(e) => {
                          setItemsPerPage(Number(e.target.value));
                          setCurrentPage(1);
                        }}
                        className="px-2 py-1.5 rounded-md border border-slate-200 bg-white text-xs font-semibold text-slate-700 focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value={5}>5</option>
                        <option value={10}>10</option>
                        <option value={20}>20</option>
                        <option value={50}>50</option>
                      </select>
                    </div>
                  </div>
                </div>
              </div>

              {/* List of Scholarships */}
              {paginatedList.length === 0 ? (
                <div className="bg-white rounded-xl border border-slate-200 p-8 text-center space-y-2">
                  <p className="text-sm font-semibold text-slate-800">
                    {searchQuery
                      ? `No scholarships match "${searchQuery}" in this tab.`
                      : `No scholarships in the "${
                          activeTab === "eligible"
                            ? "Eligible"
                            : activeTab === "potential"
                            ? "Needs 1 More Thing"
                            : "Doesn't Match — Here's Why"
                        }" tab.`}
                  </p>
                  <p className="text-xs text-slate-500">
                    {searchQuery ? (
                      <button
                        onClick={() => {
                          setSearchQuery("");
                          setCurrentPage(1);
                        }}
                        className="text-blue-600 hover:underline font-medium cursor-pointer"
                      >
                        Clear search filter
                      </button>
                    ) : activeTab === "eligible" ? (
                      "Add more details (like household income or SPM grades) to unlock additional grants."
                    ) : (
                      "Check the other tabs to see all evaluated scholarships."
                    )}
                  </p>
                </div>
              ) : (
                <div className="space-y-4">
                  {paginatedList.map((report) => {
                    const isExpanded = !!expandedCards[report.scholarshipId];
                    const outbound = getOutboundDetails(report);
                    const isClosed = report.deadline && new Date(report.deadline) < new Date();

                    return (
                      <div
                        key={report.scholarshipId}
                        className="bg-white rounded-xl border border-slate-200 shadow-sm overflow-hidden transition-all hover:border-slate-300"
                      >
                        {/* Card Header & Summary */}
                        <div className="p-5 sm:p-6 space-y-4">
                          <div className="flex items-start justify-between gap-4">
                            <div className="space-y-1.5 flex-1 min-w-0">
                              <div className="flex items-center gap-2 text-xs font-semibold text-blue-700 flex-wrap">
                                <Building2 className="w-3.5 h-3.5 text-blue-600 shrink-0" />
                                <span className="truncate">{report.providerName || "Verified Malaysian Scholarship"}</span>
                                {outbound?.isOfficial && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-bold uppercase tracking-wider bg-blue-100 text-blue-800">
                                    <Globe className="w-3 h-3 text-blue-600" />
                                    <span>Official Portal</span>
                                  </span>
                                )}
                              </div>
                              <h3 className="text-base sm:text-lg font-bold text-slate-900 leading-snug">
                                {report.scholarshipTitle}
                              </h3>
                              {report.amount && (
                                <div className="inline-flex items-center gap-1.5 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-1 rounded-md border border-emerald-100">
                                  <Award className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                                  <span>{report.amount}</span>
                                </div>
                              )}
                            </div>

                            {/* Status Badge (Zero Jargon) */}
                            <div className="flex flex-col items-end gap-1.5 shrink-0">
                              <div>
                                {report.matchStatus === "ELIGIBLE" && (
                                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
                                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600" />
                                    <span>Eligible</span>
                                  </span>
                                )}
                                {report.matchStatus === "POTENTIAL_MATCH" && (
                                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-amber-50 text-amber-800 border border-amber-200">
                                    <HelpCircle className="w-3.5 h-3.5 text-amber-600" />
                                    <span>Needs 1 More Thing</span>
                                  </span>
                                )}
                                {report.matchStatus === "NOT_ELIGIBLE" && (
                                  <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-100 text-slate-700 border border-slate-200">
                                    <XCircle className="w-3.5 h-3.5 text-slate-400" />
                                    <span>Doesn't Match — Here's Why</span>
                                  </span>
                                )}
                              </div>

                              {/* Deadline Expiry Indicator (Crack 1: Anti-Salt-in-the-Wound) */}
                              {report.deadline && isClosed && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-semibold bg-slate-100 text-slate-600 border border-slate-200">
                                  <Calendar className="w-3 h-3 text-slate-400" />
                                  <span>Closed ({new Date(report.deadline).toLocaleDateString()})</span>
                                </span>
                              )}

                              {/* Qualitative Review Indicator (Crack 4: Explicit Manual Requirements) */}
                              {report.requiresManualReview && (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-2xs font-semibold bg-amber-50 text-amber-800 border border-amber-300">
                                  <AlertCircle className="w-3 h-3 text-amber-600" />
                                  <span>Interview / Essay Required</span>
                                </span>
                              )}
                            </div>
                          </div>

                          {/* Action Row: Evidence Toggle & Outbound Portal Button */}
                          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-3 border-t border-slate-100">
                            <button
                              onClick={() => toggleExpand(report.scholarshipId)}
                              className="inline-flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-800 cursor-pointer self-start sm:self-auto"
                            >
                              <span>{isExpanded ? "Hide Requirements Evidence" : "View Requirements Evidence"}</span>
                              {isExpanded ? (
                                <ChevronUp className="w-4 h-4" />
                              ) : (
                                <ChevronDown className="w-4 h-4" />
                              )}
                            </button>

                            <div className="flex items-center gap-3 self-end sm:self-auto">
                              {outbound ? (
                                <a
                                  href={outbound.url}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  onClick={() => trackScholarshipClick(report.scholarshipId, report.matchStatus === "ELIGIBLE")}
                                  className={`inline-flex items-center justify-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition-all shadow-sm cursor-pointer ${
                                    isClosed
                                      ? "bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200"
                                      : report.matchStatus === "ELIGIBLE"
                                      ? "bg-emerald-600 hover:bg-emerald-700 text-white shadow-emerald-600/20 active:bg-emerald-800"
                                      : "bg-blue-600 hover:bg-blue-700 text-white shadow-blue-600/20 active:bg-blue-800"
                                  }`}
                                >
                                  {outbound.isOfficial ? (
                                    <Globe className="w-3.5 h-3.5" />
                                  ) : (
                                    <ExternalLink className="w-3.5 h-3.5" />
                                  )}
                                  <span>{isClosed ? "View Guidelines (Closed)" : outbound.label}</span>
                                </a>
                              ) : (
                                <span className="text-2xs text-slate-400 italic">
                                  Official link pending publication
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Expanded Evidence Breakdown */}
                        {isExpanded && (
                          <div className="p-5 sm:p-6 bg-slate-50 border-t border-slate-200">
                            <EvidenceBreakdownCard report={report} />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-slate-200">
                  <div className="text-xs text-slate-500 order-2 sm:order-1">
                    Page <span className="font-bold text-slate-800">{safeCurrentPage}</span> of{" "}
                    <span className="font-bold text-slate-800">{totalPages}</span> ({totalItems} scholarships)
                  </div>

                  <div className="flex items-center gap-1.5 order-1 sm:order-2">
                    {/* Prev Button */}
                    <button
                      onClick={() => goToPage(safeCurrentPage - 1)}
                      disabled={safeCurrentPage === 1}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-2xs cursor-pointer"
                      aria-label="Previous Page"
                    >
                      <ChevronLeft className="w-4 h-4" />
                      <span className="hidden sm:inline">Prev</span>
                    </button>

                    {/* Page Numbers */}
                    <div className="flex items-center gap-1">
                      {getPageNumbers().map((p, idx) => {
                        if (p === "...") {
                          return (
                            <span key={`ellipsis-${idx}`} className="px-2 py-1 text-xs font-bold text-slate-400">
                              ...
                            </span>
                          );
                        }
                        const isCurrent = p === safeCurrentPage;
                        return (
                          <button
                            key={`page-${p}`}
                            onClick={() => goToPage(p)}
                            className={`min-w-[34px] h-[34px] flex items-center justify-center rounded-lg text-xs font-bold transition-all cursor-pointer ${
                              isCurrent
                                ? "bg-blue-600 text-white shadow-sm font-extrabold"
                                : "bg-white text-slate-700 border border-slate-200 hover:bg-slate-50"
                            }`}
                          >
                            {p}
                          </button>
                        );
                      })}
                    </div>

                    {/* Next Button */}
                    <button
                      onClick={() => goToPage(safeCurrentPage + 1)}
                      disabled={safeCurrentPage === totalPages}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-200 bg-white text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition-all shadow-2xs cursor-pointer"
                      aria-label="Next Page"
                    >
                      <span className="hidden sm:inline">Next</span>
                      <ChevronRight className="w-4 h-4" />
                    </button>
                  </div>
                </div>
              )}

            </div>
          )}

        </div>
      </main>
    </div>
  );
};

export default ResultsPage;
