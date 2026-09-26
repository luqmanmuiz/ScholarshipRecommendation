import React, { useState, useEffect } from "react"
import { Check, Clock, X, MessageSquareQuote } from "lucide-react"
import { getSessionId } from "../utils/sessionUtils"

/**
 * Shared FeedbackBanner Component
 * Token-driven toast/banner collecting quick user application feedback.
 */
const FeedbackBanner = ({
  scholarshipId,
  scholarshipTitle,
  onClose,
  onApplied,
  isMatched = true,
}) => {
  const [isVisible, setIsVisible] = useState(false)
  const [isSubmitting, setIsSubmitting] = useState(false)

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsVisible(true)
    }, 3000)

    const autoDismissTimer = setTimeout(() => {
      handleDismiss()
    }, 33000)

    return () => {
      clearTimeout(timer)
      clearTimeout(autoDismissTimer)
    }
  }, [])

  const submitFeedback = async (responseType) => {
    if (isSubmitting) return

    setIsSubmitting(true)
    const sessionId = getSessionId()

    try {
      const userStr = localStorage.getItem("user")
      const user = userStr ? JSON.parse(userStr) : null
      const userId = user?._id || user?.id || null

      const response = await fetch("/api/clicks/feedback", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          scholarshipId,
          sessionId,
          responseType,
          userId,
        }),
      })

      const data = await response.json()

      if (data.success) {
        markScholarshipAsResponded(scholarshipId, responseType)

        if (responseType === "completed" && onApplied) {
          onApplied(scholarshipId)
        }

        onClose(responseType)
      } else {
        onClose(responseType)
      }
    } catch (error) {
      onClose(responseType)
    } finally {
      setIsSubmitting(false)
    }
  }

  const handleCompleted = () => {
    submitFeedback("completed")
  }

  const handleNotYet = () => {
    submitFeedback("not_yet")
  }

  const handleDismiss = () => {
    submitFeedback("dismissed")
  }

  const markScholarshipAsResponded = (scholarshipId, responseType) => {
    if (responseType === "completed") {
      const userStr = localStorage.getItem("user")
      const user = userStr ? JSON.parse(userStr) : null
      const currentUserId = user?._id || user?.id || null

      const matchType = isMatched ? "matched" : "nonmatched"
      const key = `feedbackResponded_${matchType}_${currentUserId || "guest"}`
      const responded = JSON.parse(localStorage.getItem(key) || "[]")
      if (!responded.includes(scholarshipId)) {
        responded.push(scholarshipId)
        localStorage.setItem(key, JSON.stringify(responded))
      }
    }
  }

  if (!isVisible) return null

  return (
    <div className="fixed bottom-4 right-4 sm:bottom-6 sm:right-6 z-50 w-[calc(100%-2rem)] sm:w-96 bg-neutral-50 rounded-xl border border-neutral-200 shadow-xl p-4 sm:p-5 transition-all duration-300">
      {/* Dismiss Button */}
      <button
        onClick={handleDismiss}
        disabled={isSubmitting}
        className="absolute top-3.5 right-3.5 w-6 h-6 rounded-md text-neutral-400 hover:text-neutral-700 hover:bg-neutral-100 flex items-center justify-center transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-1 focus-visible:ring-primary-500"
        aria-label="Dismiss feedback prompt"
      >
        <X className="w-4 h-4" strokeWidth={1.75} />
      </button>

      {/* Header */}
      <div className="flex items-start gap-3 pr-6">
        <div className="w-8 h-8 rounded-lg bg-primary-50 border border-primary-200 text-primary-600 flex items-center justify-center shrink-0">
          <MessageSquareQuote className="w-4 h-4" strokeWidth={1.75} />
        </div>
        <div>
          <h3 className="text-sm font-bold text-neutral-900 leading-tight">
            Application Status
          </h3>
          <p className="mt-1 text-xs text-neutral-600 leading-normal">
            Did you submit your application for <span className="font-semibold text-neutral-800">{scholarshipTitle || "this scholarship"}</span>?
          </p>
        </div>
      </div>

      {/* Response Actions */}
      <div className="mt-4 grid grid-cols-2 gap-2">
        <button
          onClick={handleCompleted}
          disabled={isSubmitting}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-success-600 text-white hover:bg-success-700 active:bg-success-700 text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-success-500"
        >
          <Check className="w-3.5 h-3.5" strokeWidth={2} />
          <span>Yes, applied</span>
        </button>

        <button
          onClick={handleNotYet}
          disabled={isSubmitting}
          className="inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-md bg-neutral-100 text-neutral-700 hover:bg-neutral-200 hover:text-neutral-900 border border-neutral-300 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-1 focus-visible:ring-primary-500"
        >
          <Clock className="w-3.5 h-3.5" strokeWidth={1.75} />
          <span>Not yet</span>
        </button>
      </div>

      {isSubmitting && (
        <div className="mt-2 text-center text-2xs font-medium text-neutral-500 animate-pulse">
          Saving response...
        </div>
      )}
    </div>
  )
}

export default FeedbackBanner
