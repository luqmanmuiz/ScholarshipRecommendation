import { BrowserRouter as Router, Routes, Route, Navigate } from "react-router-dom";
import { AuthProvider, useAuth } from "./contexts/AuthContext"
import { ScholarshipProvider } from "./contexts/ScholarshipContext"

// Pages
import LandingPage from "./pages/LandingPage"
import UploadPage from "./pages/UploadPage"
import ProfilePage from "./pages/ProfilePage"
import ResultsPage from "./pages/ResultsPage"
import AdminLogin from "./pages/admin/AdminLogin"
import AdminDashboard from "./pages/admin/AdminDashboard"
import ScholarshipManagement from "./pages/admin/ScholarshipManagement"
import InstitutionManagement from "./pages/admin/InstitutionManagement"
import ReportsPage from "./pages/admin/ReportsPage"

// Components
import ProtectedRoute from "./components/ProtectedRoute"

import "./App.css"

function SessionToastBanner() {
  const { sessionExpiredMessage, clearSessionExpiredMessage } = useAuth();
  if (!sessionExpiredMessage) return null;

  return (
    <div className="fixed top-4 right-4 z-50 max-w-md bg-amber-50 border border-amber-300 text-amber-900 px-4 py-3 rounded-lg shadow-lg flex items-center justify-between gap-3 animate-fade-in">
      <div className="flex items-center gap-2">
        <svg className="w-5 h-5 text-amber-600 flex-shrink-0" fill="currentColor" viewBox="0 0 20 20">
          <path fillRule="evenodd" d="M8.257 3.099c.765-1.36 2.722-1.36 3.486 0l5.58 9.92c.75 1.334-.213 2.98-1.742 2.98H4.42c-1.53 0-2.493-1.646-1.743-2.98l5.58-9.92zM11 13a1 1 0 11-2 0 1 1 0 012 0zm-1-8a1 1 0 00-1 1v3a1 1 0 002 0V6a1 1 0 00-1-1z" clipRule="evenodd" />
        </svg>
        <p className="text-sm font-medium">{sessionExpiredMessage}</p>
      </div>
      <button
        onClick={clearSessionExpiredMessage}
        className="text-amber-700 hover:text-amber-900 text-sm font-semibold ml-2 underline cursor-pointer"
      >
        Dismiss
      </button>
    </div>
  );
}

function App() {
  return (
    <AuthProvider>
      <SessionToastBanner />
      <ScholarshipProvider>
        <Router>
          <div className="App">
            <Routes>
              {/* Public Routes */}
              <Route path="/" element={<LandingPage />} />
              <Route path="/upload" element={<UploadPage />} />
              <Route path="/profile" element={<ProfilePage />} />
              <Route path="/results/:userId" element={<ResultsPage />} />
              <Route path="/results" element={<Navigate to="/results/me" />} />

              {/* Admin Routes */}
              <Route path="/admin/login" element={<AdminLogin />} />
              <Route
                path="/admin/dashboard"
                element={
                  <ProtectedRoute adminOnly>
                    <AdminDashboard />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/scholarships"
                element={
                  <ProtectedRoute adminOnly>
                    <ScholarshipManagement />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/institutions"
                element={
                  <ProtectedRoute adminOnly>
                    <InstitutionManagement />
                  </ProtectedRoute>
                }
              />
              <Route
                path="/admin/reports"
                element={
                  <ProtectedRoute adminOnly>
                    <ReportsPage />
                  </ProtectedRoute>
                }
              />
            </Routes>
          </div>
        </Router>
      </ScholarshipProvider>
    </AuthProvider>
  )
}

export default App
