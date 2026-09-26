import { useState, useEffect, useCallback } from "react"
import ConfirmModal from "../../components/ConfirmModal"
import { useScholarships } from "../../contexts/ScholarshipContext"
import AdminLayout from "../../components/AdminLayout"
import {
  ExternalLink,
  Search,
  RefreshCw,
  Edit2,
  Trash2,
  Loader2,
  Sparkles,
} from "lucide-react"

/**
 * ScholarshipManagement Page
 * Density: .density-compact
 * High-density administrative table with scraper controls, SSE progress stream,
 * status filtering, and edit drawer/editor.
 */
const ScholarshipManagement = () => {
  const {
    scholarships,
    updateScholarship,
    deleteScholarship,
    fetchScholarships,
  } = useScholarships()

  const [showForm, setShowForm] = useState(false)
  const [editingScholarship, setEditingScholarship] = useState(null)
  const [filterStatus, setFilterStatus] = useState("all")
  const [searchTerm, setSearchTerm] = useState("")
  const [formData, setFormData] = useState({
    title: "",
    deadline: "",
    studyLevels: [],
    requirements: {
      minGPA: "",
      majors: "",
    },
    provider: {
      name: "",
      contact: "",
      website: "",
    },
    status: "active",
    eligibleCourses: "",
  })
  const [message, setMessage] = useState("")
  const [showDeleteModal, setShowDeleteModal] = useState(false)
  const [scholarshipToDelete, setScholarshipToDelete] = useState(null)
  const [loading, setLoading] = useState(false)
  const [scrapeLoading, setScrapeLoading] = useState(false)
  const [scrapeMessage, setScrapeMessage] = useState("")
  const [scrapeProgress, setScrapeProgress] = useState({
    current: 0,
    total: 0,
    currentScholarship: "",
  })
  const [eventSource, setEventSource] = useState(null)
  const [scrapingStats, setScrapingStats] = useState(null)
  const [lastSuccessfulScrape, setLastSuccessfulScrape] = useState(null)

  const stableFetchScholarships = useCallback(fetchScholarships, [])

  useEffect(() => {
    stableFetchScholarships()
  }, [stableFetchScholarships])

  useEffect(() => {
    const fetchScrapingStats = async () => {
      try {
        const token = localStorage.getItem("token")
        const response = await fetch("/api/scholarships/scraping-stats", {
          headers: {
            Authorization: `Bearer ${token}`,
          },
        })
        const data = await response.json()
        if (data.success && data.data) {
          setScrapingStats(data.data)
        }
        if (data.lastSuccessfulScrape) {
          setLastSuccessfulScrape(data.lastSuccessfulScrape)
        }
      } catch (error) {
        console.error("Error fetching scraping stats:", error)
      }
    }
    fetchScrapingStats()
  }, [])

  useEffect(() => {
    return () => {
      if (eventSource) {
        eventSource.close()
      }
    }
  }, [eventSource])

  const tryParseDeadline = (value) => {
    if (!value) return null
    if (value instanceof Date) return Number.isNaN(value.getTime()) ? null : value
    if (typeof value === "number") {
      const d = new Date(value)
      return Number.isNaN(d.getTime()) ? null : d
    }
    if (typeof value === "string") {
      try {
        const d = new Date(value)
        return Number.isNaN(d.getTime()) ? null : d
      } catch (e) {
        return null
      }
    }
    return null
  }

  const formatDuration = (seconds) => {
    if (!seconds) return "0s"
    const hours = Math.floor(seconds / 3600)
    const minutes = Math.floor((seconds % 3600) / 60)
    const secs = seconds % 60

    const parts = []
    if (hours > 0) parts.push(`${hours}h`)
    if (minutes > 0) parts.push(`${minutes}m`)
    if (secs > 0 || parts.length === 0) parts.push(`${secs}s`)

    return parts.join(" ")
  }

  const formatLastScrapeTime = (timestamp) => {
    if (!timestamp) return null

    const now = new Date()
    const scrapeTime = new Date(timestamp)
    const diffInMs = now - scrapeTime
    const diffInMinutes = Math.floor(diffInMs / (1000 * 60))
    const diffInHours = Math.floor(diffInMs / (1000 * 60 * 60))

    if (diffInHours < 24) {
      if (diffInMinutes < 1) return "Just now"
      if (diffInMinutes < 60) return `${diffInMinutes}m ago`
      return `${diffInHours}h ago`
    }

    const options = { day: "numeric", month: "short", year: "numeric" }
    return scrapeTime.toLocaleDateString("en-GB", options)
  }

  const getDisplayStats = () => {
    if (scrapeLoading && scrapeProgress.total > 0) {
      const totalProcessed = scrapeProgress.current
      const successCount =
        (scrapeProgress.savedCount || 0) + (scrapeProgress.updatedCount || 0)
      const failedCount = scrapeProgress.failedCount || 0
      const successRate =
        totalProcessed > 0 ? (successCount / totalProcessed) * 100 : 0
      const startTime = scrapeProgress.startTime
        ? new Date(scrapeProgress.startTime)
        : null
      const duration = startTime
        ? Math.floor((new Date() - startTime) / 1000)
        : 0

      return {
        totalProcessed,
        successCount,
        failedCount,
        successRate,
        duration,
        isLive: true,
      }
    }

    if (scrapingStats) {
      const successRate =
        scrapingStats.totalProcessed > 0
          ? (scrapingStats.successCount / scrapingStats.totalProcessed) * 100
          : 0

      return {
        totalProcessed: scrapingStats.totalProcessed,
        successCount: scrapingStats.successCount,
        failedCount: scrapingStats.failedCount,
        successRate,
        duration: scrapingStats.duration,
        isLive: false,
      }
    }

    return null
  }

  const computeDisplayStatus = (scholarship) => {
    const studyLevels = scholarship.studyLevels || []
    const studyLevel = scholarship.studyLevel
    const hasValidStudyLevel =
      studyLevels.includes("degree") ||
      studyLevels.includes("diploma") ||
      studyLevel === "degree" ||
      studyLevel === "diploma"

    const deadlineValue = scholarship.deadline || scholarship.extractedDeadline
    const deadlineDate = tryParseDeadline(deadlineValue)

    if (deadlineDate) {
      const now = new Date()
      const todayMidnightUtc = new Date(
        Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
      )
      const dl = new Date(
        Date.UTC(
          deadlineDate.getUTCFullYear(),
          deadlineDate.getUTCMonth(),
          deadlineDate.getUTCDate()
        )
      )
      if (dl.getTime() < todayMidnightUtc.getTime()) return "expired"
    }

    const dbStatus = String(scholarship.status || "active").toLowerCase()
    if (dbStatus === "inactive") return "inactive"

    if (!hasValidStudyLevel) {
      return "missing-study-level"
    }

    return "active"
  }

  const getFilteredCounts = () => {
    const counts = {
      all: scholarships.length,
      active: 0,
      inactive: 0,
      missingStudyLevel: 0,
      expired: 0,
    }

    for (const scholarship of scholarships) {
      const status = computeDisplayStatus(scholarship)

      if (status === "active") counts.active++
      else if (status === "inactive") counts.inactive++
      else if (status === "expired") counts.expired++
      else if (status === "missing-study-level") counts.missingStudyLevel++
    }

    counts.inactiveTotal = counts.inactive + counts.expired
    return counts
  }

  const handleCancelScraping = async () => {
    try {
      const response = await fetch("/api/scholarships/cancel-scraping", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("token")}`,
        },
      })

      const result = await response.json()
      if (result.success) {
        setScrapeMessage("Cancelling scraper process...")
        if (eventSource) {
          eventSource.close()
          setEventSource(null)
        }
        setTimeout(() => {
          setScrapeLoading(false)
          setScrapeProgress({ current: 0, total: 0, currentScholarship: "" })
          setScrapeMessage("Scraping cancelled by user")
          fetchScholarships()
          setTimeout(() => setScrapeMessage(""), 3000)
        }, 1000)
      } else {
        setScrapeMessage(`Cancel failed: ${result.message}`)
      }
    } catch (error) {
      setScrapeMessage(`Cancel error: ${error.message}`)
    }
  }

  const handleScrapeScholarships = async () => {
    setScrapeLoading(true)
    setScrapeMessage("Triggering scraper job...")
    setScrapeProgress({ current: 0, total: 0, currentScholarship: "" })

    try {
      const response = await fetch("/api/scholarships/scrape-scholarships", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${localStorage.getItem("token")}`,
        },
      })

      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`)
      }

      const result = await response.json()

      if (result.success) {
        setScrapeMessage("Scraper job initiated. Monitoring SSE stream...")

        const sseUrl = `/api/scholarships/scraping-progress`
        const es = new EventSource(sseUrl)

        es.onmessage = (event) => {
          const progress = JSON.parse(event.data)
          setScrapeProgress(progress)

          if (progress.isRunning) {
            setScrapeMessage(
              `Processing ${progress.current}/${progress.total} scholarships...`
            )
          } else if (progress.current > 0) {
            setScrapeMessage(
              `Extraction completed. Processed ${progress.current}/${progress.total} grants.`
            )
            setScrapeLoading(false)
            es.close()
            setEventSource(null)

            setTimeout(() => {
              fetchScholarships()
              fetch("/api/scholarships/scraping-stats", {
                headers: {
                  Authorization: `Bearer ${localStorage.getItem("token")}`,
                },
              })
                .then((res) => res.json())
                .then((data) => {
                  if (data.success && data.data) {
                    setScrapingStats(data.data)
                  }
                })
                .catch((error) =>
                  console.error("Error refetching scraping stats:", error)
                )
            }, 1000)

            setTimeout(() => setScrapeMessage(""), 5000)
          }
        }

        es.onerror = () => {
          es.close()
          setEventSource(null)
          setScrapeLoading(false)
          setScrapeMessage("Stream connection closed. Refresh to inspect updated records.")
          setTimeout(() => {
            setScrapeMessage("")
            fetchScholarships()
          }, 5000)
        }

        setEventSource(es)
      } else {
        setScrapeMessage(`Scraping failed: ${result.message}`)
        setScrapeLoading(false)
      }
    } catch (error) {
      setScrapeMessage(`Scraping error: ${error.message}`)
      setScrapeLoading(false)
    }
  }

  const resetForm = () => {
    setFormData({
      title: "",
      deadline: "",
      studyLevels: [],
      requirements: {
        minGPA: "",
        majors: "",
      },
      provider: {
        name: "",
        contact: "",
        website: "",
      },
      status: "active",
      eligibleCourses: "",
    })
    setEditingScholarship(null)
    setShowForm(false)
    setMessage("")
  }

  useEffect(() => {
    const handleEscKey = (event) => {
      if (event.key === "Escape" && showForm) {
        resetForm()
      }
    }

    document.addEventListener("keydown", handleEscKey)
    return () => {
      document.removeEventListener("keydown", handleEscKey)
    }
  }, [showForm])

  const handleInputChange = (e) => {
    const { name, value } = e.target

    if (name.includes(".")) {
      const [parent, child] = name.split(".")
      setFormData((prev) => ({
        ...prev,
        [parent]: {
          ...prev[parent],
          [child]: value,
        },
      }))
    } else {
      setFormData((prev) => ({
        ...prev,
        [name]: value,
      }))
    }
  }

  const parseStringToArray = (value) => {
    if (typeof value !== "string") return []
    return value
      .split(",")
      .map((item) => item.trim())
      .filter((item) => item)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setMessage("")

    const scholarshipData = {
      ...formData,
      requirements: {
        ...formData.requirements,
        minGPA: Number.parseFloat(formData.requirements.minGPA) || 0,
        majors: parseStringToArray(formData.requirements.majors),
      },
      eligibleCourses: parseStringToArray(formData.eligibleCourses),
      studyLevels: Array.isArray(formData.studyLevels) ? formData.studyLevels : [],
      studyLevel: Array.isArray(formData.studyLevels)
        ? formData.studyLevels.includes("degree")
          ? "degree"
          : formData.studyLevels.includes("diploma")
          ? "diploma"
          : null
        : null,
    }

    if (!editingScholarship) {
      setMessage("Error: No scholarship selected for editing")
      setLoading(false)
      return
    }

    const sId = editingScholarship._id || editingScholarship.id
    const result = await updateScholarship(sId, scholarshipData)

    if (result.success) {
      setMessage("Scholarship updated successfully.")
      resetForm()
    } else {
      setMessage(result.message)
    }
    setLoading(false)
  }

  const handleEdit = (scholarship) => {
    setFormData({
      title: scholarship.title || "",
      deadline: scholarship.deadline
        ? new Date(scholarship.deadline).toISOString().split("T")[0]
        : "",
      studyLevels: Array.isArray(scholarship.studyLevels) ? scholarship.studyLevels : [],
      requirements: {
        minGPA: scholarship.requirements?.minGPA?.toString() || "",
        majors: (scholarship.requirements?.majors || []).join(", "),
      },
      provider: {
        name: scholarship.provider?.name || "",
        contact: scholarship.contactEmail || "",
        website: scholarship.provider?.website || scholarship.sourceUrl || "",
      },
      status: scholarship.status || "active",
      eligibleCourses: (scholarship.eligibleCourses || []).join(", "),
    })
    setEditingScholarship(scholarship)
    setShowForm(true)
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  const toggleStudyLevel = (level) => {
    setFormData((prev) => {
      const current = new Set(prev.studyLevels || [])
      if (current.has(level)) current.delete(level)
      else current.add(level)
      return { ...prev, studyLevels: Array.from(current) }
    })
  }

  const handleDelete = (scholarshipId) => {
    setScholarshipToDelete(scholarshipId)
    setShowDeleteModal(true)
  }

  const confirmDelete = async () => {
    if (!scholarshipToDelete) return
    const result = await deleteScholarship(scholarshipToDelete)
    if (result.success) {
      setMessage("Scholarship removed from database.")
      setTimeout(() => setMessage(""), 3000)
    } else {
      setMessage(result.message)
    }
    setShowDeleteModal(false)
    setScholarshipToDelete(null)
  }

  const cancelDelete = () => {
    setShowDeleteModal(false)
    setScholarshipToDelete(null)
  }

  const formatDate = (dateString) => {
    return new Date(dateString).toLocaleDateString("en-US", {
      year: "numeric",
      month: "short",
      day: "numeric",
    })
  }

  const filteredCounts = getFilteredCounts()

  const filteredScholarships = (scholarships || []).filter((scholarship) => {
    const matchesSearch =
      scholarship.title.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (scholarship.provider?.name || "").toLowerCase().includes(searchTerm.toLowerCase())

    const currentStatus = computeDisplayStatus(scholarship)
    const matchesFilter = filterStatus === "all" || currentStatus === filterStatus

    if (filterStatus === "missing-study-level") {
      return matchesSearch && currentStatus === "missing-study-level"
    }
    if (filterStatus === "inactive") {
      return matchesSearch && (currentStatus === "inactive" || currentStatus === "expired")
    }

    return matchesSearch && matchesFilter
  })

  const getStatusBadge = (displayStatus) => {
    switch (displayStatus) {
      case "active":
        return "bg-success-50 text-success-700 border-success-200"
      case "expired":
        return "bg-neutral-100 text-neutral-600 border-neutral-300"
      case "missing-study-level":
        return "bg-warning-50 text-warning-700 border-warning-200"
      default:
        return "bg-danger-50 text-danger-700 border-danger-200"
    }
  }

  const headerActions = (
    <div className="flex items-center gap-2">
      <button
        onClick={handleScrapeScholarships}
        disabled={scrapeLoading}
        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-md bg-neutral-900 text-white hover:bg-neutral-800 text-xs font-semibold shadow-2xs transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-1 focus-visible:ring-primary-500"
      >
        {scrapeLoading ? (
          <>
            <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
            <span>Scraping...</span>
          </>
        ) : (
          <>
            <RefreshCw className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Scrape Portals</span>
          </>
        )}
      </button>

      {scrapeLoading && (
        <button
          onClick={handleCancelScraping}
          className="px-2.5 py-1.5 rounded-md bg-danger-50 text-danger-700 border border-danger-200 hover:bg-danger-100 text-xs font-semibold cursor-pointer"
        >
          Cancel
        </button>
      )}
    </div>
  )

  const filterButtons = [
    { status: "all", label: "All Records", count: filteredCounts.all },
    { status: "active", label: "Active", count: filteredCounts.active },
    { status: "inactive", label: "Inactive/Expired", count: filteredCounts.inactiveTotal },
    { status: "missing-study-level", label: "Missing Study Level", count: filteredCounts.missingStudyLevel },
  ]

  const displayStats = getDisplayStats()

  return (
    <AdminLayout title="Scholarship Management" headerActions={headerActions}>
      <div className="space-y-4">
        
        {/* Scraper SSE Progress Banner */}
        {scrapeLoading && (
          <div className="p-3.5 rounded-lg bg-neutral-900 text-white border border-neutral-800 space-y-2">
            <div className="flex items-center justify-between text-2xs font-semibold">
              <span className="text-neutral-300 font-mono">
                {scrapeProgress.total > 0
                  ? `Processing ${scrapeProgress.current} of ${scrapeProgress.total}`
                  : "Initializing Scraper Worker..."}
              </span>
              <span className="text-primary-400 font-mono">
                {scrapeProgress.total > 0
                  ? `${Math.round((scrapeProgress.current / scrapeProgress.total) * 100)}%`
                  : "Connecting..."}
              </span>
            </div>
            <div className="h-1.5 bg-neutral-800 rounded-full overflow-hidden">
              <div
                className="h-full bg-primary-500 transition-all duration-200"
                style={{
                  width: `${
                    scrapeProgress.total > 0
                      ? (scrapeProgress.current / scrapeProgress.total) * 100
                      : 10
                  }%`,
                }}
              />
            </div>
            {scrapeProgress.currentScholarship && (
              <p className="text-3xs text-neutral-400 truncate">
                Current: {scrapeProgress.currentScholarship}
              </p>
            )}
          </div>
        )}

        {scrapeMessage && !scrapeLoading && (
          <div className="p-2.5 rounded-md bg-primary-50 border border-primary-200 text-primary-800 text-xs flex items-center gap-2">
            <Sparkles className="w-3.5 h-3.5 text-primary-600" strokeWidth={1.75} />
            <span>{scrapeMessage}</span>
          </div>
        )}

        {/* Compact Scraper Metrics Bar */}
        {displayStats && (
          <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
            <div className="bg-white p-2.5 rounded-md border border-neutral-200 shadow-2xs">
              <span className="text-3xs font-bold uppercase tracking-wider text-neutral-500 block">Total Database</span>
              <span className="text-base font-bold font-mono text-neutral-900">{scholarships.length}</span>
            </div>

            <div className="bg-white p-2.5 rounded-md border border-neutral-200 shadow-2xs">
              <span className="text-3xs font-bold uppercase tracking-wider text-success-700 block">Extracted OK</span>
              <span className="text-base font-bold font-mono text-neutral-900">{displayStats.successCount}</span>
            </div>

            <div className="bg-white p-2.5 rounded-md border border-neutral-200 shadow-2xs">
              <span className="text-3xs font-bold uppercase tracking-wider text-danger-700 block">Failed Parses</span>
              <span className="text-base font-bold font-mono text-neutral-900">{displayStats.failedCount}</span>
            </div>

            <div className="bg-white p-2.5 rounded-md border border-neutral-200 shadow-2xs">
              <span className="text-3xs font-bold uppercase tracking-wider text-primary-700 block">Extraction Rate</span>
              <span className="text-base font-bold font-mono text-neutral-900">{displayStats.successRate.toFixed(0)}%</span>
            </div>

            <div className="bg-white p-2.5 rounded-md border border-neutral-200 shadow-2xs">
              <span className="text-3xs font-bold uppercase tracking-wider text-neutral-500 block">Job Duration</span>
              <span className="text-base font-bold font-mono text-neutral-900">{formatDuration(displayStats.duration)}</span>
            </div>

            <div className="bg-white p-2.5 rounded-md border border-neutral-200 shadow-2xs">
              <span className="text-3xs font-bold uppercase tracking-wider text-neutral-500 block">Last Sync</span>
              <span className="text-xs font-semibold text-neutral-800 truncate block mt-0.5">
                {lastSuccessfulScrape ? formatLastScrapeTime(lastSuccessfulScrape) : "N/A"}
              </span>
            </div>
          </div>
        )}

        {/* Edit Form Drawer / Panel */}
        {showForm && editingScholarship && (
          <div className="bg-white rounded-lg border border-neutral-200 shadow-sm p-4 sm:p-5 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
              <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-900">
                Edit Grant Listing
              </h3>
              <button
                type="button"
                onClick={resetForm}
                className="text-2xs font-medium text-neutral-500 hover:text-neutral-900"
              >
                Cancel Edit (Esc)
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
                <div className="md:col-span-6 space-y-1">
                  <label className="text-3xs font-bold uppercase tracking-wider text-neutral-700">Scholarship Title</label>
                  <input
                    type="text"
                    name="title"
                    value={formData.title}
                    onChange={handleInputChange}
                    required
                    className="w-full px-2.5 py-1.5 rounded border border-neutral-300 bg-neutral-50 text-neutral-900 text-xs focus:bg-white focus:outline-none focus:border-primary-500"
                  />
                </div>

                <div className="md:col-span-3 space-y-1">
                  <label className="text-3xs font-bold uppercase tracking-wider text-neutral-700">Deadline</label>
                  <input
                    type="date"
                    name="deadline"
                    value={formData.deadline}
                    onChange={handleInputChange}
                    className="w-full px-2.5 py-1.5 rounded border border-neutral-300 bg-neutral-50 text-neutral-900 text-xs focus:bg-white focus:outline-none focus:border-primary-500"
                  />
                </div>

                <div className="md:col-span-3 space-y-1">
                  <label className="text-3xs font-bold uppercase tracking-wider text-neutral-700">DB Status</label>
                  <select
                    name="status"
                    value={formData.status}
                    onChange={handleInputChange}
                    className="w-full px-2.5 py-1.5 rounded border border-neutral-300 bg-neutral-50 text-neutral-900 text-xs focus:bg-white focus:outline-none focus:border-primary-500"
                  >
                    <option value="active">Active</option>
                    <option value="inactive">Inactive</option>
                  </select>
                </div>

                <div className="md:col-span-4 space-y-1">
                  <label className="text-3xs font-bold uppercase tracking-wider text-neutral-700">Provider Name</label>
                  <input
                    type="text"
                    name="provider.name"
                    value={formData.provider.name}
                    onChange={handleInputChange}
                    required
                    className="w-full px-2.5 py-1.5 rounded border border-neutral-300 bg-neutral-50 text-neutral-900 text-xs focus:bg-white focus:outline-none focus:border-primary-500"
                  />
                </div>

                <div className="md:col-span-4 space-y-1">
                  <label className="text-3xs font-bold uppercase tracking-wider text-neutral-700">Application Website</label>
                  <input
                    type="url"
                    name="provider.website"
                    value={formData.provider.website}
                    onChange={handleInputChange}
                    placeholder="https://..."
                    className="w-full px-2.5 py-1.5 rounded border border-neutral-300 bg-neutral-50 text-neutral-900 text-xs focus:bg-white focus:outline-none focus:border-primary-500"
                  />
                </div>

                <div className="md:col-span-4 space-y-1">
                  <label className="text-3xs font-bold uppercase tracking-wider text-neutral-700">Minimum CGPA</label>
                  <input
                    type="number"
                    step="0.01"
                    min="0"
                    max="4"
                    name="requirements.minGPA"
                    value={formData.requirements.minGPA}
                    onChange={handleInputChange}
                    placeholder="3.30"
                    className="w-full px-2.5 py-1.5 rounded border border-neutral-300 bg-neutral-50 text-neutral-900 text-xs font-mono focus:bg-white focus:outline-none focus:border-primary-500"
                  />
                </div>

                <div className="md:col-span-6 space-y-1">
                  <label className="text-3xs font-bold uppercase tracking-wider text-neutral-700">Study Levels</label>
                  <div className="flex gap-3 pt-1">
                    {["diploma", "degree"].map((lvl) => (
                      <label key={lvl} className="inline-flex items-center gap-1.5 text-xs text-neutral-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={(formData.studyLevels || []).includes(lvl)}
                          onChange={() => toggleStudyLevel(lvl)}
                          className="rounded border-neutral-300 text-primary-600 focus:ring-primary-500"
                        />
                        <span>{lvl.charAt(0).toUpperCase() + lvl.slice(1)}</span>
                      </label>
                    ))}
                  </div>
                </div>

                <div className="md:col-span-6 space-y-1">
                  <label className="text-3xs font-bold uppercase tracking-wider text-neutral-700">Eligible Fields (Comma-separated)</label>
                  <input
                    type="text"
                    name="eligibleCourses"
                    value={formData.eligibleCourses}
                    onChange={handleInputChange}
                    placeholder="Computer Science, Engineering, Finance"
                    className="w-full px-2.5 py-1.5 rounded border border-neutral-300 bg-neutral-50 text-neutral-900 text-xs focus:bg-white focus:outline-none focus:border-primary-500"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-neutral-200">
                <button
                  type="button"
                  onClick={resetForm}
                  className="px-3 py-1.5 rounded bg-neutral-100 text-neutral-700 hover:bg-neutral-200 text-xs font-medium cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={loading}
                  className="px-4 py-1.5 rounded bg-neutral-900 text-white hover:bg-neutral-800 text-xs font-semibold shadow-2xs cursor-pointer disabled:opacity-50"
                >
                  {loading ? "Saving Changes..." : "Save Changes"}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Filter and Search Bar */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="relative flex-1 max-w-sm">
            <Search className="w-3.5 h-3.5 text-neutral-400 absolute left-2.5 top-1/2 -translate-y-1/2" strokeWidth={1.75} />
            <input
              type="text"
              placeholder="Search title or provider..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="w-full pl-8 pr-3 py-1.5 rounded-md border border-neutral-300 bg-white text-neutral-900 text-xs focus:outline-none focus:border-primary-500"
            />
          </div>

          <div className="flex flex-wrap gap-1">
            {filterButtons.map((btn) => (
              <button
                key={btn.status}
                onClick={() => setFilterStatus(btn.status)}
                className={`px-2.5 py-1 rounded-md text-2xs font-semibold border transition-colors cursor-pointer ${
                  filterStatus === btn.status
                    ? "bg-neutral-900 text-white border-neutral-900"
                    : "bg-white text-neutral-700 border-neutral-200 hover:bg-neutral-100"
                }`}
              >
                {btn.label} ({btn.count})
              </button>
            ))}
          </div>
        </div>

        {/* Compact Admin Data Table */}
        <div className="bg-white rounded-lg border border-neutral-200 shadow-2xs overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs border-collapse">
              <thead>
                <tr className="bg-neutral-50 border-b border-neutral-200 text-3xs font-bold uppercase tracking-wider text-neutral-500">
                  <th className="py-2 px-3">Grant Title & Provider</th>
                  <th className="py-2 px-3">Study Level</th>
                  <th className="py-2 px-3">Min GPA</th>
                  <th className="py-2 px-3">Deadline</th>
                  <th className="py-2 px-3">Status</th>
                  <th className="py-2 px-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-200">
                {filteredScholarships.map((scholarship) => {
                  const sId = scholarship._id || scholarship.id
                  const displayStatus = computeDisplayStatus(scholarship)
                  const minGpa =
                    typeof scholarship.requirements?.minGPA === "number"
                      ? scholarship.requirements.minGPA
                      : typeof scholarship.minGpa === "number"
                      ? scholarship.minGpa
                      : null

                  const studyLevelText =
                    Array.isArray(scholarship.studyLevels) && scholarship.studyLevels.length > 0
                      ? scholarship.studyLevels
                          .map((l) => l.charAt(0).toUpperCase() + l.slice(1))
                          .join(", ")
                      : scholarship.studyLevel
                      ? scholarship.studyLevel.charAt(0).toUpperCase() + scholarship.studyLevel.slice(1)
                      : "—"

                  return (
                    <tr key={sId} className="hover:bg-neutral-50/70 transition-colors">
                      {/* Title & Provider */}
                      <td className="py-2 px-3 max-w-xs">
                        <div className="font-semibold text-neutral-900 truncate">
                          {scholarship.title}
                        </div>
                        <div className="text-3xs text-neutral-500 truncate mt-0.5">
                          {scholarship.provider?.name || "Unknown Provider"}
                        </div>
                      </td>

                      {/* Study Level */}
                      <td className="py-2 px-3 whitespace-nowrap text-neutral-700 text-2xs">
                        {studyLevelText}
                      </td>

                      {/* GPA */}
                      <td className="py-2 px-3 whitespace-nowrap font-mono text-2xs text-neutral-900">
                        {minGpa ? minGpa.toFixed(2) : "—"}
                      </td>

                      {/* Deadline */}
                      <td className="py-2 px-3 whitespace-nowrap text-3xs text-neutral-600 font-mono">
                        {scholarship.deadline ? formatDate(scholarship.deadline) : "Ongoing"}
                      </td>

                      {/* Status */}
                      <td className="py-2 px-3 whitespace-nowrap">
                        <span className={`inline-flex px-2 py-0.5 rounded text-3xs font-bold border uppercase tracking-wider ${getStatusBadge(displayStatus)}`}>
                          {displayStatus.replace(/-/g, " ")}
                        </span>
                      </td>

                      {/* Actions */}
                      <td className="py-2 px-3 whitespace-nowrap text-right">
                        <div className="inline-flex items-center gap-1">
                          {scholarship.provider?.website && (
                            <a
                              href={scholarship.provider.website}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1 rounded text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 transition-colors"
                              title="Open External URL"
                            >
                              <ExternalLink className="w-3.5 h-3.5" strokeWidth={1.75} />
                            </a>
                          )}

                          <button
                            onClick={() => handleEdit(scholarship)}
                            className="p-1 rounded text-primary-600 hover:text-primary-700 hover:bg-primary-50 transition-colors cursor-pointer"
                            title="Edit Record"
                          >
                            <Edit2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </button>

                          <button
                            onClick={() => handleDelete(sId)}
                            className="p-1 rounded text-danger-600 hover:text-danger-700 hover:bg-danger-50 transition-colors cursor-pointer"
                            title="Delete Record"
                          >
                            <Trash2 className="w-3.5 h-3.5" strokeWidth={1.75} />
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })}

                {filteredScholarships.length === 0 && (
                  <tr>
                    <td colSpan="6" className="py-8 text-center text-neutral-400 text-xs">
                      No scholarships match the current filter or search criteria.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

      </div>

      <ConfirmModal
        open={showDeleteModal}
        title="Delete Scholarship?"
        message="Are you sure you want to permanently remove this scholarship from the database?"
        confirmText="Delete Grant"
        cancelText="Cancel"
        onConfirm={confirmDelete}
        onCancel={cancelDelete}
        danger
      />
    </AdminLayout>
  )
}

export default ScholarshipManagement
