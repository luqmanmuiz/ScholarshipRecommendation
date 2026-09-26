
import { useState, useRef } from "react"
import { useNavigate } from "react-router-dom"
import Header from "../components/Header"
import axios from "axios"
import { useAuth } from "../contexts/AuthContext"
import {
  FileText,
  Upload,
  CheckCircle2,
  XCircle,
  AlertCircle,
  Clock,
  Trash2,
  Sparkles,
  ArrowRight,
  ShieldAlert,
  GraduationCap,
  Award,
  BookOpen,
  Loader2,
  RotateCcw,
} from "lucide-react"

/**
 * Student-facing Upload & Document Analysis Page
 * Density: .density-comfortable
 * Replaces ad-hoc styled-jsx, inline colors, and template styles with token architecture.
 */
const UploadPage = () => {
  const [files, setFiles] = useState([])
  const { user } = useAuth()
  const [uploading, setUploading] = useState(false)
  const [extracting, setExtracting] = useState(false)
  const [message, setMessage] = useState("")
  const [dragOver, setDragOver] = useState(false)
  const [extractedData, setExtractedData] = useState([])
  const [shareId, setShareId] = useState(null)
  const [manualReview, setManualReview] = useState(false)
  const [manualCgpa, setManualCgpa] = useState("")
  const [manualProgram, setManualProgram] = useState("")
  const [manualName, setManualName] = useState("")
  const [savingManual, setSavingManual] = useState(false)
  const fileInputRef = useRef(null)
  const navigate = useNavigate()

  const submitVerifiedProfile = async (name, cgpa, program) => {
    setSavingManual(true)
    try {
      const guestResponse = await axios.post("/api/guests/create", {
        name: name || "Student",
        cgpa: Number.parseFloat(cgpa) || 0,
        program: program || "General Studies",
      })
      if (guestResponse.data.success && guestResponse.data.shareId) {
        setShareId(guestResponse.data.shareId)
        setManualReview(false)
        setMessage("Academic profile verified. Your scholarship matches are ready.")
      } else {
        setMessage("Failed to generate match session. Please try again.")
      }
    } catch (e) {
      setMessage("Failed to save profile. Please check your inputs.")
    } finally {
      setSavingManual(false)
    }
  }

  const handleFileSelect = (selectedFiles) => {
    if (!selectedFiles) return

    const fileArray = Array.from(selectedFiles)

    if (fileArray.length > 1) {
      setMessage("Please select only one transcript file at a time.")
      return
    }

    const allowedTypes = ["application/pdf"]
    const maxSize = 10 * 1024 * 1024 // 10MB

    const validFiles = fileArray.filter((file) => {
      if (!allowedTypes.includes(file.type)) {
        setMessage(`Invalid file type: ${file.name}. Only PDF files are allowed.`)
        return false
      }

      if (file.size > maxSize) {
        setMessage(`File too large: ${file.name}. Maximum size is 10MB.`)
        return false
      }

      return true
    })

    if (validFiles.length > 0) {
      setFiles(validFiles)
      setMessage("")
    }
  }

  const handleDrop = (e) => {
    e.preventDefault()
    setDragOver(false)
    const droppedFiles = e.dataTransfer.files
    handleFileSelect(droppedFiles)
  }

  const handleDragOver = (e) => {
    e.preventDefault()
    setDragOver(true)
  }

  const handleDragLeave = (e) => {
    e.preventDefault()
    setDragOver(false)
  }

  const removeFile = (index) => {
    setFiles((prev) => prev.filter((_, i) => i !== index))
    setExtractedData((prev) => prev.filter((_, i) => i !== index))
  }

  const uploadFiles = async () => {
    if (files.length === 0) {
      setMessage("Please select at least one file to upload.")
      return
    }

    setUploading(true)
    setMessage("")
    setExtractedData([])
    setShareId(null)

    try {
      setMessage("Parsing transcript...")
      setExtracting(true)

      const extractionPromises = files.map(async (file) => {
        try {
          const formData = new FormData()
          formData.append("document", file)

          const extractResponse = await axios.post("/api/extract", formData)

          const extractResult = extractResponse.data
          const hasCgpa = typeof extractResult.cgpa === "number" && !Number.isNaN(extractResult.cgpa)
          const hasProgram = Boolean(
            extractResult.program &&
              extractResult.program !== "Not detected" &&
              extractResult.program !== "Not found"
          )
          const hasName = Boolean(
            extractResult.name &&
              extractResult.name !== "Not detected" &&
              extractResult.name !== "Not found"
          )

          return {
            fileName: file.name,
            name: hasName ? extractResult.name : "Not detected",
            cgpa: hasCgpa ? extractResult.cgpa.toFixed(2) : "Not detected",
            program: hasProgram ? extractResult.program : "Not detected",
            confidence: extractResult.confidence || {
              name: hasName ? 0.95 : 0,
              cgpa: hasCgpa ? 0.98 : 0,
              program: hasProgram ? 0.92 : 0,
              overall: hasCgpa && hasProgram ? 0.95 : 0.2,
            },
            extractionMethods:
              extractResult.extractionMethods ||
              extractResult.extraction_methods ||
              {},
            qualityTier:
              extractResult.qualityTier ||
              (hasCgpa && hasProgram ? "High" : "Manual Review"),
            warning: extractResult.warning || null,
            error: extractResult.error || null,
          }
        } catch (extractError) {
          const errMsg =
            extractError.response?.data?.error ||
            extractError.response?.data?.message ||
            extractError.message ||
            "Could not read PDF transcript. Please verify details manually."

          return {
            fileName: file.name,
            name: "Not detected",
            cgpa: "Not detected",
            program: "Not detected",
            confidence: { name: 0, cgpa: 0, program: 0, overall: 0 },
            extractionMethods: {},
            qualityTier: "Manual Review",
            error: errMsg,
          }
        }
      })

      const extractionResults = await Promise.all(extractionPromises)

      const validResults = extractionResults.filter((result) => {
        return (
          result !== undefined &&
          result !== null &&
          typeof result === "object" &&
          "fileName" in result &&
          typeof result.fileName === "string" &&
          result.fileName.length > 0
        )
      })

      setExtractedData(validResults)

      const serviceUnavailable = validResults.some(
        (result) =>
          result.error && result.error.includes("Python extraction service")
      )

      if (serviceUnavailable) {
        setMessage(
          "Extraction service is currently unreachable. Please enter your academic details manually."
        )
      } else if (validResults.length > 0) {
        const latestResult = validResults[validResults.length - 1]
        const parsedGpa = Number.parseFloat(latestResult.cgpa)
        const hasValidGpa = !Number.isNaN(parsedGpa) && parsedGpa > 0 && parsedGpa <= 4.0
        const hasValidProgram =
          latestResult.program &&
          latestResult.program !== "Not detected" &&
          latestResult.program !== "Not found" &&
          latestResult.program !== "Extraction failed"

        if (!hasValidGpa || !hasValidProgram) {
          setManualReview(true)
          setManualName(
            latestResult.name && latestResult.name !== "Not detected" && latestResult.name !== "Not found"
              ? latestResult.name
              : "Student"
          )
          setManualCgpa(hasValidGpa ? String(parsedGpa) : "")
          setManualProgram(hasValidProgram ? latestResult.program : "")
          setMessage("Some fields need manual confirmation. Please verify your details below.")
        } else {
          await submitVerifiedProfile(latestResult.name, parsedGpa, latestResult.program)
        }
      }
    } catch (error) {
      if (error.code === "ERR_NETWORK" || error.code === "ECONNREFUSED") {
        setMessage("Cannot connect to server. Please check backend status.")
      } else {
        setMessage(error.response?.data?.message || "Upload failed. Please try again.")
      }
    } finally {
      setUploading(false)
      setExtracting(false)
    }
  }

  const clearAll = () => {
    setFiles([])
    setExtractedData([])
    setMessage("")
    setShareId(null)
    setManualReview(false)
  }

  const formatFileSize = (bytes) => {
    if (bytes === 0) return "0 Bytes"
    const k = 1024
    const sizes = ["Bytes", "KB", "MB", "GB"]
    const i = Math.floor(Math.log(bytes) / Math.log(k))
    return `${Number.parseFloat((bytes / Math.pow(k, i)).toFixed(2))} ${sizes[i]}`
  }

  const getConfidenceClasses = (confidence) => {
    if (confidence >= 0.85) {
      return {
        pill: "bg-success-50 text-success-700 border-success-200",
        dot: "bg-success-500",
        label: "High",
      }
    }
    if (confidence >= 0.65) {
      return {
        pill: "bg-warning-50 text-warning-700 border-warning-200",
        dot: "bg-warning-500",
        label: "Moderate",
      }
    }
    return {
      pill: "bg-danger-50 text-danger-700 border-danger-200",
      dot: "bg-danger-500",
      label: "Needs Review",
    }
  }

  const getMethodLabel = (method) => {
    if (method === "custom_ner" || method === "custom_ner_cleaned") return "NER Parser"
    if (method === "rules") return "Rule Engine"
    if (method === "spacy_fallback") return "Text Fallback"
    return "Standard"
  }

  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col font-sans density-comfortable text-neutral-900">
      <Header navItems={[{ to: "/", label: "Home" }]} />

      <main className="flex-1 py-10 sm:py-14">
        <div className="max-w-3xl mx-auto px-4 sm:px-6">
          
          {/* Page Intro Header */}
          <div className="mb-8 text-center sm:text-left">
            <span className="text-xs font-bold uppercase tracking-wider text-primary-700">Transcript Processing</span>
            <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold text-neutral-900 tracking-tight">
              Upload Official Transcript
            </h1>
            <p className="mt-2 text-sm sm:text-base text-neutral-600 leading-relaxed max-w-xl">
              Upload your semester results slip or official academic transcript in PDF format. We will extract your current CGPA and field of study.
            </p>
          </div>

          {/* Main Card Container */}
          <div className="bg-white rounded-xl border border-neutral-200 shadow-sm overflow-hidden">
            
            {/* Status Alert Banner */}
            {message && (
              <div
                className={`p-4 border-b flex items-start gap-3 text-sm font-medium ${
                  message.includes("verified") || message.includes("ready")
                    ? "bg-success-50 border-success-200 text-success-800"
                    : message.includes("failed") || message.includes("Invalid") || message.includes("Cannot")
                    ? "bg-danger-50 border-danger-200 text-danger-800"
                    : "bg-primary-50 border-primary-200 text-primary-800"
                }`}
              >
                {message.includes("verified") || message.includes("ready") ? (
                  <CheckCircle2 className="w-5 h-5 text-success-600 shrink-0 mt-0.5" strokeWidth={1.5} />
                ) : message.includes("failed") || message.includes("Invalid") || message.includes("Cannot") ? (
                  <XCircle className="w-5 h-5 text-danger-600 shrink-0 mt-0.5" strokeWidth={1.5} />
                ) : (
                  <AlertCircle className="w-5 h-5 text-primary-600 shrink-0 mt-0.5" strokeWidth={1.5} />
                )}
                <div className="flex-1">{message}</div>
              </div>
            )}

            {/* Progress line */}
            {(uploading || extracting) && (
              <div className="h-1 bg-neutral-100 overflow-hidden">
                <div className="h-full bg-primary-600 w-1/2 animate-pulse" />
              </div>
            )}

            <div className="p-6 sm:p-8 space-y-6">
              
              {/* Dropzone */}
              <div
                onDrop={handleDrop}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onClick={() => !uploading && fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xl p-8 sm:p-10 text-center transition-all cursor-pointer flex flex-col items-center justify-center ${
                  dragOver
                    ? "border-primary-500 bg-primary-50/60"
                    : "border-neutral-300 hover:border-neutral-400 bg-neutral-50/50 hover:bg-neutral-50"
                } ${uploading ? "opacity-60 cursor-not-allowed" : ""}`}
              >
                <div className="w-12 h-12 rounded-xl bg-white border border-neutral-200 shadow-xs flex items-center justify-center text-primary-600 mb-4">
                  {uploading ? (
                    <Clock className="w-6 h-6 text-warning-600 animate-spin" strokeWidth={1.5} />
                  ) : (
                    <Upload className="w-6 h-6 text-primary-600" strokeWidth={1.5} />
                  )}
                </div>

                <div className="space-y-1">
                  <p className="text-sm font-semibold text-neutral-900">
                    {uploading ? (
                      extracting ? "Extracting academic data..." : "Uploading document..."
                    ) : (
                      <>
                        <span className="text-primary-600 font-bold hover:underline">Click to upload</span> or drag and drop
                      </>
                    )}
                  </p>
                  <p className="text-xs text-neutral-500">
                    PDF format only (Max 10MB file size)
                  </p>
                </div>

                <input
                  ref={fileInputRef}
                  type="file"
                  accept=".pdf"
                  onChange={(e) => handleFileSelect(e.target.files)}
                  className="hidden"
                  disabled={uploading}
                />
              </div>

              {/* Selected File Details */}
              {files.length > 0 && (
                <div className="space-y-3 pt-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-bold uppercase tracking-wider text-neutral-600">Attached File</span>
                    {!uploading && (
                      <button
                        onClick={clearAll}
                        className="text-xs font-medium text-danger-600 hover:text-danger-700 hover:underline cursor-pointer"
                      >
                        Remove file
                      </button>
                    )}
                  </div>

                  {files.map((file, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-lg bg-neutral-50 border border-neutral-200 flex items-center justify-between gap-3"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-9 h-9 rounded-md bg-white border border-neutral-200 flex items-center justify-center text-neutral-700 shrink-0">
                          <FileText className="w-5 h-5 text-primary-600" strokeWidth={1.5} />
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-neutral-900 truncate">{file.name}</p>
                          <p className="text-xs text-neutral-500 font-mono">{formatFileSize(file.size)}</p>
                        </div>
                      </div>

                      {!uploading && (
                        <button
                          onClick={(e) => {
                            e.stopPropagation()
                            removeFile(idx)
                          }}
                          className="w-8 h-8 rounded-md text-neutral-400 hover:text-danger-600 hover:bg-neutral-100 flex items-center justify-center transition-colors cursor-pointer"
                          aria-label="Remove attached file"
                        >
                          <Trash2 className="w-4 h-4" strokeWidth={1.5} />
                        </button>
                      )}
                    </div>
                  ))}

                  <button
                    onClick={uploadFiles}
                    disabled={uploading}
                    className="w-full mt-2 inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-primary-600 text-white font-semibold text-sm shadow-xs hover:bg-primary-700 active:bg-primary-800 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                  >
                    {uploading ? (
                      <>
                        <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
                        <span>Processing Academic Record...</span>
                      </>
                    ) : (
                      <>
                        <Sparkles className="w-4 h-4" strokeWidth={1.5} />
                        <span>Run Document Extraction</span>
                      </>
                    )}
                  </button>
                </div>
              )}

            </div>
          </div>

          {/* Results Container */}
          {extractedData.length > 0 && (
            <div className="mt-8 space-y-6">
              <div className="flex items-center justify-between pb-2 border-b border-neutral-200">
                <h2 className="text-lg font-bold text-neutral-900 tracking-tight">
                  Extracted Academic Profile
                </h2>
                <button
                  onClick={clearAll}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-neutral-600 hover:text-neutral-900"
                >
                  <RotateCcw className="w-3.5 h-3.5" strokeWidth={1.5} />
                  <span>Upload another</span>
                </button>
              </div>

              {extractedData.map((data, idx) => {
                const confMeta = getConfidenceClasses(data.confidence?.overall || 0)
                return (
                  <div key={idx} className="bg-white rounded-xl border border-neutral-200 shadow-sm overflow-hidden">
                    
                    {/* Record Header */}
                    <div className="px-5 py-3.5 bg-neutral-50 border-b border-neutral-200 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-2 min-w-0">
                        <FileText className="w-4 h-4 text-neutral-500 shrink-0" strokeWidth={1.5} />
                        <span className="text-xs font-semibold text-neutral-700 truncate">{data.fileName}</span>
                      </div>
                      {data.confidence?.overall > 0 && (
                        <div className={`px-2 py-0.5 rounded-full border text-2xs font-bold flex items-center gap-1.5 ${confMeta.pill}`}>
                          <span className={`w-1.5 h-1.5 rounded-full ${confMeta.dot}`} />
                          <span>{Math.round(data.confidence.overall * 100)}% Extraction Score</span>
                        </div>
                      )}
                    </div>

                    {/* Data Fields */}
                    <div className="p-5 sm:p-6 grid grid-cols-1 sm:grid-cols-3 gap-4">
                      
                      {/* Name */}
                      <div className="p-4 rounded-lg bg-neutral-50/70 border border-neutral-200/80">
                        <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-1.5">
                          <GraduationCap className="w-4 h-4 text-primary-600" strokeWidth={1.5} />
                          <span>Student Name</span>
                        </div>
                        <p className="text-base font-bold text-neutral-900 truncate">{data.name || "Not Found"}</p>
                        <div className="mt-2 text-2xs text-neutral-500">
                          {data.extractionMethods?.name ? `Via ${getMethodLabel(data.extractionMethods.name)}` : "Direct Extraction"}
                        </div>
                      </div>

                      {/* CGPA */}
                      <div className="p-4 rounded-lg bg-neutral-50/70 border border-neutral-200/80">
                        <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-1.5">
                          <Award className="w-4 h-4 text-primary-600" strokeWidth={1.5} />
                          <span>Extracted CGPA</span>
                        </div>
                        <p className="text-2xl font-extrabold text-neutral-900 font-mono">{data.cgpa || "0.00"}</p>
                        <div className="mt-2 text-2xs text-neutral-500">
                          {data.extractionMethods?.cgpa ? `Via ${getMethodLabel(data.extractionMethods.cgpa)}` : "Direct Extraction"}
                        </div>
                      </div>

                      {/* Program */}
                      <div className="p-4 rounded-lg bg-neutral-50/70 border border-neutral-200/80">
                        <div className="flex items-center gap-2 text-xs font-semibold text-neutral-500 uppercase tracking-wider mb-1.5">
                          <BookOpen className="w-4 h-4 text-primary-600" strokeWidth={1.5} />
                          <span>Program / Field</span>
                        </div>
                        <p className="text-sm font-bold text-neutral-900 line-clamp-2">{data.program || "Not Detected"}</p>
                        <div className="mt-2 text-2xs text-neutral-500">
                          {data.extractionMethods?.program ? `Via ${getMethodLabel(data.extractionMethods.program)}` : "Direct Extraction"}
                        </div>
                      </div>

                    </div>

                    {data.error && (
                      <div className="mx-5 sm:mx-6 mb-5 p-3.5 rounded-lg bg-danger-50 border border-danger-200 text-danger-700 text-xs flex items-center gap-2">
                        <AlertCircle className="w-4 h-4 shrink-0 text-danger-600" strokeWidth={1.5} />
                        <span>{data.error}</span>
                      </div>
                    )}
                  </div>
                )
              })}

              {/* Manual Confirmation Form */}
              {manualReview && !shareId && (
                <div className="bg-white rounded-xl border-2 border-warning-200 shadow-sm p-6 space-y-4">
                  <div className="flex items-start gap-3">
                    <div className="w-8 h-8 rounded-lg bg-warning-50 border border-warning-200 text-warning-700 flex items-center justify-center shrink-0">
                      <ShieldAlert className="w-4 h-4" strokeWidth={1.5} />
                    </div>
                    <div>
                      <h3 className="text-base font-bold text-neutral-900">Verify Academic Information</h3>
                      <p className="mt-0.5 text-xs text-neutral-600">
                        We could not parse your complete grade record automatically. Please verify your CGPA and field of study.
                      </p>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                    <div className="space-y-1 sm:col-span-2">
                      <label className="text-xs font-semibold text-neutral-700">Full Name</label>
                      <input
                        type="text"
                        value={manualName}
                        onChange={(e) => setManualName(e.target.value)}
                        placeholder="e.g. Ahmad Luqman"
                        className="w-full px-3.5 py-2.5 rounded-md border border-neutral-300 bg-neutral-50 text-neutral-900 text-sm focus:bg-white focus:outline-none focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-700">CGPA / HPNM (0.00 – 4.00) *</label>
                      <input
                        type="number"
                        step="0.01"
                        min="0.00"
                        max="4.00"
                        value={manualCgpa}
                        onChange={(e) => setManualCgpa(e.target.value)}
                        placeholder="3.75"
                        required
                        className="w-full px-3.5 py-2.5 rounded-md border border-neutral-300 bg-neutral-50 text-neutral-900 text-sm font-mono font-bold focus:bg-white focus:outline-none focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                      />
                    </div>

                    <div className="space-y-1">
                      <label className="text-xs font-semibold text-neutral-700">Field of Study / Major *</label>
                      <input
                        type="text"
                        value={manualProgram}
                        onChange={(e) => setManualProgram(e.target.value)}
                        placeholder="e.g. Bachelor of Computer Science"
                        required
                        className="w-full px-3.5 py-2.5 rounded-md border border-neutral-300 bg-neutral-50 text-neutral-900 text-sm focus:bg-white focus:outline-none focus:border-primary-500 focus:ring-1 focus:ring-primary-500"
                      />
                    </div>
                  </div>

                  <div className="pt-2 flex justify-end">
                    <button
                      disabled={savingManual || !manualCgpa || !manualProgram}
                      onClick={() => submitVerifiedProfile(manualName, manualCgpa, manualProgram)}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-primary-600 text-white font-semibold text-sm shadow-xs hover:bg-primary-700 active:bg-primary-800 transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                    >
                      {savingManual ? (
                        <>
                          <Loader2 className="w-4 h-4 animate-spin" strokeWidth={1.5} />
                          <span>Saving Profile...</span>
                        </>
                      ) : (
                        <>
                          <span>Save & View Matches</span>
                          <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              )}

              {/* Ready / Share CTA Card */}
              {shareId && (
                <div className="bg-primary-50 border border-primary-200 rounded-xl p-6 text-center space-y-4 shadow-sm">
                  <div className="w-12 h-12 rounded-xl bg-primary-600 text-white flex items-center justify-center mx-auto shadow-xs">
                    <Sparkles className="w-6 h-6" strokeWidth={1.5} />
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-neutral-900">Your Scholarship Matches Are Ready</h3>
                    <p className="mt-1 text-sm text-neutral-600 max-w-md mx-auto">
                      We have filtered institutional and corporate grants against your verified CGPA and study program.
                    </p>
                  </div>
                  
                  <div className="pt-2 flex flex-col items-center gap-2">
                    <button
                      onClick={() => navigate(`/results/${shareId}`)}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-primary-600 text-white font-semibold text-sm shadow-sm hover:bg-primary-700 active:bg-primary-800 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
                    >
                      <span>View Matched Scholarships</span>
                      <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                    </button>
                    <span className="text-2xs font-mono text-neutral-500 mt-1">
                      Session ID: {shareId}
                    </span>
                  </div>
                </div>
              )}

            </div>
          )}

        </div>
      </main>
    </div>
  )
}

export default UploadPage
