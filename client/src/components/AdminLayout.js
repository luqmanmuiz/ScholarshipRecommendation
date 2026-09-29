
import React, { useState, useEffect, useRef } from "react"
import { Link, useLocation } from "react-router-dom"
import { useAuth } from "../contexts/AuthContext"
import { 
  Menu, 
  LayoutDashboard, 
  GraduationCap, 
  FileSpreadsheet, 
  Building2,
  LogOut 
} from "lucide-react"

/**
 * AdminLayout Component
 * Compact density layout with structured sidebar, resizable desktop boundary,
 * mobile drawer support, and token-driven visual hierarchy.
 */
const AdminLayout = ({ children, title, headerActions }) => {
  const { user, logout } = useAuth()
  const location = useLocation()
  
  // State
  const [sidebarOpen, setSidebarOpen] = useState(true)
  const [sidebarWidth, setSidebarWidth] = useState(240)
  const [isResizing, setIsResizing] = useState(false)
  const [isMobile, setIsMobile] = useState(false)
  const sidebarRef = useRef(null)

  // Mobile Detection
  useEffect(() => {
    const handleResize = () => {
      const mobile = window.innerWidth < 768
      setIsMobile(mobile)
      if (mobile) setSidebarOpen(false)
      else setSidebarOpen(true)
    }

    handleResize()
    window.addEventListener("resize", handleResize)
    return () => window.removeEventListener("resize", handleResize)
  }, [])

  // Resizing Logic (Desktop Only)
  const handleMouseDown = (e) => {
    if (isMobile) return
    setIsResizing(true)
    e.preventDefault()
  }

  useEffect(() => {
    const handleMouseMove = (e) => {
      if (!isResizing) return
      const newWidth = e.clientX
      if (newWidth >= 200 && newWidth <= 360) {
        setSidebarWidth(newWidth)
      }
    }

    const handleMouseUp = () => {
      setIsResizing(false)
    }

    if (isResizing) {
      document.addEventListener("mousemove", handleMouseMove)
      document.addEventListener("mouseup", handleMouseUp)
      document.body.style.cursor = "col-resize"
    } else {
      document.body.style.cursor = "default"
    }

    return () => {
      document.removeEventListener("mousemove", handleMouseMove)
      document.removeEventListener("mouseup", handleMouseUp)
      document.body.style.cursor = "default"
    }
  }, [isResizing])

  // Navigation Items
  const navItems = [
    { 
      path: "/admin/dashboard", 
      label: "Dashboard", 
      icon: LayoutDashboard 
    },
    { 
      path: "/admin/scholarships", 
      label: "Scholarships", 
      icon: GraduationCap 
    },
    { 
      path: "/admin/institutions", 
      label: "Institutions & Fallbacks", 
      icon: Building2 
    },
    { 
      path: "/admin/reports", 
      label: "Reports & Logs", 
      icon: FileSpreadsheet 
    },
  ]

  const handleMobileNavClick = () => {
    if (isMobile) setSidebarOpen(false)
  }

  return (
    <div className="min-h-screen bg-neutral-100 flex relative text-neutral-900 font-sans density-compact">
      {/* Mobile Backdrop Overlay */}
      {isMobile && sidebarOpen && (
        <div 
          onClick={() => setSidebarOpen(false)}
          className="fixed inset-0 bg-neutral-950/40 backdrop-blur-xs z-40 transition-opacity"
        />
      )}

      {/* Sidebar */}
      <aside
        ref={sidebarRef}
        style={{
          width: sidebarOpen ? (isMobile ? "260px" : `${sidebarWidth}px`) : "0px",
        }}
        className={`bg-neutral-50 border-r border-neutral-200 flex flex-col shrink-0 z-50 overflow-hidden transition-[width] duration-200 ${
          isResizing ? "!transition-none" : ""
        } ${
          isMobile ? "fixed inset-y-0 left-0 shadow-lg" : "relative min-h-screen"
        }`}
      >
        {/* Brand Header */}
        <div className="h-14 px-4 flex items-center gap-2.5 border-b border-neutral-200 min-w-[240px] shrink-0 bg-neutral-50">
          <div className="w-7 h-7 rounded-md bg-primary-50 border border-primary-200 flex items-center justify-center text-primary-600">
            <GraduationCap className="w-4 h-4" strokeWidth={1.75} />
          </div>
          <div>
            <span className="text-sm font-bold tracking-tight text-neutral-900">Dream<span className="text-primary-600">Fund</span></span>
            <span className="ml-1.5 text-2xs font-semibold px-1.5 py-0.5 rounded-sm bg-neutral-200 text-neutral-700 tracking-wide uppercase">Admin</span>
          </div>
        </div>

        {/* Navigation */}
        <nav className="p-3 flex-1 min-w-[240px]">
          <p className="px-2 mb-1.5 text-2xs font-bold text-neutral-500 uppercase tracking-wider">Management</p>
          <ul className="space-y-1">
            {navItems.map((item) => {
              const isActive = location.pathname === item.path
              const Icon = item.icon
              return (
                <li key={item.path}>
                  <Link
                    to={item.path}
                    onClick={handleMobileNavClick}
                    className={`flex items-center gap-2.5 px-3 py-2 rounded-md text-xs font-medium transition-colors focus:outline-none focus-visible:ring-1 focus-visible:ring-primary-500 ${
                      isActive
                        ? "bg-primary-50 text-primary-700 font-semibold border border-primary-200"
                        : "text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100"
                    }`}
                  >
                    <Icon 
                      className={`w-4 h-4 shrink-0 ${isActive ? "text-primary-600" : "text-neutral-400"}`} 
                      strokeWidth={1.75} 
                    />
                    <span>{item.label}</span>
                  </Link>
                </li>
              )
            })}
          </ul>
        </nav>

        {/* User profile & Logout */}
        <div className="p-3 border-t border-neutral-200 min-w-[240px] bg-neutral-50">
          <div className="px-2 py-1.5 mb-2 rounded-md bg-neutral-100/70 border border-neutral-200/60 flex flex-col">
            <span className="text-2xs text-neutral-500">Signed in as</span>
            <span className="text-xs font-semibold text-neutral-800 truncate">{user?.email || user?.name || "Staff Admin"}</span>
          </div>
          <button
            onClick={logout}
            className="w-full flex items-center justify-center gap-2 px-3 py-1.5 rounded-md text-xs font-medium text-danger-600 bg-danger-50/60 border border-danger-200/80 hover:bg-danger-100 hover:border-danger-300 transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-danger-500"
          >
            <LogOut className="w-3.5 h-3.5" strokeWidth={1.75} />
            <span>Sign Out</span>
          </button>
        </div>

        {/* Resize Handle (Desktop Only) */}
        {sidebarOpen && !isMobile && (
          <div
            onMouseDown={handleMouseDown}
            className="absolute top-0 right-0 w-1.5 h-full cursor-col-resize z-10 group hover:bg-primary-500/20 active:bg-primary-500 transition-colors"
          >
            <div className={`w-full h-full ${isResizing ? "bg-primary-500" : "transparent"}`} />
          </div>
        )}
      </aside>

      {/* Main Content Area */}
      <main className="flex-1 flex flex-col min-w-0 overflow-hidden bg-neutral-100">
        {/* Top Header */}
        <header className="h-14 px-4 sm:px-6 bg-neutral-50 border-b border-neutral-200 flex items-center justify-between sticky top-0 z-10 shrink-0">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setSidebarOpen(!sidebarOpen)}
              className="w-8 h-8 rounded-md border border-neutral-200 bg-neutral-50 flex items-center justify-center text-neutral-600 hover:text-neutral-900 hover:bg-neutral-100 transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-primary-500"
              aria-label="Toggle sidebar"
            >
              <Menu className="w-4 h-4" strokeWidth={1.75} />
            </button>
            <div>
              <h1 className="text-sm sm:text-base font-bold text-neutral-900 leading-none">{title}</h1>
            </div>
          </div>
          
          {headerActions && (
            <div className="flex items-center gap-2">
              {headerActions}
            </div>
          )}
        </header>

        {/* Page Content Viewport */}
        <div className="flex-1 p-4 sm:p-6 overflow-y-auto">
          {children}
        </div>
      </main>
    </div>
  )
}

export default AdminLayout
