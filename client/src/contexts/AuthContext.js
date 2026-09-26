"use client"

import { createContext, useContext, useState, useEffect } from "react"
import axios from "axios"
import { signInWithPopup } from "firebase/auth"
import { auth, googleAuthProvider } from "../../../src/lib/firebase"

const AuthContext = createContext()

export const useAuth = () => {
  const context = useContext(AuthContext)
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider")
  }
  return context
}

export const AuthProvider = ({ children }) => {
  const [user, setUser] = useState(null)
  const [loading, setLoading] = useState(true)
  const [token, setToken] = useState(null)
  const [sessionExpiredMessage, setSessionExpiredMessage] = useState(null)

  // Initialize token from localStorage on client side only
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const storedToken = localStorage.getItem("token")
      setToken(storedToken)
    }
  }, [])

  // Set up axios interceptor for automatic 401 session expiry handling
  useEffect(() => {
    const interceptor = axios.interceptors.response.use(
      (response) => response,
      (error) => {
        if (error.response && error.response.status === 401) {
          const isMeRequest = error.config?.url?.includes("/api/auth/me")
          const isLoginRequest = error.config?.url?.includes("/api/auth/login") || error.config?.url?.includes("/api/auth/firebase-login")
          
          if (!isLoginRequest) {
            if (typeof window !== 'undefined') {
              localStorage.removeItem("token")
            }
            setToken(null)
            setUser(null)
            setSessionExpiredMessage("Your session has expired due to a security update. Please sign in again.")
          }
        }
        return Promise.reject(error)
      }
    )

    return () => {
      axios.interceptors.response.eject(interceptor)
    }
  }, [])

  // Set up axios defaults
  useEffect(() => {
    if (token) {
      axios.defaults.headers.common["Authorization"] = `Bearer ${token}`
    } else {
      delete axios.defaults.headers.common["Authorization"]
    }
  }, [token])

  // Check if user is logged in on app start
  useEffect(() => {
    const checkAuth = async () => {
      if (token) {
        try {
          const response = await axios.get("/api/auth/me")
          setUser(response.data.user)
        } catch (error) {
          console.error("Auth check failed:", error)
          if (typeof window !== 'undefined') {
            localStorage.removeItem("token")
          }
          setToken(null)
        }
      }
      setLoading(false)
    }

    if (token !== null) {
      checkAuth()
    } else {
      setLoading(false)
    }
  }, [token])

  const login = async (email, password) => {
    try {
      const response = await axios.post("/api/auth/login", { email, password })
      const { token: newToken, user: userData } = response.data

      if (typeof window !== 'undefined') {
        localStorage.setItem("token", newToken)
      }
      setToken(newToken)
      setUser(userData)

      return { success: true }
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || error.message || "Login failed",
      }
    }
  }

  const loginWithOTP = async (email, otpCode) => {
    try {
      const response = await axios.post("/api/otp/verify-otp", { 
        email, 
        otpCode 
      })

      const { token: newToken, user: userData, message } = response.data

      if (typeof window !== 'undefined') {
        localStorage.setItem("token", newToken)
      }
      setToken(newToken)
      setUser(userData)

      return { 
        success: true, 
        message: message || "Login successful",
        user: userData
      }
    } catch (error) {
      console.error("OTP Login error:", error)
      return {
        success: false,
        message: error.response?.data?.message || error.message || "OTP verification failed",
      }
    }
  }

  const register = async (name, email, password) => {
    try {
      const response = await axios.post("/api/auth/register", { name, email, password })
      const { token: newToken, user: userData } = response.data

      if (typeof window !== 'undefined') {
        localStorage.setItem("token", newToken)
      }
      setToken(newToken)
      setUser(userData)

      return { success: true }
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Registration failed",
      }
    }
  }

  const loginWithGoogle = async () => {
    try {
      const result = await signInWithPopup(auth, googleAuthProvider)
      const idToken = await result.user.getIdToken()
      const response = await axios.post("/api/auth/firebase-login", { idToken })
      const { token: newToken, user: userData } = response.data

      if (typeof window !== "undefined") {
        localStorage.setItem("token", newToken)
      }
      setToken(newToken)
      setUser(userData)
      return { success: true, user: userData }
    } catch (error) {
      console.error("Google sign in failed:", error)
      return {
        success: false,
        message: error.response?.data?.message || error.message || "Google sign-in failed",
      }
    }
  }

  const logout = () => {
    if (typeof window !== 'undefined') {
      localStorage.removeItem("token")
    }
    setToken(null)
    setUser(null)
    delete axios.defaults.headers.common["Authorization"]
  }

  const updateProfile = async (profileData) => {
    try {
      const response = await axios.put("/api/auth/profile", profileData)
      setUser(response.data.user)
      return { success: true }
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Profile update failed",
      }
    }
  }

  const updateProfileWithExtractedData = async (extractedData) => {
    try {
      const response = await axios.put("/api/auth/profile/extracted-data", extractedData)
      setUser(response.data.user)
      return { success: true, message: response.data.message }
    } catch (error) {
      return {
        success: false,
        message: error.response?.data?.message || "Profile update with extracted data failed",
      }
    }
  }

  const clearSessionExpiredMessage = () => setSessionExpiredMessage(null)

  const value = {
    user,
    login,
    loginWithGoogle,
    register,
    logout,
    updateProfile,
    updateProfileWithExtractedData,
    loading,
    isAuthenticated: !!user,
    isAdmin: user?.role === "admin",
    sessionExpiredMessage,
    clearSessionExpiredMessage,
  }

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}
