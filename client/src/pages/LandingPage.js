
import React from "react"
import { Link } from "react-router-dom"
import Header from "../components/Header"
import {
  FileText,
  Sparkles,
  ExternalLink,
  ArrowRight,
  ShieldCheck,
  GraduationCap,
  SlidersHorizontal,
  SearchCheck,
} from "lucide-react"

/**
 * Student-facing Landing Page
 * Density: .density-comfortable
 * Structural design: Disciplined editorial layout inspired by Notion/Linear,
 * warm human microcopy, zero AI slop, zero generic 3-card template.
 */
const LandingPage = () => {
  return (
    <div className="min-h-screen bg-neutral-50 flex flex-col font-sans density-comfortable text-neutral-900">
      <Header />

      <main className="flex-1">
        {/* --- HERO SECTION (Asymmetric, Clean Editorial Rhythms) --- */}
        <section className="pt-12 pb-16 sm:pt-16 sm:pb-24 border-b border-neutral-200 bg-neutral-50">
          <div className="max-w-7xl xl:max-w-[1600px] 2xl:max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-12">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 lg:gap-8 items-center">
              
              {/* Left Column: Clear Value Proposition */}
              <div className="lg:col-span-7 flex flex-col items-start">
                <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-primary-50 border border-primary-200 text-primary-700 text-xs font-semibold mb-6">
                  <span className="w-2 h-2 rounded-full bg-primary-500 animate-pulse" />
                  <span>Verified Malaysian & Regional Grants (2026/2027)</span>
                </div>

                <h1 className="text-3xl sm:text-4xl lg:text-5xl font-extrabold text-neutral-900 tracking-tight leading-[1.15] text-balance">
                  Stop guessing your scholarship eligibility.
                </h1>

                <p className="mt-5 text-base sm:text-lg text-neutral-600 leading-relaxed max-w-3xl font-normal">
                  Answer 3 quick questions — your study level, latest CGPA or SPM result, and citizenship. Instantly see which active Malaysian scholarships you qualify for right now. Zero login required.
                </p>

                <div className="mt-8 flex flex-col sm:flex-row items-stretch sm:items-center gap-3 w-full sm:w-auto">
                  <Link
                    to="/upload"
                    className="inline-flex items-center justify-center gap-2 px-6 py-3.5 rounded-lg bg-primary-600 text-white font-semibold text-base shadow-sm hover:bg-primary-700 active:bg-primary-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
                  >
                    <span>Check Scholarship Eligibility (30 Seconds)</span>
                    <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
                  </Link>

                  <a
                    href="#methodology"
                    className="inline-flex items-center justify-center px-5 py-3.5 rounded-lg bg-neutral-100 text-neutral-700 hover:text-neutral-900 hover:bg-neutral-200 border border-neutral-300 font-medium text-base transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500"
                  >
                    See How Matching Works
                  </a>
                </div>

                <div className="mt-8 pt-6 border-t border-neutral-200/80 w-full flex flex-wrap items-center gap-y-2 gap-x-6 text-xs text-neutral-500 font-medium">
                  <div className="flex items-center gap-1.5">
                    <ShieldCheck className="w-4 h-4 text-success-600" strokeWidth={1.5} />
                    <span>Zero login required for guest checks</span>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <SlidersHorizontal className="w-4 h-4 text-primary-600" strokeWidth={1.5} />
                    <span>Exact CGPA & Field-of-Study Filter</span>
                  </div>
                </div>
              </div>

              {/* Right Column: Structured Live Match Preview Surface */}
              <div className="lg:col-span-5">
                <div className="bg-white rounded-xl border border-neutral-200 shadow-md p-5 sm:p-6 space-y-4">
                  <div className="flex items-center justify-between pb-3.5 border-b border-neutral-200">
                    <div className="flex items-center gap-2.5">
                      <div className="w-8 h-8 rounded-lg bg-primary-50 border border-primary-200 text-primary-600 flex items-center justify-center">
                        <SearchCheck className="w-4 h-4" strokeWidth={1.5} />
                      </div>
                      <div>
                        <p className="text-xs font-bold text-neutral-900 leading-tight">Eligibility Engine</p>
                        <p className="text-2xs text-neutral-500">Live Malaysian database sample</p>
                      </div>
                    </div>
                    <span className="text-2xs font-semibold px-2 py-0.5 rounded-full bg-success-50 border border-success-200 text-success-700">
                      Active Cycle
                    </span>
                  </div>

                  {/* Sample Opportunity 1 */}
                  <div className="p-3.5 rounded-lg bg-neutral-50 border border-neutral-200/80 hover:border-primary-300 transition-colors">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="text-2xs font-bold uppercase tracking-wider text-primary-700">Yayasan Sime Darby</span>
                        <h4 className="text-sm font-semibold text-neutral-900 mt-0.5">Undergraduate Excellence Scholarship</h4>
                      </div>
                      <span className="text-xs font-bold text-neutral-900 bg-neutral-200/60 px-2 py-0.5 rounded text-nowrap">
                        Full Tuition + Allowance
                      </span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5 text-2xs font-medium">
                      <span className="px-2 py-0.5 rounded bg-primary-50 text-primary-700 border border-primary-100">Min CGPA 3.30</span>
                      <span className="px-2 py-0.5 rounded bg-neutral-200 text-neutral-700">Engineering / Tech / Business</span>
                    </div>
                  </div>

                  {/* Sample Opportunity 2 */}
                  <div className="p-3.5 rounded-lg bg-neutral-50 border border-neutral-200/80 hover:border-primary-300 transition-colors">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="text-2xs font-bold uppercase tracking-wider text-primary-700">Bank Negara Malaysia</span>
                        <h4 className="text-sm font-semibold text-neutral-900 mt-0.5">Kijang Undergraduate Scholarship</h4>
                      </div>
                      <span className="text-xs font-bold text-neutral-900 bg-neutral-200/60 px-2 py-0.5 rounded text-nowrap">
                        Full Sponsorship
                      </span>
                    </div>
                    <div className="mt-2.5 flex flex-wrap gap-1.5 text-2xs font-medium">
                      <span className="px-2 py-0.5 rounded bg-primary-50 text-primary-700 border border-primary-100">Min CGPA 3.50</span>
                      <span className="px-2 py-0.5 rounded bg-neutral-200 text-neutral-700">Economics / Data / CS</span>
                    </div>
                  </div>

                  {/* Match Prompt */}
                  <div className="pt-2 text-center">
                    <p className="text-xs text-neutral-500">
                      Over 50+ institutional grants indexed and verified weekly.
                    </p>
                  </div>
                </div>
              </div>

            </div>
          </div>
        </section>

        {/* --- METHODOLOGY / HOW IT WORKS (Structured Linear Flow, Not 3-box Grid) --- */}
        <section id="methodology" className="py-16 sm:py-24 bg-white border-b border-neutral-200">
          <div className="max-w-7xl xl:max-w-[1600px] 2xl:max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-12">
            <div className="max-w-3xl mb-12">
              <span className="text-xs font-bold uppercase tracking-wider text-primary-700">Methodology</span>
              <h2 className="mt-2 text-2xl sm:text-3xl font-bold text-neutral-900 tracking-tight">
                How transcript matching works behind the scenes
              </h2>
              <p className="mt-3 text-base text-neutral-600">
                Traditional scholarship portals force you to browse hundreds of descriptions with vague eligibility requirements. DreamFund evaluates your actual academic record against parsed qualification rules.
              </p>
            </div>

            {/* Linear Step-by-Step Flow */}
            <div className="border border-neutral-200 rounded-xl overflow-hidden divide-y divide-neutral-200 bg-neutral-50">
              
              <div className="p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 bg-white">
                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-lg bg-primary-50 border border-primary-200 text-primary-700 font-bold text-sm flex items-center justify-center shrink-0">
                    01
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-neutral-900">Upload your PDF Transcript</h3>
                    <p className="mt-1 text-sm text-neutral-600 leading-relaxed max-w-2xl">
                      Upload your official university academic summary or results slip. The file is processed strictly in memory to extract CGPA, academic level, faculty, and completed credit hours.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs font-semibold text-neutral-700 bg-neutral-100 px-3 py-1.5 rounded-md border border-neutral-200 shrink-0">
                  <FileText className="w-4 h-4 text-primary-600" strokeWidth={1.5} />
                  <span>PDF, PNG, JPG Supported</span>
                </div>
              </div>

              <div className="p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 bg-white">
                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-lg bg-primary-50 border border-primary-200 text-primary-700 font-bold text-sm flex items-center justify-center shrink-0">
                    02
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-neutral-900">Automated Criteria Comparison</h3>
                    <p className="mt-1 text-sm text-neutral-600 leading-relaxed max-w-2xl">
                      Each scholarship in our system has strict programmatic criteria: minimum CGPA thresholds, field restrictions, study levels (Diploma / Degree / Master), and citizenship constraints.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs font-semibold text-neutral-700 bg-neutral-100 px-3 py-1.5 rounded-md border border-neutral-200 shrink-0">
                  <Sparkles className="w-4 h-4 text-primary-600" strokeWidth={1.5} />
                  <span>Deterministic Rule Engine</span>
                </div>
              </div>

              <div className="p-6 sm:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-6 bg-white">
                <div className="flex items-start gap-4">
                  <div className="w-10 h-10 rounded-lg bg-primary-50 border border-primary-200 text-primary-700 font-bold text-sm flex items-center justify-center shrink-0">
                    03
                  </div>
                  <div>
                    <h3 className="text-lg font-bold text-neutral-900">Direct Application Links</h3>
                    <p className="mt-1 text-sm text-neutral-600 leading-relaxed max-w-2xl">
                      You receive a filtered list split into exact matches and alternative opportunities, with direct links to the official sponsor portal and clear application deadlines.
                    </p>
                  </div>
                </div>
                <div className="flex items-center gap-2 text-xs font-semibold text-neutral-700 bg-neutral-100 px-3 py-1.5 rounded-md border border-neutral-200 shrink-0">
                  <ExternalLink className="w-4 h-4 text-primary-600" strokeWidth={1.5} />
                  <span>Direct Sponsor Portals</span>
                </div>
              </div>

            </div>
          </div>
        </section>

        {/* --- ACTION CALLOUT (Quiet, Non-SaaS Banner) --- */}
        <section className="py-14 sm:py-16 bg-neutral-50">
          <div className="max-w-5xl xl:max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 text-center">
            <h3 className="text-xl sm:text-2xl font-bold text-neutral-900 tracking-tight">
              Ready to find scholarships matching your current grades?
            </h3>
            <p className="mt-2 text-sm sm:text-base text-neutral-600 max-w-xl mx-auto">
              No account creation or card required. Test your eligibility in under two minutes.
            </p>
            <div className="mt-6 flex justify-center">
              <Link
                to="/upload"
                className="inline-flex items-center gap-2 px-6 py-3 rounded-lg bg-primary-600 text-white font-semibold text-sm shadow-xs hover:bg-primary-700 active:bg-primary-800 transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-primary-500 focus-visible:ring-offset-2"
              >
                <span>Upload Transcript Now</span>
                <ArrowRight className="w-4 h-4" strokeWidth={1.5} />
              </Link>
            </div>
          </div>
        </section>
      </main>

      {/* --- FOOTER --- */}
      <footer className="border-t border-neutral-200 bg-white py-10">
        <div className="max-w-7xl xl:max-w-[1600px] 2xl:max-w-[1800px] mx-auto px-4 sm:px-6 lg:px-8 xl:px-12 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-neutral-900">
            <div className="w-6 h-6 rounded-md bg-primary-50 border border-primary-200 flex items-center justify-center text-primary-600">
              <GraduationCap className="w-3.5 h-3.5" strokeWidth={1.5} />
            </div>
            <span className="text-sm font-bold tracking-tight">
              Dream<span className="text-primary-600">Fund</span>
            </span>
          </div>
          <p className="text-xs text-neutral-500">
            &copy; {new Date().getFullYear()} DreamFund. Academic matching platform for students.
          </p>
        </div>
      </footer>
    </div>
  )
}

export default LandingPage
