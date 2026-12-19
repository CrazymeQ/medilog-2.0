"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Activity,
  ExternalLink,
  FileText,
  FlaskConical,
  HeartPulse,
  Loader2,
  Lock,
  Pill,
  Plus,
  Search,
  Share2,
  ShieldCheck,
  Upload,
  User,
  X,
} from "lucide-react";
import Link from "next/link";
import {
  getDocuments,
  getDocumentsForUser,
  getManualMedicationsForUser,
  getPatient,
  isSupabaseConfigured,
  resetDemoData,
  saveRecord,
} from "@/lib/data";
import {
  buildVitalSeries,
  CATEGORY_META,
  ORGAN_KEYS,
  ORGAN_META,
  toAtlasReport,
  type OrganKey,
  type ReportCategory,
  type VitalSeries,
} from "@/lib/atlas";
import { compressImage } from "@/lib/image";
import { computeVerificationStatus } from "@/lib/verification";
import {
  evaluateLabStatus,
  findDuplicateMedications,
  getLabBadgeClasses,
  getUpcomingRetests,
} from "@/lib/clinical-utils";
import { exportToExcel, exportToStructuredJson } from "@/lib/export-utils";
import type {
  Document,
  DocumentType,
  ExtractedDocument,
  Medication,
  Patient,
  SafeUser,
} from "@/lib/types";
import Anatomy3D from "./anatomy-3d";
import AtlasTimeline from "./atlas-timeline";
import ReviewForm from "./review-form";
import ShareModal from "./share-modal";
import ManualMedModal from "./manual-med-modal";
import LabTrendChart from "./lab-trend-chart";
import VerificationBadge from "./verification-badge";
import { AskVaultBar } from "./ask-vault-bar";
import { MediLogMobile } from "./medi-log-mobile";
import { HealthInsightsPanel } from "./health-insights-panel";
import { useIsMobile } from "@/hooks/use-is-mobile";

type ViewId = "atlas" | "review" | "today" | "vitals" | "privacy";

const VIEW_TITLES: Record<ViewId, string> = {
  atlas: "Health Atlas · 3D Anatomy",
  review: "Review Upload · OCR Verification",
  today: "Today & Meds · Adherence",
  vitals: "Vitals & Trends",
  privacy: "Privacy & DPDP Controls",
};

function deriveTitle(t: DocumentType): string {
  if (t === "prescription") return "Prescription";
  if (t === "lab_report") return "Lab Report";
  return "Document";
}

function formatDate(date: string | null): string {
  if (!date) return "—";
  const d = new Date(`${date}T00:00:00`);
  if (Number.isNaN(d.getTime())) return date;
  return d.toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

function formatDateTime(value: string): string {
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return value;
  return d.toLocaleString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}

interface ToastItem {
  id: number;
  msg: string;
  kind: "success" | "info" | "error";
}

interface FamilyMember {
  id: string;
  user_id: string;
  name: string;
  relation: string;
  dob: string | null;
  is_default: boolean;
  created_at: string;
  has_pin: boolean;
}

const RELATION_OPTIONS = ["Self", "Parent", "Spouse", "Sibling", "Child"] as const;

// Read a document's member id from either camelCase (mapped) or snake_case fields.
function docMemberId(doc: Document): string | null {
  const raw = doc as unknown as { memberId?: string | null; member_id?: string | null };
  return raw.memberId ?? raw.member_id ?? null;
}

export default function MediLogApp() {
  const [patient, setPatient] = useState<Patient | null>(null);
  const [documents, setDocuments] = useState<Document[]>([]);
  const [dataSource, setDataSource] = useState<"supabase" | "seed">("seed");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);

  const [reviewImage, setReviewImage] = useState<string | null>(null);
  const [draft, setDraft] = useState<ExtractedDocument | null>(null);
  const [extracting, setExtracting] = useState(false);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [selected, setSelected] = useState<Document | null>(null);
  const [showShare, setShowShare] = useState(false);

  const [currentUser, setCurrentUser] = useState<SafeUser | null>(null);
  const [uploadImage, setUploadImage] = useState<{
    base64: string;
    mimeType: string;
  } | null>(null);
  const [manualMeds, setManualMeds] = useState<Medication[]>([]);
  const [showManualMed, setShowManualMed] = useState(false);
  const [manualSaving, setManualSaving] = useState(false);

  const [view, setView] = useState<ViewId>("atlas");
  const isMobile = useIsMobile();
  const [mobileReviewTab, setMobileReviewTab] = useState<"doc" | "fields">("fields");
  const [activeOrgan, setActiveOrgan] = useState<OrganKey | null>(null);
  const [activeCategory, setActiveCategory] = useState<ReportCategory | "all">("all");
  const [activeDate, setActiveDate] = useState<string | null>(null);

  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [showErasure, setShowErasure] = useState(false);
  const [erasureText, setErasureText] = useState("");
  const [consents, setConsents] = useState({
    storage: true,
    ocr: true,
    telegram: true,
  });

  const [vitalValues, setVitalValues] = useState<VitalSeries[]>([]);
  const [vitalKey, setVitalKey] = useState<string>("");
  const [vitalInput, setVitalInput] = useState("");

  // ---- Family profiles ----
  const [members, setMembers] = useState<FamilyMember[]>([]);
  const [activeMemberId, setActiveMemberId] = useState<string | null>(null);
  const [unlockedMemberIds, setUnlockedMemberIds] = useState<string[]>([]);
  const [pinTarget, setPinTarget] = useState<FamilyMember | null>(null);
  const [pinInput, setPinInput] = useState("");
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinBusy, setPinBusy] = useState(false);
  const [showAddMember, setShowAddMember] = useState(false);
  const [addName, setAddName] = useState("");
  const [addRelation, setAddRelation] = useState<string>("Parent");
  const [addDob, setAddDob] = useState("");
  const [addPin, setAddPin] = useState("");
  const [addError, setAddError] = useState<string | null>(null);
  const [addBusy, setAddBusy] = useState(false);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastId = useRef(0);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  const pushToast = useCallback((msg: string, kind: ToastItem["kind"] = "success") => {
    const id = ++toastId.current;
    setToasts((prev) => [...prev, { id, msg, kind }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 2800);
  }, []);

  const fetchCurrentUser = useCallback(async (): Promise<SafeUser | null> => {
    try {
      const res = await fetch("/api/auth/me");
      if (!res.ok) return null;
      const data = (await res.json()) as { user?: SafeUser };
      return data.user ?? null;
    } catch {
      return null;
    }
  }, []);

  const fetchFamily = useCallback(async (): Promise<FamilyMember[]> => {
    try {
      const res = await fetch("/api/family");
      if (!res.ok) return [];
      const data = (await res.json()) as { members?: FamilyMember[] };
      const list = data.members ?? [];
      setMembers(list);
      if (list.length > 0) {
        setActiveMemberId((prev) => {
          if (prev && list.some((m) => m.id === prev)) return prev;
          const def = list.find((m) => m.is_default) ?? list[0];
          return def.id;
        });
        // Default profile with no PIN is implicitly unlocked.
        const def = list.find((m) => m.is_default);
        if (def && !def.has_pin) {
          setUnlockedMemberIds((prev) =>
            prev.includes(def.id) ? prev : [...prev, def.id],
          );
        }
      }
      return list;
    } catch {
      return [];
    }
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const user = await fetchCurrentUser();
      setCurrentUser(user);
      setDataSource(isSupabaseConfigured() ? "supabase" : "seed");

      if (user) {
        setPatient(null);
        const [, docs, medsLog] = await Promise.all([
          fetchFamily(),
          getDocumentsForUser(user.user_id),
          getManualMedicationsForUser(user.user_id),
        ]);
        setDocuments(docs);
        setManualMeds(medsLog);
      } else {
        const [p, docs] = await Promise.all([getPatient(), getDocuments()]);
        setPatient(p);
        setDocuments(docs);
        setManualMeds([]);
      }
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Failed to load data.");
    } finally {
      setLoading(false);
    }
  }, [fetchCurrentUser, fetchFamily]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  // Records that carry a member tag are filtered to the active profile;
  // legacy/unassigned data (no member tag anywhere) stays visible.
  const documentsHaveMemberTags = useMemo(
    () => documents.some((d) => Boolean(docMemberId(d))),
    [documents],
  );

  const memberDocuments = useMemo(() => {
    if (!activeMemberId || !documentsHaveMemberTags) return documents;
    return documents.filter((d) => docMemberId(d) === activeMemberId);
  }, [documents, activeMemberId, documentsHaveMemberTags]);

  const memberManualMeds = useMemo(() => {
    const manualTags = (m: Medication) => {
      const raw = m as unknown as {
        memberId?: string | null;
        member_id?: string | null;
      };
      return raw.memberId ?? raw.member_id ?? null;
    };
    if (!activeMemberId || members.length === 0) return manualMeds;
    const anyTagged = manualMeds.some((m) => Boolean(manualTags(m)));
    if (!anyTagged) return manualMeds;
    return manualMeds.filter((m) => manualTags(m) === activeMemberId);
  }, [manualMeds, activeMemberId, members.length]);

  const reports = useMemo(() => memberDocuments.map(toAtlasReport), [memberDocuments]);

  const availableOrgans = useMemo(() => {
    const set = new Set<OrganKey>();
    reports.forEach((r) => set.add(r.organ));
    return Array.from(set);
  }, [reports]);

  const filteredReports = useMemo(
    () =>
      reports.filter((r) => {
        if (activeOrgan && r.organ !== activeOrgan) return false;
        if (activeCategory !== "all" && r.category !== activeCategory) return false;
        if (activeDate && r.date !== activeDate) return false;
        return true;
      }),
    [reports, activeOrgan, activeCategory, activeDate],
  );

  const selectedReport = useMemo(
    () => (selected ? toAtlasReport(selected) : null),
    [selected],
  );

  const vitalSeriesKey = useMemo(
    () => reports.map((r) => `${r.id}:${r.metrics.map((m) => m.val).join(",")}`).join("|"),
    [reports],
  );

  useEffect(() => {
    const derived = buildVitalSeries(memberDocuments);
    setVitalValues(derived);
    setVitalKey((prev) => (derived.some((v) => v.key === prev) ? prev : derived[0]?.key ?? ""));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [vitalSeriesKey]);

  const patientName = currentUser?.name ?? (patient ? `${patient.fullName}, ${patient.age}` : "MediLog");
  const activeMeds = useMemo(() => {
    const names = memberDocuments.flatMap((d) =>
      d.medications.map((m) => [m.name, m.dosage].filter(Boolean).join(" ")),
    );
    return Array.from(new Set(names.filter(Boolean)));
  }, [memberDocuments]);

  const activeMember = useMemo(
    () => members.find((m) => m.id === activeMemberId) ?? null,
    [members, activeMemberId],
  );

  const activeMemberName = activeMember?.name ?? patientName;

  // Flat medication list for the active profile (documents + manual logs).
  const memberMedications = useMemo(() => {
    const fromDocs = memberDocuments.flatMap((d) => d.medications);
    return [...fromDocs, ...memberManualMeds];
  }, [memberDocuments, memberManualMeds]);

  const memberLabResults = useMemo(
    () => memberDocuments.flatMap((d) => d.labResults),
    [memberDocuments],
  );

  const duplicateMedWarnings = useMemo(
    () =>
      findDuplicateMedications(
        memberMedications.map((m) => ({ name: m.name, genericSalt: m.genericSalt ?? null })),
      ),
    [memberMedications],
  );

  const upcomingRetests = useMemo(
    () =>
      getUpcomingRetests(
        memberDocuments.map((d) => ({
          id: d.id,
          title: d.title ?? undefined,
          followUpDate: d.followUpDate ?? null,
        })),
      ),
    [memberDocuments],
  );

  async function handleLoadDemo() {
    setLoading(true);
    setLoadError(null);
    try {
      const { patient: p, documents: d } = await resetDemoData();
      setPatient(p);
      setDocuments(d);
      pushToast("Loaded demo patient records", "info");
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Failed to load demo data.");
    } finally {
      setLoading(false);
    }
  }

  async function handleFileSelected(file: File) {
    setExtractError(null);
    setExtracting(true);
    setView("review");
    try {
      const { base64, mimeType } = await compressImage(file);
      const preview = `data:${mimeType};base64,${base64}`;
      setReviewImage(preview);
      setUploadImage({ base64, mimeType });

      const res = await fetch("/api/extract", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          imageBase64: base64,
          mimeType,
          ...(activeMemberId ? { memberId: activeMemberId } : {}),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Extraction failed.");
      }
      setDraft(json as ExtractedDocument);
    } catch (e) {
      setExtractError(e instanceof Error ? e.message : "Extraction failed.");
      setReviewImage(null);
      setDraft(null);
      setUploadImage(null);
    } finally {
      setExtracting(false);
    }
  }

  async function handleConfirmSave(edited: ExtractedDocument) {
    setSaving(true);
    try {
      let saved: Document;
      if (currentUser) {
        // Persist through /api/documents so member_id is resolved server-side.
        const res = await fetch("/api/documents", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({
            documentType: edited.document_type,
            title: deriveTitle(edited.document_type),
            documentDate: edited.document_date,
            doctorOrLabName: edited.doctor_or_lab_name,
            diagnosisOrSummary: edited.diagnosis_or_summary,
            imageUrl: reviewImage,
            extractedJson: edited as unknown as Record<string, unknown>,
            confidenceNote: edited.confidence_note,
            hasDoctorSignature: edited.has_doctor_signature,
            fileMimeType: uploadImage?.mimeType ?? null,
            ...(activeMemberId ? { memberId: activeMemberId } : {}),
            ...(edited.clinical_codes && edited.clinical_codes.length
              ? { clinicalCodes: edited.clinical_codes }
              : {}),
            ...(edited.follow_up_date ? { followUpDate: edited.follow_up_date } : {}),
            medications: edited.medications.map((m) => ({
              name: m.name,
              dosage: m.dosage,
              frequency: m.frequency,
              duration: m.duration,
              ...(m.generic_salt ? { genericSalt: m.generic_salt } : {}),
            })),
            labResults: edited.lab_results.map((l) => ({
              testName: l.test_name,
              value: l.value,
              unit: l.unit,
              referenceRange: l.reference_range,
              status: l.status,
              testDate: edited.document_date ?? null,
            })),
          }),
        });
        const json = (await res.json().catch(() => null)) as {
          document?: Document;
          error?: string;
        } | null;
        if (!res.ok || !json?.document) {
          throw new Error(json?.error || "Failed to save record.");
        }
        saved = json.document;
      } else {
        saved = await saveRecord({
          documentType: edited.document_type,
          title: deriveTitle(edited.document_type),
          documentDate: edited.document_date,
          doctorOrLabName: edited.doctor_or_lab_name,
          diagnosisOrSummary: edited.diagnosis_or_summary,
          imageUrl: reviewImage,
          extractedJson: edited as unknown as Record<string, unknown>,
          confidenceNote: edited.confidence_note,
          source: "upload",
          userId: null,
          fileMimeType: uploadImage?.mimeType ?? null,
          verificationStatus: computeVerificationStatus(edited),
          medications: edited.medications.map((m) => ({
            name: m.name,
            dosage: m.dosage,
            frequency: m.frequency,
            duration: m.duration,
          })),
          labResults: edited.lab_results.map((l) => ({
            testName: l.test_name,
            value: l.value,
            unit: l.unit,
            referenceRange: l.reference_range,
            status: l.status,
            testDate: edited.document_date ?? null,
          })),
        });
      }

      if (currentUser && uploadImage && saved.id) {
        try {
          const res = await fetch(`/api/documents/${saved.id}/file`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              imageBase64: uploadImage.base64,
              mimeType: uploadImage.mimeType,
              ...(activeMemberId ? { memberId: activeMemberId } : {}),
            }),
          });
          if (res.ok) {
            const data = (await res.json()) as { b2_object_key?: string };
            saved.b2ObjectKey = data.b2_object_key;
          }
        } catch {
          // B2 upload is best-effort; the record is already saved.
        }
      }

      setDocuments((prev) => [saved, ...prev]);
      setDraft(null);
      setReviewImage(null);
      setUploadImage(null);
      setExtractError(null);
      setView("atlas");
      pushToast("Record verified & locked to 3D Health Atlas", "success");
    } catch (e) {
      setExtractError(e instanceof Error ? e.message : "Failed to save record.");
    } finally {
      setSaving(false);
    }
  }

  async function handleLogout() {
    await fetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    window.location.href = "/login";
  }

  async function handleSaveManualMed(data: {
    name: string;
    dosage: string;
    takenAt: string;
    notes: string;
  }) {
    if (!currentUser) {
      pushToast("Sign in to log medicines to your account", "info");
      return;
    }
    setManualSaving(true);
    try {
      const res = await fetch("/api/medications", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name: data.name,
          dosage: data.dosage || null,
          takenAt: new Date(data.takenAt).toISOString(),
          notes: data.notes || null,
          ...(activeMemberId ? { memberId: activeMemberId } : {}),
        }),
      });
      const json = (await res.json().catch(() => null)) as {
        medication?: Medication;
        error?: string;
      } | null;
      if (!res.ok || !json?.medication) {
        throw new Error(json?.error || "Failed to save medicine log.");
      }
      setManualMeds((prev) => [json.medication as Medication, ...prev]);
      setShowManualMed(false);
      pushToast(`Logged ${json.medication.name}`, "success");
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : "Failed to save medicine log.");
    } finally {
      setManualSaving(false);
    }
  }

  // ---- Family profile switching ----
  function handleMemberClick(member: FamilyMember) {
    if (member.has_pin && !unlockedMemberIds.includes(member.id)) {
      setPinTarget(member);
      setPinInput("");
      setPinError(null);
      return;
    }
    setActiveMemberId(member.id);
    setSelected(null);
    setActiveOrgan(null);
    setActiveDate(null);
    setActiveCategory("all");
    pushToast(`Switched to ${member.name}'s vault`, "info");
  }

  async function handleVerifyPin(e: React.FormEvent) {
    e.preventDefault();
    if (!pinTarget) return;
    if (!/^\d{4}$/.test(pinInput)) {
      setPinError("Enter the 4-digit PIN.");
      return;
    }
    setPinBusy(true);
    setPinError(null);
    try {
      const res = await fetch("/api/family/verify-pin", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ memberId: pinTarget.id, pin: pinInput }),
      });
      const json = (await res.json().catch(() => null)) as {
        ok?: boolean;
        error?: string;
      } | null;
      if (!res.ok || !json?.ok) {
        setPinError(json?.error || "Incorrect PIN.");
        return;
      }
      setUnlockedMemberIds((prev) =>
        prev.includes(pinTarget.id) ? prev : [...prev, pinTarget.id],
      );
      setActiveMemberId(pinTarget.id);
      setSelected(null);
      setActiveOrgan(null);
      setActiveDate(null);
      setActiveCategory("all");
      pushToast(`Unlocked ${pinTarget.name}'s vault`, "success");
      setPinTarget(null);
    } catch {
      setPinError("Could not verify PIN. Please try again.");
    } finally {
      setPinBusy(false);
    }
  }

  function openAddMember() {
    setAddName("");
    setAddRelation("Parent");
    setAddDob("");
    setAddPin("");
    setAddError(null);
    setShowAddMember(true);
  }

  async function handleAddMember(e: React.FormEvent) {
    e.preventDefault();
    const name = addName.trim();
    if (!name) {
      setAddError("Name is required.");
      return;
    }
    if (addPin && !/^\d{4}$/.test(addPin)) {
      setAddError("PIN must be exactly 4 digits.");
      return;
    }
    setAddBusy(true);
    setAddError(null);
    try {
      const res = await fetch("/api/family", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          name,
          relation: addRelation,
          ...(addDob ? { dob: addDob } : {}),
          ...(addPin ? { pin: addPin } : {}),
        }),
      });
      const json = (await res.json().catch(() => null)) as
        | (FamilyMember & { error?: string })
        | null;
      if (!res.ok || !json || !json.id) {
        setAddError(json?.error || "Could not add family member.");
        return;
      }
      setShowAddMember(false);
      await fetchFamily();
      setUnlockedMemberIds((prev) => (prev.includes(json.id) ? prev : [...prev, json.id]));
      setActiveMemberId(json.id);
      setSelected(null);
      setActiveOrgan(null);
      setActiveDate(null);
      setActiveCategory("all");
      pushToast(`Added ${json.name} and switched profile`, "success");
    } catch {
      setAddError("Something went wrong. Please try again.");
    } finally {
      setAddBusy(false);
    }
  }

  function handleSelectDate(date: string | null, organ: OrganKey | null) {
    setActiveDate(date);
    setActiveOrgan(organ);
  }

  function resetAtlasFilters() {
    setActiveOrgan(null);
    setActiveDate(null);
    setActiveCategory("all");
  }

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setSearchOpen(true);
      }
      if (e.key === "Escape") {
        setSearchOpen(false);
        setShowErasure(false);
        setShowAddMember(false);
        setPinTarget(null);
        setSelected(null);
      }
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  useEffect(() => {
    if (searchOpen) {
      const t = window.setTimeout(() => searchInputRef.current?.focus(), 40);
      return () => window.clearTimeout(t);
    }
  }, [searchOpen]);

  const searchMatches = useMemo(() => {
    const term = searchQuery.toLowerCase().trim();
    if (!term) return reports.slice(0, 6);
    return reports
      .filter((r) =>
        [r.title, r.hospital, r.doctor, ORGAN_META[r.organ].label, r.keyMetric]
          .join(" ")
          .toLowerCase()
          .includes(term),
      )
      .slice(0, 6);
  }, [reports, searchQuery]);

  const currentVital = vitalValues.find((v) => v.key === vitalKey) ?? null;

  const vitalRangeState = useMemo(() => {
    if (!currentVital) return null;
    const val = parseFloat(vitalInput);
    if (Number.isNaN(val)) return null;
    if (val >= currentVital.minNormal && val <= currentVital.maxNormal) {
      return {
        cls: "p-3.5 rounded-2xl text-xs font-medium bg-[#ECFDF5] text-[#059669] border border-emerald-200",
        text: `${val} ${currentVital.unit} is within normal clinical range (${currentVital.normalText}).`,
      };
    }
    if (val > currentVital.maxNormal * 1.15 || val < currentVital.minNormal * 0.85) {
      return {
        cls: "p-3.5 rounded-2xl text-xs font-medium bg-[#FEF2F2] text-[#DC2626] border border-red-200",
        text: `${val} ${currentVital.unit} is significantly out of range. Flagging for doctor review.`,
      };
    }
    return {
      cls: "p-3.5 rounded-2xl text-xs font-medium bg-[#FFFBEB] text-[#D97706] border border-amber-200",
      text: `${val} ${currentVital.unit} is slightly outside normal range (${currentVital.normalText}).`,
    };
  }, [vitalInput, currentVital]);

  function saveLocalVital() {
    if (!currentVital) return;
    const val = parseFloat(vitalInput);
    if (Number.isNaN(val)) return;
    setVitalValues((prev) =>
      prev.map((v) =>
        v.key === currentVital.key
          ? {
              ...v,
              values: [...v.values, val].slice(-7),
              labels: [...v.labels, "Now"].slice(-7),
              latestDisplay: `${val}${v.unit ? ` ${v.unit}` : ""}`,
              yMin: Math.min(v.yMin, val),
              yMax: Math.max(v.yMax, val),
            }
          : v,
      ),
    );
    pushToast(`Logged ${currentVital.label}: ${val} ${currentVital.unit} (this session only)`, "success");
  }

  function exportFhirBundle() {
    const blob = new Blob(
      [
        JSON.stringify(
          {
            resourceType: "Bundle",
            patient: currentUser
              ? { name: currentUser.name, user_id: currentUser.user_id }
              : patient,
            records: reports,
          },
          null,
          2,
        ),
      ],
      { type: "application/json" },
    );
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `medilog-${patientName.toLowerCase().replace(/\s+/g, "-")}-fhir.json`;
    a.click();
    URL.revokeObjectURL(a.href);
    pushToast("FHIR / JSON clinical bundle exported", "success");
  }

  const activeMedOrPatient = currentUser?.user_id ?? (patient ? patient.id : undefined);

  // Left sidebar nav definition.
  const navItems: { id: ViewId; label: string; icon: React.ReactNode }[] = [
    { id: "atlas", label: "Health Atlas", icon: <User className="w-4 h-4" /> },
    { id: "review", label: "Review Upload", icon: <FileText className="w-4 h-4" /> },
    { id: "today", label: "Today & Meds", icon: <Pill className="w-4 h-4" /> },
    { id: "vitals", label: "Vitals & Trends", icon: <Activity className="w-4 h-4" /> },
    { id: "privacy", label: "Privacy & DPDP", icon: <ShieldCheck className="w-4 h-4" /> },
  ];

  return (
    <>
      <input
        ref={fileInputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleFileSelected(file);
          e.target.value = "";
        }}
      />

      {isMobile && (
        <MediLogMobile
          members={members}
          activeMemberId={activeMemberId}
          activeMemberName={activeMemberName}
          unlockedMemberIds={unlockedMemberIds}
          onSelectMember={handleMemberClick}
          onOpenAddMember={openAddMember}
          onOpenUpload={() => fileInputRef.current?.click()}
          onOpenShare={() => setShowShare(true)}
          onExportExcel={() => {
            exportToExcel(
              activeMemberName,
              memberDocuments,
              memberMedications,
              memberLabResults,
            );
            pushToast("Excel workbook exported", "success");
          }}
          onExportJson={() => {
            exportToStructuredJson(
              activeMemberName,
              memberDocuments,
              memberMedications,
              memberLabResults,
            );
            pushToast("Structured JSON exported", "success");
          }}
          onSignOut={handleLogout}
          documents={memberDocuments}
          medications={memberMedications}
          labResults={memberLabResults}
          selectedOrgan={activeOrgan}
          onSelectOrgan={(organ) => {
            if (!organ) {
              setActiveOrgan(null);
            } else if ((ORGAN_KEYS as string[]).includes(organ)) {
              setActiveOrgan(organ as OrganKey);
            }
          }}
          onOpenReport={(doc) => setSelected(doc as Document)}
        />
      )}

      {!isMobile && (
    <div className="min-h-screen flex flex-col bg-[#F5F7F8] text-[#0F172A] fade-in">
      {/* ===================== TOP GLASS HEADER ===================== */}
      <header className="sticky top-0 z-40 h-[60px] glass-header border-b border-[#E2E8F0] px-4 lg:px-6 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={() => setView("atlas")}
            className="flex items-center gap-2.5 group focus:outline-none shrink-0"
          >
            <div className="w-8 h-8 rounded-lg bg-[#0B4F4A] group-hover:bg-[#0F766E] text-white flex items-center justify-center transition shadow-sm">
              <HeartPulse className="w-4 h-4 text-teal-100" />
            </div>
            <span className="font-display font-bold text-[17px] tracking-tight text-[#0F172A]">
              MediLog
            </span>
          </button>
          <span className="hidden sm:inline text-[#CBD5E1]">/</span>
          <span className="hidden sm:inline text-xs font-semibold text-[#475569] truncate">
            {VIEW_TITLES[view]}
          </span>
        </div>

        <div className="flex items-center gap-1 bg-[#F1F5F9] p-1 rounded-full border border-[#E2E8F0]/80 shrink-0 overflow-x-auto no-scrollbar max-w-[58vw] sm:max-w-none">
          {members.length > 0 ? (
            members.map((member) => {
              const isActive = member.id === activeMemberId;
              const locked = member.has_pin && !unlockedMemberIds.includes(member.id);
              return (
                <button
                  key={member.id}
                  type="button"
                  onClick={() => handleMemberClick(member)}
                  title={`${member.name}${member.relation ? ` · ${member.relation}` : ""}`}
                  className={`px-3.5 py-1 rounded-full text-xs transition flex items-center gap-1.5 whitespace-nowrap ${
                    isActive
                      ? "font-semibold bg-white text-[#0F172A] shadow-sm"
                      : "font-medium text-[#475569] hover:text-[#0F172A]"
                  }`}
                >
                  <span
                    className={`w-2 h-2 rounded-full ${isActive ? "bg-[#059669]" : "bg-[#94A3B8]"}`}
                  />
                  <span className="max-w-[90px] truncate">{member.name}</span>
                  {locked && <Lock className="w-3 h-3 text-[#94A3B8]" />}
                </button>
              );
            })
          ) : (
            <span className="px-3.5 py-1 rounded-full text-xs font-semibold bg-white text-[#0F172A] shadow-sm transition flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-[#059669]" />
              <span className="hidden sm:inline max-w-[150px] truncate">{patientName}</span>
              <span className="sm:hidden">{currentUser ? "Self" : "Demo"}</span>
            </span>
          )}
          {currentUser && (
            <button
              type="button"
              onClick={openAddMember}
              title="Add family member"
              className="px-2.5 py-1 rounded-full text-xs font-semibold text-[#0F766E] hover:bg-white transition flex items-center gap-0.5 whitespace-nowrap"
            >
              <Plus className="w-3 h-3" />
              Add
            </button>
          )}
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            title="Global Search (⌘K)"
            className="hidden md:flex items-center gap-2 h-9 px-3 rounded-xl bg-[#F8FAFC] hover:bg-slate-100 border border-[#E2E8F0] text-xs text-[#64748B] transition"
          >
            <Search className="w-3.5 h-3.5 text-[#94A3B8]" />
            <span>Search vault...</span>
            <kbd className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-white border border-[#E2E8F0] text-[#64748B]">
              ⌘K
            </kbd>
          </button>

          <button
            type="button"
            onClick={() => fileInputRef.current?.click()}
            className="h-9 px-3.5 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-xs font-semibold transition shadow-sm flex items-center gap-1.5"
          >
            <Plus className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">Upload Report</span>
          </button>

          {currentUser ? (
            <button
              type="button"
              onClick={handleLogout}
              title="Sign out"
              className="h-9 px-2.5 rounded-xl text-xs font-medium text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100 transition"
            >
              Sign out
            </button>
          ) : (
            <Link
              href="/login"
              className="h-9 px-2.5 rounded-xl text-xs font-medium text-[#64748B] hover:text-[#0F172A] hover:bg-slate-100 transition flex items-center"
            >
              Sign in
            </Link>
          )}
        </div>
      </header>

      {/* ===================== BODY ===================== */}
      <div className="flex-1 flex min-h-[calc(100vh-60px)]">
        {/* LEFT RAIL */}
        <aside className="hidden lg:flex flex-col w-[220px] shrink-0 bg-white border-r border-[#E2E8F0] p-3.5 justify-between sticky top-[60px] h-[calc(100vh-60px)]">
          <nav className="space-y-1">
            <p className="px-3 pt-2 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-[#94A3B8]">
              Clinical Vault
            </p>
            {navItems.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setView(item.id)}
                className={`w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-[13px] transition ${
                  view === item.id
                    ? "font-semibold bg-[#F0FDFA] text-[#0F766E]"
                    : "font-medium text-[#475569] hover:bg-[#F8FAFC] hover:text-[#0F172A]"
                }`}
              >
                <span className="flex items-center gap-2.5">
                  {item.icon}
                  {item.label}
                </span>
                {item.id === "review" && draft && (
                  <span className="font-mono text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-[#FFFBEB] text-[#D97706] border border-amber-200">
                    1
                  </span>
                )}
                {item.id === "atlas" && view === item.id && (
                  <span className="w-1.5 h-1.5 rounded-full bg-[#0F766E]" />
                )}
              </button>
            ))}
          </nav>

          <div className="p-3.5 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0]">
            <div className="flex items-center justify-between mb-1.5">
              <span className="text-[11px] font-semibold text-[#0F172A]">Telegram Sync</span>
              <span className="w-2 h-2 rounded-full bg-[#059669]" />
            </div>
            <p className="text-[11px] text-[#64748B] leading-snug">
              Forward PDFs to{" "}
              <span className="font-mono text-[#0F766E]">@MediLogBot</span> for instant OCR.
            </p>
            <p className="mt-2 text-[10px] font-mono text-[#94A3B8]">
              {dataSource === "supabase" ? "Supabase · live" : "Seeded demo data"}
            </p>
          </div>
        </aside>

        {/* MAIN */}
        <main className="flex-1 flex flex-col min-w-0 pb-24 lg:pb-8">
          {/* Disclaimer strip */}
          <div className="bg-[#F8FAFC] border-b border-[#E2E8F0] px-4 lg:px-6 py-2 flex items-center gap-2.5 text-[11px] text-[#64748B]">
            <ShieldCheck className="w-3.5 h-3.5 text-[#0F766E] shrink-0" />
            <p className="truncate sm:whitespace-normal">
              <span className="font-semibold text-[#475569]">
                Reference only — not medical advice.
              </span>{" "}
              Verify AI-extracted values &amp; dosages with a qualified doctor.
            </p>
          </div>

          {(loadError || extractError) && (
            <div className="mx-4 lg:mx-6 mt-4 flex items-start gap-3 rounded-xl border border-red-200 bg-red-50 px-4 py-3">
              <p className="flex-1 text-sm text-red-700">{loadError ?? extractError}</p>
              <button
                type="button"
                onClick={() => {
                  setLoadError(null);
                  setExtractError(null);
                }}
                className="text-red-400 hover:text-red-600"
                aria-label="Dismiss error"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          )}

          {loading ? (
            <div className="flex-1 flex items-center justify-center gap-2 text-slate-400 py-24">
              <Loader2 className="w-5 h-5 animate-spin" />
              <span className="text-sm">Loading your vault…</span>
            </div>
          ) : (
            <>
              {/* ===================== VIEW: ATLAS ===================== */}
              {view === "atlas" && (
                <section className="flex-1 flex flex-col justify-between fade-in">
                  <div className="px-4 lg:px-5 pt-4 max-w-[1460px] w-full mx-auto">
                    <AskVaultBar
                      memberName={activeMemberName}
                      documents={memberDocuments}
                      medications={memberMedications}
                      labResults={memberLabResults}
                    />
                  </div>
                  <div className="p-4 lg:p-5 max-w-[1460px] w-full mx-auto flex-1 grid lg:grid-cols-12 gap-5 items-stretch">
                    <div className="lg:col-span-6 bg-white rounded-3xl border border-[#E2E8F0] card-shadow p-3.5 flex flex-col">
                      <Anatomy3D
                        activeOrgan={activeOrgan}
                        availableOrgans={availableOrgans}
                        onSelectOrgan={setActiveOrgan}
                        onResetFilters={() => {
                          setActiveOrgan(null);
                          setActiveDate(null);
                        }}
                      />
                    </div>

                    <div className="lg:col-span-6 flex flex-col gap-3.5">
                      <div className="bg-white rounded-3xl border border-[#E2E8F0] card-shadow p-4 sm:p-5">
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                          <div>
                            <h2 className="font-display font-bold text-base text-[#0F172A] tracking-tight">
                              {activeOrgan ? ORGAN_META[activeOrgan].label : "All Systems"} ·{" "}
                              {filteredReports.length} Report
                              {filteredReports.length === 1 ? "" : "s"}
                            </h2>
                            <p className="text-xs text-[#64748B] mt-0.5">
                              Select any 3D organ or timeline date to focus records
                            </p>
                          </div>
                          <div className="flex items-center gap-1.5">
                            {activeDate && (
                              <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-[#F0FDFA] border border-[#CCFBF1] text-[#0F766E] text-xs font-medium">
                                <span className="font-mono text-[11px]">
                                  {formatDate(activeDate)}
                                </span>
                                <button
                                  type="button"
                                  onClick={() => setActiveDate(null)}
                                  className="hover:text-[#0B4F4A] font-bold ml-0.5"
                                >
                                  ×
                                </button>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="flex flex-wrap items-center gap-1.5">
                          <button
                            type="button"
                            onClick={() => setActiveCategory("all")}
                            className={`px-3 py-1.5 rounded-xl text-xs transition ${
                              activeCategory === "all"
                                ? "font-semibold bg-[#0F766E] text-white"
                                : "font-medium bg-[#F8FAFC] text-[#475569] border border-[#E2E8F0] hover:bg-slate-100"
                            }`}
                          >
                            All
                          </button>
                          {(Object.keys(CATEGORY_META) as ReportCategory[]).map((cat) => (
                            <button
                              key={cat}
                              type="button"
                              onClick={() => setActiveCategory(cat)}
                              className={`px-3 py-1.5 rounded-xl text-xs transition flex items-center gap-1.5 ${
                                activeCategory === cat
                                  ? "font-semibold bg-[#0F766E] text-white"
                                  : "font-medium bg-[#F8FAFC] text-[#475569] border border-[#E2E8F0] hover:bg-slate-100"
                              }`}
                            >
                              <span
                                className="w-2 h-2 rounded-full"
                                style={{ backgroundColor: CATEGORY_META[cat].color }}
                              />
                              {cat === "lab"
                                ? "Lab"
                                : cat === "rx"
                                  ? "Prescription"
                                  : cat === "imaging"
                                    ? "Imaging"
                                    : "Other"}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="space-y-2.5 max-h-[415px] overflow-y-auto pr-1">
                        {filteredReports.length === 0 ? (
                          <div className="bg-white rounded-2xl border border-dashed border-[#CBD5E1] p-8 text-center">
                            <p className="text-sm font-semibold text-[#0F172A]">
                              No matching clinical records
                            </p>
                            <p className="text-xs text-[#64748B] mt-1">
                              Clear your organ, category, or timeline date filter.
                            </p>
                            <button
                              type="button"
                              onClick={resetAtlasFilters}
                              className="mt-3 px-3.5 py-1.5 rounded-xl bg-[#F0FDFA] text-[#0F766E] text-xs font-semibold"
                            >
                              Reset Filters
                            </button>
                          </div>
                        ) : (
                          filteredReports.map((r) => {
                            const cat = CATEGORY_META[r.category];
                            return (
                              <article
                                key={r.id}
                                onClick={() => setSelected(r.document)}
                                className="group relative bg-white rounded-2xl border border-[#E2E8F0] hover:border-[#0F766E]/55 card-shadow p-4 pl-5 cursor-pointer transition-all overflow-hidden"
                              >
                                <div
                                  className="absolute left-0 top-0 bottom-0 w-1"
                                  style={{ backgroundColor: cat.color }}
                                />
                                <div className="flex items-start justify-between gap-2.5">
                                  <div className="min-w-0">
                                    <div className="flex items-center gap-2">
                                      <span
                                        className={`w-2 h-2 rounded-full shrink-0 ${
                                          r.status === "flagged"
                                            ? "bg-[#D97706]"
                                            : "bg-[#059669]"
                                        }`}
                                      />
                                      <h3 className="font-display font-semibold text-sm text-[#0F172A] group-hover:text-[#0F766E] transition truncate">
                                        {r.title}
                                      </h3>
                                    </div>
                                    <p className="text-xs text-[#64748B] mt-0.5 truncate">
                                      {r.hospital}
                                    </p>
                                  </div>
                                  <span className="font-mono text-[11px] text-[#475569] bg-[#F8FAFC] border border-[#E2E8F0] px-2 py-0.5 rounded-md shrink-0">
                                    {r.displayDate}
                                  </span>
                                </div>
                                <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
                                  <span
                                    className={`font-mono text-[11px] font-semibold px-2.5 py-0.5 rounded-lg border ${
                                      r.status === "critical"
                                        ? "bg-[#FEF2F2] text-[#DC2626] border-red-200"
                                        : r.status === "flagged"
                                          ? "bg-[#FFFBEB] text-[#D97706] border-amber-200"
                                          : "bg-[#F8FAFC] text-[#0F172A] border-[#E2E8F0]"
                                    }`}
                                  >
                                    {r.keyMetric}
                                  </span>
                                  <span className="text-[10px] font-semibold text-[#475569] bg-slate-100 px-2 py-0.5 rounded-full">
                                    {ORGAN_META[r.organ].label}
                                  </span>
                                </div>
                              </article>
                            );
                          })
                        )}
                      </div>
                    </div>
                  </div>

                  <AtlasTimeline
                    reports={reports.map((r) => ({
                      ...r,
                      memberId: r.document.memberId ?? null,
                    }))}
                    activeMemberId={activeMemberId}
                    selectedDate={activeDate}
                    selectedReportId={selected?.id ?? null}
                    onSelectDate={(date) => {
                      setActiveDate(date);
                      if (!date) return;
                      const match = reports.find((r) => r.date === date);
                      if (match) setActiveOrgan(match.organ);
                    }}
                    onSelectReport={(report) => {
                      const doc = (report as { document?: Document } | null)?.document;
                      if (doc) setSelected(doc);
                    }}
                  />
                </section>
              )}

              {/* ===================== VIEW: REVIEW ===================== */}
              {view === "review" && (
                <section className="p-4 lg:p-8 max-w-[1360px] w-full mx-auto fade-in">
                  <div className="flex flex-wrap items-center justify-between gap-3 mb-5">
                    <div>
                      <h2 className="font-display font-bold text-xl text-[#0F172A] tracking-tight">
                        Review Pending Upload
                      </h2>
                      <p className="text-xs text-[#64748B] mt-0.5">
                        Verify AI-extracted fields against the original prescription before locking
                        to the vault.
                      </p>
                    </div>
                    <span className="font-mono text-[11px] font-medium px-3 py-1 rounded-full bg-[#F0FDFA] text-[#0F766E] border border-[#CCFBF1]">
                      OCR Engine · Gemini Flash
                    </span>
                  </div>

                  <div className="flex lg:hidden bg-slate-100 p-1 rounded-xl mb-4">
                    <button
                      type="button"
                      onClick={() => setMobileReviewTab("doc")}
                      className={`flex-1 h-9 rounded-lg text-xs font-semibold transition ${
                        mobileReviewTab === "doc"
                          ? "bg-white text-slate-900 shadow-sm"
                          : "text-slate-500"
                      }`}
                    >
                      Original Document
                    </button>
                    <button
                      type="button"
                      onClick={() => setMobileReviewTab("fields")}
                      className={`flex-1 h-9 rounded-lg text-xs font-semibold transition ${
                        mobileReviewTab === "fields"
                          ? "bg-white text-slate-900 shadow-sm"
                          : "text-slate-500"
                      }`}
                    >
                      Verify Fields
                    </button>
                  </div>

                  <div className="grid lg:grid-cols-12 gap-6 items-start">
                    <div
                      className={`lg:col-span-6 bg-white rounded-3xl border border-[#E2E8F0] card-shadow p-5 flex-col ${
                        mobileReviewTab === "doc" ? "flex" : "hidden lg:flex"
                      }`}
                    >
                      <div className="flex items-center justify-between mb-3 pb-3 border-b border-[#E2E8F0]">
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-semibold text-[#0F172A]">
                            {reviewImage ? "Uploaded document" : "No document attached"}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={() => fileInputRef.current?.click()}
                          className="flex items-center gap-1.5 h-8 px-3 rounded-lg bg-[#0F766E] hover:bg-[#0D655E] text-white text-xs font-semibold transition"
                        >
                          <Upload className="w-3.5 h-3.5" />
                          Choose file
                        </button>
                      </div>
                      <div className="overflow-auto rounded-2xl bg-[#F1F5F9] border border-[#E2E8F0] p-5 min-h-[430px] flex items-center justify-center">
                        {reviewImage ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img
                            src={reviewImage}
                            alt="Uploaded document"
                            className="max-h-[60vh] w-full rounded-xl object-contain bg-white shadow-md border border-slate-200 p-2"
                          />
                        ) : (
                          <div className="text-center max-w-sm">
                            <div className="mx-auto w-12 h-12 rounded-2xl bg-[#F0FDFA] border border-[#CCFBF1] text-[#0F766E] flex items-center justify-center">
                              <Upload className="w-5 h-5" />
                            </div>
                            <p className="text-sm font-semibold text-[#0F172A] mt-3">
                              Upload a prescription or lab report
                            </p>
                            <p className="text-xs text-[#64748B] mt-1 leading-relaxed">
                              JPEG, PNG or WebP. You can also forward PDFs &amp; photos to the
                              Telegram bot for instant OCR.
                            </p>
                            <button
                              type="button"
                              onClick={() => fileInputRef.current?.click()}
                              className="mt-4 h-10 px-5 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-xs font-semibold transition"
                            >
                              Select image
                            </button>
                          </div>
                        )}
                      </div>
                    </div>

                    <div
                      className={`lg:col-span-6 bg-white rounded-3xl border border-[#E2E8F0] card-shadow p-6 flex-col gap-5 ${
                        mobileReviewTab === "fields" ? "flex" : "hidden lg:flex"
                      }`}
                    >
                      {draft ? (
                        <>
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-widest text-[#94A3B8] mb-2.5">
                              Extracted Draft
                            </p>
                            <div className="grid sm:grid-cols-2 gap-3">
                              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                                <p className="text-[11px] text-[#64748B] mb-1">Document type</p>
                                <p className="text-xs font-semibold text-[#0F172A] capitalize">
                                  {draft.document_type.replace("_", " ")}
                                </p>
                              </div>
                              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0]">
                                <p className="text-[11px] text-[#64748B] mb-1">Document date</p>
                                <p className="text-xs font-semibold text-[#0F172A]">
                                  {formatDate(draft.document_date)}
                                </p>
                              </div>
                              <div className="p-3 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] sm:col-span-2">
                                <p className="text-[11px] text-[#64748B] mb-1">
                                  Provider / Lab
                                </p>
                                <p className="text-xs font-semibold text-[#0F172A]">
                                  {draft.doctor_or_lab_name ?? "—"}
                                </p>
                              </div>
                            </div>
                          </div>
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-widest text-[#94A3B8] mb-2.5">
                              Extracted Medicines ({draft.medications.length})
                            </p>
                            <div className="space-y-3">
                              {draft.medications.length === 0 && (
                                <p className="text-xs text-[#64748B]">No medications extracted.</p>
                              )}
                              {draft.medications.map((m, i) => (
                                <div
                                  key={i}
                                  className="p-3.5 rounded-2xl border border-[#E2E8F0] bg-white"
                                >
                                  <p className="text-xs font-semibold text-[#0F172A]">
                                    {m.name || "Medicine"}
                                  </p>
                                  <p className="text-[11px] text-[#64748B] mt-0.5">
                                    {[m.dosage, m.frequency, m.duration]
                                      .filter(Boolean)
                                      .join(" · ") || "—"}
                                  </p>
                                </div>
                              ))}
                            </div>
                          </div>
                          <div className="pt-4 border-t border-[#E2E8F0] flex flex-wrap items-center justify-between gap-3">
                            <span className="text-xs font-medium text-[#D97706]">
                              Review &amp; confirm every field in the open review form
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setDraft(null);
                                setReviewImage(null);
                                setUploadImage(null);
                              }}
                              className="h-10 px-4 rounded-xl border border-[#E2E8F0] bg-white hover:bg-slate-50 text-xs font-semibold text-[#0F172A] transition"
                            >
                              Discard Draft
                            </button>
                          </div>
                        </>
                      ) : (
                        <div className="space-y-4">
                          <div>
                            <p className="text-[10px] font-semibold uppercase tracking-widest text-[#94A3B8] mb-2">
                              Recent uploads
                            </p>
                            {memberDocuments.length === 0 ? (
                              <p className="text-xs text-[#64748B]">
                                No records yet. Upload your first document to get started.
                              </p>
                            ) : (
                              <ul className="divide-y divide-[#E2E8F0]">
                                {memberDocuments.slice(0, 6).map((d) => (
                                  <li
                                    key={d.id}
                                    className="py-3 flex items-center justify-between gap-3"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => setSelected(d)}
                                      className="text-left min-w-0"
                                    >
                                      <p className="text-xs font-semibold text-[#0F172A] truncate">
                                        {d.title ?? d.documentType}
                                      </p>
                                      <p className="text-[11px] text-[#64748B] truncate">
                                        {d.doctorOrLabName ?? "Unknown provider"} ·{" "}
                                        {formatDate(d.documentDate)}
                                      </p>
                                    </button>
                                    <VerificationBadge status={d.verificationStatus} />
                                  </li>
                                ))}
                              </ul>
                            )}
                          </div>
                          {!currentUser && (
                            <div className="p-4 rounded-2xl bg-[#FFFBEB] border border-amber-200 flex flex-wrap items-center justify-between gap-2">
                              <p className="text-xs text-[#92400E]">
                                You&apos;re browsing demo mode. Sign in to save uploads to your
                                own vault.
                              </p>
                              <button
                                type="button"
                                onClick={handleLoadDemo}
                                className="text-xs font-semibold text-[#0F766E] hover:underline"
                              >
                                Reload demo data
                              </button>
                            </div>
                          )}
                        </div>
                      )}
                    </div>
                  </div>
                </section>
              )}

              {/* ===================== VIEW: TODAY & MEDS ===================== */}
              {view === "today" && (
                <section className="p-4 lg:p-8 max-w-[1100px] w-full mx-auto fade-in space-y-6">
                  {duplicateMedWarnings.length > 0 && (
                    <div className="rounded-2xl border border-amber-300 bg-amber-50 px-4 py-3.5">
                      <p className="text-sm font-semibold text-amber-900">
                        ⚠️ Possible duplicate medicine salt detected
                      </p>
                      <ul className="mt-1.5 space-y-1 text-xs text-amber-800">
                        {duplicateMedWarnings.map((w) => (
                          <li key={w.salt}>
                            <span className="font-semibold">{w.salt}</span>:{" "}
                            {w.medications.join(", ")} — confirm with your doctor to avoid double dosing.
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {upcomingRetests.length > 0 && (
                    <div className="bg-white rounded-3xl border border-[#E2E8F0] card-shadow px-5 py-4">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-2.5">
                        Upcoming Follow-ups &amp; Retests
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {upcomingRetests.map((r) => (
                          <span
                            key={r.id}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-[#F0FDFA] border border-[#CCFBF1] text-[#0F766E] text-xs font-medium"
                          >
                            <span className="font-mono text-[11px]">{formatDate(r.date)}</span>
                            <span className="text-[#475569]">{r.title}</span>
                          </span>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="grid sm:grid-cols-3 gap-4">
                    <div className="bg-white rounded-3xl border border-[#E2E8F0] card-shadow p-5 flex items-center gap-4">
                      <div className="w-16 h-16 shrink-0 rounded-2xl bg-[#F0FDFA] border border-[#CCFBF1] flex items-center justify-center">
                        <Pill className="w-6 h-6 text-[#0F766E]" />
                      </div>
                      <div>
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                          Active Medications
                        </p>
                        <p className="text-2xl font-mono font-bold text-[#0F172A] mt-0.5">
                          {activeMeds.length}
                        </p>
                        <p className="text-[11px] text-[#059669] font-medium mt-0.5">
                          Across {memberDocuments.length} record{memberDocuments.length === 1 ? "" : "s"}
                        </p>
                      </div>
                    </div>

                    <div className="bg-white rounded-3xl border border-[#E2E8F0] card-shadow p-5 flex flex-col justify-center">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                        Logged Doses
                      </p>
                      <div className="flex items-baseline gap-2 mt-1">
                        <span className="font-mono text-3xl font-bold text-[#0F172A]">
                          {memberManualMeds.length}
                        </span>
                        <span className="text-xs font-semibold text-[#0F766E]">manual logs</span>
                      </div>
                      <p className="text-[11px] text-[#64748B] mt-1">
                        {currentUser ? "Synced to your account" : "Sign in to log doses"}
                      </p>
                    </div>

                    <div className="bg-white rounded-3xl border border-[#E2E8F0] card-shadow p-5 flex flex-col justify-center">
                      <div className="flex items-center justify-between">
                        <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B]">
                          Telegram Nudges
                        </p>
                        <span className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-[#059669] bg-[#ECFDF5] px-2.5 py-0.5 rounded-full">
                          <span className="w-1.5 h-1.5 rounded-full bg-[#059669]" /> Connected
                        </span>
                      </div>
                      <p className="font-mono text-sm font-semibold text-[#0F172A] mt-2">
                        @MediLogBot
                      </p>
                      <p className="text-[11px] text-[#64748B] mt-0.5">
                        Forward prescriptions for instant OCR
                      </p>
                    </div>
                  </div>

                  <div className="bg-white rounded-3xl border border-[#E2E8F0] card-shadow p-6 space-y-5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <h2 className="font-display font-bold text-lg text-[#0F172A]">
                          Medication Schedule
                        </h2>
                        <p className="text-xs text-[#64748B] mt-0.5">
                          Medicines extracted from your saved records
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowManualMed(true)}
                        className="h-9 px-3.5 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-xs font-semibold transition shadow-sm flex items-center gap-1.5"
                      >
                        <Plus className="w-3.5 h-3.5" />
                        Log Medicine Taken
                      </button>
                    </div>

                    {memberDocuments.every((d) => d.medications.length === 0) ? (
                      <div className="rounded-2xl border border-dashed border-[#CBD5E1] p-8 text-center">
                        <p className="text-sm font-semibold text-[#0F172A]">
                          No medications recorded
                        </p>
                        <p className="text-xs text-[#64748B] mt-1">
                          Upload a prescription to extract medicines automatically.
                        </p>
                      </div>
                    ) : (
                      <div className="space-y-3">
                        {memberDocuments.flatMap((d) =>
                          d.medications.map((m) => (
                            <div
                              key={m.id}
                              className="p-4 rounded-2xl border border-[#E2E8F0] bg-[#F8FAFC]/70 flex flex-wrap items-center justify-between gap-3"
                            >
                              <div>
                                <div className="flex items-center gap-2 flex-wrap">
                                  <span className="font-mono text-[11px] font-semibold text-[#0F766E] bg-[#F0FDFA] px-2 py-0.5 rounded">
                                    {m.frequency ?? "As directed"}
                                  </span>
                                  <p className="text-sm font-semibold text-[#0F172A]">
                                    {m.name}{" "}
                                    {m.dosage && (
                                      <span className="font-mono text-xs text-[#475569]">
                                        {m.dosage}
                                      </span>
                                    )}
                                  </p>
                                </div>
                                <p className="text-xs text-[#64748B] mt-1">
                                  {m.duration ? `${m.duration} · ` : ""}
                                  {d.title ?? d.documentType} ·{" "}
                                  {d.doctorOrLabName ?? "Unknown provider"}
                                </p>
                              </div>
                              <div className="flex items-center gap-2">
                                <button
                                  type="button"
                                  onClick={() => setShowManualMed(true)}
                                  className="h-8 px-3.5 rounded-lg bg-[#0F766E] hover:bg-[#0D655E] text-white text-xs font-semibold transition"
                                >
                                  Taken
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setSelected(d)}
                                  className="h-8 px-3 rounded-lg bg-white border border-[#E2E8F0] hover:bg-slate-50 text-[#475569] text-xs font-medium transition"
                                >
                                  View record
                                </button>
                              </div>
                            </div>
                          )),
                        )}
                      </div>
                    )}
                  </div>

                  {memberManualMeds.length > 0 && (
                    <div className="bg-white rounded-3xl border border-[#E2E8F0] card-shadow p-6">
                      <h2 className="flex items-center gap-2 text-sm font-semibold text-[#0F172A]">
                        <Pill className="w-4 h-4 text-[#0F766E]" />
                        Medicine Log
                      </h2>
                      <ul className="mt-3 divide-y divide-[#E2E8F0]">
                        {memberManualMeds.map((m) => (
                          <li
                            key={m.id}
                            className="flex items-start justify-between gap-3 py-2.5"
                          >
                            <div>
                              <p className="font-medium text-sm text-[#0F172A]">{m.name}</p>
                              <p className="text-xs text-[#64748B]">
                                {m.dosage ? `${m.dosage} · ` : ""}
                                Taken {m.takenAt ? formatDateTime(m.takenAt) : "—"}
                              </p>
                              {m.notes && (
                                <p className="mt-0.5 text-[11px] text-[#64748B]">{m.notes}</p>
                              )}
                            </div>
                            <VerificationBadge status={m.verificationStatus} />
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </section>
              )}

              {/* ===================== VIEW: VITALS ===================== */}
              {view === "vitals" && (
                <section className="p-4 lg:p-8 max-w-[1280px] w-full mx-auto fade-in space-y-6">
                  {vitalValues.length === 0 ? (
                    <div className="bg-white rounded-3xl border border-[#E2E8F0] card-shadow p-10 text-center">
                      <FlaskConical className="w-8 h-8 text-[#94A3B8] mx-auto" />
                      <p className="text-sm font-semibold text-[#0F172A] mt-3">
                        No numeric lab results yet
                      </p>
                      <p className="text-xs text-[#64748B] mt-1">
                        Upload a lab report to see vital trends.
                      </p>
                    </div>
                  ) : (
                    <div className="grid lg:grid-cols-12 gap-6 items-start">
                      <div className="lg:col-span-8 space-y-5">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          {vitalValues.map((v) => (
                            <button
                              key={v.key}
                              type="button"
                              onClick={() => setVitalKey(v.key)}
                              className={`text-left p-3.5 rounded-2xl border transition ${
                                vitalKey === v.key
                                  ? "bg-[#F0FDFA] border-[#0F766E] shadow-sm"
                                  : "bg-white border-[#E2E8F0] hover:border-[#CBD5E1]"
                              }`}
                            >
                              <p className="text-[11px] font-medium text-[#64748B] truncate">
                                {v.label}
                              </p>
                              <p className="font-mono text-base font-bold text-[#0F172A] mt-1">
                                {v.latestDisplay}
                              </p>
                              <span
                                className={`inline-block mt-1 text-[10px] font-semibold px-2 py-0.5 rounded-full ${v.badgeClass}`}
                              >
                                {v.badge}
                              </span>
                            </button>
                          ))}
                        </div>

                        {currentVital && (
                          <div className="bg-white rounded-3xl border border-[#E2E8F0] card-shadow p-6">
                            <div className="flex flex-wrap items-start justify-between gap-3 mb-6">
                              <div>
                                <p className="text-xs font-semibold uppercase tracking-wider text-[#64748B]">
                                  {currentVital.label}
                                </p>
                                <div className="flex items-baseline gap-3 mt-1">
                                  <span className="font-mono text-3xl font-bold text-[#0F172A]">
                                    {currentVital.latestDisplay}
                                  </span>
                                  <span
                                    className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${currentVital.badgeClass}`}
                                  >
                                    {currentVital.badge}
                                  </span>
                                </div>
                              </div>
                              <div className="text-right">
                                <span className="text-[11px] text-[#64748B] block">
                                  Normal Reference Band
                                </span>
                                <span className="font-mono text-xs font-semibold text-[#059669]">
                                  {currentVital.normalText}
                                </span>
                              </div>
                            </div>
                            <VitalSparkline series={currentVital} />
                          </div>
                        )}

                        <LabTrendChart documents={memberDocuments} />
                      </div>

                      <div className="lg:col-span-4 bg-white rounded-3xl border border-[#E2E8F0] card-shadow p-6 space-y-5">
                        <div>
                          <h3 className="font-display font-bold text-lg text-[#0F172A]">
                            Quick Vitals Logger
                          </h3>
                          <p className="text-xs text-[#64748B] mt-0.5">
                            Live clinical range validation · session only
                          </p>
                        </div>
                        <div className="space-y-4">
                          <div>
                            <label className="text-[11px] font-semibold uppercase tracking-wider text-[#475569] block mb-1.5">
                              Vital Metric
                            </label>
                            <select
                              value={vitalKey}
                              onChange={(e) => setVitalKey(e.target.value)}
                              className="w-full h-11 px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm font-medium text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
                            >
                              {vitalValues.map((v) => (
                                <option key={v.key} value={v.key}>
                                  {v.label} {v.unit ? `(${v.unit})` : ""}
                                </option>
                              ))}
                            </select>
                          </div>
                          <div>
                            <label className="text-[11px] font-semibold uppercase tracking-wider text-[#475569] block mb-1.5">
                              Measured Value
                            </label>
                            <input
                              type="number"
                              step="0.1"
                              value={vitalInput}
                              onChange={(e) => setVitalInput(e.target.value)}
                              placeholder="Enter reading"
                              className="w-full h-11 px-3.5 rounded-xl border border-[#E2E8F0] bg-white font-mono text-base font-semibold text-[#0F172A] focus:outline-none focus:ring-2 focus:ring-[#0F766E]/20 focus:border-[#0F766E]"
                            />
                          </div>
                          {vitalRangeState ? (
                            <div className={vitalRangeState.cls}>{vitalRangeState.text}</div>
                          ) : (
                            <div className="p-3.5 rounded-2xl text-xs font-medium bg-[#F8FAFC] text-[#64748B] border border-[#E2E8F0]">
                              Enter a numeric reading to validate against the clinical range.
                            </div>
                          )}
                          <button
                            type="button"
                            onClick={saveLocalVital}
                            className="w-full h-11 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-sm font-semibold transition shadow-sm"
                          >
                            Save Reading
                          </button>
                        </div>
                      </div>
                    </div>
                  )}

                  <HealthInsightsPanel
                    memberName={activeMember?.name || "Self"}
                    documents={memberDocuments}
                    labResults={memberLabResults}
                    medications={memberMedications}
                  />
                </section>
              )}

              {/* ===================== VIEW: PRIVACY & DPDP ===================== */}
              {view === "privacy" && (
                <section className="p-4 lg:p-8 max-w-[1060px] w-full mx-auto fade-in space-y-6">
                  <div className="grid md:grid-cols-12 gap-6">
                    <div className="md:col-span-7 bg-white rounded-3xl border border-[#E2E8F0] card-shadow p-6 space-y-5">
                      <div>
                        <h2 className="font-display font-bold text-lg text-[#0F172A]">
                          DPDP Act 2023 Consent Controls
                        </h2>
                        <p className="text-xs text-[#64748B] mt-0.5">
                          Purpose-bound permissions for your health vault.
                        </p>
                      </div>
                      <div className="divide-y divide-[#E2E8F0]">
                        <label className="py-4 flex items-center justify-between gap-4 cursor-pointer">
                          <div>
                            <p className="text-sm font-semibold text-[#0F172A]">
                              Encrypted Record Storage
                            </p>
                            <p className="text-xs text-[#64748B] mt-0.5">
                              Required to retain uploaded PDFs and scans in Backblaze B2.
                            </p>
                          </div>
                          <input
                            type="checkbox"
                            checked={consents.storage}
                            disabled
                            className="w-4 h-4 accent-[#0F766E] cursor-not-allowed"
                          />
                        </label>
                        <label className="py-4 flex items-center justify-between gap-4 cursor-pointer">
                          <div>
                            <p className="text-sm font-semibold text-[#0F172A]">
                              AI Clinical Extraction (OCR)
                            </p>
                            <p className="text-xs text-[#64748B] mt-0.5">
                              Extracts lab metrics and dosages from uploaded documents.
                            </p>
                          </div>
                          <input
                            type="checkbox"
                            checked={consents.ocr}
                            onChange={(e) => {
                              setConsents((c) => ({ ...c, ocr: e.target.checked }));
                              pushToast("AI Extraction consent updated", "info");
                            }}
                            className="w-4 h-4 accent-[#0F766E] cursor-pointer"
                          />
                        </label>
                        <label className="py-4 flex items-center justify-between gap-4 cursor-pointer">
                          <div>
                            <p className="text-sm font-semibold text-[#0F172A]">
                              Telegram Medication Reminders
                            </p>
                            <p className="text-xs text-[#64748B] mt-0.5">
                              Sends updates to your linked Telegram chat.
                            </p>
                          </div>
                          <input
                            type="checkbox"
                            checked={consents.telegram}
                            onChange={(e) => {
                              setConsents((c) => ({ ...c, telegram: e.target.checked }));
                              pushToast("Telegram reminder consent updated", "info");
                            }}
                            className="w-4 h-4 accent-[#0F766E] cursor-pointer"
                          />
                        </label>
                      </div>
                      <div className="pt-3 border-t border-[#E2E8F0] flex flex-wrap gap-3">
                        <button
                          type="button"
                          onClick={exportFhirBundle}
                          className="h-10 px-4 rounded-xl bg-[#F8FAFC] hover:bg-slate-100 border border-[#E2E8F0] text-xs font-semibold text-[#0F172A] transition"
                        >
                          Export FHIR / JSON Bundle
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            exportToExcel(
                              activeMemberName,
                              memberDocuments,
                              memberMedications,
                              memberLabResults,
                            );
                            pushToast("Excel workbook exported", "success");
                          }}
                          className="h-10 px-4 rounded-xl bg-[#F0FDFA] hover:bg-[#CCFBF1] border border-[#CCFBF1] text-xs font-semibold text-[#0F766E] transition"
                        >
                          Export Excel
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            exportToStructuredJson(
                              activeMemberName,
                              memberDocuments,
                              memberMedications,
                              memberLabResults,
                            );
                            pushToast("Structured JSON exported", "success");
                          }}
                          className="h-10 px-4 rounded-xl bg-[#F8FAFC] hover:bg-slate-100 border border-[#E2E8F0] text-xs font-semibold text-[#0F172A] transition"
                        >
                          Export JSON
                        </button>
                      </div>
                    </div>

                    <div className="md:col-span-5 space-y-6">
                      <div className="bg-white rounded-3xl border border-[#E2E8F0] card-shadow p-6 space-y-4">
                        <div>
                          <h3 className="font-display font-bold text-base text-[#0F172A]">
                            Active Doctor Share Links
                          </h3>
                          <p className="text-xs text-[#64748B] mt-0.5">
                            Read-only, auto-expiring consultation links.
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowShare(true)}
                          disabled={!activeMedOrPatient}
                          className="w-full h-10 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-xs font-semibold transition shadow-sm disabled:opacity-50"
                        >
                          + Generate Share QR Link
                        </button>
                      </div>

                      <div className="bg-white rounded-3xl border border-red-200 card-shadow p-6 space-y-3">
                        <h3 className="font-display font-bold text-base text-[#DC2626]">
                          Permanent Erasure (DPDP)
                        </h3>
                        <p className="text-xs text-[#64748B] leading-relaxed">
                          Permanently purge all clinical records, share tokens, and encrypted
                          Backblaze B2 files.
                        </p>
                        <button
                          type="button"
                          onClick={() => {
                            setErasureText("");
                            setShowErasure(true);
                          }}
                          className="h-10 px-4 rounded-xl border border-red-200 bg-[#FEF2F2] text-[#DC2626] hover:bg-red-100 text-xs font-semibold transition"
                        >
                          Delete Account &amp; All B2 Records
                        </button>
                      </div>
                    </div>
                  </div>
                </section>
              )}
            </>
          )}
        </main>
      </div>

      {/* ===================== MOBILE BOTTOM NAV ===================== */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-[#E2E8F0] px-2 py-1.5 pb-safe flex items-center justify-around">
        {navItems.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => setView(item.id)}
            className={`flex flex-col items-center gap-0.5 px-2.5 py-1 rounded-lg text-[10px] transition ${
              view === item.id
                ? "font-semibold text-[#0F766E]"
                : "font-medium text-[#64748B]"
            }`}
          >
            {item.icon}
            <span>
              {item.id === "atlas"
                ? "Atlas"
                : item.id === "review"
                  ? "Review"
                  : item.id === "today"
                    ? "Meds"
                    : item.id === "vitals"
                      ? "Vitals"
                      : "DPDP"}
            </span>
          </button>
        ))}
      </nav>

      </div>
      )}

      {/* ===================== REPORT DRAWER ===================== */}
      {selectedReport && (
        <>
          <div
            onClick={() => setSelected(null)}
            className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm"
          />
          <aside className="fixed top-0 right-0 z-50 h-full w-full sm:max-w-[480px] bg-white shadow-2xl border-l border-[#E2E8F0] drawer-panel flex flex-col">
            <div className="p-5 border-b border-[#E2E8F0] flex items-start justify-between gap-3">
              <div>
                <div className="flex items-center gap-2 mb-1">
                  <span
                    className={`text-[10px] font-semibold uppercase tracking-wider px-2 py-0.5 rounded-full ${CATEGORY_META[selectedReport.category].badgeClass}`}
                  >
                    {CATEGORY_META[selectedReport.category].label}
                  </span>
                  <span className="font-mono text-xs text-[#64748B]">
                    {selectedReport.displayDate}
                  </span>
                </div>
                <h3 className="font-display font-bold text-lg text-[#0F172A] leading-snug">
                  {selectedReport.title}
                </h3>
                <p className="text-xs text-[#64748B] mt-0.5">{selectedReport.hospital}</p>
              </div>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-[#64748B]"
                aria-label="Close record"
              >
                ✕
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5 space-y-5">
              <div className="flex flex-wrap items-center gap-2">
                <VerificationBadge status={selectedReport.document.verificationStatus} />
                <span className="text-[10px] font-semibold text-[#475569] bg-slate-100 px-2 py-0.5 rounded-full">
                  {ORGAN_META[selectedReport.organ].label}
                </span>
                {selectedReport.document.followUpDate && (
                  <span className="text-[10px] font-semibold text-[#0F766E] bg-[#F0FDFA] border border-[#CCFBF1] px-2 py-0.5 rounded-full">
                    Follow-up {formatDate(selectedReport.document.followUpDate)}
                  </span>
                )}
              </div>

              {Array.isArray(selectedReport.document.clinicalCodes) &&
                selectedReport.document.clinicalCodes.length > 0 && (
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-wider text-[#94A3B8] mb-1.5">
                      Clinical Codes · AI-suggested
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {(selectedReport.document.clinicalCodes as unknown[]).map((raw, i) => {
                        const c = (raw && typeof raw === "object" ? raw : {}) as {
                          system?: string;
                          code?: string;
                          label?: string;
                        };
                        if (!c.code) return null;
                        return (
                          <span
                            key={`${c.code}-${i}`}
                            title={c.label ?? ""}
                            className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-slate-100 border border-[#E2E8F0] text-[10px] font-mono text-[#475569]"
                          >
                            <span className="font-semibold text-[#0F766E]">
                              {c.system ?? "ICD-10"}
                            </span>
                            <span>{c.code}</span>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                )}

              {selectedReport.document.imageUrl && (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={selectedReport.document.imageUrl}
                  alt="Document"
                  className="max-h-64 w-full rounded-xl border border-[#E2E8F0] object-contain bg-[#F8FAFC] p-2"
                />
              )}

              {selectedReport.document.b2ObjectKey && (
                <a
                  href={`/api/documents/${selectedReport.document.id}/file`}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center gap-2 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] px-3 py-2 text-xs font-semibold text-[#0F766E] hover:bg-[#F0FDFA]"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  View original file (stored privately)
                </a>
              )}

              <div>
                <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8] mb-2.5">
                  Extracted Lab Metrics &amp; Reference Ranges
                </p>
                {selectedReport.metrics.length === 0 ? (
                  <p className="text-xs text-[#64748B]">No lab metrics for this record.</p>
                ) : (
                  <div className="space-y-2.5">
                      {selectedReport.metrics.map((m) => {
                        const rangeNums =
                          m.range.match(/-?\d+(?:\.\d+)?/g)?.map(Number) ?? [];
                        const severity =
                          m.rawStatus && m.rawStatus !== "normal"
                            ? m.rawStatus
                            : evaluateLabStatus(
                                m.val,
                                rangeNums.length >= 2 ? rangeNums[0] : null,
                                rangeNums.length >= 2 ? rangeNums[1] : rangeNums[0] ?? null,
                              );
                        return (
                          <div
                            key={m.id}
                            className="p-3 rounded-xl border border-[#E2E8F0] bg-white space-y-1.5"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-xs font-semibold text-[#0F172A]">
                                {m.name}
                              </span>
                              <span className="font-mono text-xs font-bold text-[#0F172A]">
                                {m.val}{" "}
                                <span className="font-normal text-[#64748B]">{m.unit}</span>
                              </span>
                            </div>
                            <div className="flex items-center justify-between text-[10px] text-[#64748B] font-mono">
                              <span>Ref: {m.range}</span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase ${getLabBadgeClasses(severity)}`}
                              >
                                {severity}
                              </span>
                            </div>
                            <div className="h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                              <div
                                className={`h-full rounded-full ${
                                  severity === "high" || severity === "low"
                                    ? "bg-[#DC2626]"
                                    : severity === "borderline"
                                      ? "bg-[#D97706]"
                                      : severity === "normal"
                                        ? "bg-[#059669]"
                                        : "bg-slate-300"
                                }`}
                                style={{ width: `${m.pct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                  </div>
                )}
              </div>

              {selectedReport.meds.length > 0 && (
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#94A3B8] mb-2">
                    Prescribed Medicines
                  </p>
                  <div className="space-y-1.5">
                    {selectedReport.meds.map((med, i) => (
                      <div
                        key={i}
                        className="px-3 py-2 rounded-xl bg-[#F8FAFC] border border-[#E2E8F0] text-xs font-medium text-[#0F172A]"
                      >
                        💊 {med}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {selectedReport.notes && (
                <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0]">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#64748B] mb-1">
                    Doctor Notes
                  </p>
                  <p className="text-xs text-[#475569] leading-relaxed">
                    {selectedReport.notes}
                  </p>
                </div>
              )}

              {selectedReport.document.confidenceNote && (
                <div className="p-4 rounded-2xl bg-[#FFFBEB] border border-amber-200">
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-[#92400E] mb-1">
                    AI Confidence Note
                  </p>
                  <p className="text-xs text-[#92400E] leading-relaxed">
                    {selectedReport.document.confidenceNote}
                  </p>
                </div>
              )}

              <div className="flex items-center justify-between p-3.5 rounded-2xl border border-[#E2E8F0] bg-white text-xs">
                <span className="text-[#64748B]">Document Source</span>
                <span className="font-mono text-[11px] font-semibold text-[#0F766E]">
                  {selectedReport.source}
                </span>
              </div>
            </div>

            <div className="p-4 border-t border-[#E2E8F0] flex items-center gap-2.5 bg-[#F8FAFC]">
              <button
                type="button"
                onClick={() => {
                  setSelected(null);
                  setShowShare(true);
                }}
                className="flex-1 h-10 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-xs font-semibold transition flex items-center justify-center gap-1.5"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share QR
              </button>
              <button
                type="button"
                onClick={() => setSelected(null)}
                className="flex-1 h-10 rounded-xl border border-[#E2E8F0] bg-white hover:bg-slate-50 text-xs font-semibold text-[#0F172A] transition"
              >
                Back to Records
              </button>
            </div>
          </aside>
        </>
      )}

      {/* ===================== EXTRACTION OVERLAY ===================== */}
      {extracting && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-900/60 backdrop-blur-sm">
          <div className="flex flex-col items-center gap-3 rounded-2xl bg-white px-10 py-8 shadow-2xl">
            <Loader2 className="h-8 w-8 animate-spin text-[#0F766E]" />
            <p className="text-sm font-medium text-slate-700">Extracting with Gemini…</p>
            <p className="text-xs text-slate-400">This usually takes a few seconds</p>
          </div>
        </div>
      )}

      {/* ===================== REVIEW FORM OVERLAY ===================== */}
      {draft && reviewImage && (
        <ReviewForm
          imageUrl={reviewImage}
          initial={draft}
          saving={saving}
          onConfirm={handleConfirmSave}
          onCancel={() => {
            setDraft(null);
            setReviewImage(null);
            setUploadImage(null);
          }}
        />
      )}

      {/* ===================== SHARE MODAL ===================== */}
      {showShare && (currentUser || patient) && (
        <ShareModal
          userId={currentUser?.user_id}
          patientId={currentUser ? undefined : patient?.id}
          onClose={() => setShowShare(false)}
        />
      )}

      {/* ===================== MANUAL MED MODAL ===================== */}
      {showManualMed && (
        <ManualMedModal
          saving={manualSaving}
          onSave={handleSaveManualMed}
          onClose={() => setShowManualMed(false)}
        />
      )}

      {/* ===================== GLOBAL SEARCH MODAL ===================== */}
      {searchOpen && (
        <div
          className="fixed inset-0 z-[60] bg-slate-900/40 backdrop-blur-sm flex items-start justify-center pt-20 p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setSearchOpen(false);
          }}
        >
          <div className="bg-white rounded-3xl w-full max-w-lg card-shadow border border-[#E2E8F0] overflow-hidden fade-in">
            <div className="p-4 border-b border-[#E2E8F0] flex items-center gap-3">
              <Search className="w-4 h-4 text-[#94A3B8]" />
              <input
                ref={searchInputRef}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search reports, medicines, doctors, organs..."
                className="w-full text-sm text-[#0F172A] focus:outline-none placeholder:text-[#94A3B8]"
              />
              <button
                type="button"
                onClick={() => setSearchOpen(false)}
                className="font-mono text-[10px] px-2 py-1 rounded bg-slate-100 text-[#64748B]"
              >
                ESC
              </button>
            </div>
            <div className="max-h-72 overflow-y-auto p-2 space-y-1">
              {searchMatches.length === 0 ? (
                <p className="p-4 text-xs text-[#64748B] text-center">
                  No matching records found.
                </p>
              ) : (
                searchMatches.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => {
                      setSearchOpen(false);
                      setView("atlas");
                      setSelected(r.document);
                    }}
                    className="w-full text-left px-3 py-2.5 rounded-xl hover:bg-[#F8FAFC] flex items-center justify-between gap-2 transition"
                  >
                    <div>
                      <p className="text-xs font-semibold text-[#0F172A]">{r.title}</p>
                      <p className="text-[11px] text-[#64748B]">
                        {r.hospital} · {ORGAN_META[r.organ].label}
                      </p>
                    </div>
                    <span className="font-mono text-[10px] text-[#64748B] shrink-0">
                      {r.displayDate}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        </div>
      )}

      {/* ===================== ERASURE MODAL ===================== */}
      {showErasure && (
        <div className="fixed inset-0 z-[60] bg-slate-900/50 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-3xl p-6 w-full max-w-md card-shadow border border-red-200 fade-in">
            <h4 className="font-display font-bold text-lg text-[#DC2626]">
              Permanent Record Erasure
            </h4>
            <p className="text-xs text-[#475569] mt-1.5 leading-relaxed">
              Under DPDP Act 2023, this permanently deletes all Backblaze B2 files, OCR records,
              and share tokens. Type{" "}
              <span className="font-mono font-bold text-[#0F172A]">DELETE</span> to confirm.
            </p>
            <input
              value={erasureText}
              onChange={(e) => setErasureText(e.target.value)}
              placeholder="Type DELETE"
              className="mt-4 w-full h-11 px-3.5 rounded-xl border border-[#E2E8F0] font-mono text-sm focus:outline-none focus:border-[#DC2626]"
            />
            <div className="flex gap-2.5 mt-5">
              <button
                type="button"
                onClick={() => setShowErasure(false)}
                className="flex-1 h-10 rounded-xl bg-slate-100 text-[#475569] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={erasureText.trim() !== "DELETE"}
                onClick={() => {
                  setShowErasure(false);
                  pushToast(
                    "Permanent erasure isn't wired in this build yet — nothing was deleted.",
                    "error",
                  );
                }}
                className={`flex-1 h-10 rounded-xl text-white text-xs font-semibold transition ${
                  erasureText.trim() === "DELETE"
                    ? "bg-[#DC2626] hover:bg-red-700 cursor-pointer"
                    : "bg-red-200 cursor-not-allowed"
                }`}
              >
                Permanently Erase
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ===================== FAMILY PIN MODAL ===================== */}
      {pinTarget && (
        <div className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4">
          <form
            onSubmit={handleVerifyPin}
            className="w-full sm:max-w-xs bg-white rounded-t-3xl sm:rounded-3xl p-6 card-shadow border border-[#E2E8F0] text-center fade-in max-h-[90dvh] overflow-y-auto pb-safe"
          >
            <div className="mx-auto w-10 h-10 rounded-xl bg-[#F0FDFA] border border-[#CCFBF1] text-[#0F766E] flex items-center justify-center">
              <Lock className="w-5 h-5" />
            </div>
            <h4 className="font-display font-bold text-[#0F172A] mt-3">
              Unlock {pinTarget.name}&apos;s Vault
            </h4>
            <p className="text-xs text-[#64748B] mt-1 mb-4">Enter the 4-digit PIN</p>
            <input
              autoFocus
              maxLength={4}
              inputMode="numeric"
              type="password"
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value.replace(/\D/g, "").slice(0, 4))}
              placeholder="••••"
              className="w-full h-12 text-center font-mono text-2xl tracking-[0.5em] rounded-xl border border-[#E2E8F0] focus:outline-none focus:border-[#0F766E]"
            />
            {pinError && (
              <p className="text-[11px] text-[#DC2626] mt-2 font-medium">{pinError}</p>
            )}
            <div className="flex gap-2 mt-5">
              <button
                type="button"
                onClick={() => setPinTarget(null)}
                className="flex-1 h-10 rounded-xl bg-slate-100 text-[#475569] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={pinBusy || pinInput.length !== 4}
                className="flex-1 h-10 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-xs font-semibold disabled:opacity-50"
              >
                {pinBusy ? "Verifying…" : "Unlock"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================== ADD FAMILY MEMBER MODAL ===================== */}
      {showAddMember && (
        <div
          className="fixed inset-0 z-50 bg-slate-900/40 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowAddMember(false);
          }}
        >
          <form
            onSubmit={handleAddMember}
            className="w-full sm:max-w-md bg-white rounded-t-3xl sm:rounded-3xl p-6 card-shadow border border-[#E2E8F0] fade-in max-h-[90dvh] overflow-y-auto pb-safe"
          >
            <div className="flex items-start justify-between gap-3 mb-4">
              <div>
                <h4 className="font-display font-bold text-lg text-[#0F172A]">
                  Add Family Member
                </h4>
                <p className="text-xs text-[#64748B] mt-0.5">
                  Give each family member their own health vault.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowAddMember(false)}
                className="w-8 h-8 rounded-lg hover:bg-slate-100 flex items-center justify-center text-[#64748B]"
                aria-label="Close"
              >
                ✕
              </button>
            </div>

            <div className="space-y-4">
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] uppercase tracking-wider mb-1.5">
                  Name *
                </label>
                <input
                  autoFocus
                  value={addName}
                  onChange={(e) => setAddName(e.target.value)}
                  placeholder="e.g. Papa"
                  className="w-full h-11 px-3.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] uppercase tracking-wider mb-1.5">
                  Relation
                </label>
                <select
                  value={addRelation}
                  onChange={(e) => setAddRelation(e.target.value)}
                  className="w-full h-11 px-3 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm font-medium text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
                >
                  {RELATION_OPTIONS.map((r) => (
                    <option key={r} value={r}>
                      {r}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] uppercase tracking-wider mb-1.5">
                  Date of Birth (optional)
                </label>
                <input
                  type="date"
                  value={addDob}
                  onChange={(e) => setAddDob(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] text-sm text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
                />
              </div>
              <div>
                <label className="block text-[11px] font-semibold text-[#475569] uppercase tracking-wider mb-1.5">
                  4-digit PIN (optional)
                </label>
                <input
                  maxLength={4}
                  inputMode="numeric"
                  type="password"
                  value={addPin}
                  onChange={(e) => setAddPin(e.target.value.replace(/\D/g, "").slice(0, 4))}
                  placeholder="Leave blank for no lock"
                  className="w-full h-11 px-3.5 rounded-xl border border-[#E2E8F0] bg-[#F8FAFC] font-mono text-base tracking-[0.4em] text-[#0F172A] focus:outline-none focus:border-[#0F766E]"
                />
              </div>
              {addError && (
                <p className="rounded-xl bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700">
                  {addError}
                </p>
              )}
            </div>

            <div className="flex gap-2.5 mt-5">
              <button
                type="button"
                onClick={() => setShowAddMember(false)}
                className="flex-1 h-10 rounded-xl bg-slate-100 text-[#475569] text-xs font-semibold"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={addBusy || !addName.trim()}
                className="flex-1 h-10 rounded-xl bg-[#0F766E] hover:bg-[#0D655E] text-white text-xs font-semibold disabled:opacity-50"
              >
                {addBusy ? "Adding…" : "Add Member"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* ===================== TOASTS ===================== */}
      <div className="fixed bottom-20 lg:bottom-6 right-6 z-[80] flex flex-col gap-2 pointer-events-none">
        {toasts.map((t) => (
          <div
            key={t.id}
            className="pointer-events-auto bg-[#0F172A] text-white text-xs font-medium px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-2.5 fade-in"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                t.kind === "success"
                  ? "bg-[#059669]"
                  : t.kind === "error"
                    ? "bg-[#DC2626]"
                    : "bg-[#0F766E]"
              }`}
            />
            <span>{t.msg}</span>
          </div>
        ))}
      </div>
    </>
  );
}

function VitalSparkline({ series }: { series: VitalSeries }) {
  const w = 600;
  const h = 180;
  const padX = 24;
  const padY = 18;
  const span = series.yMax - series.yMin || 1;
  const mapY = (val: number) => h - padY - ((val - series.yMin) / span) * (h - padY * 2);
  const bandTop = mapY(series.maxNormal);
  const bandBottom = mapY(series.minNormal);
  const pts = series.values.map((val, i) => ({
    x: padX + (i / Math.max(1, series.values.length - 1)) * (w - padX * 2),
    y: mapY(val),
    val,
    label: series.labels[i] ?? "",
  }));
  const pathD = pts.map((p, i) => `${i === 0 ? "M" : "L"} ${p.x} ${p.y}`).join(" ");

  return (
    <div className="w-full overflow-hidden rounded-2xl bg-[#F8FAFC] border border-[#E2E8F0] p-4">
      <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-[180px] overflow-visible">
        <rect x="0" y={bandTop} width={w} height={Math.max(4, bandBottom - bandTop)} fill="#ECFDF5" />
        <line x1="0" y1={bandTop} x2={w} y2={bandTop} stroke="#A7F3D0" strokeDasharray="4 4" />
        <line x1="0" y1={bandBottom} x2={w} y2={bandBottom} stroke="#A7F3D0" strokeDasharray="4 4" />
        <path d={pathD} fill="none" stroke="#0F766E" strokeWidth="2.8" strokeLinecap="round" strokeLinejoin="round" />
        {pts.map((p, i) => (
          <g key={i}>
            <circle cx={p.x} cy={p.y} r="5" fill="#FFFFFF" stroke="#0F766E" strokeWidth="2.5" />
            <text x={p.x} y={p.y - 10} textAnchor="middle" className="font-mono text-[10px] fill-[#475569] font-semibold">
              {p.val}
            </text>
            <text x={p.x} y={h - 2} textAnchor="middle" className="font-mono text-[9px] fill-[#94A3B8]">
              {p.label}
            </text>
          </g>
        ))}
      </svg>
    </div>
  );
}
