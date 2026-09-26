import { useState, useEffect } from "react"
import { Link, useParams } from "react-router-dom"
import Header from "../components/Header"
import { useAuth } from "../contexts/AuthContext"
import { useScholarships } from "../contexts/ScholarshipContext"
import {
  CheckCircle2,
  XCircle,
  Calendar,
  Sparkles,
  ExternalLink,
  SlidersHorizontal,
  Loader2,
  Check,
  AlertTriangle,
  FileSpreadsheet,
  ArrowRight,
  Info,
  ChevronLeft,
  ChevronRight,
} from "lucide-react"
import {
  trackScholarshipClick,
  markPendingFeedback,
  getNextFeedbackNeeded,
  markFeedbackShown,
  clearPendingFeedback,
} from "../utils/sessionUtils"
import FeedbackBanner from "../components/FeedbackBanner"
import confetti from "canvas-confetti"

/**
 * Student-facing Results Page
 * Density: .density-comfortable
 * Features structured qualification breakdowns, an interactive age range slider (18-35),
 * client-side pagination with clean controls, and intentional confetti celebration.
 */
const ResultsPage = () => {
  const { userId } = useParams()
  const { user, loading: authLoading } = useAuth()
  const { getScholarshipMatches } = useScholarships()
  const [matches, setMatches] = useState([])
  const [nonMatches, setNonMatches] = useState([])
  const [loading, setLoading] = useState(true)
  const [message, setMessage] = useState("")
  const [studentCtx, setStudentCtx] = useState({ cgpa: 0, program: "" })
  const [studentName, setStudentName] = useState("")
  const [feedbackScholarship, setFeedbackScholarship] = useState(null)
  const [appliedScholarships, setAppliedScholarships] = useState([])
  
  // Demographic precision filters with continuous age slider (18 - 35)
  const [profilePrecision, setProfilePrecision] = useState({
    age: 21,
    nationality: "Malaysian",
    householdCategory: "All",
    householdIncome: "",
  })

  // Pagination state (5 results per page for clean scanning)
  const [currentPage, setCurrentPage] = useState(1)
  const itemsPerPage = 5

  const capitalizeWords = (str) => {
    if (!str || typeof str !== "string") return ""
    return str
      .toLowerCase()
      .split(" ")
      .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
      .join(" ")
  }

  const triggerCelebration = () => {
    try {
      confetti({
        particleCount: 50,
        spread: 60,
        origin: { y: 0.6 },
        colors: ["#2F6FED", "#14A06A", "#F7BA2C", "#F7657B", "#6C72F6"],
      })
    } catch (e) {
      // safe fallback
    }
  }

  const executeMatching = async (cgpa, program, precision = profilePrecision) => {
    try {
      const res = await fetch("/api/scholarships/public-matches", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cgpa,
          program,
          age: precision.age,
          nationality: precision.nationality,
          householdCategory: precision.householdCategory,
          householdIncome: precision.householdIncome ? Number(precision.householdIncome) : undefined,
        }),
      })

      if (res.ok) {
        const data = await res.json()
        const incomingMatches = Array.isArray(data?.matches) ? data.matches : []
        setMatches(incomingMatches)
        setNonMatches(Array.isArray(data?.nonMatches) ? data.nonMatches : [])
        setCurrentPage(1) // Reset to first page when filtering updates
        if (incomingMatches.length > 0) {
          triggerCelebration()
        }
      }
    } catch (e) {
      console.error("Failed to execute matching:", e)
    }
  }

  const handleFilterUpdate = (key, value) => {
    const updated = { ...profilePrecision, [key]: value }
    setProfilePrecision(updated)
    if (studentCtx.cgpa > 0) {
      executeMatching(studentCtx.cgpa, studentCtx.program, updated)
    }
  }

  // Load applied scholarships from localStorage on mount
  useEffect(() => {
    if (matches.length > 0 || nonMatches.length > 0) {
      const matchedKey = `feedbackResponded_matched_${userId || "guest"}`
      const nonMatchedKey = `feedbackResponded_nonmatched_${userId || "guest"}`

      const matchedResponded = JSON.parse(localStorage.getItem(matchedKey) || "[]")
      const nonMatchedResponded = JSON.parse(localStorage.getItem(nonMatchedKey) || "[]")

      const allApplied = [...matchedResponded, ...nonMatchedResponded]

      const allScholarshipIds = [
        ...matches.map((m) => m.scholarship?.id || m.scholarship?._id),
        ...nonMatches.map((nm) => nm.scholarship?.id || nm.scholarship?._id),
      ]
      const validApplied = allApplied.filter((id) => allScholarshipIds.includes(id))
      setAppliedScholarships(validApplied)
    }
  }, [matches, nonMatches, userId])

  useEffect(() => {
    const fetchMatches = async () => {
      setLoading(true)
      setMessage("")
      try {
        if (user && userId && (user.id === userId || user._id === userId)) {
          const matchData = await getScholarshipMatches(userId)
          setMatches(matchData || [])
          const cgpa = Number(user?.profile?.gpa || 0)
          const program =
            typeof user?.profile?.program === "string"
              ? user.profile.program
              : user?.profile?.major || ""
          setStudentCtx({ cgpa, program })
          setStudentName(capitalizeWords(user.name))
          if (Array.isArray(matchData) && matchData.length > 0) {
            triggerCelebration()
          }
        } else {
          let guestProfile = null
          try {
            const guestRes = await fetch(`/api/guests/${userId}`)
            if (guestRes.ok) {
              const guestData = await guestRes.json()
              if (guestData.success) {
                guestProfile = guestData.profile
              }
            }
          } catch (e) {}

          if (!guestProfile) {
            setMessage("Profile not found or session expired. Please upload your transcript again.")
            setLoading(false)
            return
          }

          const cgpa = guestProfile.cgpa || 0
          const program = guestProfile.program || ""

          setStudentCtx({ cgpa, program })
          const name = guestProfile.name || "Student"
          setStudentName(capitalizeWords(name))

          await executeMatching(cgpa, program)
        }
      } catch (error) {
        setMessage("Failed to load scholarship matches.")
      } finally {
        setLoading(false)
      }
    }

    fetchMatches()
  }, [user, userId, getScholarshipMatches])

  useEffect(() => {
    const checkForFeedback = () => {
      if (document.visibilityState === "visible") {
        const scholarshipId = getNextFeedbackNeeded()
        if (scholarshipId && !feedbackScholarship) {
          const scholarship =
            matches.find((m) => (m.scholarship?.id || m.scholarship?._id) === scholarshipId) ||
            nonMatches.find((m) => (m.scholarship?.id || m.scholarship?._id) === scholarshipId)
          if (scholarship) {
            setFeedbackScholarship({
              id: scholarshipId,
              title: scholarship.scholarship?.title || scholarship.title,
            })
            markFeedbackShown(scholarshipId)
          }
        }
      }
    }

    checkForFeedback()
    document.addEventListener("visibilitychange", checkForFeedback)
    return () => {
      document.removeEventListener("visibilitychange", checkForFeedback)
    }
  }, [matches, nonMatches, feedbackScholarship])

  if (authLoading || loading) {
    return (
      <div className="min-h-screen bg-neutral-50 flex flex-col items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 text-primary-600 animate-spin" strokeWidth={1.5} />
          <p className="text-xs font-medium text-neutral-500 tracking-wide uppercase">
            Evaluating Eligibility Rules
          </p>
        </div>
      </div>
    )
  }

  const handleApplyNowClick = async (scholarship, isMatched = true) => {
    const sId = scholarship.id || scholarship._id
    const targetUrl = scholarship.provider?.website || scholarship.sourceUrl
    if (!targetUrl) {
      alert("No website available for this scholarship provider.")
      return
    }

    trackScholarshipClick(sId, user?.id || user?._id || null, isMatched).catch((err) => {
      console.log("Tracking failed:", err)
    })

    const alreadyApplied = appliedScholarships.includes(sId)
    if (!alreadyApplied) {
      markPendingFeedback(sId)
    }

    window.open(targetUrl, "_blank")

    if (!alreadyApplied) {
      setTimeout(() => {
        if (!feedbackScholarship) {
          setFeedbackScholarship({
            id: sId,
            title: scholarship.title,
            isMatched: isMatched,
          })
          markFeedbackShown(sId)
        }
      }, 2500)
    }
  }

  const handleScholarshipApplied = (scholarshipId) => {
    if (!appliedScholarships.includes(scholarshipId)) {
      setAppliedScholarships((prev) => [...prev, scholarshipId])
    }
  }

  const handleFeedbackClose = (responseType) => {
    if (feedbackScholarship) {
      clearPendingFeedback(feedbackScholarship.id)
      setFeedbackScholarship(null)
    }
  }

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    })
  }

  const normalize = (s) => (typeof s === "string" ? s.trim().toLowerCase() : "")

  const programMatches = (eligibleCourses, program) => {
    const courses = Array.isArray(eligibleCourses) ? eligibleCourses : []
    const invalidTerms = [
      "amount", "deadline", "overview", "where to study", "study level", "study levels",
      "full scholarship", "public university", "private university", "pre university",
      "course 1", "course 2", "courses", "malaysia", "apply now", "requirements",
      "benefits", "eligibility",
    ]

    const validCourses = courses.filter((c) => {
      const cc = normalize(c)
      if (
        cc.split(" ").length === 1 &&
        !["engineering", "accounting", "business", "nursing", "law", "medicine"].includes(cc)
      ) {
        return false
      }
      return !invalidTerms.includes(cc)
    })

    const hasConstraint = validCourses.length > 0
    if (!hasConstraint) return { ok: true, detail: "Open to all programs" }

    const isOpenToAll = validCourses.some((c) => {
      const cc = normalize(c)
      return (
        cc.includes("all disciplines") ||
        cc.includes("all fields") ||
        cc.includes("all") ||
        cc.includes("any field") ||
        cc.includes("any") ||
        cc.includes("general") ||
        cc.includes("open")
      )
    })

    if (isOpenToAll) {
      return { ok: true, detail: "Open to all disciplines" }
    }

    const p = normalize(program)
    const educationLevelMatch = validCourses.some((c) => {
      const cc = normalize(c)
      return (
        (cc === "diploma" ||
          cc === "degree" ||
          cc === "bachelor" ||
          cc === "bachelor degree" ||
          cc === "diploma programs" ||
          cc === "degree programs") &&
        (p.includes(cc) || p.includes("diploma") || p.includes("degree") || p.includes("bachelor"))
      )
    })

    if (educationLevelMatch) {
      const level = p.includes("diploma")
        ? "Diploma"
        : p.includes("degree") || p.includes("bachelor")
        ? "Degree"
        : "current"
      return { ok: true, detail: `Open to ${level} programs` }
    }

    const matchingCourses = validCourses.filter((c) => {
      const cc = normalize(c)
      if (!cc || !p) return false
      const courseParts = cc.split("/").map((part) => part.trim())
      for (const coursePart of courseParts) {
        if (coursePart === p) return true
        if (p.includes(coursePart) && coursePart.split(" ").length >= 2) return true
        if (coursePart.includes(p) && p.split(" ").length >= 2) return true
      }
      return false
    })

    const ok = matchingCourses.length > 0
    if (ok) {
      const displayCourses = matchingCourses.slice(0, 2)
      const coursesList = displayCourses.map(capitalizeWords).join(", ")
      return { ok: true, detail: `Field match: ${coursesList}` }
    }
    return { ok: false, detail: "Field constraint not matched" }
  }

  const getEligibilityReasons = (scholarship) => {
    const reasons = []
    const req = scholarship?.requirements || {}
    const minGpa =
      typeof req.minGPA === "number"
        ? req.minGPA
        : typeof scholarship?.minGpa === "number"
        ? scholarship.minGpa
        : null

    let gpaReason
    let gpaOk = true
    if (minGpa === null || Number.isNaN(minGpa) || minGpa === 0) {
      gpaReason = "No minimum GPA threshold"
    } else if (Number(studentCtx.cgpa) >= minGpa) {
      gpaReason = `CGPA qualified (${Number(studentCtx.cgpa).toFixed(2)} ≥ ${minGpa.toFixed(2)})`
    } else {
      gpaReason = `Below CGPA (${Number(studentCtx.cgpa).toFixed(2)} < ${minGpa.toFixed(2)})`
      gpaOk = false
    }
    reasons.push({ text: gpaReason, ok: gpaOk })

    const prog = programMatches(scholarship?.eligibleCourses, studentCtx.program)
    reasons.push({ text: prog.detail, ok: prog.ok })

    return reasons
  }

  // Pagination calculations
  const totalPages = Math.ceil(matches.length / itemsPerPage)
  const paginatedMatches = matches.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  )

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col font-sans density-comfortable text-neutral-900">
      <Header navItems={[{ to: "/upload", label: "Upload New Transcript" }]} />

      <main className="flex-1 py-10 sm:py-14">
        <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 space-y-8">
          
          {/* Header Summary */}
          <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 pb-6 border-b border-neutral-200">
            <div>
              <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary-50 border border-primary-200 text-primary-700 text-xs font-semibold mb-2">
                <Sparkles className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Eligibility Engine Results</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-extrabold text-neutral-900 tracking-tight">
                {studentName ? `Matches for ${studentName}` : "Your Scholarship Matches"}
              </h1>
              <p className="mt-1 text-sm text-neutral-600">
                {matches.length > 0
                  ? `Identified ${matches.length} grant opportunities matching your CGPA (${studentCtx.cgpa ? Number(studentCtx.cgpa).toFixed(2) : "N/A"}) and program.`
                  : "Review qualifying opportunities and adjust secondary filters below."}
              </p>
            </div>

            {studentCtx.cgpa > 0 && (
              <div className="flex items-center gap-3 bg-white px-4 py-2.5 rounded-lg border border-neutral-200 shadow-2xs self-start md:self-auto">
                <div>
                  <span className="text-2xs font-bold uppercase tracking-wider text-neutral-500 block">Verified CGPA</span>
                  <span className="text-base font-extrabold font-mono text-neutral-900">{Number(studentCtx.cgpa).toFixed(2)}</span>
                </div>
                <div className="h-8 w-px bg-neutral-200" />
                <div className="max-w-[180px]">
                  <span className="text-2xs font-bold uppercase tracking-wider text-neutral-500 block">Program</span>
                  <span className="text-xs font-semibold text-neutral-800 truncate block">{studentCtx.program || "General"}</span>
                </div>
              </div>
            )}
          </div>

          {/* Precision Eligibility Filter Panel */}
          <div className="bg-white rounded-xl border border-neutral-200 shadow-2xs p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-neutral-200/80">
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="w-4 h-4 text-primary-600" strokeWidth={1.5} />
                <h3 className="text-sm font-bold text-neutral-900">Demographic & Income Filters</h3>
              </div>
              <div className="flex items-center gap-2 text-2xs font-semibold">
                <span className="px-2.5 py-1 rounded-md bg-success-50 text-success-700 border border-success-200">
                  {matches.filter((m) => m.tier === "deterministic").length} Direct Matches
                </span>
                <span className="px-2.5 py-1 rounded-md bg-warning-50 text-warning-700 border border-warning-200">
                  {matches.filter((m) => m.tier === "hybrid").length} Conditional
                </span>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-3 gap-5 pt-1">
              
              {/* Nationality */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-neutral-700">Nationality</label>
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => handleFilterUpdate("nationality", "Malaysian")}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                      profilePrecision.nationality === "Malaysian"
                        ? "bg-primary-50 text-primary-700 border-primary-300 font-semibold"
                        : "bg-neutral-50 text-neutral-700 border-neutral-200 hover:bg-neutral-100"
                    }`}
                  >
                    🇲🇾 Malaysian
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFilterUpdate("nationality", "ASEAN")}
                    className={`px-3 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                      profilePrecision.nationality === "ASEAN"
                        ? "bg-primary-50 text-primary-700 border-primary-300 font-semibold"
                        : "bg-neutral-50 text-neutral-700 border-neutral-200 hover:bg-neutral-100"
                    }`}
                  >
                    🌏 ASEAN / Other
                  </button>
                </div>
              </div>

              {/* Age (Interactive Range Slider min: 18, max: 35) */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <label className="text-xs font-semibold text-neutral-700">Applicant Age</label>
                  <span className="text-xs font-bold font-mono text-primary-700 bg-primary-50 px-2 py-0.5 rounded border border-primary-200">
                    {profilePrecision.age} years old
                  </span>
                </div>
                <div className="space-y-1">
                  <input
                    type="range"
                    min="18"
                    max="35"
                    step="1"
                    value={profilePrecision.age}
                    onChange={(e) => handleFilterUpdate("age", Number(e.target.value))}
                    className="w-full accent-primary-600 cursor-pointer h-1.5 bg-neutral-200 rounded-lg appearance-none"
                  />
                  <div className="flex justify-between text-3xs text-neutral-400 font-mono">
                    <span>18</span>
                    <span>22</span>
                    <span>26</span>
                    <span>30</span>
                    <span>35</span>
                  </div>
                </div>
              </div>

              {/* Income Bracket */}
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-neutral-700">Household Income</label>
                <div className="flex flex-wrap gap-1">
                  {[
                    { key: "All", label: "All" },
                    { key: "B40", label: "B40 (< RM5.2k)" },
                    { key: "M40", label: "M40" },
                    { key: "T20", label: "T20" },
                  ].map((bracket) => (
                    <button
                      key={bracket.key}
                      type="button"
                      onClick={() => handleFilterUpdate("householdCategory", bracket.key)}
                      className={`px-2.5 py-1.5 rounded-md text-xs font-medium border transition-colors cursor-pointer ${
                        profilePrecision.householdCategory === bracket.key
                          ? "bg-primary-50 text-primary-700 border-primary-300 font-semibold"
                          : "bg-neutral-50 text-neutral-700 border-neutral-200 hover:bg-neutral-100"
                      }`}
                    >
                      {bracket.label}
                    </button>
                  ))}
                </div>
              </div>

            </div>
          </div>

          {message && (
            <div className="p-4 rounded-xl bg-danger-50 border border-danger-200 text-danger-800 text-sm font-medium flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 text-danger-600 shrink-0" strokeWidth={1.5} />
              <span>{message}</span>
            </div>
          )}

          {/* Qualified Matches Section */}
          {matches.length === 0 ? (
            <div className="bg-white rounded-xl border border-neutral-200 p-8 text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-neutral-100 border border-neutral-200 flex items-center justify-center mx-auto text-neutral-500">
                <FileSpreadsheet className="w-6 h-6" strokeWidth={1.5} />
              </div>
              <div>
                <h3 className="text-base font-bold text-neutral-900">No Direct Matches Found</h3>
                <p className="mt-1 text-sm text-neutral-600 max-w-md mx-auto">
                  We could not find scholarships strictly meeting your current CGPA and filter parameters. Try updating your transcript or adjusting demographic options.
                </p>
              </div>
              <Link
                to="/upload"
                className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-primary-600 text-white text-xs font-semibold hover:bg-primary-700 transition-colors shadow-2xs"
              >
                <span>Upload Updated Results Slip</span>
                <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
              </Link>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="text-base font-bold text-neutral-900 tracking-tight">
                    Qualified Opportunities ({matches.length})
                  </h2>
                  <p className="text-xs text-neutral-500 mt-0.5">
                    Showing {(currentPage - 1) * itemsPerPage + 1} to {Math.min(currentPage * itemsPerPage, matches.length)} of {matches.length} matching grants
                  </p>
                </div>
                <span className="text-xs text-neutral-500 hidden sm:inline">Sorted by relevance & deadline</span>
              </div>

              {/* Match List (Disciplined Editorial Layout) */}
              <div className="border border-neutral-200 rounded-xl overflow-hidden divide-y divide-neutral-200 bg-white shadow-2xs">
                {paginatedMatches.map((match) => {
                  const scholarship = match.scholarship || match
                  const sId = scholarship.id || scholarship._id
                  const hasDeadline = scholarship.deadline != null && scholarship.deadline !== ""
                  const isExpired = hasDeadline && new Date(scholarship.deadline) < new Date()
                  const reasons = getEligibilityReasons(scholarship)
                  const isApplied = appliedScholarships.includes(sId)
                  const minGpaVal =
                    typeof scholarship.requirements?.minGPA === "number"
                      ? scholarship.requirements.minGPA
                      : typeof scholarship.minGpa === "number"
                      ? scholarship.minGpa
                      : 0

                  const positiveList =
                    Array.isArray(match.positiveReasons) && match.positiveReasons.length > 0
                      ? match.positiveReasons
                      : reasons.filter((r) => r.ok).map((r) => r.text)

                  return (
                    <article key={sId} className="p-5 sm:p-6 hover:bg-neutral-50/50 transition-colors">
                      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-5">
                        
                        {/* Left: Scholarship Info & Criteria */}
                        <div className="flex-1 min-w-0 space-y-3">
                          
                          {/* Badges row */}
                          <div className="flex flex-wrap items-center gap-2">
                            {isApplied && (
                              <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-success-50 border border-success-200 text-success-700 text-2xs font-bold uppercase tracking-wide">
                                <Check className="w-3 h-3" strokeWidth={2} />
                                <span>Applied</span>
                              </span>
                            )}

                            {match.tier === "deterministic" && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-success-50 border border-success-200 text-success-700 text-2xs font-semibold">
                                ✓ Direct Match
                              </span>
                            )}
                            {match.tier === "hybrid" && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-warning-50 border border-warning-200 text-warning-700 text-2xs font-semibold">
                                ⚡ Conditional
                              </span>
                            )}
                            {match.tier === "qualitative" && (
                              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-neutral-100 border border-neutral-200 text-neutral-700 text-2xs font-semibold">
                                ✦ Open Assessment
                              </span>
                            )}

                            {scholarship.provider?.name && (
                              <span className="text-2xs font-bold text-neutral-500 uppercase tracking-wider">
                                {scholarship.provider.name}
                              </span>
                            )}
                          </div>

                          {/* Title */}
                          <h3 className="text-base sm:text-lg font-bold text-neutral-900 tracking-tight leading-snug">
                            {scholarship.title}
                          </h3>

                          {/* Key info pill group */}
                          <div className="flex flex-wrap items-center gap-y-1.5 gap-x-4 text-xs text-neutral-600">
                            {minGpaVal > 0 && (
                              <div className="flex items-center gap-1">
                                <span className="font-semibold text-neutral-700">Min CGPA:</span>
                                <span className="font-mono font-bold text-neutral-900">{minGpaVal.toFixed(2)}</span>
                              </div>
                            )}

                            {scholarship.amount && (
                              <div className="flex items-center gap-1">
                                <span className="font-semibold text-neutral-700">Coverage:</span>
                                <span className="font-medium text-neutral-900">{scholarship.amount}</span>
                              </div>
                            )}

                            <div className="flex items-center gap-1">
                              <Calendar className="w-3.5 h-3.5 text-neutral-400" strokeWidth={1.5} />
                              {hasDeadline ? (
                                <span className={isExpired ? "text-danger-600 font-semibold" : "text-neutral-600"}>
                                  Deadline: {formatDate(scholarship.deadline)} {isExpired && "(Closed)"}
                                </span>
                              ) : (
                                <span className="text-success-700 font-medium">Ongoing Application</span>
                              )}
                            </div>
                          </div>

                          {/* Qualification Reasons */}
                          <div className="pt-1">
                            <ul className="space-y-1">
                              {positiveList.map((text, idx) => (
                                <li key={idx} className="flex items-start gap-2 text-xs text-neutral-700">
                                  <CheckCircle2 className="w-3.5 h-3.5 text-success-600 shrink-0 mt-0.5" strokeWidth={1.5} />
                                  <span>{text}</span>
                                </li>
                              ))}
                            </ul>
                          </div>

                        </div>

                        {/* Right Action Column */}
                        <div className="lg:w-48 shrink-0 flex flex-col sm:flex-row lg:flex-col justify-end lg:justify-start gap-2 pt-2 lg:pt-0">
                          {isExpired && hasDeadline ? (
                            <button
                              disabled
                              className="w-full px-4 py-2.5 rounded-lg bg-neutral-100 text-neutral-400 border border-neutral-200 text-xs font-semibold cursor-not-allowed text-center"
                            >
                              Application Closed
                            </button>
                          ) : (
                            <button
                              onClick={() => handleApplyNowClick(scholarship, true)}
                              className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-lg bg-primary-600 text-white hover:bg-primary-700 active:bg-primary-800 text-xs font-semibold shadow-2xs transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                            >
                              <span>Apply on Portal</span>
                              <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.5} />
                            </button>
                          )}

                          <div className="flex items-center justify-center gap-1 text-3xs text-neutral-400">
                            <Info className="w-3 h-3" strokeWidth={1.5} />
                            <span>Direct official provider link</span>
                          </div>
                        </div>

                      </div>
                    </article>
                  )
                })}
              </div>

              {/* Pagination Controls */}
              {totalPages > 1 && (
                <div className="flex items-center justify-between pt-2 px-1">
                  <span className="text-xs text-neutral-500 font-mono">
                    Page {currentPage} of {totalPages}
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      onClick={() => setCurrentPage((prev) => Math.max(prev - 1, 1))}
                      disabled={currentPage === 1}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-neutral-300 bg-white text-neutral-700 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <ChevronLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
                      <span>Previous</span>
                    </button>

                    {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                      <button
                        key={pageNum}
                        onClick={() => setCurrentPage(pageNum)}
                        className={`w-8 h-8 rounded-lg text-xs font-semibold font-mono transition-colors cursor-pointer ${
                          currentPage === pageNum
                            ? "bg-primary-600 text-white shadow-2xs"
                            : "bg-white border border-neutral-300 text-neutral-700 hover:bg-neutral-100"
                        }`}
                      >
                        {pageNum}
                      </button>
                    ))}

                    <button
                      onClick={() => setCurrentPage((prev) => Math.min(prev + 1, totalPages))}
                      disabled={currentPage === totalPages}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-neutral-300 bg-white text-neutral-700 text-xs font-semibold hover:bg-neutral-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                    >
                      <span>Next</span>
                      <ChevronRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                    </button>
                  </div>
                </div>
              )}

            </div>
          )}

          {/* Alternative Opportunities (Non-Matches) */}
          {nonMatches.length > 0 && (
            <div className="pt-6 space-y-4">
              <div className="border-l-2 border-warning-500 pl-3">
                <h2 className="text-base font-bold text-neutral-900">
                  Other Active Scholarships ({nonMatches.length})
                </h2>
                <p className="text-xs text-neutral-600 mt-0.5">
                  These grants are currently open but have specific faculty, CGPA, or demographic requirements not strictly matching your record.
                </p>
              </div>

              <div className="border border-neutral-200 rounded-xl overflow-hidden divide-y divide-neutral-200 bg-white">
                {nonMatches.map((item) => {
                  const scholarship = item.scholarship || item
                  const sId = scholarship.id || scholarship._id
                  const disqualifierList =
                    Array.isArray(item.disqualifiers) && item.disqualifiers.length > 0
                      ? item.disqualifiers
                      : Array.isArray(item.reasons) && item.reasons.length > 0
                      ? item.reasons
                      : item.reason
                      ? [item.reason]
                      : ["Specific program constraints"]
                  const hasDeadline = scholarship.deadline != null && scholarship.deadline !== ""
                  const isApplied = appliedScholarships.includes(sId)

                  return (
                    <article key={sId} className="p-4 sm:p-5 bg-neutral-50/40 hover:bg-neutral-50 transition-colors">
                      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="min-w-0 space-y-1.5 flex-1">
                          <div className="flex items-center gap-2">
                            {isApplied && (
                              <span className="px-2 py-0.5 rounded bg-neutral-200 text-neutral-700 text-3xs font-bold">
                                Applied
                              </span>
                            )}
                            <h4 className="text-sm font-semibold text-neutral-800 truncate">
                              {scholarship.title || scholarship.scholarshipName}
                            </h4>
                          </div>

                          <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-2xs text-neutral-500">
                            {hasDeadline && (
                              <div className="flex items-center gap-1">
                                <Calendar className="w-3 h-3" strokeWidth={1.5} />
                                <span>Deadline: {formatDate(scholarship.deadline)}</span>
                              </div>
                            )}
                            <div className="flex items-center gap-1 text-danger-700">
                              <XCircle className="w-3 h-3 text-danger-500" strokeWidth={1.5} />
                              <span>{disqualifierList[0]}</span>
                            </div>
                          </div>
                        </div>

                        <button
                          onClick={() => handleApplyNowClick(scholarship, false)}
                          className="px-3 py-1.5 rounded-md bg-white border border-neutral-300 text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900 text-xs font-medium shrink-0 transition-colors cursor-pointer"
                        >
                          View Criteria
                        </button>
                      </div>
                    </article>
                  )
                })}
              </div>
            </div>
          )}

        </div>
      </main>

      {feedbackScholarship && (
        <FeedbackBanner
          scholarshipId={feedbackScholarship.id}
          scholarshipTitle={feedbackScholarship.title}
          onClose={handleFeedbackClose}
          onApplied={handleScholarshipApplied}
          isMatched={feedbackScholarship.isMatched}
        />
      )}
    </div>
  )
}

export default ResultsPage
