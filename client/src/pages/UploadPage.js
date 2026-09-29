import React, { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import Header from "../components/Header";
import InstitutionAutocomplete from "../components/InstitutionAutocomplete";
import { useAuth } from "../contexts/AuthContext";
import {
  createGuestSession,
  addEducation,
  updateProfile,
  fetchProfile,
  getGuestCredentials,
} from "../utils/eligibilityApi";
import {
  GraduationCap,
  Award,
  BookOpen,
  DollarSign,
  User,
  Plus,
  Trash2,
  CheckCircle2,
  AlertCircle,
  ArrowRight,
  Loader2,
  Sparkles,
  Info,
  Zap,
} from "lucide-react";

const MALAYSIAN_STATES = [
  "Johor",
  "Kedah",
  "Kelantan",
  "Melaka",
  "Negeri Sembilan",
  "Pahang",
  "Perak",
  "Perlis",
  "Pulau Pinang",
  "Sabah",
  "Sarawak",
  "Selangor",
  "Terengganu",
  "Wilayah Persekutuan Kuala Lumpur",
  "Wilayah Persekutuan Labuan",
  "Wilayah Persekutuan Putrajaya",
];

const FIELD_CATEGORIES = [
  { key: "computing_technology", label: "Computing & Technology (Computer Science, Software Eng, IT, AI)" },
  { key: "engineering_built_environment", label: "Engineering & Built Environment (Civil, Mechanical, Electrical, Architecture)" },
  { key: "business_finance_accounting", label: "Business, Finance, Accounting & Economics" },
  { key: "health_medicine_nursing", label: "Medicine, Pharmacy, Nursing & Allied Health" },
  { key: "law_social_sciences", label: "Law, Governance, Social Sciences & Psychology" },
  { key: "applied_sciences_biotech", label: "Applied Sciences, Biotechnology & Agriculture" },
  { key: "education_languages", label: "Education, TESL, Languages & Humanities" },
  { key: "general_all_fields", label: "General Studies / Open to All Disciplines" },
];

const SPM_SUBJECTS = [
  "Bahasa Melayu",
  "English",
  "Mathematics",
  "Sejarah",
  "Additional Mathematics",
  "Physics",
  "Chemistry",
  "Biology",
  "Prinsip Perakaunan",
  "Pendidikan Islam / Moral",
];

const SPM_GRADES = ["A+", "A", "A-", "B+", "B", "C+", "C", "D", "E", "G"];

const TAXONOMY_KEYWORD_MAP = {
  health_medicine_nursing: {
    label: "Medicine, Pharmacy, Nursing & Allied Health",
    keywords: [
      "medic", "perubatan", "doctor", "doktor", "bedah", "surgery", "mbbs", "nurs", "kejururawatan", "jururawat",
      "pharm", "farmasi", "dentis", "pergigian", "dental", "optom", "optometri", "fisio", "physio", "fisioterapi",
      "radiograf", "radiograph", "radiolog", "biomed", "dietet", "dietitian", "nutrition", "pemakanan",
      "health", "kesihatan", "terapi", "therap"
    ],
  },
  computing_technology: {
    label: "Computing & Technology",
    keywords: [
      "comput", "komputer", "software", "perisian", "information tech", "it", "teknologi maklumat",
      "artificial intelligence", "ai", "kecerdasan buatan", "cyber", "siber", "data science", "sains data",
      "data analytic", "network", "rangkaian", "informatics", "informatik", "programming", "cloud",
      "multimedia", "sistem maklumat", "information system"
    ],
  },
  engineering_built_environment: {
    label: "Engineering & Built Environment",
    keywords: [
      "engineer", "kejuruteraan", "civil", "awam", "mechanic", "mekanikal", "electric", "elektrik",
      "electronic", "elektronik", "chemical", "kimia", "mechatronic", "mekatronik", "aerospace", "aeroangkasa",
      "architect", "senibina", "arkitek", "survey", "ukur", "quantity survey", "ukur bahan", "construction", "pembinaan"
    ],
  },
  business_finance_accounting: {
    label: "Business, Finance, Accounting & Economics",
    keywords: [
      "account", "perakaunan", "akaun", "finance", "kewangan", "business", "perniagaan", "econom", "ekonomi",
      "bank", "perbankan", "market", "pemasaran", "actuari", "aktuari", "commerce", "perdagangan",
      "management", "pengurusan", "human resource", "sumber manusia", "entrepreneur", "keusahawanan", "logistics", "logistik"
    ],
  },
  law_social_sciences: {
    label: "Law, Governance, Social Sciences & Psychology",
    keywords: [
      "law", "undang-undang", "legal", "perundangan", "syariah", "sharia", "jurisprudence",
      "psycholog", "psikologi", "sociolog", "sosiologi", "political", "sains politik", "politik",
      "criminolog", "kriminologi", "communication", "komunikasi", "journalism", "kewartawanan", "media", "social work", "kerja sosial"
    ],
  },
  applied_sciences_biotech: {
    label: "Applied Sciences, Biotechnology & Agriculture",
    keywords: [
      "biotech", "bioteknologi", "biolog", "biologi", "chemist", "kimia murni", "physic", "fizik",
      "marine", "marin", "agricult", "pertanian", "forestry", "perhutanan", "aquaculture", "akuakultur",
      "fishery", "perikanan", "food science", "sains makanan", "botany", "zoology", "environmental science", "alam sekitar"
    ],
  },
  education_languages: {
    label: "Education, TESL, Languages & Humanities",
    keywords: [
      "education", "pendidikan", "teaching", "pengajaran", "guru", "tesl", "linguistic", "linguistik",
      "language", "bahasa", "literature", "sastera", "kesusasteraan", "islamic studies", "pengajian islam",
      "usuluddin", "history", "sejarah", "humanities", "kemanusiaan"
    ],
  },
};

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function detectTaxonomyMismatch(programmeText, currentFieldCategory) {
  if (!programmeText || typeof programmeText !== "string" || programmeText.trim().length < 3) {
    return null;
  }
  if (!currentFieldCategory || currentFieldCategory === "general_all_fields") {
    return null;
  }

  const trimmedText = programmeText.trim();

  for (const [catKey, meta] of Object.entries(TAXONOMY_KEYWORD_MAP)) {
    for (const kw of meta.keywords) {
      const escaped = escapeRegex(kw);
      // For short keywords (<= 3 chars like "it", "ai", "law"), enforce strict word boundaries on both sides (\bkw\b)
      // For longer root words (> 3 chars like "comput", "medic", "nurs"), enforce word start (\bkw)
      const pattern = kw.length <= 3 ? `\\b${escaped}\\b` : `\\b${escaped}`;
      const regex = new RegExp(pattern, "i");

      if (regex.test(trimmedText)) {
        if (catKey !== currentFieldCategory) {
          return {
            hasMismatch: true,
            detectedCategoryKey: catKey,
            detectedCategoryLabel: meta.label,
            matchedKeyword: kw,
          };
        }
        return null;
      }
    }
  }
  return null;
}

const UploadPage = () => {
  const navigate = useNavigate();
  const { user } = useAuth();

  const [loading, setLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");
  const [formMode, setFormMode] = useState("quick"); // 'quick' | 'detailed'
  const [activeTab, setActiveTab] = useState("foundation"); // 'foundation' | 'current_edu' | 'history'

  // Form State 1: Personal & Financial Foundation
  const [personal, setPersonal] = useState({
    nationality: "Malaysian",
    stateOfOrigin: "",
    age: "",
    gender: "",
  });

  const [eligibility, setEligibility] = useState({
    isBumiputera: false,
    isOrphan: false,
    isDisabledPerson: false,
    isFirstGenerationStudent: false,
    isRuralAreaResident: false,
  });

  const [financial, setFinancial] = useState({
    householdMonthlyIncome: "",
    householdSize: "",
    numberOfDependents: "",
  });

  const shouldShowInstitution = (level) => !["STPM", "SPM", "O_LEVEL"].includes(level);

  // Form State 2: Current Education (Enrolled or Offer Received)
  const [currentEdu, setCurrentEdu] = useState({
    level: "DEGREE",
    status: "enrolled",
    institutionId: null,
    institution: "",
    institutionNameRaw: "",
    programme: "",
    fieldCategory: "computing_technology",
    studyYear: "",
    studySemester: "",
    expectedCompletionDate: "",
    cgpa: "",
    spmNumberOfA: "",
    spmSubjectGrades: {},
  });

  // Form State 3: Historical Prerequisites (e.g. SPM results if currently in Degree)
  const [hasSpmRecord, setHasSpmRecord] = useState(false);
  const [spmRecord, setSpmRecord] = useState({
    level: "SPM",
    status: "completed",
    institution: "",
    fieldCategory: "general_all_fields",
    expectedCompletionDate: "",
    numberOfA: "",
    subjectGrades: {},
  });

  const [dismissedMismatchKey, setDismissedMismatchKey] = useState(null);

  const activeMismatch = detectTaxonomyMismatch(currentEdu.programme, currentEdu.fieldCategory);
  const showMismatchWarning = activeMismatch && dismissedMismatchKey !== `${currentEdu.programme}_${currentEdu.fieldCategory}`;

  const handleSpmGradeChange = (subject, grade, isCurrentSpm = false) => {
    if (isCurrentSpm) {
      setCurrentEdu((prev) => ({
        ...prev,
        spmSubjectGrades: {
          ...prev.spmSubjectGrades,
          [subject]: grade,
        },
      }));
    } else {
      setSpmRecord((prev) => ({
        ...prev,
        subjectGrades: {
          ...prev.subjectGrades,
          [subject]: grade,
        },
      }));
    }
  };

  const handleRemoveSpmSubject = (subject, isCurrentSpm = false) => {
    if (isCurrentSpm) {
      setCurrentEdu((prev) => {
        const copy = { ...prev.spmSubjectGrades };
        delete copy[subject];
        return { ...prev, spmSubjectGrades: copy };
      });
    } else {
      setSpmRecord((prev) => {
        const copy = { ...prev.subjectGrades };
        delete copy[subject];
        return { ...prev, subjectGrades: copy };
      });
    }
  };

  const handleAddSpmSubject = (subject, isCurrentSpm = false) => {
    if (!subject) return;
    if (isCurrentSpm) {
      if (!currentEdu.spmSubjectGrades[subject]) {
        handleSpmGradeChange(subject, "A", true);
      }
    } else {
      if (!spmRecord.subjectGrades[subject]) {
        handleSpmGradeChange(subject, "A", false);
      }
    }
  };

  const handleSubmitProfile = async (e) => {
    e.preventDefault();
    setLoading(true);
    setErrorMessage("");

    try {
      // 1. Create or ensure session
      let profileId;
      if (!user) {
        const existingGuest = getGuestCredentials();
        if (existingGuest) {
          try {
            await updateProfile({
              personal,
              financial: {
                householdMonthlyIncome: Number(financial.householdMonthlyIncome) || 0,
                householdSize: Number(financial.householdSize) || 1,
                numberOfDependents: Number(financial.numberOfDependents) || 0,
              },
              eligibility,
            });
            profileId = Number(existingGuest.profileId);
          } catch (updateErr) {
            // CRITICAL: Only clear credentials if the session is genuinely rejected (401 Unauthorized).
            // For transient network drops, 502s, or warmup HTML, NEVER wipe local credentials.
            if (updateErr.status === 401) {
              clearGuestCredentials();
              const sessionRes = await createGuestSession({
                personal,
                financial: {
                  householdMonthlyIncome: Number(financial.householdMonthlyIncome) || 0,
                  householdSize: Number(financial.householdSize) || 1,
                  numberOfDependents: Number(financial.numberOfDependents) || 0,
                },
                eligibility,
              });
              profileId = sessionRes.profileId;
            } else {
              // Rethrow transient or server error so the existing session is preserved
              throw updateErr;
            }
          }
        } else {
          const sessionRes = await createGuestSession({
            personal,
            financial: {
              householdMonthlyIncome: Number(financial.householdMonthlyIncome) || 0,
              householdSize: Number(financial.householdSize) || 1,
              numberOfDependents: Number(financial.numberOfDependents) || 0,
            },
            eligibility,
          });
          profileId = sessionRes.profileId;
        }
      } else {
        const existingProf = await fetchProfile();
        profileId = existingProf.id;
        await updateProfile({
          personal,
          financial: {
            householdMonthlyIncome: Number(financial.householdMonthlyIncome) || 0,
            householdSize: Number(financial.householdSize) || 1,
            numberOfDependents: Number(financial.numberOfDependents) || 0,
          },
          eligibility,
        });
      }

      // 2. Add Current Education Record
      let currentResultDetails;
      if (currentEdu.level === "SPM") {
        currentResultDetails = {
          type: "SPM_GRADES",
          numberOfA: Number(currentEdu.spmNumberOfA) || 0,
          subjectGrades: currentEdu.spmSubjectGrades,
        };
      } else {
        const parsedCgpa = parseFloat(currentEdu.cgpa) || 0;
        currentResultDetails = {
          type: "CGPA",
          cgpa: parsedCgpa,
          maxScale: 4.0,
        };
      }

      const showInst = shouldShowInstitution(currentEdu.level);
      const wasOverridden = activeMismatch && dismissedMismatchKey === `${currentEdu.programme}_${currentEdu.fieldCategory}`;

      const resolvedProgramme = currentEdu.programme.trim() || 
        (FIELD_CATEGORIES.find((f) => f.key === currentEdu.fieldCategory)?.label || "General Studies");

      await addEducation({
        level: currentEdu.level,
        status: currentEdu.status,
        institutionId: showInst ? currentEdu.institutionId : null,
        institutionNameRaw: showInst ? (currentEdu.institutionNameRaw || currentEdu.institution) : null,
        institution: showInst ? currentEdu.institution : null,
        programme: resolvedProgramme,
        fieldCategory: currentEdu.fieldCategory,
        taxonomyAudit: wasOverridden ? {
          overridden: true,
          overrideReason: "user_confirmed",
          detectedCategory: activeMismatch.detectedCategoryKey,
          selectedCategory: currentEdu.fieldCategory,
          matchedKeyword: activeMismatch.matchedKeyword,
          programmeInput: currentEdu.programme,
          timestamp: new Date().toISOString(),
        } : null,
        studyYear: currentEdu.status === "enrolled" && currentEdu.studyYear ? Number(currentEdu.studyYear) : null,
        studySemester: currentEdu.status === "enrolled" && currentEdu.studySemester ? Number(currentEdu.studySemester) : null,
        expectedCompletionDate: currentEdu.expectedCompletionDate || null,
        result: currentResultDetails,
      });

      // 3. Add Historical SPM record if separate and user provided it
      if (hasSpmRecord && currentEdu.level !== "SPM") {
        await addEducation({
          level: "SPM",
          status: "completed",
          institution: spmRecord.institution,
          programme: "Sijil Pelajaran Malaysia",
          fieldCategory: "general_all_fields",
          expectedCompletionDate: spmRecord.expectedCompletionDate || "2021-12",
          result: {
            type: "SPM_GRADES",
            numberOfA: Number(spmRecord.numberOfA) || 0,
            subjectGrades: spmRecord.subjectGrades,
          },
        });
      }

      // 4. Redirect to Results View
      navigate("/results");
    } catch (err) {
      console.error("Failed to submit academic profile:", err);
      setErrorMessage(err.message || "Failed to save profile. Please check your inputs.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col font-sans text-slate-900">
      <Header navItems={[{ to: "/", label: "Home" }]} />

      <main className="flex-1 py-10 sm:py-14">
        <div className="max-w-5xl xl:max-w-6xl 2xl:max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 xl:px-12">
          
          {/* Header */}
          <div className="mb-6">
            <span className="text-xs font-bold uppercase tracking-wider text-blue-700">
              Instant Scholarship Checker
            </span>
            <h1 className="mt-1 text-2xl sm:text-3xl font-extrabold text-slate-900 tracking-tight">
              {formMode === "quick" ? "Find Your Scholarships in 30 Seconds" : "Full Academic & Financial Profile"}
            </h1>
            <p className="mt-1.5 text-sm sm:text-base text-slate-600 leading-relaxed max-w-2xl">
              {formMode === "quick"
                ? "No signup needed. Answer 3 quick questions to see which active Malaysian & regional scholarships match your profile."
                : "Enter comprehensive details including SPM grades, household income, and specific institutions to unlock additional specialized grants."}
            </p>
          </div>

          {/* Mode Switcher */}
          <div className="flex items-center gap-2 p-1.5 bg-slate-200/80 rounded-xl mb-6">
            <button
              type="button"
              onClick={() => setFormMode("quick")}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                formMode === "quick"
                  ? "bg-white text-blue-800 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <Zap className="w-3.5 h-3.5 text-blue-600 fill-blue-600" />
              <span>30-Second Fast Match</span>
            </button>
            <button
              type="button"
              onClick={() => setFormMode("detailed")}
              className={`flex-1 flex items-center justify-center gap-2 py-2.5 px-3 rounded-lg text-xs font-bold transition-all cursor-pointer ${
                formMode === "detailed"
                  ? "bg-white text-slate-900 shadow-sm"
                  : "text-slate-600 hover:text-slate-900"
              }`}
            >
              <span>Full Profile Builder (Optional)</span>
            </button>
          </div>

          {/* Form Container */}
          <form onSubmit={handleSubmitProfile} className="space-y-6">
            
            {/* Error Banner */}
            {errorMessage && (
              <div
                className={`p-4 rounded-xl text-sm flex items-start gap-3 transition-all ${
                  errorMessage.toLowerCase().includes("warming up") || errorMessage.toLowerCase().includes("initializing")
                    ? "bg-amber-50 border border-amber-200 text-amber-900"
                    : "bg-rose-50 border border-rose-200 text-rose-800"
                }`}
              >
                <AlertCircle
                  className={`w-5 h-5 shrink-0 mt-0.5 ${
                    errorMessage.toLowerCase().includes("warming up") || errorMessage.toLowerCase().includes("initializing")
                      ? "text-amber-600"
                      : "text-rose-600"
                  }`}
                />
                <div className="flex-1 font-medium">
                  <div>{errorMessage}</div>
                  {(errorMessage.toLowerCase().includes("warming up") || errorMessage.toLowerCase().includes("initializing")) && (
                    <div className="mt-2.5 flex items-center gap-3">
                      <button
                        type="submit"
                        disabled={loading}
                        className="inline-flex items-center gap-1.5 px-3.5 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg text-xs font-semibold shadow-sm transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Zap className="w-3.5 h-3.5" />
                        <span>Retry Calculation Now</span>
                      </button>
                      <span className="text-xs text-amber-700">Your profile details are completely safe.</span>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* QUICK 3-QUESTION FLOW */}
            {formMode === "quick" && (
              <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-6 sm:p-8 space-y-7">
                {/* Question 1: What are you studying / planning to study? */}
                <div className="space-y-3">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center">1</span>
                    <label className="text-sm sm:text-base font-bold text-slate-900">
                      What are you studying or planning to study?
                    </label>
                  </div>

                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { key: "SPM", label: "SPM Leaver", desc: "Secondary School" },
                      { key: "FOUNDATION", label: "Foundation / Asasi", desc: "Matriculation / Pre-U" },
                      { key: "DIPLOMA", label: "Diploma", desc: "Polytechnic / College" },
                      { key: "DEGREE", label: "Bachelor's Degree", desc: "Undergraduate" },
                    ].map((lvl) => (
                      <button
                        key={lvl.key}
                        type="button"
                        onClick={() => setCurrentEdu((prev) => ({ ...prev, level: lvl.key }))}
                        className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                          currentEdu.level === lvl.key
                            ? "border-blue-600 bg-blue-50/70 text-blue-900 ring-2 ring-blue-500/20"
                            : "border-slate-200 hover:border-slate-300 bg-slate-50/50 text-slate-700"
                        }`}
                      >
                        <p className="text-xs font-bold">{lvl.label}</p>
                        <p className="text-2xs text-slate-500 mt-0.5">{lvl.desc}</p>
                      </button>
                    ))}
                  </div>

                  <div>
                    <label className="text-xs font-semibold text-slate-600 block mb-1.5">
                      Field / Course Discipline:
                    </label>
                    <select
                      value={currentEdu.fieldCategory}
                      onChange={(e) => setCurrentEdu((prev) => ({ ...prev, fieldCategory: e.target.value }))}
                      className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
                    >
                      {FIELD_CATEGORIES.map((cat) => (
                        <option key={cat.key} value={cat.key}>{cat.label}</option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Question 2: Latest Academic Result */}
                <div className="space-y-3 pt-4 border-t border-slate-100">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center">2</span>
                    <label className="text-sm sm:text-base font-bold text-slate-900">
                      {currentEdu.level === "SPM"
                        ? "How many A's did you score in SPM?"
                        : "What is your current or estimated CGPA?"}
                    </label>
                  </div>

                  {currentEdu.level === "SPM" ? (
                    <div className="flex items-center gap-3">
                      <input
                        type="number"
                        min="0"
                        max="12"
                        value={currentEdu.spmNumberOfA}
                        onChange={(e) => setCurrentEdu((prev) => ({ ...prev, spmNumberOfA: parseInt(e.target.value, 10) || 0 }))}
                        className="w-28 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-center font-mono font-bold text-base focus:ring-2 focus:ring-blue-500"
                      />
                      <span className="text-xs font-medium text-slate-500">Total A+, A, and A- grades</span>
                    </div>
                  ) : (
                    <div className="flex items-center gap-3">
                      <input
                        type="number"
                        step="0.01"
                        min="0"
                        max="4.0"
                        value={currentEdu.cgpa}
                        onChange={(e) => setCurrentEdu((prev) => ({ ...prev, cgpa: e.target.value }))}
                        className="w-28 px-4 py-2.5 rounded-lg border border-slate-300 bg-white text-center font-mono font-bold text-base focus:ring-2 focus:ring-blue-500"
                      />
                      <span className="text-xs font-medium text-slate-500">out of 4.00 (e.g. 3.65)</span>
                    </div>
                  )}
                </div>

                {/* Question 3: Citizenship */}
                <div className="space-y-3 pt-4 border-t border-slate-100">
                  <div className="flex items-center gap-2">
                    <span className="w-6 h-6 rounded-full bg-blue-600 text-white font-bold text-xs flex items-center justify-center">3</span>
                    <label className="text-sm sm:text-base font-bold text-slate-900">
                      Are you a Malaysian citizen?
                    </label>
                  </div>

                  <div className="grid grid-cols-2 gap-3 max-w-sm">
                    <button
                      type="button"
                      onClick={() => setPersonal((prev) => ({ ...prev, nationality: "Malaysian" }))}
                      className={`py-2.5 px-4 rounded-xl border text-center transition-all cursor-pointer ${
                        personal.nationality === "Malaysian"
                          ? "border-blue-600 bg-blue-50 text-blue-900 font-bold ring-2 ring-blue-500/20"
                          : "border-slate-200 bg-slate-50/50 text-slate-700 hover:border-slate-300"
                      }`}
                    >
                      🇲🇾 Yes, Malaysian
                    </button>
                    <button
                      type="button"
                      onClick={() => setPersonal((prev) => ({ ...prev, nationality: "International" }))}
                      className={`py-2.5 px-4 rounded-xl border text-center transition-all cursor-pointer ${
                        personal.nationality !== "Malaysian"
                          ? "border-blue-600 bg-blue-50 text-blue-900 font-bold ring-2 ring-blue-500/20"
                          : "border-slate-200 bg-slate-50/50 text-slate-700 hover:border-slate-300"
                      }`}
                    >
                      🌏 International
                    </button>
                  </div>
                </div>

                {/* Submit Action */}
                <div className="pt-4 border-t border-slate-100">
                  <button
                    type="submit"
                    disabled={loading}
                    className="w-full inline-flex items-center justify-center gap-2 py-4 px-6 rounded-xl bg-blue-600 hover:bg-blue-700 active:bg-blue-800 text-white font-bold text-base shadow-sm transition-all cursor-pointer disabled:opacity-60"
                  >
                    {loading ? (
                      <>
                        <Loader2 className="w-5 h-5 animate-spin" />
                        <span>Evaluating 46+ Scholarships...</span>
                      </>
                    ) : (
                      <>
                        <Zap className="w-5 h-5 text-amber-300 fill-amber-300" />
                        <span>Calculate Scholarship Matches</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>

                  <div className="mt-3 text-center">
                    <button
                      type="button"
                      onClick={() => setFormMode("detailed")}
                      className="text-xs text-slate-500 hover:text-blue-600 transition-colors underline cursor-pointer"
                    >
                      Want to filter by B40 income, state, or specific university? Open Detailed Form
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* DETAILED PROFILE FORM (OPTIONAL) */}
            {formMode === "detailed" && (
              <>
            {/* SECTION 1: Personal & Financial Foundation */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 sm:p-7 space-y-6">
              <div className="flex items-center gap-2.5 pb-4 border-b border-slate-100">
                <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center">
                  <User className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">1. Personal & Financial Foundation</h2>
                  <p className="text-xs text-slate-500">Essential benchmarks for government, state foundation, and B40/M40 grants</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">Citizenship</label>
                  <select
                    value={personal.nationality}
                    onChange={(e) => setPersonal({ ...personal, nationality: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-900 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="Malaysian">Malaysian Citizen</option>
                    <option value="ASEAN">ASEAN Citizen</option>
                    <option value="International">International Student</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">State of Origin (Negeri Kelahiran)</label>
                  <select
                    value={personal.stateOfOrigin}
                    onChange={(e) => setPersonal({ ...personal, stateOfOrigin: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-900 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="">Select State...</option>
                    {MALAYSIAN_STATES.map((st) => (
                      <option key={st} value={st}>{st}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">Age (Years)</label>
                  <input
                    type="number"
                    min="14"
                    max="60"
                    placeholder="e.g. 20"
                    value={personal.age}
                    onChange={(e) => setPersonal({ ...personal, age: e.target.value === "" ? "" : parseInt(e.target.value, 10) || "" })}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-900 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">Household Monthly Income (RM) *</label>
                  <div className="relative">
                    <span className="absolute left-3.5 top-2.5 text-slate-400 text-sm font-semibold">RM</span>
                    <input
                      type="number"
                      min="0"
                      step="100"
                      value={financial.householdMonthlyIncome}
                      onChange={(e) => setFinancial({ ...financial, householdMonthlyIncome: e.target.value === "" ? "" : parseFloat(e.target.value) || "" })}
                      required
                      placeholder="e.g. 4500"
                      className="w-full pl-11 pr-3.5 py-2.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-900 text-sm font-mono font-bold focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                  <p className="text-2xs text-slate-500 mt-1">Gaji kasar isi rumah ibu & bapa / penjaga sebulan</p>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">Household Size (Bilangan Ahli Keluarga)</label>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    placeholder="e.g. 4"
                    value={financial.householdSize}
                    onChange={(e) => setFinancial({ ...financial, householdSize: e.target.value === "" ? "" : parseInt(e.target.value, 10) || "" })}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-900 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">Dependents (Tanggungan Belum Bekerja)</label>
                  <input
                    type="number"
                    min="0"
                    max="15"
                    placeholder="e.g. 2"
                    value={financial.numberOfDependents}
                    onChange={(e) => setFinancial({ ...financial, numberOfDependents: e.target.value === "" ? "" : parseInt(e.target.value, 10) || "" })}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-900 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>
              </div>

              {/* Special Eligibility Markers */}
              <div className="pt-2 border-t border-slate-100">
                <span className="text-xs font-semibold text-slate-700 block mb-2.5">Specific Eligibility Categories (Optional)</span>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={eligibility.isBumiputera}
                      onChange={(e) => setEligibility({ ...eligibility, isBumiputera: e.target.checked })}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="font-medium text-slate-800">Bumiputera Status</span>
                  </label>

                  <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={eligibility.isDisabledPerson}
                      onChange={(e) => setEligibility({ ...eligibility, isDisabledPerson: e.target.checked })}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="font-medium text-slate-800">OKU / Disabled</span>
                  </label>

                  <label className="flex items-center gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50/70 hover:bg-slate-50 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={eligibility.isOrphan}
                      onChange={(e) => setEligibility({ ...eligibility, isOrphan: e.target.checked })}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span className="font-medium text-slate-800">Anak Yatim / Orphan</span>
                  </label>
                </div>
              </div>
            </div>

            {/* SECTION 2: Current Education Details */}
            <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 sm:p-7 space-y-6">
              <div className="flex items-center gap-2.5 pb-4 border-b border-slate-100">
                <div className="w-8 h-8 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center">
                  <GraduationCap className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="text-base font-bold text-slate-900">2. Current Education Record</h2>
                  <p className="text-xs text-slate-500">Your primary active study level or most recent academic qualification</p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">Education Level *</label>
                  <select
                    value={currentEdu.level}
                    onChange={(e) => setCurrentEdu({ ...currentEdu, level: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-900 text-sm font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="DEGREE">Bachelor's Degree (Ijazah Sarjana Muda)</option>
                    <option value="DIPLOMA">Diploma</option>
                    <option value="FOUNDATION">Foundation / Asasi</option>
                    <option value="MATRICULATION">Matrikulasi (KPM)</option>
                    <option value="STPM">STPM</option>
                    <option value="A_LEVEL">A-Levels / IB</option>
                    <option value="MASTER">Master's Degree (Sarjana)</option>
                    <option value="SPM">SPM / O-Levels</option>
                  </select>
                </div>

                <div>
                  <label className="text-xs font-semibold text-slate-700 block mb-1">Study Status *</label>
                  <select
                    value={currentEdu.status}
                    onChange={(e) => setCurrentEdu({ ...currentEdu, status: e.target.value })}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-900 text-sm font-semibold focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    <option value="enrolled">Currently Enrolled (Sedang Menuntut)</option>
                    <option value="completed">Completed / Graduated (Tamat Pengajian)</option>
                    <option value="offer_received">Offer Letter Received (Dapat Tawaran Kemasukan)</option>
                  </select>
                </div>

                {shouldShowInstitution(currentEdu.level) && (
                  <div className="sm:col-span-2 space-y-1">
                    <label className="text-xs font-semibold text-slate-700 block">Institution / College / University *</label>
                    <InstitutionAutocomplete
                      institutionId={currentEdu.institutionId}
                      institutionName={currentEdu.institution}
                      institutionNameRaw={currentEdu.institutionNameRaw}
                      onChange={({ institutionId, institutionNameRaw, institutionName }) => {
                        setCurrentEdu((prev) => ({
                          ...prev,
                          institutionId,
                          institutionNameRaw,
                          institution: institutionName,
                        }));
                      }}
                      placeholder="Type or select institution (e.g. MSU, Universiti Malaya, Sunway, UTM...)"
                    />
                  </div>
                )}

                <div className="sm:col-span-2">
                  <label className="text-xs font-semibold text-slate-700 block mb-1">Course / Programme Name *</label>
                  <input
                    type="text"
                    value={currentEdu.programme}
                    onChange={(e) => setCurrentEdu({ ...currentEdu, programme: e.target.value })}
                    placeholder="e.g. Bachelor of Software Engineering (Hons)"
                    required
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-900 text-sm font-medium focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="sm:col-span-2">
                  <label className="text-xs font-semibold text-slate-700 block mb-1">Broad Field Category (Controlled Taxonomy) *</label>
                  <select
                    value={currentEdu.fieldCategory}
                    onChange={(e) => {
                      setCurrentEdu({ ...currentEdu, fieldCategory: e.target.value });
                      setDismissedMismatchKey(null);
                    }}
                    className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-900 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                  >
                    {FIELD_CATEGORIES.map((cat) => (
                      <option key={cat.key} value={cat.key}>{cat.label}</option>
                    ))}
                  </select>

                  {/* Real-time Category Contradiction Warning (Crack 3 Resolution) */}
                  {showMismatchWarning && (
                    <div className="mt-3 p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-3 animate-fade-in shadow-xs">
                      <div className="flex items-start gap-2.5">
                        <AlertCircle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-bold text-slate-900">
                            Potential Discipline Mismatch Detected
                          </p>
                          <p className="mt-0.5 text-slate-600">
                            Your programme title matches <strong className="text-amber-900">{activeMismatch.detectedCategoryLabel}</strong> (detected keyword: <em>"{activeMismatch.matchedKeyword}"</em>).
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0 self-end sm:self-auto">
                        <button
                          type="button"
                          onClick={() => {
                            setCurrentEdu((prev) => ({ ...prev, fieldCategory: activeMismatch.detectedCategoryKey }));
                            setDismissedMismatchKey(null);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold text-2xs transition-colors cursor-pointer shadow-xs"
                        >
                          Switch to {activeMismatch.detectedCategoryKey === "health_medicine_nursing" ? "Medicine & Health" : "Suggested"}
                        </button>
                        <button
                          type="button"
                          onClick={() => setDismissedMismatchKey(`${currentEdu.programme}_${currentEdu.fieldCategory}`)}
                          className="px-2.5 py-1.5 rounded-lg bg-amber-100/90 hover:bg-amber-200 text-amber-800 font-medium text-2xs transition-colors cursor-pointer"
                        >
                          Keep My Choice
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {currentEdu.status === "enrolled" && (
                  <>
                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">Current Year of Study</label>
                      <select
                        value={currentEdu.studyYear}
                        onChange={(e) => setCurrentEdu({ ...currentEdu, studyYear: e.target.value === "" ? "" : parseInt(e.target.value, 10) || "" })}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-900 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">Select Year...</option>
                        <option value={1}>Year 1</option>
                        <option value={2}>Year 2</option>
                        <option value={3}>Year 3</option>
                        <option value={4}>Year 4</option>
                        <option value={5}>Year 5+</option>
                      </select>
                    </div>

                    <div>
                      <label className="text-xs font-semibold text-slate-700 block mb-1">Current Semester</label>
                      <select
                        value={currentEdu.studySemester}
                        onChange={(e) => setCurrentEdu({ ...currentEdu, studySemester: e.target.value === "" ? "" : parseInt(e.target.value, 10) || "" })}
                        className="w-full px-3.5 py-2.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-900 text-sm focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                      >
                        <option value="">Select Semester...</option>
                        <option value={1}>Semester 1</option>
                        <option value={2}>Semester 2</option>
                        <option value={3}>Semester 3</option>
                      </select>
                    </div>
                  </>
                )}

                {/* Result Input: CGPA for tertiary vs SPM Subject Grades */}
                {currentEdu.level !== "SPM" ? (
                  <div className="sm:col-span-2 p-4 rounded-lg bg-slate-50 border border-slate-200">
                    <label className="text-xs font-bold text-slate-900 block mb-1">
                      Current CGPA / PNGK (0.00 – 4.00) *
                    </label>
                    <div className="flex items-center gap-3">
                      <input
                        type="number"
                        step="0.01"
                        min="0.00"
                        max="4.00"
                        value={currentEdu.cgpa}
                        onChange={(e) => setCurrentEdu({ ...currentEdu, cgpa: e.target.value })}
                        required
                        placeholder="e.g. 3.75"
                        className="w-36 px-3.5 py-2.5 rounded-lg border border-slate-300 bg-white text-slate-900 text-base font-mono font-bold focus:outline-none focus:ring-2 focus:ring-blue-500"
                      />
                      <span className="text-xs text-slate-500">Out of 4.00 Scale</span>
                    </div>
                  </div>
                ) : (
                  <div className="sm:col-span-2 p-4 rounded-lg bg-slate-50 border border-slate-200 space-y-3">
                    <label className="text-xs font-bold text-slate-900 block">
                      SPM Overall Grades & Core Subjects
                    </label>
                    <div className="flex items-center gap-3">
                      <label className="text-xs text-slate-600">Total 'A' Grades (A+, A, A-):</label>
                      <input
                        type="number"
                        min="0"
                        max="12"
                        placeholder="0"
                        value={currentEdu.spmNumberOfA}
                        onChange={(e) => setCurrentEdu({ ...currentEdu, spmNumberOfA: e.target.value === "" ? "" : parseInt(e.target.value, 10) || "" })}
                        className="w-20 px-3 py-1.5 rounded-lg border border-slate-300 bg-white font-mono font-bold text-sm"
                      />
                    </div>
                    {/* SPM Subject List */}
                    <div className="space-y-2 pt-2 border-t border-slate-200">
                      {Object.entries(currentEdu.spmSubjectGrades).map(([sub, grade]) => (
                        <div key={sub} className="flex items-center justify-between gap-3 text-xs bg-white p-2 rounded-md border border-slate-200">
                          <span className="font-semibold text-slate-800">{sub}</span>
                          <div className="flex items-center gap-2">
                            <select
                              value={grade}
                              onChange={(e) => handleSpmGradeChange(sub, e.target.value, true)}
                              className="font-bold text-blue-700 bg-slate-50 border border-slate-200 rounded px-2 py-1 text-xs"
                            >
                              {SPM_GRADES.map((g) => (
                                <option key={g} value={g}>{g}</option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => handleRemoveSpmSubject(sub, true)}
                              className="text-slate-400 hover:text-rose-600 p-1"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            </div>

            {/* SECTION 3: Historical Qualifications (SPM Prerequisites for Degree Students) */}
            {currentEdu.level !== "SPM" && (
              <div className="bg-white rounded-xl border border-slate-200 shadow-sm p-6 sm:p-7 space-y-4">
                <div className="flex items-start justify-between gap-4 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2.5">
                    <div className="w-8 h-8 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 flex items-center justify-center">
                      <BookOpen className="w-4 h-4" />
                    </div>
                    <div>
                      <h2 className="text-base font-bold text-slate-900">3. Prerequisite SPM Academic Record</h2>
                      <p className="text-xs text-slate-500">Unlocks premier grants (JPA, Khazanah, Yayasan Sime Darby) that require SPM benchmarks</p>
                    </div>
                  </div>

                  <label className="flex items-center gap-2 text-xs font-semibold text-slate-700 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={hasSpmRecord}
                      onChange={(e) => setHasSpmRecord(e.target.checked)}
                      className="rounded border-slate-300 text-blue-600 focus:ring-blue-500"
                    />
                    <span>Include SPM Record</span>
                  </label>
                </div>

                {hasSpmRecord && (
                  <div className="space-y-4 pt-1">
                    <div className="flex items-center gap-4">
                      <div>
                        <label className="text-xs font-semibold text-slate-700 block mb-1">Total 'A' Grades (A+, A, A-)</label>
                        <input
                          type="number"
                          min="0"
                          max="12"
                          placeholder="0"
                          value={spmRecord.numberOfA}
                          onChange={(e) => setSpmRecord({ ...spmRecord, numberOfA: e.target.value === "" ? "" : parseInt(e.target.value, 10) || "" })}
                          className="w-24 px-3.5 py-2 rounded-lg border border-slate-300 bg-slate-50 font-mono font-bold text-sm"
                        />
                      </div>
                      <div>
                        <label className="text-xs font-semibold text-slate-700 block mb-1">SPM Year</label>
                        <input
                          type="text"
                          value={spmRecord.expectedCompletionDate}
                          onChange={(e) => setSpmRecord({ ...spmRecord, expectedCompletionDate: e.target.value })}
                          placeholder="2021"
                          className="w-28 px-3.5 py-2 rounded-lg border border-slate-300 bg-slate-50 text-sm"
                        />
                      </div>
                    </div>

                    {/* SPM Subject Grades */}
                    <div className="space-y-2">
                      <span className="text-xs font-semibold text-slate-700 block">Key Subject Grades</span>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        {Object.entries(spmRecord.subjectGrades).map(([sub, grade]) => (
                          <div key={sub} className="flex items-center justify-between gap-2 p-2.5 rounded-lg border border-slate-200 bg-slate-50/70">
                            <span className="text-xs font-medium text-slate-900 truncate">{sub}</span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <select
                                value={grade}
                                onChange={(e) => handleSpmGradeChange(sub, e.target.value, false)}
                                className="font-bold text-blue-700 bg-white border border-slate-200 rounded px-2 py-0.5 text-xs"
                              >
                                {SPM_GRADES.map((g) => (
                                  <option key={g} value={g}>{g}</option>
                                ))}
                              </select>
                              <button
                                type="button"
                                onClick={() => handleRemoveSpmSubject(sub, false)}
                                className="text-slate-400 hover:text-rose-600 p-0.5"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>
                        ))}
                      </div>

                      {/* Add subject dropdown */}
                      <div className="pt-2 flex items-center gap-2">
                        <select
                          id="add-spm-select"
                          className="px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs text-slate-700"
                          defaultValue=""
                          onChange={(e) => {
                            if (e.target.value) {
                              handleAddSpmSubject(e.target.value, false);
                              e.target.value = "";
                            }
                          }}
                        >
                          <option value="" disabled>+ Add Another Subject</option>
                          {SPM_SUBJECTS.filter((s) => !spmRecord.subjectGrades[s]).map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Submission CTA */}
            <div className="pt-4 flex flex-col sm:flex-row items-center justify-between gap-4">
              <div className="flex items-center gap-2 text-xs text-slate-500">
                <Info className="w-4 h-4 text-slate-400 shrink-0" />
                <span>Deterministic matching running on verified criteria. No AI hallucination.</span>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-8 py-3.5 rounded-xl bg-blue-600 text-white font-bold text-sm shadow-sm hover:bg-blue-700 active:bg-blue-800 transition-colors cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus:outline-none focus:ring-2 focus:ring-blue-500 focus:ring-offset-2"
              >
                {loading ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Evaluating Scholarships...</span>
                  </>
                ) : (
                  <>
                    <Sparkles className="w-4 h-4" />
                    <span>Calculate Scholarship Matches</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
            </>
          )}

          </form>

        </div>
      </main>
    </div>
  );
};

export default UploadPage;
