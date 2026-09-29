import React, { useState, useEffect } from "react";
import AdminLayout from "../../components/AdminLayout";
import InstitutionAutocomplete from "../../components/InstitutionAutocomplete";
import { fetchInstitutions } from "../../utils/eligibilityApi";
import {
  Building2,
  AlertTriangle,
  Plus,
  CheckCircle2,
  Loader2,
  Search,
  ArrowRight,
  ShieldAlert,
  Layers,
  Sparkles,
} from "lucide-react";

/**
 * Admin Institution Management & Unresolved Fallback Governance
 */
const InstitutionManagement = () => {
  const [activeTab, setActiveTab] = useState("unresolved"); // 'unresolved' | 'directory'
  const [unresolved, setUnresolved] = useState([]);
  const [directory, setDirectory] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionLoading, setActionLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [searchQuery, setSearchQuery] = useState("");

  // Modal State for Mapping
  const [mapModalOpen, setMapModalOpen] = useState(false);
  const [selectedUnresolved, setSelectedModalItem] = useState(null);
  const [targetInst, setTargetInst] = useState(null);

  // Modal State for Promotion
  const [promoteModalOpen, setPromoteModalOpen] = useState(false);
  const [similarityWarning, setSimilarityWarning] = useState(null);
  const [forceOverride, setForceOverride] = useState(false);
  const [overrideReason, setOverrideReason] = useState("");
  const [promoteForm, setPromoteModalOpenForm] = useState({
    rawName: "",
    code: "",
    name: "",
    shortName: "",
    type: "PUBLIC_UNIVERSITY",
    state: "Selangor",
  });

  const getAdminToken = () => localStorage.getItem("token") || "";

  // Load Unresolved Queue
  const fetchUnresolved = async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/institutions/unresolved", {
        headers: { Authorization: `Bearer ${getAdminToken()}` },
      });
      const data = await res.json();
      if (res.ok && data.success) {
        setUnresolved(data.unresolved || []);
      }
    } catch (err) {
      console.error("Failed to fetch unresolved institutions:", err);
    } finally {
      setLoading(false);
    }
  };

  // Load Directory
  const fetchDirectory = async () => {
    try {
      const items = await fetchInstitutions(searchQuery);
      setDirectory(items || []);
    } catch (err) {
      console.error("Failed to load directory:", err);
    }
  };

  useEffect(() => {
    fetchUnresolved();
    fetchDirectory();
  }, []);

  useEffect(() => {
    if (activeTab === "directory") {
      fetchDirectory();
    }
  }, [searchQuery, activeTab]);

  // Handle Mapping Unresolved String to Existing Canonical Institution
  const handleConfirmMap = async () => {
    if (!selectedUnresolved || !targetInst?.institutionId) {
      alert("Please select a target canonical institution from autocomplete.");
      return;
    }

    setActionLoading(true);
    setMessage("");
    try {
      const res = await fetch("/api/admin/institutions/map", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getAdminToken()}`,
        },
        body: JSON.stringify({
          rawName: selectedUnresolved.rawName,
          targetInstitutionId: targetInst.institutionId,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setMessage(`Successfully mapped "${selectedUnresolved.rawName}" to ${data.mappedTo.name} (${data.affectedCount} student records updated, audit logged).`);
        setMapModalOpen(false);
        setSelectedModalItem(null);
        setTargetInst(null);
        fetchUnresolved();
        fetchDirectory();
      } else {
        alert(data.message || "Failed to map institution.");
      }
    } catch (err) {
      alert("Server error while mapping institution.");
    } finally {
      setActionLoading(false);
    }
  };

  // Handle Promoting Unresolved String to Brand New Canonical Institution
  const handleConfirmPromote = async (e) => {
    e.preventDefault();
    if (!promoteForm.code || !promoteForm.name) {
      alert("Code and Official Name are required.");
      return;
    }

    setActionLoading(true);
    setMessage("");
    setSimilarityWarning(null);

    try {
      const res = await fetch("/api/admin/institutions/promote", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${getAdminToken()}`,
        },
        body: JSON.stringify({
          ...promoteForm,
          forceOverride,
          overrideReason: forceOverride ? overrideReason : undefined,
        }),
      });

      const data = await res.json();
      if (res.ok && data.success) {
        setMessage(`Successfully created new canonical institution "${data.newInstitution.name}" (${data.affectedCount} student records linked, audit logged).`);
        setPromoteModalOpen(false);
        setSimilarityWarning(null);
        setForceOverride(false);
        setOverrideReason("");
        fetchUnresolved();
        fetchDirectory();
      } else {
        if (data.message && data.message.includes("Similarity Guard")) {
          setSimilarityWarning(data.message);
        } else {
          alert(data.message || "Failed to promote institution.");
        }
      }
    } catch (err) {
      alert("Server error while promoting institution.");
    } finally {
      setActionLoading(false);
    }
  };

  const openPromoteModal = (item) => {
    const raw = item.rawName;
    const autoCode = raw.replace(/[^a-zA-Z]/g, "").substring(0, 8).toUpperCase();
    setSimilarityWarning(null);
    setForceOverride(false);
    setOverrideReason("");
    setPromoteModalOpenForm({
      rawName: raw,
      code: autoCode || "INST",
      name: raw,
      shortName: autoCode,
      type: "PRIVATE_UNIVERSITY",
      state: "Selangor",
    });
    setPromoteModalOpen(true);
  };

  return (
    <AdminLayout title="Institution Governance">
      <div className="space-y-6">
        {/* Header Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-6 rounded-xl border border-slate-200 shadow-xs">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold text-blue-700 uppercase tracking-wider mb-1">
              <Building2 className="w-4 h-4" />
              <span>Taxonomy & Fallback Queue</span>
            </div>
            <h1 className="text-2xl font-bold text-slate-900 tracking-tight">
              Malaysian Institutions Governance
            </h1>
            <p className="text-xs text-slate-500 mt-1">
              Review unlisted user entries, promote custom strings into official entities, or map them to existing canonical institutions.
            </p>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setActiveTab("unresolved")}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeTab === "unresolved"
                  ? "bg-blue-600 text-white shadow-xs"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              Unresolved Fallbacks ({unresolved.length})
            </button>
            <button
              onClick={() => setActiveTab("directory")}
              className={`px-4 py-2 rounded-lg text-xs font-bold transition-colors cursor-pointer ${
                activeTab === "directory"
                  ? "bg-blue-600 text-white shadow-xs"
                  : "bg-slate-100 text-slate-700 hover:bg-slate-200"
              }`}
            >
              Canonical Directory
            </button>
          </div>
        </div>

        {/* Feedback Message */}
        {message && (
          <div className="p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-medium flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>{message}</span>
          </div>
        )}

        {/* TAB 1: UNRESOLVED FALLBACK QUEUE */}
        {activeTab === "unresolved" && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden">
            <div className="p-4 sm:p-5 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h2 className="text-sm font-bold text-slate-900">Unresolved Custom Inputs</h2>
                <p className="text-2xs text-slate-500">Student submissions using custom unlisted text strings</p>
              </div>

              <button
                onClick={fetchUnresolved}
                className="text-xs text-blue-600 font-semibold hover:underline"
              >
                Refresh Queue
              </button>
            </div>

            {loading ? (
              <div className="p-12 text-center text-slate-400">
                <Loader2 className="w-6 h-6 animate-spin mx-auto mb-2 text-blue-600" />
                <span className="text-xs font-medium">Scanning education records...</span>
              </div>
            ) : unresolved.length === 0 ? (
              <div className="p-12 text-center text-slate-500 space-y-2">
                <CheckCircle2 className="w-8 h-8 text-emerald-500 mx-auto" />
                <p className="text-sm font-semibold text-slate-800">Zero Unresolved Fallbacks</p>
                <p className="text-xs text-slate-500">All student education records are cleanly mapped to canonical institution entities.</p>
              </div>
            ) : (
              <div className="divide-y divide-slate-100 text-xs">
                {unresolved.map((item, idx) => (
                  <div key={idx} className="p-4 hover:bg-slate-50/80 transition-colors flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                    <div className="space-y-1">
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-slate-900 text-sm">{item.rawName}</span>
                        <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-800 font-bold text-2xs">
                          {item.studentCount} {item.studentCount === 1 ? "record" : "records"}
                        </span>
                        {item.urgency === "CRITICAL" ? (
                          <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 font-bold text-2xs flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 text-rose-600" />
                            <span>{item.daysPending}d pending (SLA alert)</span>
                          </span>
                        ) : item.urgency === "WARNING" ? (
                          <span className="px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-bold text-2xs">
                            {item.daysPending}d pending
                          </span>
                        ) : (
                          <span className="text-2xs text-slate-400 font-medium">
                            {item.daysPending}d in queue
                          </span>
                        )}
                      </div>
                      <div className="text-2xs text-slate-500 flex items-center gap-2">
                        <span>Sample Level: <strong>{item.sampleLevel || "N/A"}</strong></span>
                        <span aria-hidden="true">·</span>
                        <span>Sample Programme: <strong>{item.sampleProgramme || "N/A"}</strong></span>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <button
                        onClick={() => {
                          setSelectedModalItem(item);
                          setMapModalOpen(true);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 hover:bg-blue-100 font-semibold transition-colors cursor-pointer"
                      >
                        Map to Existing
                      </button>
                      <button
                        onClick={() => openPromoteModal(item)}
                        className="px-3 py-1.5 rounded-lg bg-emerald-600 text-white hover:bg-emerald-700 font-semibold transition-colors cursor-pointer shadow-2xs"
                      >
                        Promote to New
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: CANONICAL DIRECTORY */}
        {activeTab === "directory" && (
          <div className="bg-white rounded-xl border border-slate-200 shadow-xs overflow-hidden space-y-4 p-5">
            <div className="flex items-center gap-3">
              <div className="relative flex-1">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-2.5" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search canonical institutions by name, code, or alias..."
                  className="w-full pl-10 pr-3.5 py-2 rounded-lg border border-slate-300 text-xs bg-slate-50 focus:bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
                />
              </div>
            </div>

            <div className="divide-y divide-slate-100 text-xs">
              {directory.map((inst) => (
                <div key={inst.id} className="py-3 flex items-center justify-between gap-4">
                  <div>
                    <div className="font-bold text-slate-900">{inst.name}</div>
                    <div className="text-2xs text-slate-500 flex items-center gap-2 mt-0.5">
                      <span>Type: <strong>{inst.type}</strong></span>
                      {inst.state && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>State: {inst.state}</span>
                        </>
                      )}
                      {inst.aliases && inst.aliases.length > 0 && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span>Aliases: {inst.aliases.join(", ")}</span>
                        </>
                      )}
                    </div>
                  </div>
                  <span className="font-mono font-bold text-xs bg-slate-100 px-2 py-1 rounded text-slate-700 shrink-0">
                    {inst.code}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* MAP TO EXISTING MODAL */}
        {mapModalOpen && selectedUnresolved && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-md w-full p-6 space-y-5">
              <div>
                <h3 className="text-base font-bold text-slate-900">Map Custom String to Existing Entity</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Linking <strong className="text-slate-900">"{selectedUnresolved.rawName}"</strong> to an official institution will update all {selectedUnresolved.studentCount} student records and add this string as an alias.
                </p>
              </div>

              <div className="space-y-1">
                <label className="text-xs font-semibold text-slate-700 block">Select Target Institution</label>
                <InstitutionAutocomplete
                  onChange={(res) => setTargetInst(res)}
                  placeholder="Search target institution e.g. Management & Science University..."
                />
              </div>

              <div className="pt-3 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMapModalOpen(false)}
                  className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleConfirmMap}
                  disabled={actionLoading || !targetInst?.institutionId}
                  className="px-4 py-2 rounded-lg bg-blue-600 text-white text-xs font-bold hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                >
                  {actionLoading ? "Mapping..." : "Confirm Mapping"}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* PROMOTE TO NEW MODAL */}
        {promoteModalOpen && (
          <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
            <div className="bg-white rounded-xl border border-slate-200 shadow-xl max-w-lg w-full p-6 space-y-5">
              <div>
                <h3 className="text-base font-bold text-slate-900">Promote String to Canonical Institution</h3>
                <p className="text-xs text-slate-500 mt-1">
                  Creates a new entry in the canonical `institutions` database table and links matching records.
                </p>
              </div>

              <form onSubmit={handleConfirmPromote} className="space-y-3 text-xs">
                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Raw Unresolved Input</label>
                  <input
                    type="text"
                    disabled
                    value={promoteForm.rawName}
                    className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-100 font-mono text-slate-600"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Unique Code *</label>
                    <input
                      type="text"
                      required
                      value={promoteForm.code}
                      onChange={(e) => setPromoteModalOpenForm({ ...promoteForm, code: e.target.value })}
                      placeholder="e.g. MSU"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 font-mono font-bold uppercase focus:ring-2 focus:ring-blue-500"
                    />
                  </div>

                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Short Name / Acronym</label>
                    <input
                      type="text"
                      value={promoteForm.shortName}
                      onChange={(e) => setPromoteModalOpenForm({ ...promoteForm, shortName: e.target.value })}
                      placeholder="e.g. MSU"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 focus:ring-2 focus:ring-blue-500"
                    />
                  </div>
                </div>

                <div>
                  <label className="font-semibold text-slate-700 block mb-1">Official Full Name *</label>
                  <input
                    type="text"
                    required
                    value={promoteForm.name}
                    onChange={(e) => setPromoteModalOpenForm({ ...promoteForm, name: e.target.value })}
                    placeholder="e.g. Management & Science University"
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 font-semibold focus:ring-2 focus:ring-blue-500"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">Institution Type *</label>
                    <select
                      value={promoteForm.type}
                      onChange={(e) => setPromoteModalOpenForm({ ...promoteForm, type: e.target.value })}
                      className="w-full px-3 py-2 rounded-lg border border-slate-300 font-medium"
                    >
                      <option value="PUBLIC_UNIVERSITY">Public University (IPTA)</option>
                      <option value="PRIVATE_UNIVERSITY">Private University (IPTS)</option>
                      <option value="PRIVATE_COLLEGE">Private College</option>
                      <option value="POLYTECHNIC">Politeknik</option>
                      <option value="COMMUNITY_COLLEGE">Kolej Komuniti</option>
                      <option value="MATRICULATION_COLLEGE">Kolej Matrikulasi</option>
                      <option value="FOREIGN_UNIVERSITY">Foreign Branch Campus</option>
                    </select>
                  </div>

                  <div>
                    <label className="font-semibold text-slate-700 block mb-1">State / Territory</label>
                    <input
                      type="text"
                      value={promoteForm.state}
                      onChange={(e) => setPromoteModalOpenForm({ ...promoteForm, state: e.target.value })}
                      placeholder="e.g. Selangor"
                      className="w-full px-3 py-2 rounded-lg border border-slate-300"
                    />
                  </div>
                </div>

                {/* Similarity Warning & Branch Campus Advisory (Crack 2) */}
                {similarityWarning && (
                  <div className="p-3.5 rounded-lg bg-amber-50 border border-amber-300 text-amber-900 space-y-2.5">
                    <div className="flex items-start gap-2">
                      <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                      <div className="flex-1 text-xs">
                        <strong className="block font-bold">Similarity Guard Triggered:</strong>
                        <p className="mt-0.5">{similarityWarning}</p>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-amber-200 flex flex-col gap-2">
                      <button
                        type="button"
                        onClick={() => {
                          setPromoteModalOpen(false);
                          setSelectedModalItem({ rawName: promoteForm.rawName, studentCount: 1 });
                          setMapModalOpen(true);
                        }}
                        className="px-3 py-1.5 rounded-md bg-blue-600 text-white font-bold hover:bg-blue-700 transition-colors self-start"
                      >
                        Switch to Mapping (Recommended)
                      </button>

                      <label className="flex items-center gap-2 pt-1 text-2xs font-semibold text-amber-950 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={forceOverride}
                          onChange={(e) => setForceOverride(e.target.checked)}
                          className="rounded border-amber-400 text-amber-600 focus:ring-amber-500"
                        />
                        <span>Confirm this is a distinct, autonomous entity and NOT a branch campus/alias</span>
                      </label>

                      {forceOverride && (
                        <input
                          type="text"
                          required
                          value={overrideReason}
                          onChange={(e) => setOverrideReason(e.target.value)}
                          placeholder="Provide administrative justification for creating duplicate entity..."
                          className="w-full px-2.5 py-1.5 rounded border border-amber-400 bg-white text-xs"
                        />
                      )}
                    </div>
                  </div>
                )}

                <div className="pt-3 flex items-center justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setPromoteModalOpen(false)}
                    className="px-4 py-2 rounded-lg bg-slate-100 text-slate-700 text-xs font-semibold hover:bg-slate-200 cursor-pointer"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={actionLoading}
                    className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-bold hover:bg-emerald-700 cursor-pointer"
                  >
                    {actionLoading ? "Promoting..." : "Create & Promote Entity"}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </AdminLayout>
  );
};

export default InstitutionManagement;
