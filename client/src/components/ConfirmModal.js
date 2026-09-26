import React from "react"
import { AlertTriangle, AlertCircle, X } from "lucide-react"

/**
 * Shared ConfirmModal Component
 * Token-driven, context-neutral modal for confirmations and destructive actions.
 */
const ConfirmModal = ({
  open,
  title = "Are you sure?",
  message = "This action cannot be undone.",
  confirmText = "Confirm",
  cancelText = "Cancel",
  onConfirm,
  onCancel,
  danger = false,
  children,
}) => {
  if (!open) return null

  return (
    <div 
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-neutral-950/40 backdrop-blur-xs animate-in fade-in duration-150"
      role="dialog"
      aria-modal="true"
      aria-labelledby="modal-title"
    >
      <div 
        className="w-full max-w-md bg-neutral-50 rounded-xl border border-neutral-200 shadow-xl overflow-hidden p-5 sm:p-6 transition-all"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start gap-3.5">
          <div 
            className={`w-10 h-10 rounded-lg shrink-0 flex items-center justify-center border ${
              danger 
                ? "bg-danger-50 border-danger-200 text-danger-600" 
                : "bg-primary-50 border-primary-200 text-primary-600"
            }`}
          >
            {danger ? (
              <AlertTriangle className="w-5 h-5" strokeWidth={1.75} />
            ) : (
              <AlertCircle className="w-5 h-5" strokeWidth={1.75} />
            )}
          </div>

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <h2 id="modal-title" className="text-base font-bold text-neutral-900 tracking-tight">
                {title}
              </h2>
              <button
                onClick={onCancel}
                className="w-6 h-6 rounded-md text-neutral-400 hover:text-neutral-700 hover:bg-neutral-200/60 flex items-center justify-center transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-primary-500"
                aria-label="Close dialog"
              >
                <X className="w-4 h-4" strokeWidth={1.75} />
              </button>
            </div>
            
            <div className="mt-1.5 text-sm text-neutral-600 leading-relaxed">
              {message}
            </div>

            {children && <div className="mt-3">{children}</div>}

            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={onCancel}
                className="px-3.5 py-2 rounded-md text-xs sm:text-sm font-medium text-neutral-700 bg-neutral-100 border border-neutral-300 hover:bg-neutral-200 hover:text-neutral-900 transition-colors cursor-pointer focus:outline-none focus-visible:ring-1 focus-visible:ring-primary-500"
              >
                {cancelText}
              </button>
              <button
                type="button"
                onClick={onConfirm}
                autoFocus
                className={`px-4 py-2 rounded-md text-xs sm:text-sm font-semibold transition-colors cursor-pointer shadow-xs focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
                  danger
                    ? "bg-danger-600 text-white hover:bg-danger-700 active:bg-danger-800 focus-visible:ring-danger-500"
                    : "bg-primary-600 text-white hover:bg-primary-700 active:bg-primary-800 focus-visible:ring-primary-500"
                }`}
              >
                {confirmText}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  )
}

export default ConfirmModal
