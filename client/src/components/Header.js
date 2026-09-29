import React from "react"
import { Link } from "react-router-dom"
import { useAuth } from "../contexts/AuthContext"
import { GraduationCap } from "lucide-react"

/**
 * Shared Header Component
 * Token-driven, context-neutral navigation bar.
 */
const Header = ({ navItems }) => {
  const { user, logout } = useAuth()

  const defaultItems = user
    ? [
        { type: "action", action: () => logout(), label: "Log out", className: "logout" },
      ]
    : [
        { type: "action", action: () => (window.location.href = "/admin/login"), label: "Staff Sign In" },
        { to: "/upload", label: "Find Scholarships", isPrimary: true },
      ]

  const items = Array.isArray(navItems) ? navItems : defaultItems

  return (
    <header className="sticky top-0 z-50 bg-neutral-50/90 backdrop-blur-md border-b border-neutral-200">
      <div className="max-w-7xl xl:max-w-[1600px] 2xl:max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-12 h-16 flex items-center justify-between">
        <Link 
          to="/" 
          className="flex items-center gap-2.5 text-neutral-900 group transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 rounded-md"
        >
          <div className="w-9 h-9 rounded-lg bg-primary-50 border border-primary-200 flex items-center justify-center text-primary-600 transition-colors group-hover:bg-primary-100 group-hover:border-primary-300">
            <GraduationCap className="w-5 h-5" strokeWidth={1.75} />
          </div>
          <span className="text-lg font-bold tracking-tight text-neutral-900">
            Dream<span className="text-primary-600">Fund</span>
          </span>
        </Link>

        <nav className="flex items-center gap-2 sm:gap-3">
          {items.map((item, idx) => {
            if (item.type === "action") {
              const isLogout = item.className === "logout" || item.className === "btn-logout"
              return (
                <button
                  key={`nav-${idx}`}
                  onClick={item.action}
                  className={`text-sm font-medium px-3.5 py-2 rounded-md transition-all cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 ${
                    isLogout
                      ? "text-neutral-600 hover:text-neutral-900 bg-neutral-100 hover:bg-neutral-200 border border-neutral-300"
                      : "text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100"
                  }`}
                >
                  {item.label}
                </button>
              )
            }

            if (item.isPrimary) {
              return (
                <Link
                  key={`nav-${idx}`}
                  to={item.to}
                  className="inline-flex items-center justify-center text-sm font-semibold px-4 py-2 rounded-md bg-primary-600 text-white hover:bg-primary-700 active:bg-primary-800 transition-all shadow-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
                >
                  {item.label}
                </Link>
              )
            }

            return (
              <Link
                key={`nav-${idx}`}
                to={item.to}
                className="text-sm font-medium px-3.5 py-2 rounded-md text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
              >
                {item.label}
              </Link>
            )
          })}
        </nav>
      </div>
    </header>
  )
}

export default Header
