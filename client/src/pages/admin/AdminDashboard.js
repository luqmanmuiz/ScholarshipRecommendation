import { useState, useEffect } from "react"
import { Link } from "react-router-dom"
import { useAuth } from "../../contexts/AuthContext"
import { useScholarships } from "../../contexts/ScholarshipContext"
import axios from "axios"
import AdminLayout from "../../components/AdminLayout"
import {
  GraduationCap,
  CheckCircle2,
  Users,
  Activity,
  Sparkles,
  Clock,
  Loader2,
  MousePointerClick,
  BookOpen,
  AlertTriangle,
  Building2,
} from "lucide-react"

/**
 * AdminDashboard Page
 * Density: .density-compact
 * High data-density administrative summary with compact KPI metrics,
 * real-time audit event timeline, and deadline tracking panel.
 */
const AdminDashboard = () => {
  const { user, logout } = useAuth()
  const { scholarships, fetchScholarships } = useScholarships()

  const [stats, setStats] = useState({
    totalUsers: 0,
    totalScholarships: 0,
    activeScholarships: 0,
    totalApplications: 0,
  })
  const [guestStats, setGuestStats] = useState({
    totalCreated: 0,
    activeNow: 0,
    createdToday: 0,
    totalExpired: 0,
  })
  const [recentActivity, setRecentActivity] = useState([])
  const [upcomingDeadlines, setUpcomingDeadlines] = useState([])
  const [slaAlert, setSlaAlert] = useState(null)
  const [loading, setLoading] = useState(true)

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

  const computeDisplayStatus = (scholarship) => {
    const studyLevels = scholarship.studyLevels || []
    const studyLevel = scholarship.studyLevel
    const hasValidStudyLevel =
      studyLevels.includes("degree") ||
      studyLevels.includes("diploma") ||
      studyLevel === "degree" ||
      studyLevel === "diploma"

    if (!hasValidStudyLevel) {
      return "missing-study-level"
    }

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
      if (dl.getTime() < todayMidnightUtc.getTime()) return "inactive"
    }

    return String(scholarship.status || "active").toLowerCase() === "inactive"
      ? "inactive"
      : "active"
  }

  const getRelativeTime = (timestamp) => {
    const now = new Date()
    const date = new Date(timestamp)
    const diffMs = now - date
    const diffMins = Math.floor(diffMs / 60000)
    const diffHours = Math.floor(diffMs / 3600000)
    const diffDays = Math.floor(diffMs / 86400000)

    if (diffMins < 1) return "Just now"
    if (diffMins < 60) return `${diffMins}m ago`
    if (diffHours < 24) return `${diffHours}h ago`
    if (diffDays < 7) return `${diffDays}d ago`
    return date.toLocaleDateString("en-US", { month: "short", day: "numeric" })
  }

  const getDeadlineUrgencyClass = (deadline) => {
    const now = new Date()
    const diffMs = deadline - now
    const diffDays = Math.ceil(diffMs / 86400000)

    if (diffDays <= 7) return "bg-danger-50 text-danger-700 border-danger-200"
    if (diffDays <= 14) return "bg-warning-50 text-warning-700 border-warning-200"
    return "bg-primary-50 text-primary-700 border-primary-200"
  }

  const formatDeadline = (deadline) => {
    return deadline.toLocaleDateString("en-US", {
      month: "short",
      day: "numeric",
      year: "numeric",
    })
  }

  useEffect(() => {
    const fetchDashboardData = async () => {
      try {
        const token = localStorage.getItem("token")
        const config = {
          headers: {
            Authorization: token ? `Bearer ${token}` : "",
          },
        }

        const statsResponse = await axios.get("/api/reports/stats", config)

        setStats((prev) => ({
          ...prev,
          totalUsers: statsResponse.data.stats.totalUsers,
          totalApplications: statsResponse.data.stats.totalApplications,
        }))

        if (statsResponse.data.guestStats) {
          setGuestStats(statsResponse.data.guestStats)
        }

        if (statsResponse.data.recentActivity) {
          setRecentActivity(statsResponse.data.recentActivity)
        }

        // Fetch Unresolved Institutions for SLA Alert
        try {
          const unresolvedRes = await axios.get("/api/admin/institutions/unresolved", config)
          if (unresolvedRes.data && unresolvedRes.data.success) {
            const list = unresolvedRes.data.unresolved || []
            const critical = list.filter((u) => u.urgency === "CRITICAL")
            const warning = list.filter((u) => u.urgency === "WARNING")
            if (critical.length > 0 || warning.length > 0) {
              setSlaAlert({
                criticalCount: critical.length,
                warningCount: warning.length,
                totalPending: list.length,
                oldestDays: Math.max(...list.map((u) => u.daysPending || 0), 0),
              })
            }
          }
        } catch (instErr) {
          console.error("Failed to load unresolved SLA stats:", instErr)
        }

        await fetchScholarships()
      } catch (error) {
        console.error("Failed to fetch dashboard data:", error)
      } finally {
        setLoading(false)
      }
    }

    fetchDashboardData()
  }, [fetchScholarships])

  useEffect(() => {
    if (!scholarships) return

    const counts = {
      all: scholarships.length,
      active: 0,
      inactive: 0,
      missingStudyLevel: 0,
    }

    scholarships.forEach((scholarship) => {
      const status = computeDisplayStatus(scholarship)

      if (status === "active") {
        counts.active++
      } else if (status === "inactive") {
        const deadlineValue = scholarship.deadline || scholarship.extractedDeadline
        const deadlineDate = tryParseDeadline(deadlineValue)
        const isExpired = deadlineDate && deadlineDate.getTime() < new Date().getTime()

        if (isExpired) {
          counts.inactive++
        } else {
          counts.missingStudyLevel++
        }
      } else {
        counts.missingStudyLevel++
      }
    })

    setStats((prev) => ({
      ...prev,
      totalScholarships: counts.all,
      activeScholarships: counts.active,
    }))

    const now = new Date()
    const thirtyDaysFromNow = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)

    const upcoming = scholarships
      .map((s) => ({
        ...s,
        parsedDeadline: tryParseDeadline(s.deadline || s.extractedDeadline),
      }))
      .filter((s) => {
        if (!s.parsedDeadline) return false
        const today = new Date()
        today.setHours(0, 0, 0, 0)
        return s.parsedDeadline >= today && s.parsedDeadline <= thirtyDaysFromNow
      })
      .sort((a, b) => a.parsedDeadline - b.parsedDeadline)
      .slice(0, 10)

    setUpcomingDeadlines(upcoming)
  }, [scholarships])

  const metricCards = [
    {
      key: "totalScholarships",
      label: "Total Indexed",
      value: stats.totalScholarships,
      icon: GraduationCap,
      badge: "In Database",
    },
    {
      key: "activeScholarships",
      label: "Active Grants",
      value: stats.activeScholarships,
      icon: CheckCircle2,
      badge: "Eligible Now",
    },
    {
      key: "guestTotalCreated",
      label: "Student Sessions",
      value: guestStats.totalCreated,
      icon: Users,
      badge: "Evaluated",
    },
    {
      key: "guestActiveNow",
      label: "Live Lookups",
      value: guestStats.activeNow,
      icon: Activity,
      badge: "Current Hour",
    },
    {
      key: "guestCreatedToday",
      label: "Today's Analyses",
      value: guestStats.createdToday,
      icon: Sparkles,
      badge: "New 24h",
    },
  ]

  if (loading) {
    return (
      <AdminLayout title="Dashboard">
        <div className="min-h-[400px] flex flex-col items-center justify-center">
          <Loader2 className="w-7 h-7 text-primary-600 animate-spin" strokeWidth={1.75} />
          <p className="mt-2 text-2xs font-semibold text-neutral-500 uppercase tracking-wider">
            Loading Operations Metrics
          </p>
        </div>
      </AdminLayout>
    )
  }

  return (
    <AdminLayout title="Operations Overview">
      <div className="space-y-5">

        {/* SLA Breach Alert Banner (Crack 4: Proactive Administrative Urgency) */}
        {slaAlert && (
          <div
            className={`p-4 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs ${
              slaAlert.criticalCount > 0
                ? "bg-rose-50/90 border-rose-300 text-rose-950"
                : "bg-amber-50/90 border-amber-300 text-amber-950"
            }`}
          >
            <div className="flex items-start gap-3">
              <div
                className={`w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5 ${
                  slaAlert.criticalCount > 0
                    ? "bg-rose-200 text-rose-800"
                    : "bg-amber-200 text-amber-800"
                }`}
              >
                <AlertTriangle className="w-4 h-4" />
              </div>
              <div className="text-xs">
                <span className="font-bold block text-sm">
                  {slaAlert.criticalCount > 0
                    ? `⚠️ SLA Breach Alert: ${slaAlert.criticalCount} institution submission${
                        slaAlert.criticalCount > 1 ? "s" : ""
                      } exceeded 7-day review SLA!`
                    : `🕒 Institution Review Pending: ${slaAlert.warningCount} submission${
                        slaAlert.warningCount > 1 ? "s" : ""
                      } awaiting verification`}
                </span>
                <p className="mt-0.5 opacity-90">
                  Student scholarship eligibility is stalled waiting for these institutions to be verified.
                  Oldest request has been waiting <strong>{slaAlert.oldestDays} days</strong>.
                </p>
              </div>
            </div>

            <Link
              to="/admin/institutions"
              className={`px-3.5 py-1.5 rounded-lg text-xs font-bold text-white shrink-0 self-start sm:self-auto transition-colors cursor-pointer shadow-2xs ${
                slaAlert.criticalCount > 0
                  ? "bg-rose-600 hover:bg-rose-700"
                  : "bg-amber-600 hover:bg-amber-700"
              }`}
            >
              Resolve Fallbacks Queue ({slaAlert.totalPending}) →
            </Link>
          </div>
        )}
        
        {/* Metric Cards Grid (Dense, Token-Anchored KPI Row) */}
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3">
          {metricCards.map((metric) => {
            const Icon = metric.icon
            return (
              <div
                key={metric.key}
                className="bg-white p-3.5 rounded-lg border border-neutral-200 shadow-2xs hover:border-neutral-300 transition-colors"
              >
                <div className="flex items-center justify-between gap-1.5 mb-2">
                  <span className="text-3xs font-bold uppercase tracking-wider text-neutral-500 truncate">
                    {metric.label}
                  </span>
                  <div className="w-6 h-6 rounded-md bg-neutral-100 border border-neutral-200/80 flex items-center justify-center text-neutral-700 shrink-0">
                    <Icon className="w-3.5 h-3.5 text-primary-600" strokeWidth={1.75} />
                  </div>
                </div>
                
                <div className="flex items-baseline justify-between gap-2">
                  <div className="text-xl font-bold font-mono text-neutral-900 leading-none">
                    {metric.value !== undefined ? metric.value : 0}
                  </div>
                  <span className="text-3xs font-medium text-neutral-500 truncate">
                    {metric.badge}
                  </span>
                </div>
              </div>
            )
          })}
        </div>

        {/* Operational Widgets (Split 2-Column Desktop Grid) */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          
          {/* Recent Activity Audit Feed (7 Cols) */}
          <div className="lg:col-span-7 bg-white rounded-lg border border-neutral-200 shadow-2xs flex flex-col h-[560px] overflow-hidden">
            <div className="px-4 py-3 border-b border-neutral-200 bg-neutral-50 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Activity className="w-4 h-4 text-primary-600" strokeWidth={1.75} />
                <h3 className="text-xs font-bold text-neutral-900 uppercase tracking-wider">
                  Audit Activity Stream
                </h3>
              </div>
              <span className="text-3xs font-semibold px-2 py-0.5 rounded bg-neutral-200 text-neutral-700">
                Real-time
              </span>
            </div>

            <div className="p-4 flex-1 overflow-y-auto divide-y divide-neutral-100 space-y-3">
              {recentActivity.length > 0 ? (
                recentActivity.map((activity, idx) => (
                  <div key={idx} className="pt-3 first:pt-0 flex items-start gap-3">
                    <div className="w-7 h-7 rounded-md bg-neutral-100 border border-neutral-200 flex items-center justify-center shrink-0 mt-0.5">
                      {activity.type === "guest_created" && (
                        <Users className="w-3.5 h-3.5 text-primary-600" strokeWidth={1.75} />
                      )}
                      {activity.type === "scholarship_clicked" && (
                        <MousePointerClick className="w-3.5 h-3.5 text-warning-600" strokeWidth={1.75} />
                      )}
                      {activity.type === "scholarship_added" && (
                        <BookOpen className="w-3.5 h-3.5 text-success-600" strokeWidth={1.75} />
                      )}
                    </div>

                    <div className="flex-1 min-w-0">
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-2xs font-bold uppercase tracking-wide text-neutral-700">
                          {activity.type === "guest_created" && "Student Profile Analyzed"}
                          {activity.type === "scholarship_clicked" && "Outbound Sponsor Click"}
                          {activity.type === "scholarship_added" && "Indexed Grant Added"}
                        </span>
                        <span className="text-3xs text-neutral-400 font-mono">
                          {getRelativeTime(activity.timestamp)}
                        </span>
                      </div>

                      <p className="mt-0.5 text-xs text-neutral-600 line-clamp-1">
                        {activity.type === "guest_created" && (
                          <>
                            <span className="font-semibold text-neutral-900">{activity.data.name}</span> evaluated for{" "}
                            <span className="text-neutral-700">{activity.data.program || "General Eligibility"}</span>
                          </>
                        )}
                        {activity.type === "scholarship_clicked" && (
                          <>
                            Student opened{" "}
                            <span className="font-semibold text-primary-700">{activity.data.scholarshipTitle}</span>
                          </>
                        )}
                        {activity.type === "scholarship_added" && (
                          <>
                            New grant{" "}
                            <span className="font-semibold text-success-700">{activity.data.title}</span> indexed into database
                          </>
                        )}
                      </p>
                    </div>
                  </div>
                ))
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 text-neutral-400">
                  <Activity className="w-6 h-6 mb-1 text-neutral-300" strokeWidth={1.75} />
                  <p className="text-xs font-medium">No recent audit activity.</p>
                </div>
              )}
            </div>
          </div>

          {/* Upcoming Deadlines Widget (5 Cols) */}
          <div className="lg:col-span-5 bg-white rounded-lg border border-neutral-200 shadow-2xs flex flex-col h-[560px] overflow-hidden">
            <div className="px-4 py-3 border-b border-neutral-200 bg-neutral-50 flex items-center justify-between shrink-0">
              <div className="flex items-center gap-2">
                <Clock className="w-4 h-4 text-primary-600" strokeWidth={1.75} />
                <h3 className="text-xs font-bold text-neutral-900 uppercase tracking-wider">
                  Upcoming Deadlines
                </h3>
              </div>
              <span className="text-3xs font-semibold px-2 py-0.5 rounded bg-primary-50 text-primary-700 border border-primary-200">
                Next 30 Days
              </span>
            </div>

            <div className="p-3 flex-1 overflow-y-auto space-y-2">
              {upcomingDeadlines.length > 0 ? (
                upcomingDeadlines.map((scholarship, idx) => {
                  const urgencyClass = getDeadlineUrgencyClass(scholarship.parsedDeadline)
                  const daysLeft = Math.ceil((scholarship.parsedDeadline - new Date()) / 86400000)

                  return (
                    <div
                      key={idx}
                      className="p-2.5 rounded-md bg-neutral-50/70 border border-neutral-200 hover:bg-neutral-100/60 transition-colors flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0 flex-1">
                        <Link
                          to="/admin/scholarships"
                          className="text-xs font-semibold text-neutral-900 hover:text-primary-600 transition-colors truncate block"
                        >
                          {scholarship.title}
                        </Link>
                        <div className="mt-0.5 flex items-center gap-2 text-3xs text-neutral-500">
                          <span className="truncate">{scholarship.provider?.name || "Various Sponsors"}</span>
                          <span>•</span>
                          <span className="font-mono">{formatDeadline(scholarship.parsedDeadline)}</span>
                        </div>
                      </div>

                      <div className={`px-2 py-0.5 rounded text-3xs font-bold border shrink-0 ${urgencyClass}`}>
                        {daysLeft}d left
                      </div>
                    </div>
                  )
                })
              ) : (
                <div className="h-full flex flex-col items-center justify-center text-center p-6 text-neutral-400">
                  <CheckCircle2 className="w-6 h-6 mb-1 text-success-500" strokeWidth={1.75} />
                  <p className="text-xs font-medium text-neutral-700">No urgent deadlines.</p>
                  <span className="text-3xs text-neutral-400 mt-0.5">
                    All grants are active beyond 30 days or ongoing.
                  </span>
                </div>
              )}
            </div>
          </div>

        </div>

      </div>
    </AdminLayout>
  )
}

export default AdminDashboard
