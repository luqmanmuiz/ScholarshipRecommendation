import { useState } from "react"
import { Navigate, Link } from "react-router-dom"
import { useAuth } from "../../contexts/AuthContext"
import {
  Lock,
  Mail,
  Eye,
  EyeOff,
  ArrowRight,
  ShieldCheck,
  ArrowLeft,
  Loader2,
  AlertCircle,
} from "lucide-react"

/**
 * AdminLogin Page
 * Density: .density-compact
 * Restrained split-screen administrative layout with strict tokens,
 * no stock imagery, and zero generic marketing copy.
 */
const AdminLogin = () => {
  const { user, login, loginWithGoogle, loading: authLoading } = useAuth()
  const [formData, setFormData] = useState({
    email: "",
    password: "",
  })
  const [showPassword, setShowPassword] = useState(false)
  const [loading, setLoading] = useState(false)
  const [message, setMessage] = useState("")

  if (user && user.role === "admin") {
    return <Navigate to="/admin/dashboard" replace />
  }

  if (user && user.role !== "admin") {
    return <Navigate to="/" replace />
  }

  const handleInputChange = (e) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    })
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setMessage("")

    await new Promise((r) => setTimeout(r, 400))
    const result = await login(formData.email, formData.password)

    if (!result.success) {
      setMessage(result.message)
    }
    setLoading(false)
  }

  const handleGoogleSignIn = async () => {
    setLoading(true)
    setMessage("")
    const res = await loginWithGoogle()
    if (!res.success) {
      setMessage(res.message)
    }
    setLoading(false)
  }

  if (authLoading) {
    return (
      <div className="min-h-screen bg-neutral-900 flex flex-col items-center justify-center p-4 density-compact">
        <div className="flex flex-col items-center gap-3">
          <Loader2 className="w-7 h-7 text-primary-400 animate-spin" strokeWidth={1.75} />
          <p className="text-2xs font-medium text-neutral-400 tracking-wider uppercase">
            Verifying Admin Session
          </p>
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col md:flex-row font-sans density-compact text-neutral-900">
      
      {/* LEFT PANEL: Administrative Identity (Structured, Dark Canvas) */}
      <div className="md:w-5/12 bg-neutral-900 text-white p-8 sm:p-12 flex flex-col justify-between border-r border-neutral-800">
        <div>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-md bg-primary-500/20 border border-primary-500/30 flex items-center justify-center text-primary-400">
              <ShieldCheck className="w-4 h-4" strokeWidth={1.75} />
            </div>
            <span className="text-sm font-bold tracking-tight text-white">
              Dream<span className="text-primary-400">Fund</span>
            </span>
            <span className="text-3xs font-bold uppercase tracking-wider px-1.5 py-0.5 rounded bg-neutral-800 text-neutral-300 border border-neutral-700">
              Admin Portal
            </span>
          </div>

          <div className="mt-16 max-w-sm space-y-4">
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white leading-tight">
              Scholarship Indexing & Eligibility Control
            </h1>
            <p className="text-xs text-neutral-400 leading-relaxed">
              Internal staff gateway for database scraping, eligibility rules verification, student session auditing, and reporting.
            </p>
          </div>
        </div>

        <div className="mt-12 pt-6 border-t border-neutral-800 flex items-center justify-between text-2xs text-neutral-500">
          <span>DreamFund Operations Console</span>
          <span className="font-mono">v2.4.0</span>
        </div>
      </div>

      {/* RIGHT PANEL: Authentication Form */}
      <div className="flex-1 flex flex-col justify-between p-6 sm:p-12 bg-neutral-50 relative">
        <div className="flex justify-start">
          <Link
            to="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 hover:text-neutral-900 px-2.5 py-1.5 rounded-md hover:bg-neutral-100 transition-colors"
          >
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Return to Student Portal</span>
          </Link>
        </div>

        <div className="w-full max-w-sm mx-auto my-8">
          <div className="mb-6">
            <h2 className="text-xl font-bold text-neutral-900 tracking-tight">Staff Authentication</h2>
            <p className="mt-1 text-xs text-neutral-500">Enter administrative credentials to proceed.</p>
          </div>

          {message && (
            <div className="mb-4 p-3 rounded-md bg-danger-50 border border-danger-200 text-danger-700 text-xs flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0 text-danger-600" strokeWidth={1.75} />
              <span>{message}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div className="space-y-1">
              <label htmlFor="email" className="block text-2xs font-bold uppercase tracking-wider text-neutral-700">
                Staff Email
              </label>
              <div className="relative flex items-center">
                <Mail className="w-4 h-4 text-neutral-400 absolute left-3" strokeWidth={1.75} />
                <input
                  id="email"
                  type="email"
                  name="email"
                  value={formData.email}
                  onChange={handleInputChange}
                  required
                  placeholder="admin@dreamfund.com"
                  className="w-full pl-9 pr-3 py-2 rounded-md border border-neutral-300 bg-white text-neutral-900 text-xs focus:outline-none focus:border-primary-500 focus:ring-1 focus:ring-primary-500 transition-colors"
                />
              </div>
            </div>

            <div className="space-y-1">
              <label htmlFor="password" className="block text-2xs font-bold uppercase tracking-wider text-neutral-700">
                Password
              </label>
              <div className="relative flex items-center">
                <Lock className="w-4 h-4 text-neutral-400 absolute left-3" strokeWidth={1.75} />
                <input
                  id="password"
                  type={showPassword ? "text" : "password"}
                  name="password"
                  value={formData.password}
                  onChange={handleInputChange}
                  required
                  placeholder="••••••••••••"
                  className="w-full pl-9 pr-9 py-2 rounded-md border border-neutral-300 bg-white text-neutral-900 text-xs focus:outline-none focus:border-primary-500 focus:ring-1 focus:ring-primary-500 transition-colors"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword(!showPassword)}
                  className="absolute right-2.5 text-neutral-400 hover:text-neutral-600 cursor-pointer p-1 rounded focus:outline-none focus-visible:ring-1 focus-visible:ring-primary-500"
                  aria-label={showPassword ? "Hide password" : "Show password"}
                >
                  {showPassword ? (
                    <EyeOff className="w-3.5 h-3.5" strokeWidth={1.75} />
                  ) : (
                    <Eye className="w-3.5 h-3.5" strokeWidth={1.75} />
                  )}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full mt-2 inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-neutral-900 text-white hover:bg-neutral-800 active:bg-neutral-950 text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
            >
              {loading ? (
                <>
                  <Loader2 className="w-3.5 h-3.5 animate-spin" strokeWidth={1.75} />
                  <span>Authenticating...</span>
                </>
              ) : (
                <>
                  <span>Sign In to Console</span>
                  <ArrowRight className="w-3.5 h-3.5" strokeWidth={1.75} />
                </>
              )}
            </button>

            <div className="relative my-4">
              <div className="absolute inset-0 flex items-center">
                <div className="w-full border-t border-neutral-200" />
              </div>
              <div className="relative flex justify-center text-3xs uppercase">
                <span className="bg-neutral-50 px-2 text-neutral-400 font-semibold tracking-wider">or</span>
              </div>
            </div>

            <button
              type="button"
              onClick={handleGoogleSignIn}
              disabled={loading}
              className="w-full inline-flex items-center justify-center gap-2 px-4 py-2 rounded-md bg-white border border-neutral-300 text-neutral-700 hover:bg-neutral-100 hover:text-neutral-900 text-xs font-medium shadow-xs transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-1 focus-visible:ring-primary-500"
            >
              <svg width="14" height="14" viewBox="0 0 24 24" className="shrink-0">
                <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z" />
                <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" />
                <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l2.85-2.22.81-.63z" />
                <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.52 6.16-4.52z" />
              </svg>
              <span>Authenticate with Google</span>
            </button>
          </form>
        </div>

        <div className="text-center text-3xs text-neutral-400">
          Authorized personnel only. Access is monitored and logged.
        </div>
      </div>

    </div>
  )
}

export default AdminLogin
