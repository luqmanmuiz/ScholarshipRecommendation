
import { useState, useEffect } from "react"
import { Link, Navigate } from "react-router-dom"
import Header from "../components/Header"
import { useAuth } from "../contexts/AuthContext"
import {
  User,
  CheckCircle2,
  AlertCircle,
  Loader2,
  FileText,
  Sparkles,
  ArrowRight,
  GraduationCap,
  Award,
  Building,
} from "lucide-react"

/**
 * Student-facing Profile Page
 * Density: .density-comfortable
 * Token-driven form layout with disciplined weights and clear feedback.
 */
const ProfilePage = () => {
  const { user, updateProfile, loading: authLoading } = useAuth()
  const [formData, setFormData] = useState({
    gpa: "",
    major: "",
    university: "",
  })
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState("")

  useEffect(() => {
    if (user?.profile) {
      setFormData({
        gpa: user.profile.gpa || "",
        major: user.profile.major || "",
        university: user.profile.university || "",
      })
    }
  }, [user])

  if (authLoading) {
    return (
      <div className="min-h-screen bg-neutral-50 flex flex-col items-center justify-center p-4">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-8 h-8 text-primary-600 animate-spin" strokeWidth={1.5} />
          <p className="text-xs font-medium text-neutral-500 tracking-wide uppercase">
            Loading Profile
          </p>
        </div>
      </div>
    )
  }

  if (!user) {
    return <Navigate to="/" replace />
  }

  const handleInputChange = (e) => {
    const { name, value } = e.target
    setFormData((prev) => ({
      ...prev,
      [name]: value,
    }))
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setMessage("")

    const result = await updateProfile(formData)
    if (result.success) {
      setMessage("Profile updated successfully.")
    } else {
      setMessage(result.message || "Failed to update profile.")
    }
    setLoading(false)
  }

  const majors = [
    "Computer Science",
    "Engineering",
    "Mathematics",
    "Physics",
    "Chemistry",
    "Biology",
    "Business Administration",
    "Economics",
    "Psychology",
    "English Literature",
    "History",
    "Political Science",
    "Art",
    "Music",
    "Education",
    "Medicine",
    "Law",
    "Other",
  ]

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col font-sans density-comfortable text-neutral-900">
      <Header navItems={[{ to: "/", label: "Home" }]} />

      <main className="flex-1 py-10 sm:py-14">
        <div className="max-w-5xl xl:max-w-6xl 2xl:max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 xl:px-12">
          
          {/* Header Section */}
          <div className="mb-8">
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary-50 border border-primary-200 text-primary-700 text-xs font-semibold mb-3">
              <User className="w-3.5 h-3.5" strokeWidth={1.5} />
              <span>Academic Profile</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-extrabold text-neutral-900 tracking-tight">
              Manage Your Academic Record
            </h1>
            <p className="mt-1.5 text-sm sm:text-base text-neutral-600 leading-relaxed">
              Keep your CGPA and field of study updated so we can match you to new grant openings.
            </p>
          </div>

          {/* Main Card Container */}
          <div className="bg-white rounded-xl border border-neutral-200 shadow-sm overflow-hidden">
            
            {/* Status Alert */}
            {message && (
              <div
                className={`p-4 border-b flex items-start gap-3 text-sm font-medium ${
                  message.includes("success") || message.includes("successfully")
                    ? "bg-success-50 border-success-200 text-success-800"
                    : "bg-danger-50 border-danger-200 text-danger-800"
                }`}
              >
                {message.includes("success") || message.includes("successfully") ? (
                  <CheckCircle2 className="w-5 h-5 text-success-600 shrink-0 mt-0.5" strokeWidth={1.5} />
                ) : (
                  <AlertCircle className="w-5 h-5 text-danger-600 shrink-0 mt-0.5" strokeWidth={1.5} />
                )}
                <span className="flex-1">{message}</span>
              </div>
            )}

            <form onSubmit={handleSubmit} className="p-6 sm:p-8 space-y-5">
              
              {/* GPA */}
              <div className="space-y-1.5">
                <label htmlFor="gpa" className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-700">
                  <Award className="w-4 h-4 text-primary-600" strokeWidth={1.5} />
                  <span>Cumulative GPA (0.00 – 4.00 Scale)</span>
                </label>
                <input
                  id="gpa"
                  type="number"
                  name="gpa"
                  value={formData.gpa}
                  onChange={handleInputChange}
                  min="0"
                  max="4"
                  step="0.01"
                  placeholder="3.80"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 bg-neutral-50 text-neutral-900 text-base font-mono font-bold focus:bg-white focus:outline-none focus:border-primary-500 focus:ring-1 focus:ring-primary-500 transition-colors"
                />
              </div>

              {/* Major */}
              <div className="space-y-1.5">
                <label htmlFor="major" className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-700">
                  <GraduationCap className="w-4 h-4 text-primary-600" strokeWidth={1.5} />
                  <span>Major / Program of Study</span>
                </label>
                <select
                  id="major"
                  name="major"
                  value={formData.major}
                  onChange={handleInputChange}
                  className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 bg-neutral-50 text-neutral-900 text-sm focus:bg-white focus:outline-none focus:border-primary-500 focus:ring-1 focus:ring-primary-500 transition-colors"
                >
                  <option value="">Select your major</option>
                  {majors.map((major) => (
                    <option key={major} value={major}>
                      {major}
                    </option>
                  ))}
                </select>
              </div>

              {/* University */}
              <div className="space-y-1.5">
                <label htmlFor="university" className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-neutral-700">
                  <Building className="w-4 h-4 text-primary-600" strokeWidth={1.5} />
                  <span>University / Institution</span>
                </label>
                <input
                  id="university"
                  type="text"
                  name="university"
                  value={formData.university}
                  onChange={handleInputChange}
                  placeholder="e.g. Universiti Malaya"
                  className="w-full px-3.5 py-2.5 rounded-lg border border-neutral-300 bg-neutral-50 text-neutral-900 text-sm focus:bg-white focus:outline-none focus:border-primary-500 focus:ring-1 focus:ring-primary-500 transition-colors"
                />
              </div>

              {/* Save Button */}
              <div className="pt-3">
                <button
                  type="submit"
                  disabled={loading}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-primary-600 text-white font-semibold text-sm shadow-xs hover:bg-primary-700 active:bg-primary-800 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                >
                  {loading ? (
                    <>
                      <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
                      <span>Saving Profile Changes...</span>
                    </>
                  ) : (
                    <span>Save Academic Details</span>
                  )}
                </button>
              </div>
            </form>

            {/* Next Steps Container */}
            <div className="p-6 bg-neutral-50 border-t border-neutral-200 space-y-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-primary-600" strokeWidth={1.5} />
                <h3 className="text-sm font-bold text-neutral-900">Next Actions</h3>
              </div>
              <p className="text-xs text-neutral-600">
                You can re-upload your updated results slip or check your current live scholarship matches.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                <Link
                  to="/upload"
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-white border border-neutral-300 text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900 text-xs font-semibold transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-primary-500"
                >
                  <FileText className="w-3.5 h-3.5 text-neutral-500" strokeWidth={1.5} />
                  <span>Upload Document</span>
                </Link>

                <Link
                  to={`/results/${user.id || user._id}`}
                  className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-lg bg-primary-600 text-white hover:bg-primary-700 active:bg-primary-800 text-xs font-semibold shadow-xs transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                >
                  <span>View Matches</span>
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.5} />
                </Link>
              </div>
            </div>

          </div>

        </div>
      </main>
    </div>
  )
}

export default ProfilePage
