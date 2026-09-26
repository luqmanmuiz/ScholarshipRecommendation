import { useState, useEffect } from "react"
import { useScholarships } from "../../contexts/ScholarshipContext"
import axios from "axios"
import AdminLayout from "../../components/AdminLayout"
import {
  GraduationCap,
  Users,
  Activity,
  CheckCircle2,
  PieChart as PieChartIcon,
  TrendingUp,
  FileSpreadsheet,
  Loader2,
  Layers,
} from "lucide-react"
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  PieChart,
  Pie,
  Cell,
} from "recharts"

/**
 * ReportsPage (Admin Analytics & Audit)
 * Density: .density-compact
 * Replaces inline style blocks with Tailwind token utilities and Recharts visualization.
 */
const ReportsPage = () => {
  const { scholarships, fetchScholarships } = useScholarships()
  const [allTimeScholarshipsCount, setAllTimeScholarshipsCount] = useState(null)
  const [stats, setStats] = useState({})
  const [guestStats, setGuestStats] = useState(null)
  const [scholarshipStatus, setScholarshipStatus] = useState([])
  const [scholarshipApplications, setScholarshipApplications] = useState([])
  const [currentPage, setCurrentPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [activeTab, setActiveTab] = useState("overview")

  const itemsPerPage = 10

  const tryParseDeadline = (value) => {
    if (!value) return null
    let d = null
    if (typeof value === "string") d = new Date(value)
    else if (value instanceof Date) d = value
    return d && !Number.isNaN(d.getTime()) ? d : null
  }

  const computeDisplayStatus = (scholarship) => {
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

    return "active"
  }

  const getStatusColor = (status) => {
    const colors = {
      active: "#2F6FED", // Primary 500
      inactive: "#94A3B8", // Neutral 400
      "missing-study-level": "#F59E0B", // Warning 500
      expired: "#F43F5E", // Danger 500
    }
    return colors[status] || "#2F6FED"
  }

  useEffect(() => {
    const fetchReports = async () => {
      try {
        const [statsResponse, allScholarshipsResponse, applicationsResponse] =
          await Promise.all([
            axios.get("/api/reports/stats"),
            axios.get("/api/scholarships", {
              params: {
                status: "All",
                limit: 100000,
                latestSessionOnly: false,
              },
            }),
            axios.get("/api/reports/scholarship-applications"),
          ])

        if (statsResponse.data?.stats) {
          setStats(statsResponse.data.stats)
        }
        if (statsResponse.data?.guestStats) {
          setGuestStats(statsResponse.data.guestStats)
        }
        if (applicationsResponse.data?.success) {
          setScholarshipApplications(applicationsResponse.data.analytics || [])
        }

        setAllTimeScholarshipsCount(
          typeof allScholarshipsResponse.data?.total === "number"
            ? allScholarshipsResponse.data.total
            : Array.isArray(allScholarshipsResponse.data?.scholarships)
            ? allScholarshipsResponse.data.scholarships.length
            : 0
        )

        await fetchScholarships()
      } catch (error) {
        console.error("Failed to fetch reports:", error)
      } finally {
        setLoading(false)
      }
    }

    fetchReports()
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
      } else if (status === "expired" || status === "inactive") {
        counts.inactive++
      } else if (status === "missing-study-level") {
        counts.missingStudyLevel++
      }
    })

    const statusData = [
      { name: "Active", value: counts.active, status: "active" },
      { name: "Inactive / Expired", value: counts.inactive, status: "inactive" },
      {
        name: "Missing Study Level",
        value: counts.missingStudyLevel,
        status: "missing-study-level",
      },
    ]

    setScholarshipStatus(scholarships.length > 0 ? statusData : [])
  }, [scholarships])

  const prepareChartData = () => {
    if (!guestStats) return []

    let data = []

    if (guestStats.dailyHistory && guestStats.dailyHistory.length > 0) {
      const history = guestStats.dailyHistory.slice(-30)
      data = history.map((entry) => {
        const dateObj = new Date(entry.date)
        const month = dateObj.toLocaleDateString("en-US", { month: "short" })
        const day = dateObj.getDate()
        return {
          date: `${month} ${day}`,
          created: entry.created || 0,
        }
      })
    }

    const today = new Date()
    const month = today.toLocaleDateString("en-US", { month: "short" })
    const day = today.getDate()

    data.push({
      date: `${month} ${day}`,
      created: guestStats.createdToday || 0,
    })

    return data
  }

  const tabs = [
    { id: "overview", label: "Overview", icon: Layers },
    { id: "activity", label: "Student Volume Trend", icon: TrendingUp },
    { id: "status", label: "Database Status Breakdown", icon: PieChartIcon },
    { id: "applications", label: "Outbound Click Analytics", icon: FileSpreadsheet },
  ]

  if (loading) {
    return (
      <AdminLayout title="Reports & Analytics">
        <div className="min-h-[400px] flex flex-col items-center justify-center">
          <Loader2 className="w-7 h-7 text-primary-600 animate-spin" strokeWidth={1.75} />
          <p className="mt-2 text-2xs font-semibold text-neutral-500 uppercase tracking-wider">
            Compiling Analytical Audit
          </p>
        </div>
      </AdminLayout>
    )
  }

  const latestSessionId =
    scholarships.length > 0
      ? scholarships[0].scrapingSessionId || scholarships[0].sessionId
      : null

  const recentScrapeCount = latestSessionId
    ? scholarships.filter((s) => {
        const sId = s.scrapingSessionId || s.sessionId
        return sId === latestSessionId
      }).length
    : 0

  const activeNowCount = latestSessionId
    ? scholarships.filter((s) => {
        const sId = s.scrapingSessionId || s.sessionId
        const isActive = String(s.status || "active").toLowerCase() === "active"
        return sId === latestSessionId && isActive
      }).length
    : 0

  return (
    <AdminLayout title="Reports & Operations Analytics">
      <div className="space-y-4">
        
        {/* Navigation Tabs */}
        <div className="bg-white p-1 rounded-lg border border-neutral-200 shadow-2xs flex gap-1 overflow-x-auto">
          {tabs.map((tab) => {
            const Icon = tab.icon
            const isActive = activeTab === tab.id
            return (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`flex-1 min-w-[140px] px-3 py-2 rounded-md text-xs font-semibold transition-colors flex items-center justify-center gap-2 cursor-pointer ${
                  isActive
                    ? "bg-neutral-900 text-white shadow-2xs"
                    : "text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100"
                }`}
              >
                <Icon className={`w-3.5 h-3.5 ${isActive ? "text-primary-400" : "text-neutral-500"}`} strokeWidth={1.75} />
                <span>{tab.label}</span>
              </button>
            )
          })}
        </div>

        {/* 1. OVERVIEW TAB */}
        {activeTab === "overview" && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
            <div className="bg-white p-4 rounded-lg border border-neutral-200 shadow-2xs">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-3xs font-bold uppercase tracking-wider text-neutral-500">All-Time Grants</span>
                <div className="w-7 h-7 rounded-md bg-neutral-100 border border-neutral-200 flex items-center justify-center text-primary-600">
                  <GraduationCap className="w-4 h-4" strokeWidth={1.75} />
                </div>
              </div>
              <div className="text-2xl font-bold font-mono text-neutral-900 leading-tight">
                {allTimeScholarshipsCount !== null ? allTimeScholarshipsCount : 0}
              </div>
              <p className="mt-1 text-3xs text-neutral-500">Cumulative historical database records</p>
            </div>

            <div className="bg-white p-4 rounded-lg border border-neutral-200 shadow-2xs">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-3xs font-bold uppercase tracking-wider text-neutral-500">Latest Scrape</span>
                <div className="w-7 h-7 rounded-md bg-neutral-100 border border-neutral-200 flex items-center justify-center text-primary-600">
                  <Activity className="w-4 h-4" strokeWidth={1.75} />
                </div>
              </div>
              <div className="text-2xl font-bold font-mono text-neutral-900 leading-tight">
                {recentScrapeCount}
              </div>
              <p className="mt-1 text-3xs text-neutral-500">Records extracted in most recent run</p>
            </div>

            <div className="bg-white p-4 rounded-lg border border-neutral-200 shadow-2xs">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-3xs font-bold uppercase tracking-wider text-success-700">Active Now</span>
                <div className="w-7 h-7 rounded-md bg-success-50 border border-success-200 flex items-center justify-center text-success-700">
                  <CheckCircle2 className="w-4 h-4" strokeWidth={1.75} />
                </div>
              </div>
              <div className="text-2xl font-bold font-mono text-neutral-900 leading-tight">
                {activeNowCount}
              </div>
              <p className="mt-1 text-3xs text-neutral-500">Non-expired and matching eligible levels</p>
            </div>

            <div className="bg-white p-4 rounded-lg border border-neutral-200 shadow-2xs">
              <div className="flex items-center justify-between gap-2 mb-2">
                <span className="text-3xs font-bold uppercase tracking-wider text-neutral-500">Student Sessions</span>
                <div className="w-7 h-7 rounded-md bg-neutral-100 border border-neutral-200 flex items-center justify-center text-neutral-700">
                  <Users className="w-4 h-4" strokeWidth={1.75} />
                </div>
              </div>
              <div className="text-2xl font-bold font-mono text-neutral-900 leading-tight">
                {guestStats ? guestStats.totalCreated : 0}
              </div>
              <p className="mt-1 text-3xs text-neutral-500">Total verified academic lookups</p>
            </div>
          </div>
        )}

        {/* 2. ACTIVITY TAB */}
        {activeTab === "activity" && (
          <div className="bg-white rounded-lg border border-neutral-200 shadow-2xs p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
              <div className="flex items-center gap-2">
                <TrendingUp className="w-4 h-4 text-primary-600" strokeWidth={1.75} />
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-900">
                  Student Verification Volume (Last 30 Days)
                </h3>
              </div>
              <span className="text-3xs font-mono text-neutral-500">Daily Upload Audits</span>
            </div>

            <div className="h-[380px] w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={prepareChartData()}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#F1F5F9" vertical={false} />
                  <XAxis dataKey="date" stroke="#94A3B8" fontSize={11} tickLine={false} />
                  <YAxis stroke="#94A3B8" fontSize={11} tickLine={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#FFFFFF",
                      borderColor: "#E2E8F0",
                      borderRadius: "6px",
                      fontSize: "12px",
                      boxShadow: "0 2px 4px rgba(0,0,0,0.05)",
                    }}
                  />
                  <Legend verticalAlign="top" height={36} wrapperStyle={{ fontSize: "11px" }} />
                  <Line
                    type="monotone"
                    dataKey="created"
                    name="Student Sessions Analyzed"
                    stroke="#2F6FED"
                    strokeWidth={2}
                    dot={{ fill: "#2F6FED", r: 3 }}
                    activeDot={{ r: 5 }}
                  />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* 3. STATUS TAB */}
        {activeTab === "status" && (
          <div className="bg-white rounded-lg border border-neutral-200 shadow-2xs p-4 sm:p-6 space-y-4">
            <div className="flex items-center justify-between pb-3 border-b border-neutral-200">
              <div className="flex items-center gap-2">
                <PieChartIcon className="w-4 h-4 text-primary-600" strokeWidth={1.75} />
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-900">
                  Database Status Breakdown
                </h3>
              </div>
              <span className="text-3xs font-mono text-neutral-500">Live Status Rules</span>
            </div>

            <div className="h-[380px] w-full pt-2">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={scholarshipStatus}
                    cx="50%"
                    cy="50%"
                    innerRadius={70}
                    outerRadius={120}
                    paddingAngle={3}
                    dataKey="value"
                    label={({ name, value, percent }) =>
                      `${name}: ${value} (${(percent * 100).toFixed(0)}%)`
                    }
                    labelLine={{ stroke: "#CBD5E1", strokeWidth: 1 }}
                  >
                    {scholarshipStatus.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={getStatusColor(entry.status)} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: "#FFFFFF",
                      borderColor: "#E2E8F0",
                      borderRadius: "6px",
                      fontSize: "12px",
                    }}
                  />
                  <Legend
                    verticalAlign="bottom"
                    height={36}
                    wrapperStyle={{ fontSize: "11px" }}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </div>
        )}

        {/* 4. APPLICATIONS TAB */}
        {activeTab === "applications" && (
          <div className="bg-white rounded-lg border border-neutral-200 shadow-2xs overflow-hidden space-y-3 p-4">
            <div className="flex items-center justify-between pb-2 border-b border-neutral-200">
              <div className="flex items-center gap-2">
                <FileSpreadsheet className="w-4 h-4 text-primary-600" strokeWidth={1.75} />
                <h3 className="text-xs font-bold uppercase tracking-wider text-neutral-900">
                  Outbound Sponsor Application Analytics
                </h3>
              </div>
              <span className="text-3xs font-mono text-neutral-500">
                {scholarshipApplications.length} Total Monitored Grants
              </span>
            </div>

            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs border-collapse">
                <thead>
                  <tr className="bg-neutral-50 border-b border-neutral-200 text-3xs font-bold uppercase tracking-wider text-neutral-500">
                    <th className="py-2 px-3">Scholarship Opportunity</th>
                    <th className="py-2 px-3 text-center">Direct Matches</th>
                    <th className="py-2 px-3 text-center">Non-Matched</th>
                    <th className="py-2 px-3 text-center">Total Clicks</th>
                    <th className="py-2 px-3 text-center">First Activity</th>
                    <th className="py-2 px-3 text-center">Recent Activity</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-200">
                  {scholarshipApplications
                    .slice((currentPage - 1) * itemsPerPage, currentPage * itemsPerPage)
                    .map((item) => (
                      <tr key={item._id} className="hover:bg-neutral-50/70 transition-colors">
                        <td className="py-2 px-3 font-semibold text-neutral-900 max-w-xs truncate">
                          {item.scholarshipTitle}
                        </td>
                        <td className="py-2 px-3 text-center whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded text-3xs font-bold bg-success-50 text-success-700 border border-success-200">
                            {item.matchedApplications || 0}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-center whitespace-nowrap">
                          <span className="px-2 py-0.5 rounded text-3xs font-bold bg-warning-50 text-warning-700 border border-warning-200">
                            {item.nonMatchedApplications || 0}
                          </span>
                        </td>
                        <td className="py-2 px-3 text-center font-bold font-mono text-primary-700">
                          {item.totalApplications}
                        </td>
                        <td className="py-2 px-3 text-center text-3xs text-neutral-500 font-mono">
                          {item.earliestApplication
                            ? new Date(item.earliestApplication).toLocaleDateString()
                            : "N/A"}
                        </td>
                        <td className="py-2 px-3 text-center text-3xs text-neutral-500 font-mono">
                          {item.latestApplication
                            ? new Date(item.latestApplication).toLocaleDateString()
                            : "N/A"}
                        </td>
                      </tr>
                    ))}

                  {scholarshipApplications.length === 0 && (
                    <tr>
                      <td colSpan="6" className="py-8 text-center text-neutral-400 text-xs">
                        No click or application records tracked yet.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            {/* Pagination */}
            {scholarshipApplications.length > itemsPerPage && (
              <div className="flex items-center justify-between pt-3 border-t border-neutral-200 text-xs">
                <span className="text-3xs text-neutral-500">
                  Showing {(currentPage - 1) * itemsPerPage + 1} to{" "}
                  {Math.min(currentPage * itemsPerPage, scholarshipApplications.length)} of{" "}
                  {scholarshipApplications.length}
                </span>

                <div className="flex items-center gap-1">
                  <button
                    onClick={() => setCurrentPage((prev) => Math.max(1, prev - 1))}
                    disabled={currentPage === 1}
                    className="px-2.5 py-1 rounded border border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 disabled:cursor-not-allowed text-2xs font-medium cursor-pointer"
                  >
                    Previous
                  </button>

                  <span className="px-2 text-2xs font-mono text-neutral-600">
                    Page {currentPage} of {Math.ceil(scholarshipApplications.length / itemsPerPage)}
                  </span>

                  <button
                    onClick={() =>
                      setCurrentPage((prev) =>
                        Math.min(Math.ceil(scholarshipApplications.length / itemsPerPage), prev + 1)
                      )
                    }
                    disabled={currentPage === Math.ceil(scholarshipApplications.length / itemsPerPage)}
                    className="px-2.5 py-1 rounded border border-neutral-300 bg-white text-neutral-700 hover:bg-neutral-100 disabled:opacity-40 disabled:cursor-not-allowed text-2xs font-medium cursor-pointer"
                  >
                    Next
                  </button>
                </div>
              </div>
            )}
          </div>
        )}

      </div>
    </AdminLayout>
  )
}

export default ReportsPage
