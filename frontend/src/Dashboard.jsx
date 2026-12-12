import { useState, useEffect, useCallback, useRef } from "react";
import {
  LayoutDashboard,
  FileText,
  PlusCircle,
  Bell,
  UserRound,
  LogOut,
  Search,
  Menu,
  X,
  Clock3,
  CheckCircle2,
  AlertCircle,
  ArrowUpRight,
  ArrowRight,
  Sparkles,
  MapPin,
  CalendarDays,
  ChevronDown,
  ShieldCheck,
  MessageSquare,
  XCircle,
  Star,
  RotateCcw,
  KeyRound,
  ExternalLink,
  Upload,
  BrainCircuit,
  Loader2,
  Award,
  Phone,
  Mail,
  Gift,
  Zap,
  Droplets,
  Navigation,
} from "lucide-react";
import API from "./api/axios";
import "./Dashboard.css";
import LocationMapPicker from "./components/LocationMapPicker";
import { EvidenceGallery } from "./components/EvidenceViewer";
import {
  NotificationBellButton,
  NotificationCenterPanel,
  NotificationPreferencesCard,
} from "./components/NotificationWidgets";
import { useUnreadNotifications } from "./hooks/useUnreadNotifications";
import { useEscapeKey } from "./hooks/useEscapeKey";
import {
  formatDate,
  formatDateTime,
  formatRemainingSla,
  formatRoleLabel,
  getCitizenGuidance,
} from "./utils/complaintFormat";

const navigation = [
  { label: "Overview", icon: LayoutDashboard },
  { label: "My Complaints", icon: FileText },
  { label: "Submit Complaint", icon: PlusCircle },
  { label: "Rewards", icon: Award },
  { label: "Notifications", icon: Bell },
  { label: "My Profile", icon: UserRound },
];

const PRIMARY_CITIZEN_DEPARTMENTS = [
  {
    name: "Electricity Department",
    shortLabel: "Electricity",
    description: "Power supply, transformers, electric poles & streetlights",
    defaultCategory: "Electricity",
    categories: ["Electricity", "Streetlights"],
    icon: Zap,
  },
  {
    name: "Roadways Department",
    shortLabel: "Roadways",
    description: "Roads, potholes, drainage, civic safety & infrastructure",
    defaultCategory: "Roads and Infrastructure",
    categories: ["Roads and Infrastructure", "Drainage", "Public Safety", "Other"],
    icon: Navigation,
  },
  {
    name: "Water Supply Department",
    shortLabel: "Water Supply",
    description: "Water supply pipelines, leakages, contamination & waste",
    defaultCategory: "Water Supply",
    categories: ["Water Supply", "Sanitation and Waste"],
    icon: Droplets,
  },
];

const PRIMARY_DEPARTMENT_NAMES = PRIMARY_CITIZEN_DEPARTMENTS.map((d) => d.name);

const CATEGORY_TO_PRIMARY_DEPARTMENT = {
  Electricity: "Electricity Department",
  Streetlights: "Electricity Department",
  "Roads and Infrastructure": "Roadways Department",
  Drainage: "Roadways Department",
  "Public Safety": "Roadways Department",
  Other: "Roadways Department",
  "Water Supply": "Water Supply Department",
  "Sanitation and Waste": "Water Supply Department",
};

const CATEGORY_OPTIONS = [
  {
    value: "Roads and Infrastructure",
    label: "Roads, Potholes & Infrastructure",
    department: "Roadways Department",
  },
  {
    value: "Streetlights",
    label: "Streetlights",
    department: "Electricity Department",
  },
  {
    value: "Water Supply",
    label: "Water Supply",
    department: "Water Supply Department",
  },
  {
    value: "Drainage",
    label: "Drainage & Sewage",
    department: "Roadways Department",
  },
  {
    value: "Sanitation and Waste",
    label: "Garbage & Sanitation",
    department: "Water Supply Department",
  },
  {
    value: "Public Safety",
    label: "Public Infrastructure & Safety",
    department: "Roadways Department",
  },
  {
    value: "Electricity",
    label: "Electricity-Related Civic Issues",
    department: "Electricity Department",
  },
  {
    value: "Other",
    label: "Other Civic Problems",
    department: "Roadways Department",
  },
];

const DEPARTMENT_OPTIONS = PRIMARY_DEPARTMENT_NAMES;

const STATUS_BADGE_MAP = {
  Submitted: "c-badge-submitted",
  "Under Review": "c-badge-submitted",
  "Under Verification": "c-badge-submitted",
  Verified: "c-badge-submitted",
  Assigned: "c-badge-progress",
  "In Progress": "c-badge-progress",
  "Resolution Submitted": "c-badge-review",
  "Verified Resolved": "c-badge-resolved",
  Resolved: "c-badge-resolved",
  Escalated: "c-badge-escalated",
  Reopened: "c-badge-reopened",
  Rejected: "c-badge-rejected",
};

function CitizenStatusBadge({ status }) {
  return (
    <span className={`c-badge ${STATUS_BADGE_MAP[status] || "c-badge-submitted"}`}>
      {status}
    </span>
  );
}

function Dashboard({ user, onBack, onLogout, onUserUpdate }) {
  const [activePage, setActivePage] = useState("Overview");
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const { unreadCount, setUnreadCount } = useUnreadNotifications();

  // Overview & Complaint list states
  const [overviewStats, setOverviewStats] = useState({
    total: 0,
    pending: 0,
    inProgress: 0,
    resolved: 0,
    rejected: 0,
  });
  const [recentComplaints, setRecentComplaints] = useState([]);
  const [myComplaints, setMyComplaints] = useState([]);
  const [pagination, setPagination] = useState({ page: 1, totalPages: 1, total: 0 });
  const [filters, setFilters] = useState({
    search: "",
    status: "All",
    category: "All",
    submittedDate: "",
    page: 1,
  });
  const [loadingList, setLoadingList] = useState(false);
  const [pageBanner, setPageBanner] = useState({ type: "", text: "" });

  // Submit complaint state
  const [formState, setFormState] = useState({
    title: "",
    category: "",
    department: "",
    location: "",
    administrativeArea: "",
    description: "",
    latitude: null,
    longitude: null,
  });
  const [selectedFiles, setSelectedFiles] = useState([]);
  const [activeDepartments, setActiveDepartments] = useState(DEPARTMENT_OPTIONS);
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState("");
  const [aiAnalysisResult, setAiAnalysisResult] = useState(null);
  const [confirmNotDuplicate, setConfirmNotDuplicate] = useState(false);
  const [submittingComplaint, setSubmittingComplaint] = useState(false);
  const [submitMessage, setSubmitMessage] = useState({ type: "", text: "", complaintId: "" });
  const [submittedComplaintSummary, setSubmittedComplaintSummary] = useState(null);
  const [highlightedComplaint, setHighlightedComplaint] = useState(null);
  const [detectedAddressHint, setDetectedAddressHint] = useState(null);
  const [contactLookup, setContactLookup] = useState({
    loading: false,
    found: false,
    contact: null,
    message: "",
    error: "",
  });
  const [directContactLog, setDirectContactLog] = useState({
    enabled: false,
    contactedVia: "call",
  });
  const [copiedContactField, setCopiedContactField] = useState("");
  const [rewardsSummary, setRewardsSummary] = useState(null);
  const [loadingRewards, setLoadingRewards] = useState(false);
  const [voucherBusy, setVoucherBusy] = useState(false);
  const [rewardsNotice, setRewardsNotice] = useState({ type: "", text: "" });
  const addressEditedManuallyRef = useRef(false);
  const areaEditedManuallyRef = useRef(false);
  const locationInputRef = useRef(null);
  const submitInFlightRef = useRef(false);
  const redirectTimerRef = useRef(null);
  const skipNextAutoLoadRef = useRef(false);

  // Detail modal & lifecycle state
  const [detailComplaint, setDetailComplaint] = useState(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [infoReply, setInfoReply] = useState("");
  const [feedbackRating, setFeedbackRating] = useState(5);
  const [feedbackSatisfied, setFeedbackSatisfied] = useState(true);
  const [feedbackComment, setFeedbackComment] = useState("");
  const [showReopenForm, setShowReopenForm] = useState(false);
  const [reopenReason, setReopenReason] = useState("");
  const [lifecycleBusy, setLifecycleBusy] = useState(false);
  const [modalNotice, setModalNotice] = useState({ type: "", text: "" });

  useEscapeKey(Boolean(detailComplaint || loadingDetail), () => {
    setDetailComplaint(null);
    setLoadingDetail(false);
  });

  // Profile & password state
  const [profileForm, setProfileForm] = useState({
    name: user?.name || "",
    phone: user?.phone || "",
  });
  const [profileNotice, setProfileNotice] = useState({ type: "", text: "" });
  const [savingProfile, setSavingProfile] = useState(false);
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [passwordNotice, setPasswordNotice] = useState({ type: "", text: "" });
  const [savingPassword, setSavingPassword] = useState(false);

  const clearRedirectTimer = useCallback(() => {
    if (redirectTimerRef.current) {
      clearTimeout(redirectTimerRef.current);
      redirectTimerRef.current = null;
    }
  }, []);

  useEffect(() => () => clearRedirectTimer(), [clearRedirectTimer]);

  const selectPage = (page) => {
    clearRedirectTimer();
    if (page !== "Submit Complaint") {
      setSubmittedComplaintSummary(null);
    }
    setActivePage(page);
    setSidebarOpen(false);
    setPageBanner({ type: "", text: "" });
  };

  const loadOverview = useCallback(async () => {
    try {
      const res = await API.get("/complaints/overview");
      setOverviewStats(res.data.stats || {});
      setRecentComplaints(res.data.recentComplaints || []);
    } catch (err) {
      setPageBanner({
        type: "error",
        text: err.response?.data?.message || "Unable to load complaint overview.",
      });
    }
  }, []);

  const loadMyComplaints = useCallback(
    async (customFilters) => {
      const active = customFilters || filters;
      try {
        setLoadingList(true);
        const params = { page: active.page, limit: 10 };
        if (active.search.trim()) params.search = active.search.trim();
        if (active.status !== "All") params.status = active.status;
        if (active.category !== "All") params.category = active.category;
        if (active.submittedDate) {
          params.dateFrom = active.submittedDate;
          params.dateTo = active.submittedDate;
        }

        const res = await API.get("/complaints/my", { params });
        setMyComplaints(res.data.complaints || []);
        setPagination(res.data.pagination || { page: 1, totalPages: 1, total: 0 });
      } catch (err) {
        setPageBanner({
          type: "error",
          text: err.response?.data?.message || "Unable to load your complaints.",
        });
      } finally {
        setLoadingList(false);
      }
    },
    [filters]
  );

  const loadRewardsSummary = useCallback(async () => {
    try {
      setLoadingRewards(true);
      const res = await API.get("/complaints/rewards/summary");
      setRewardsSummary(res.data?.rewards || null);
    } catch {
      // Rewards panel displays a fallback state if offline
    } finally {
      setLoadingRewards(false);
    }
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => {
      setProfileForm({
        name: user?.name || "",
        phone: user?.phone || "",
      });
    }, 0);
    return () => clearTimeout(timer);
  }, [user?.name, user?.phone]);

  useEffect(() => {
    const timer = setTimeout(() => {
      API.get("/auth/me")
        .then((res) => {
          if (res.data?.user && onUserUpdate) {
            onUserUpdate(res.data.user);
          }
        })
        .catch(() => {});
      loadOverview();
      loadRewardsSummary();
      API.get("/complaints/departments/active")
        .then((res) => {
          const primaryNames = (res.data?.primaryDepartments || []).filter(Boolean);
          if (primaryNames.length > 0) {
            setActiveDepartments(primaryNames);
          } else {
            setActiveDepartments(PRIMARY_DEPARTMENT_NAMES);
          }
        })
        .catch(() => {});
    }, 0);
    return () => clearTimeout(timer);
  }, [loadOverview, loadRewardsSummary]); // eslint-disable-line react-hooks/exhaustive-deps

  const navigateToTrackingWithComplaint = useCallback(
    async (complaintObj) => {
      clearRedirectTimer();
      setSubmittedComplaintSummary(null);
      setSubmitMessage({ type: "", text: "", complaintId: "" });
      const cleanFilters = {
        search: "",
        status: "All",
        category: "All",
        submittedDate: "",
        page: 1,
      };
      setFilters(cleanFilters);
      if (complaintObj?._id) {
        setHighlightedComplaint(complaintObj);
        setMyComplaints((prev) => [
          complaintObj,
          ...prev.filter((item) => item._id !== complaintObj._id),
        ]);
      }
      skipNextAutoLoadRef.current = true;
      setActivePage("My Complaints");
      setSidebarOpen(false);
      setPageBanner({ type: "", text: "" });
      await loadMyComplaints(cleanFilters);
    },
    [clearRedirectTimer, loadMyComplaints]
  );

  useEffect(() => {
    const timer = setTimeout(() => {
      if (activePage === "My Complaints") {
        if (skipNextAutoLoadRef.current) {
          skipNextAutoLoadRef.current = false;
          return;
        }
        loadMyComplaints();
      } else if (activePage === "Rewards") {
        loadRewardsSummary();
      }
    }, 0);
    return () => clearTimeout(timer);
  }, [activePage]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (activePage !== "Submit Complaint") return undefined;
    const dept = formState.department;
    if (!dept) {
      const clearTimer = setTimeout(() => {
        setContactLookup({
          loading: false,
          found: false,
          contact: null,
          message: "",
          error: "",
        });
      }, 0);
      return () => clearTimeout(clearTimer);
    }

    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        setContactLookup((prev) => ({ ...prev, loading: true, error: "" }));
        const params = { department: dept };
        if (formState.location.trim()) params.address = formState.location.trim();
        if (formState.administrativeArea.trim()) {
          params.area = formState.administrativeArea.trim();
        }
        if (
          typeof formState.latitude === "number" &&
          typeof formState.longitude === "number"
        ) {
          params.lat = formState.latitude;
          params.lng = formState.longitude;
        }
        const res = await API.get("/complaints/authority-contact/lookup", { params });
        if (!cancelled) {
          setContactLookup({
            loading: false,
            found: Boolean(res.data?.found && res.data?.contact),
            contact: res.data?.contact || null,
            message: res.data?.message || "",
            error: "",
          });
        }
      } catch (err) {
        if (!cancelled) {
          setContactLookup({
            loading: false,
            found: false,
            contact: null,
            message: "",
            error:
              err.response?.data?.message ||
              "Unable to look up verified authority contact right now.",
          });
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [
    activePage,
    formState.department,
    formState.location,
    formState.administrativeArea,
    formState.latitude,
    formState.longitude,
  ]);

  const openComplaintDetail = async (id) => {
    setModalNotice({ type: "", text: "" });
    setShowReopenForm(false);
    setReopenReason("");
    setInfoReply("");
    setFeedbackComment("");
    setFeedbackRating(5);
    setFeedbackSatisfied(true);
    try {
      setLoadingDetail(true);
      const res = await API.get(`/complaints/${id}`);
      setDetailComplaint(res.data.complaint);
    } catch (err) {
      setPageBanner({
        type: "error",
        text: err.response?.data?.message || "Unable to load complaint details.",
      });
    } finally {
      setLoadingDetail(false);
    }
  };

  const handlePrimaryDepartmentSelect = (deptName) => {
    const deptCfg = PRIMARY_CITIZEN_DEPARTMENTS.find((d) => d.name === deptName);
    setDirectContactLog({ enabled: false, contactedVia: "call" });
    setFormState((prev) => {
      const currentCategoryFits =
        deptCfg && deptCfg.categories.includes(prev.category);
      return {
        ...prev,
        department: deptName,
        category: currentCategoryFits
          ? prev.category
          : deptCfg?.defaultCategory || prev.category,
      };
    });
  };

  const handleCategoryChange = (value) => {
    const primaryDept = CATEGORY_TO_PRIMARY_DEPARTMENT[value];
    const matched = CATEGORY_OPTIONS.find((item) => item.value === value);
    setFormState((prev) => ({
      ...prev,
      category: value,
      department: primaryDept || (matched ? matched.department : prev.department),
    }));
  };

  const buildAuthorityDraftFields = (contact) => {
    const loc =
      formState.location.trim() ||
      formState.administrativeArea.trim() ||
      contact?.administrativeArea ||
      contact?.locality ||
      "Civic Jurisdiction";
    const subject = `${contact?.department || formState.department || "Civic"} Grievance — ${loc}`;
    const body = [
      `Dear ${contact?.name || "Authority"}${contact?.designation ? ` (${contact.designation})` : ""},`,
      "",
      `I am reporting an issue under ${contact?.department || formState.department}.`,
      `Location: ${loc}`,
      formState.title.trim() ? `Issue Summary: ${formState.title.trim()}` : "",
      formState.description.trim() ? `Details: ${formState.description.trim()}` : "",
      "",
      "Please assist or inspect at the earliest convenience.",
      `Reported by: ${user?.name || "Citizen"}`,
    ]
      .filter(Boolean)
      .join("\n");
    return { subject, body };
  };

  const buildAuthorityMailtoHref = (contact) => {
    if (!contact?.email) return "#";
    const { subject, body } = buildAuthorityDraftFields(contact);
    return `mailto:${contact.email.trim()}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const buildAuthorityGmailHref = (contact) => {
    if (!contact?.email) return "#";
    const { subject, body } = buildAuthorityDraftFields(contact);
    return `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(contact.email.trim())}&su=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
  };

  const handleCopyContact = async (label, value) => {
    if (!value) return;
    try {
      await navigator.clipboard.writeText(String(value));
      setCopiedContactField(label);
      setTimeout(() => setCopiedContactField(""), 2200);
    } catch {
      setCopiedContactField("");
    }
  };

  const handleAnalyzeDraft = async () => {
    setAiError("");
    if (formState.description.trim().length < 10) {
      setAiError("Please describe your issue (at least 10 characters) before analyzing.");
      return;
    }

    try {
      setAiLoading(true);
      const res = await API.post("/complaints/ai/analyze", {
        title: formState.title.trim(),
        description: formState.description.trim(),
        category: formState.category,
        location: formState.location.trim(),
        administrativeArea: formState.administrativeArea.trim(),
        latitude: formState.latitude,
        longitude: formState.longitude,
      });
      setAiAnalysisResult(res.data);
      setConfirmNotDuplicate(false);
      const ai = res.data?.ai;
      if (ai?.available && ai.suggestedCategory) {
        const mappedPrimary =
          CATEGORY_TO_PRIMARY_DEPARTMENT[ai.suggestedCategory] ||
          (PRIMARY_DEPARTMENT_NAMES.includes(ai.recommendedDepartment)
            ? ai.recommendedDepartment
            : "");
        setFormState((prev) => ({
          ...prev,
          category: prev.category || ai.suggestedCategory,
          department: prev.department || mappedPrimary || prev.department,
        }));
      }
    } catch (err) {
      setAiError(
        err.response?.data?.message || "Unable to analyze complaint draft right now."
      );
    } finally {
      setAiLoading(false);
    }
  };

  const applyAiSuggestions = () => {
    const ai = aiAnalysisResult?.ai;
    if (!ai?.available) return;
    const mappedPrimary =
      CATEGORY_TO_PRIMARY_DEPARTMENT[ai.suggestedCategory] ||
      (PRIMARY_DEPARTMENT_NAMES.includes(ai.recommendedDepartment)
        ? ai.recommendedDepartment
        : "");
    setFormState((prev) => ({
      ...prev,
      category: ai.suggestedCategory || prev.category,
      department: mappedPrimary || prev.department,
    }));
  };

  const handleFilesSelected = (event) => {
    const incoming = Array.from(event.target.files || []);
    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/gif",
      "application/pdf",
    ];
    const combined = [...selectedFiles, ...incoming].slice(0, 5);
    const invalid = combined.find(
      (f) => !allowedTypes.includes(f.type) || f.size > 5 * 1024 * 1024
    );
    if (invalid) {
      setSubmitMessage({
        type: "error",
        text: "Only JPG, PNG, WEBP, GIF images and PDF files up to 5 MB each (max 5 files) are allowed.",
        complaintId: "",
      });
      return;
    }
    setSubmitMessage({ type: "", text: "", complaintId: "" });
    setSelectedFiles(combined);
    event.target.value = "";
  };

  const handleSubmitComplaint = async (event) => {
    event.preventDefault();
    if (submitInFlightRef.current || submittingComplaint) return;

    clearRedirectTimer();
    setSubmitMessage({ type: "", text: "", complaintId: "" });
    setSubmittedComplaintSummary(null);

    if (
      !formState.title.trim() ||
      !formState.category ||
      !formState.location.trim() ||
      !formState.description.trim()
    ) {
      setSubmitMessage({
        type: "error",
        text: "Please complete all required complaint fields.",
        complaintId: "",
      });
      return;
    }

    try {
      submitInFlightRef.current = true;
      setSubmittingComplaint(true);
      const payload = new FormData();
      payload.append("title", formState.title.trim());
      payload.append("category", formState.category);
      if (formState.department) payload.append("department", formState.department);
      payload.append("location", formState.location.trim());
      if (formState.administrativeArea.trim()) {
        payload.append("administrativeArea", formState.administrativeArea.trim());
      }
      payload.append("description", formState.description.trim());
      if (typeof formState.latitude === "number" && typeof formState.longitude === "number") {
        payload.append("latitude", String(formState.latitude));
        payload.append("longitude", String(formState.longitude));
      }
      if (aiAnalysisResult?.ai?.isAiGenerated) {
        payload.append(
          "aiAnalysis",
          JSON.stringify({
            isAiGenerated: true,
            provider: aiAnalysisResult.ai.provider,
            model: aiAnalysisResult.ai.model,
            suggestedCategory: aiAnalysisResult.ai.suggestedCategory,
            categoryConfidence: aiAnalysisResult.ai.categoryConfidence,
            categoryReason: aiAnalysisResult.ai.categoryReason,
            recommendedDepartment: aiAnalysisResult.ai.recommendedDepartment,
            departmentConfidence: aiAnalysisResult.ai.departmentConfidence,
            departmentReason: aiAnalysisResult.ai.departmentReason,
            duplicateCheckMethod: aiAnalysisResult.duplicateCheck?.detectionMethod || "",
            duplicateFlaggedCount:
              aiAnalysisResult.duplicateCheck?.potentialDuplicates?.length || 0,
          })
        );
      }
      if (directContactLog.enabled && contactLookup.contact) {
        payload.append(
          "directContactLog",
          JSON.stringify({
            contactedVia: directContactLog.contactedVia,
            authorityName: contactLookup.contact.name,
            authorityDesignation: contactLookup.contact.designation,
            authorityEmail: contactLookup.contact.email,
            authorityPhone: contactLookup.contact.phone,
          })
        );
      }
      selectedFiles.forEach((file) => payload.append("evidence", file));

      const res = await API.post("/complaints", payload, {
        headers: { "Content-Type": "multipart/form-data" },
      });

      const created = res.data.complaint;
      setSubmitMessage({
        type: "success",
        text: res.data.message || "Complaint submitted successfully.",
        complaintId: created?.complaintId || "",
      });
      setSubmittedComplaintSummary(created || null);

      if (created?._id) {
        setMyComplaints((prev) => [
          created,
          ...prev.filter((item) => item._id !== created._id),
        ]);
      }

      setFormState({
        title: "",
        category: "",
        department: "",
        location: "",
        administrativeArea: "",
        description: "",
        latitude: null,
        longitude: null,
      });
      setSelectedFiles([]);
      setAiAnalysisResult(null);
      setAiError("");
      setConfirmNotDuplicate(false);
      setDetectedAddressHint(null);
      setDirectContactLog({ enabled: false, contactedVia: "call" });
      addressEditedManuallyRef.current = false;
      areaEditedManuallyRef.current = false;
      await Promise.all([loadOverview(), loadRewardsSummary()]);

      if (created?._id) {
        redirectTimerRef.current = setTimeout(() => {
          navigateToTrackingWithComplaint(created);
        }, 2500);
      }
    } catch (err) {
      setSubmittedComplaintSummary(null);
      setSubmitMessage({
        type: "error",
        text: err.response?.data?.message || "Unable to submit complaint right now.",
        complaintId: "",
      });
    } finally {
      submitInFlightRef.current = false;
      setSubmittingComplaint(false);
    }
  };

  const handleRequestVoucher = async () => {
    setRewardsNotice({ type: "", text: "" });
    try {
      setVoucherBusy(true);
      const res = await API.post("/complaints/rewards/request-voucher");
      if (res.data?.rewards) {
        setRewardsSummary(res.data.rewards);
      } else {
        await loadRewardsSummary();
      }
      setRewardsNotice({
        type: "success",
        text:
          res.data?.message ||
          "Demo evaluation voucher request submitted for administrator review.",
      });
    } catch (err) {
      setRewardsNotice({
        type: "error",
        text:
          err.response?.data?.message ||
          "Unable to request a reward voucher right now.",
      });
    } finally {
      setVoucherBusy(false);
    }
  };

  const handleRespondInfo = async (e) => {
    e.preventDefault();
    if (!detailComplaint) return;
    setModalNotice({ type: "", text: "" });
    try {
      setLifecycleBusy(true);
      const res = await API.post(`/complaints/${detailComplaint._id}/respond-info`, {
        response: infoReply,
      });
      setDetailComplaint(res.data.complaint);
      setInfoReply("");
      setModalNotice({ type: "success", text: res.data.message });
      await Promise.all([loadOverview(), loadMyComplaints()]);
    } catch (err) {
      setModalNotice({
        type: "error",
        text: err.response?.data?.message || "Unable to submit response.",
      });
    } finally {
      setLifecycleBusy(false);
    }
  };

  const handleSubmitFeedback = async (e) => {
    e.preventDefault();
    if (!detailComplaint) return;
    setModalNotice({ type: "", text: "" });
    try {
      setLifecycleBusy(true);
      const res = await API.post(`/complaints/${detailComplaint._id}/feedback`, {
        rating: feedbackRating,
        comment: feedbackComment,
        satisfied: feedbackSatisfied,
      });
      setDetailComplaint(res.data.complaint);
      setModalNotice({ type: "success", text: res.data.message });
      await Promise.all([loadOverview(), loadMyComplaints()]);
    } catch (err) {
      setModalNotice({
        type: "error",
        text: err.response?.data?.message || "Unable to submit feedback.",
      });
    } finally {
      setLifecycleBusy(false);
    }
  };

  const handleReopenSubmit = async (e) => {
    e.preventDefault();
    if (!detailComplaint) return;
    setModalNotice({ type: "", text: "" });
    try {
      setLifecycleBusy(true);
      const res = await API.post(`/complaints/${detailComplaint._id}/reopen`, {
        reason: reopenReason,
      });
      setDetailComplaint(res.data.complaint);
      setShowReopenForm(false);
      setReopenReason("");
      setModalNotice({ type: "success", text: res.data.message });
      await Promise.all([loadOverview(), loadMyComplaints()]);
    } catch (err) {
      setModalNotice({
        type: "error",
        text: err.response?.data?.message || "Unable to reopen complaint.",
      });
    } finally {
      setLifecycleBusy(false);
    }
  };

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setProfileNotice({ type: "", text: "" });
    try {
      setSavingProfile(true);
      const res = await API.put("/auth/profile", profileForm);
      setProfileNotice({ type: "success", text: res.data.message });
      if (onUserUpdate && res.data.user) {
        onUserUpdate(res.data.user);
      }
    } catch (err) {
      setProfileNotice({
        type: "error",
        text: err.response?.data?.message || "Unable to update profile.",
      });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setPasswordNotice({ type: "", text: "" });
    if (passwordForm.newPassword.length < 8) {
      setPasswordNotice({ type: "error", text: "New password must be at least 8 characters." });
      return;
    }
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      setPasswordNotice({ type: "error", text: "New passwords do not match." });
      return;
    }
    try {
      setSavingPassword(true);
      const res = await API.put("/auth/change-password", {
        currentPassword: passwordForm.currentPassword,
        newPassword: passwordForm.newPassword,
      });
      setPasswordNotice({ type: "success", text: res.data.message });
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
    } catch (err) {
      setPasswordNotice({
        type: "error",
        text: err.response?.data?.message || "Unable to change password.",
      });
    } finally {
      setSavingPassword(false);
    }
  };

  const handleTopbarSearch = (e) => {
    if (e.key === "Enter") {
      const next = { ...filters, search: searchQuery, page: 1 };
      setFilters(next);
      setActivePage("My Complaints");
      loadMyComplaints(next);
    }
  };

  const statsCards = [
    {
      label: "Total Complaints",
      value: overviewStats.total ?? 0,
      description: "All your submissions",
      icon: FileText,
      color: "stat-purple",
    },
    {
      label: "Pending",
      value: overviewStats.pending ?? 0,
      description: "Awaiting verification",
      icon: Clock3,
      color: "stat-orange",
    },
    {
      label: "In Progress",
      value: overviewStats.inProgress ?? 0,
      description: "Being addressed",
      icon: AlertCircle,
      color: "stat-blue",
    },
    {
      label: "Resolved",
      value: overviewStats.resolved ?? 0,
      description: "Successfully closed",
      icon: CheckCircle2,
      color: "stat-green",
    },
    {
      label: "Rejected",
      value: overviewStats.rejected ?? 0,
      description: "Invalid or duplicate",
      icon: XCircle,
      color: "stat-red",
    },
  ];

  const renderContent = () => {
    if (activePage === "Overview") {
      return (
        <>
          <section className="welcome-banner">
            <div>
              <span className="welcome-label">
                <Sparkles size={14} /> YOUR CITIZEN SPACE
              </span>
              <h2>Welcome, {user?.name || "Citizen"}!</h2>
              <p>
                Your voice matters. Raise civic grievances with map pinpointing,
                attach supporting evidence, and track every stage of resolution.
              </p>
              <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
                <button
                  className="dash-primary-btn"
                  onClick={() => selectPage("Submit Complaint")}
                >
                  Submit a Complaint <ArrowRight size={16} />
                </button>
                <button
                  type="button"
                  className="dash-secondary-btn"
                  onClick={() => selectPage("Rewards")}
                >
                  <Award size={15} /> Rewards:{" "}
                  {rewardsSummary?.totalPoints ?? user?.rewardPoints ?? 0} /{" "}
                  {rewardsSummary?.threshold ?? 20} pts
                </button>
              </div>
            </div>
            <div className="welcome-art">
              <div className="welcome-art-circle">
                <ShieldCheck size={55} />
              </div>
              <span className="art-sparkle sparkle-one">✦</span>
              <span className="art-sparkle sparkle-two">✧</span>
            </div>
          </section>

          <div className="dash-section-heading">
            <div>
              <h3>Complaint Overview</h3>
              <p>Live summary of your grievance activity.</p>
            </div>
            <span className="dash-period">
              <CalendarDays size={14} /> All time
            </span>
          </div>

          <section className="stats-grid stats-grid-five">
            {statsCards.map((stat) => {
              const Icon = stat.icon;
              return (
                <article className="stat-card" key={stat.label}>
                  <div className="stat-top">
                    <span className={`stat-icon ${stat.color}`}>
                      <Icon size={20} />
                    </span>
                    <ArrowUpRight size={16} className="stat-arrow" />
                  </div>
                  <p>{stat.label}</p>
                  <h3>{stat.value}</h3>
                  <small>{stat.description}</small>
                </article>
              );
            })}
          </section>

          {recentComplaints.some((c) => getCitizenGuidance(c).actionRequired) && (
            <section className="nx-next-steps-card" style={{ marginTop: 22 }}>
              <strong style={{ fontSize: 13.5, color: "#2B1E68" }}>
                Action Needed on Your Complaints
              </strong>
              <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 4 }}>
                {recentComplaints
                  .filter((c) => getCitizenGuidance(c).actionRequired)
                  .map((c) => {
                    const g = getCitizenGuidance(c);
                    return (
                      <div
                        key={c._id}
                        style={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "space-between",
                          gap: 10,
                          flexWrap: "wrap",
                          background: "#FFFFFF",
                          padding: "10px 13px",
                          borderRadius: 10,
                          border: "1px solid #E3E1F5",
                        }}
                      >
                        <div>
                          <strong style={{ fontSize: 13 }}>
                            {c.complaintId} · {c.title}
                          </strong>
                          <div style={{ fontSize: 12, color: "#5B5374", marginTop: 2 }}>
                            {g.nextStep}
                          </div>
                        </div>
                        <button
                          type="button"
                          className="dash-primary-btn"
                          onClick={() => openComplaintDetail(c._id)}
                        >
                          {g.actionLabel || "Review"}
                        </button>
                      </div>
                    );
                  })}
              </div>
            </section>
          )}

          <div className="dash-section-heading recent-heading">
            <div>
              <h3>Recent Complaint Activity</h3>
              <p>Keep track of your latest submitted grievances.</p>
            </div>
            <button
              className="dash-text-btn"
              onClick={() => selectPage("My Complaints")}
            >
              View all <ArrowRight size={15} />
            </button>
          </div>

          <section className="complaint-table-card">
            <div className="table-toolbar">
              <div className="table-title">
                <FileText size={18} />
                <strong>Your recent complaints</strong>
              </div>
              <button
                className="dash-filter-btn"
                onClick={() => selectPage("My Complaints")}
              >
                Manage complaints
              </button>
            </div>

            {recentComplaints.length === 0 ? (
              <div className="empty-state">
                <div className="empty-icon">
                  <FileText size={29} />
                </div>
                <h3>No complaints yet</h3>
                <p>
                  When you submit a grievance, its details and status will
                  appear here.
                </p>
                <button
                  className="dash-primary-btn"
                  onClick={() => selectPage("Submit Complaint")}
                >
                  <PlusCircle size={16} /> Raise your first complaint
                </button>
              </div>
            ) : (
              <div className="citizen-table-wrap" style={{ marginTop: 12 }}>
                <table className="citizen-table">
                  <thead>
                    <tr>
                      <th>Tracking ID</th>
                      <th>Issue</th>
                      <th>Department</th>
                      <th>Status</th>
                      <th>Updated</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recentComplaints.map((c) => (
                      <tr key={c._id}>
                        <td><strong>{c.complaintId}</strong></td>
                        <td>
                          <div style={{ fontWeight: 700 }}>{c.title}</div>
                          <small style={{ color: "#9190A9" }}>{c.category}</small>
                        </td>
                        <td>{c.assignedDepartment}</td>
                        <td><CitizenStatusBadge status={c.status} /></td>
                        <td>{formatDate(c.updatedAt)}</td>
                        <td>
                          <button
                            className="dash-filter-btn"
                            onClick={() => openComplaintDetail(c._id)}
                          >
                            Track Details
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        </>
      );
    }

    if (activePage === "My Complaints") {
      return (
        <section className="page-card">
          <div className="dash-section-heading">
            <div>
              <h3>My Complaints</h3>
              <p>Search, filter, inspect timelines, and provide resolution feedback.</p>
            </div>
            <button
              className="dash-primary-btn"
              onClick={() => selectPage("Submit Complaint")}
            >
              <PlusCircle size={16} /> New Complaint
            </button>
          </div>

          <div className="c-filters-bar">
            <div className="c-search-grow">
              <Search size={15} />
              <input
                placeholder="Search by complaint ID or title..."
                aria-label="Search by complaint ID or title"
                value={filters.search}
                onChange={(e) =>
                  setFilters((prev) => ({ ...prev, search: e.target.value, page: 1 }))
                }
              />
            </div>

            <select
              className="c-filter-select"
              aria-label="Filter by status"
              value={filters.status}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, status: e.target.value, page: 1 }))
              }
            >
              <option value="All">All Statuses</option>
              <option value="Submitted">Submitted</option>
              <option value="Under Verification">Under Verification</option>
              <option value="Under Review">Under Review</option>
              <option value="Verified">Verified</option>
              <option value="Assigned">Assigned</option>
              <option value="In Progress">In Progress</option>
              <option value="Resolution Submitted">Resolution Submitted</option>
              <option value="Reopened">Reopened</option>
              <option value="Escalated">Escalated</option>
              <option value="Resolved">Resolved</option>
              <option value="Rejected">Rejected</option>
            </select>

            <select
              className="c-filter-select"
              aria-label="Filter by category"
              value={filters.category}
              onChange={(e) =>
                setFilters((prev) => ({ ...prev, category: e.target.value, page: 1 }))
              }
            >
              <option value="All">All Categories</option>
              {CATEGORY_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {opt.label}
                </option>
              ))}
            </select>

            <label className="c-date-filter">
              <span>Submitted date</span>
              <input
                type="date"
                className="c-filter-input"
                aria-label="Filter by submitted date"
                value={filters.submittedDate}
                onChange={(e) =>
                  setFilters((prev) => ({
                    ...prev,
                    submittedDate: e.target.value,
                    page: 1,
                  }))
                }
              />
            </label>

            <button
              className="dash-primary-btn"
              onClick={() => loadMyComplaints({ ...filters, page: 1 })}
            >
              Filter
            </button>
          </div>

          {highlightedComplaint && (
            <div className="nx-new-complaint-highlight" role="status">
              <div className="nx-highlight-top">
                <div className="nx-highlight-title-group">
                  <span className="nx-new-pill">Newly Submitted</span>
                  <span className="nx-tracking-id-chip">
                    {highlightedComplaint.complaintId}
                  </span>
                </div>
                <button
                  type="button"
                  className="nx-dismiss-btn"
                  aria-label="Dismiss highlight"
                  onClick={() => setHighlightedComplaint(null)}
                >
                  <X size={16} />
                </button>
              </div>
              <div className="nx-highlight-body">
                <div>
                  <strong>{highlightedComplaint.title}</strong>
                  <div className="nx-highlight-meta">
                    <span>Category: {highlightedComplaint.category}</span>
                    <span>Submitted: {formatDateTime(highlightedComplaint.createdAt)}</span>
                    <span>
                      Status: <CitizenStatusBadge status={highlightedComplaint.status} />
                    </span>
                  </div>
                </div>
                <button
                  type="button"
                  className="dash-primary-btn"
                  style={{ minHeight: 38, padding: "0 15px", fontSize: 12.5 }}
                  onClick={() => openComplaintDetail(highlightedComplaint._id)}
                >
                  View Details / Track Complaint <ArrowRight size={15} />
                </button>
              </div>
            </div>
          )}

          {loadingList ? (
            <div className="empty-state"><p>Loading your complaints...</p></div>
          ) : myComplaints.length === 0 ? (
            <div className="empty-state">
              <div className="empty-icon"><FileText size={29} /></div>
              <h3>No complaints found</h3>
              <p>Try adjusting your filters or submit a new grievance.</p>
            </div>
          ) : (
            <>
              <div className="citizen-table-wrap">
                <table className="citizen-table">
                  <thead>
                    <tr>
                      <th>Tracking ID</th>
                      <th>Title & Category</th>
                      <th>Department & Officer</th>
                      <th>Priority</th>
                      <th>Status</th>
                      <th>Submitted</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {myComplaints.map((c) => {
                      const isNewlySubmitted = highlightedComplaint?._id === c._id;
                      return (
                      <tr
                        key={c._id}
                        className={isNewlySubmitted ? "nx-row-highlight" : ""}
                      >
                        <td>
                          <strong>{c.complaintId}</strong>
                          {isNewlySubmitted && (
                            <span className="nx-new-pill" style={{ marginLeft: 7 }}>
                              NEW
                            </span>
                          )}
                        </td>
                        <td>
                          <div style={{ fontWeight: 700 }}>{c.title}</div>
                          <small style={{ color: "#9190A9" }}>{c.category} · {c.location?.address}</small>
                        </td>
                        <td>
                          <div>{c.assignedDepartment}</div>
                          <small style={{ color: "#686783" }}>
                            {c.assignedOfficer?.name || "Awaiting officer"}
                          </small>
                        </td>
                        <td>{c.priority || "Medium"}</td>
                        <td><CitizenStatusBadge status={c.status} /></td>
                        <td>{formatDate(c.createdAt)}</td>
                        <td>
                          <button
                            className="dash-filter-btn"
                            onClick={() => openComplaintDetail(c._id)}
                          >
                            View Details
                          </button>
                        </td>
                      </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              <div className="c-pagination">
                <span>
                  Page {pagination.page} of {pagination.totalPages} ({pagination.total} total)
                </span>
                <div style={{ display: "flex", gap: 8 }}>
                  <button
                    className="dash-secondary-btn"
                    disabled={pagination.page <= 1}
                    onClick={() => {
                      const next = { ...filters, page: pagination.page - 1 };
                      setFilters(next);
                      loadMyComplaints(next);
                    }}
                  >
                    Previous
                  </button>
                  <button
                    className="dash-secondary-btn"
                    disabled={pagination.page >= pagination.totalPages}
                    onClick={() => {
                      const next = { ...filters, page: pagination.page + 1 };
                      setFilters(next);
                      loadMyComplaints(next);
                    }}
                  >
                    Next
                  </button>
                </div>
              </div>
            </>
          )}
        </section>
      );
    }

    if (activePage === "Submit Complaint") {
      const potentialDuplicates =
        aiAnalysisResult?.duplicateCheck?.potentialDuplicates || [];
      const needsDuplicateConfirm =
        potentialDuplicates.length > 0 && !confirmNotDuplicate;

      return (
        <section className="page-card">
          <div className="dash-section-heading">
            <div>
              <h3>Submit a Complaint</h3>
              <p>
                Follow the guided steps below: describe the issue, run optional AI analysis & duplicate check, set location, attach evidence, and submit.
              </p>
            </div>
            <span className="form-step-label">GUIDED FILING</span>
          </div>

          {submitMessage.type === "success" && submittedComplaintSummary ? (
            <div className="nx-submit-success-card" role="status" aria-live="polite">
              <div className="nx-success-icon-wrap">
                <CheckCircle2 size={28} />
              </div>
              <div className="nx-success-content">
                <div className="nx-success-header-row">
                  <div>
                    <h3>Complaint Submitted Successfully</h3>
                    <p>
                      Your civic grievance has been recorded and routed for verification.
                    </p>
                  </div>
                  <div className="nx-tracking-id-box">
                    <small>Complaint Tracking ID</small>
                    <strong>{submittedComplaintSummary.complaintId}</strong>
                  </div>
                </div>

                <div className="nx-success-summary-grid">
                  <div>
                    <small>Title</small>
                    <strong>{submittedComplaintSummary.title}</strong>
                  </div>
                  <div>
                    <small>Category</small>
                    <strong>{submittedComplaintSummary.category}</strong>
                  </div>
                  <div>
                    <small>Submitted On</small>
                    <strong>{formatDateTime(submittedComplaintSummary.createdAt)}</strong>
                  </div>
                  <div>
                    <small>Current Status</small>
                    <div>
                      <CitizenStatusBadge status={submittedComplaintSummary.status} />
                    </div>
                  </div>
                </div>

                <div className="nx-redirect-notice">
                  <Loader2 size={15} className="spin" />
                  <span>
                    Redirecting you to <strong>My Complaints</strong> to track your report automatically...
                  </span>
                </div>

                <div className="nx-success-actions">
                  <button
                    type="button"
                    className="dash-primary-btn"
                    onClick={() => navigateToTrackingWithComplaint(submittedComplaintSummary)}
                  >
                    View Details / Track Complaint <ArrowRight size={15} />
                  </button>
                  <button
                    type="button"
                    className="dash-secondary-btn"
                    onClick={() => {
                      clearRedirectTimer();
                      setSubmittedComplaintSummary(null);
                      setSubmitMessage({ type: "", text: "", complaintId: "" });
                    }}
                  >
                    Submit Another Complaint
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <>
              {submitMessage.text && (
                <div className={`citizen-alert ${submitMessage.type}`} role="alert">
                  {submitMessage.type === "success" ? (
                    <CheckCircle2 size={17} />
                  ) : (
                    <AlertCircle size={17} />
                  )}
                  <div style={{ flex: 1 }}>
                    {submitMessage.text}
                    {submitMessage.complaintId && (
                      <span style={{ marginLeft: 8, fontWeight: 800 }}>
                        Tracking ID: {submitMessage.complaintId}
                      </span>
                    )}
                  </div>
                </div>
              )}

              <form className="complaint-form" onSubmit={handleSubmitComplaint}>
            <div className="nx-complainant-card" aria-label="Registered complainant contact details">
              <div className="nx-complainant-head">
                <div>
                  <span className="nx-authority-kicker">
                    <UserRound size={13} /> Registered Complainant Contact
                  </span>
                  <strong>Used automatically for acknowledgement emails & officer follow-up</strong>
                </div>
                <button
                  type="button"
                  className="dash-secondary-btn"
                  style={{ minHeight: 34, padding: "0 12px", fontSize: 12 }}
                  onClick={() => selectPage("My Profile")}
                >
                  Edit in My Profile
                </button>
              </div>
              <div className="nx-complainant-grid">
                <div>
                  <small>Full Name</small>
                  <strong>{user?.name || "Loading..."}</strong>
                </div>
                <div>
                  <small>Registered Email</small>
                  <strong>{user?.email || "Loading..."}</strong>
                </div>
                <div>
                  <small>Registered Mobile</small>
                  <strong>{user?.phone || "Not set — update in My Profile"}</strong>
                </div>
              </div>
              <small className="nx-authority-disclaimer">
                Your registered account email receives status updates (respecting notification preferences). Authority phone/email contacts shown below are strictly separate and never overwrite your personal contact details.
              </small>
            </div>

            <div className="form-field">
              <label>1. Choose Primary Civic Department</label>
              <div className="nx-dept-picker" role="radiogroup" aria-label="Primary civic department">
                {PRIMARY_CITIZEN_DEPARTMENTS.map((dept) => {
                  const Icon = dept.icon;
                  const selected = formState.department === dept.name;
                  return (
                    <button
                      key={dept.name}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      className={`nx-dept-card ${selected ? "selected" : ""}`}
                      onClick={() => handlePrimaryDepartmentSelect(dept.name)}
                    >
                      <span className="nx-dept-card-icon">
                        <Icon size={18} />
                      </span>
                      <div className="nx-dept-card-body">
                        <strong>{dept.name}</strong>
                        <small>{dept.description}</small>
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="form-field">
              <label htmlFor="complaint-title">2. Complaint title</label>
              <input
                id="complaint-title"
                value={formState.title}
                onChange={(e) => setFormState({ ...formState, title: e.target.value })}
                placeholder="Briefly summarize the civic issue (e.g. Severe pothole near school gate)"
                maxLength={120}
                required
              />
            </div>

            <div className="form-field">
              <label htmlFor="description">Detailed description</label>
              <textarea
                id="description"
                rows="4"
                value={formState.description}
                onChange={(e) => setFormState({ ...formState, description: e.target.value })}
                placeholder="Explain what is wrong, how long it has persisted, and nearby landmarks..."
                maxLength={3000}
                required
              />
            </div>

            <div className="ai-assist-panel">
              <div className="ai-assist-head">
                <div className="ai-assist-title">
                  <BrainCircuit size={18} />
                  <span>AI Category, Department & Similar-Issue Check</span>
                </div>
                <button
                  type="button"
                  className="dash-secondary-btn"
                  onClick={handleAnalyzeDraft}
                  disabled={aiLoading}
                >
                  <Sparkles size={14} style={{ marginRight: 5 }} />
                  {aiLoading ? "Analyzing..." : "Analyze Description & Check Duplicates"}
                </button>
              </div>

              <small style={{ color: "#5B5374", fontSize: 12 }}>
                Optional helper: suggests a matching category and active department from your description, and checks recent complaints nearby so you can avoid accidental duplicates. Personal contact details are never sent to AI.
              </small>

              {aiError && (
                <div className="citizen-alert error" role="alert" style={{ marginBottom: 0 }}>
                  <AlertCircle size={16} /> {aiError}
                </div>
              )}

              {aiAnalysisResult && (
                <>
                  {aiAnalysisResult.ai?.available ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8 }}>
                        <span className="ai-badge-chip">
                          <Sparkles size={12} /> AI Recommendation ({aiAnalysisResult.ai.provider}) — Editable
                        </span>
                        <button
                          type="button"
                          className="dash-primary-btn"
                          style={{ minHeight: 34, padding: "0 13px", fontSize: 12 }}
                          onClick={applyAiSuggestions}
                        >
                          Apply AI Suggestions
                        </button>
                      </div>

                      <div className="ai-result-grid">
                        <div className="ai-result-card">
                          <small>
                            Suggested Category (
                            {Math.round((aiAnalysisResult.ai.categoryConfidence || 0) * 100)}% confidence)
                          </small>
                          <strong>{aiAnalysisResult.ai.suggestedCategory}</strong>
                          <p>{aiAnalysisResult.ai.categoryReason}</p>
                        </div>
                        <div className="ai-result-card">
                          <small>
                            Recommended Department (
                            {Math.round((aiAnalysisResult.ai.departmentConfidence || 0) * 100)}% confidence)
                          </small>
                          <strong>{aiAnalysisResult.ai.recommendedDepartment}</strong>
                          <p>{aiAnalysisResult.ai.departmentReason}</p>
                        </div>
                      </div>
                    </div>
                  ) : (
                    <div
                      style={{
                        padding: "10px 13px",
                        borderRadius: 10,
                        background: "#FFFFFF",
                        border: "1px solid #E3E1F5",
                        fontSize: 12.5,
                        color: "#5B5374",
                      }}
                    >
                      <span className="ai-badge-chip warn" style={{ marginRight: 8 }}>
                        AI Unavailable
                      </span>
                      {aiAnalysisResult.ai?.message ||
                        "Automated AI categorization is unavailable. Please select category and department manually."}
                    </div>
                  )}

                  {potentialDuplicates.length > 0 ? (
                    <div className="ai-dup-box">
                      <strong style={{ fontSize: 13, color: "#804700" }}>
                        Similar Recent Complaints Found ({potentialDuplicates.length})
                      </strong>
                      <p style={{ fontSize: 12, color: "#6E4B1F", margin: "4px 0 0" }}>
                        {aiAnalysisResult.duplicateCheck?.limitationsNote}
                      </p>
                      {potentialDuplicates.map((dup) => (
                        <div className="ai-dup-item" key={dup.complaintId}>
                          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
                            <strong>
                              {dup.complaintId} · {dup.title}
                            </strong>
                            <span style={{ color: "#5C49E6", fontWeight: 700 }}>
                              {dup.status} · {Math.round(dup.similarityScore * 100)}% match
                            </span>
                          </div>
                          <div style={{ color: "#5B5374", marginTop: 3 }}>
                            {dup.assignedDepartment} · {dup.area}
                            {dup.distanceKm !== null ? ` · ~${dup.distanceKm} km away` : ""} — {dup.explanation}
                          </div>
                        </div>
                      ))}

                      <label
                        style={{
                          display: "flex",
                          alignItems: "center",
                          gap: 8,
                          marginTop: 10,
                          fontSize: 12.5,
                          fontWeight: 700,
                          color: "#5C3A0B",
                          cursor: "pointer",
                        }}
                      >
                        <input
                          type="checkbox"
                          checked={confirmNotDuplicate}
                          onChange={(e) => setConfirmNotDuplicate(e.target.checked)}
                        />
                        I reviewed these existing complaints and confirm this is a separate issue.
                      </label>
                    </div>
                  ) : (
                    <div style={{ fontSize: 12, color: "#1B7F52", fontWeight: 600 }}>
                      No closely matching open complaints detected in this area ({aiAnalysisResult.duplicateCheck?.checkedCandidateCount || 0} recent records compared).
                    </div>
                  )}
                </>
              )}
            </div>

            <div className="form-row">
              <div className="form-field">
                <label htmlFor="category">
                  Complaint category
                  {aiAnalysisResult?.ai?.available &&
                    formState.category === aiAnalysisResult.ai.suggestedCategory && (
                      <span className="ai-badge-chip" style={{ marginLeft: 8 }}>
                        Suggested by AI
                      </span>
                    )}
                </label>
                <select
                  id="category"
                  value={formState.category}
                  onChange={(e) => handleCategoryChange(e.target.value)}
                  required
                >
                  <option value="" disabled>
                    Select a category
                  </option>
                  {CATEGORY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>
                      {opt.label} ({opt.department})
                    </option>
                  ))}
                </select>
              </div>

              <div className="form-field">
                <label htmlFor="department">
                  Assigned civic department
                  {aiAnalysisResult?.ai?.available &&
                    formState.department === aiAnalysisResult.ai.recommendedDepartment && (
                      <span className="ai-badge-chip" style={{ marginLeft: 8 }}>
                        Recommended by AI
                      </span>
                    )}
                </label>
                <select
                  id="department"
                  value={formState.department}
                  onChange={(e) => handlePrimaryDepartmentSelect(e.target.value)}
                  required
                >
                  <option value="" disabled>
                    Select Electricity, Roadways, or Water Supply
                  </option>
                  {activeDepartments.map((dept) => (
                    <option key={dept} value={dept}>
                      {dept}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            <div className="form-row">
              <div className="form-field">
                <label htmlFor="location">3. Address / exact location</label>
                <input
                  ref={locationInputRef}
                  id="location"
                  value={formState.location}
                  onChange={(e) => {
                    addressEditedManuallyRef.current = Boolean(e.target.value.trim());
                    setFormState({ ...formState, location: e.target.value });
                  }}
                  placeholder="Enter street, landmark, or locality"
                  maxLength={300}
                  required
                />
                {detectedAddressHint?.address &&
                  detectedAddressHint.address !== formState.location && (
                    <div className="loc-suggestion-chip">
                      <span>
                        {detectedAddressHint.source === "gps"
                          ? "Detected GPS address:"
                          : "Pinned address:"}{" "}
                        <strong>{detectedAddressHint.address}</strong>
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          addressEditedManuallyRef.current = false;
                          areaEditedManuallyRef.current = false;
                          setFormState((prev) => ({
                            ...prev,
                            location: detectedAddressHint.address,
                            administrativeArea:
                              detectedAddressHint.locality || prev.administrativeArea,
                          }));
                          setDetectedAddressHint(null);
                        }}
                      >
                        Use detected address
                      </button>
                    </div>
                  )}
              </div>

              <div className="form-field">
                <label htmlFor="admin-area">City / District / Ward (optional)</label>
                <input
                  id="admin-area"
                  value={formState.administrativeArea}
                  onChange={(e) => {
                    areaEditedManuallyRef.current = Boolean(e.target.value.trim());
                    setFormState({ ...formState, administrativeArea: e.target.value });
                  }}
                  placeholder="e.g. Mangalore"
                  maxLength={150}
                />
              </div>
            </div>

            <LocationMapPicker
              latitude={formState.latitude}
              longitude={formState.longitude}
              onChange={({ latitude, longitude }) =>
                setFormState((prev) => ({ ...prev, latitude, longitude }))
              }
              onAddressResolved={({ address, locality, source, forceApply }) => {
                if (!address) return;
                if (forceApply || !addressEditedManuallyRef.current) {
                  addressEditedManuallyRef.current = false;
                  setDetectedAddressHint(null);
                  setFormState((prev) => ({
                    ...prev,
                    location: address,
                    administrativeArea:
                      forceApply || !areaEditedManuallyRef.current
                        ? locality || prev.administrativeArea
                        : prev.administrativeArea,
                  }));
                } else {
                  setDetectedAddressHint({ address, locality, source });
                }
              }}
              onSwitchToManual={() => {
                setDetectedAddressHint(null);
                if (!addressEditedManuallyRef.current) {
                  setFormState((prev) => ({
                    ...prev,
                    location: "",
                    administrativeArea: areaEditedManuallyRef.current
                      ? prev.administrativeArea
                      : "",
                  }));
                }
                setTimeout(() => locationInputRef.current?.focus(), 0);
              }}
            />

            <div className="nx-authority-contact-card" aria-live="polite">
              <div className="nx-authority-contact-head">
                <div>
                  <span className="nx-authority-kicker">
                    <Phone size={14} /> Nearest Verified Lower-Level Authority
                  </span>
                  <h4>Direct Department Contact (Optional)</h4>
                </div>
                {contactLookup.found && contactLookup.contact && (
                  <span className="ai-badge-chip">
                    Verified Official
                  </span>
                )}
              </div>

              {!formState.department ? (
                <p className="nx-authority-empty">
                  Select <strong>Electricity Department</strong>,{" "}
                  <strong>Roadways Department</strong>, or{" "}
                  <strong>Water Supply Department</strong> above to look up the nearest verified local authority for your location.
                </p>
              ) : contactLookup.loading ? (
                <p className="nx-authority-empty">
                  <Loader2 size={14} className="spin" style={{ marginRight: 6 }} />
                  Looking up verified authority contact for {formState.department}...
                </p>
              ) : contactLookup.error ? (
                <p className="nx-authority-empty">{contactLookup.error}</p>
              ) : contactLookup.found && contactLookup.contact ? (
                <>
                  <div className="nx-authority-meta">
                    <div>
                      <strong>{contactLookup.contact.name}</strong>
                      <span>
                        {contactLookup.contact.designation || "Field Authority"} ·{" "}
                        {contactLookup.contact.department}
                      </span>
                    </div>
                    <div className="nx-authority-area">
                      <span>
                        Jurisdiction:{" "}
                        {[
                          contactLookup.contact.ward,
                          contactLookup.contact.locality,
                          contactLookup.contact.administrativeArea,
                        ]
                          .filter(Boolean)
                          .join(", ") || "Assigned Service Area"}
                      </span>
                      {contactLookup.contact.distanceKm !== null && (
                        <small>
                          ~{contactLookup.contact.distanceKm} km from selected pin
                        </small>
                      )}
                    </div>
                  </div>

                  <div className="nx-contact-actions">
                    {contactLookup.contact.phone && (
                      <>
                        <a
                          className="dash-secondary-btn nx-contact-btn"
                          href={
                            contactLookup.contact.telUri ||
                            `tel:${contactLookup.contact.phone}`
                          }
                        >
                          <Phone size={15} /> Call Authority ({contactLookup.contact.phone})
                        </a>
                        <button
                          type="button"
                          className="dash-secondary-btn"
                          onClick={() =>
                            handleCopyContact("phone", contactLookup.contact.phone)
                          }
                        >
                          {copiedContactField === "phone" ? "Phone Copied" : "Copy Number"}
                        </button>
                      </>
                    )}
                    {contactLookup.contact.email && (
                      <>
                        <a
                          className="dash-secondary-btn nx-contact-btn"
                          href={buildAuthorityMailtoHref(contactLookup.contact)}
                        >
                          <Mail size={15} /> Email Authority ({contactLookup.contact.email})
                        </a>
                        <a
                          className="dash-secondary-btn nx-contact-btn"
                          href={buildAuthorityGmailHref(contactLookup.contact)}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink size={14} /> Open in Gmail
                        </a>
                        <button
                          type="button"
                          className="dash-secondary-btn"
                          onClick={() =>
                            handleCopyContact("email", contactLookup.contact.email)
                          }
                        >
                          {copiedContactField === "email" ? "Email Copied" : "Copy Email"}
                        </button>
                      </>
                    )}
                  </div>

                  {(!contactLookup.contact.email || !contactLookup.contact.phone) && (
                    <p className="nx-authority-disclaimer" style={{ fontStyle: "italic" }}>
                      {!contactLookup.contact.email
                        ? "Official department email address is not published for this contact; use Call Authority or submit online below."
                        : "Official telephone number is not published for this contact; use Email Authority or submit online below."}
                    </p>
                  )}

                  <p className="nx-authority-disclaimer">
                    Calling or emailing directly connects you outside the portal and does{" "}
                    <strong>not</strong> automatically register or track a complaint in NagrikX.
                    Submit the form below for a 21-day tracked grievance ID and automatic escalation.
                  </p>

                  <div className="nx-direct-log-box">
                    <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer", fontSize: 12.5, fontWeight: 600 }}>
                      <input
                        type="checkbox"
                        checked={directContactLog.enabled}
                        onChange={(e) =>
                          setDirectContactLog((prev) => ({
                            ...prev,
                            enabled: e.target.checked,
                          }))
                        }
                      />
                      Register my direct call/email contact with this NagrikX submission
                    </label>
                    {directContactLog.enabled && (
                      <div style={{ display: "flex", gap: 12, marginTop: 8, fontSize: 12 }}>
                        <label style={{ display: "flex", alignItems: "center", gap: 5 }}>
                          <input
                            type="radio"
                            name="contactedVia"
                            checked={directContactLog.contactedVia === "call"}
                            onChange={() =>
                              setDirectContactLog((prev) => ({
                                ...prev,
                                contactedVia: "call",
                              }))
                            }
                          />
                          Called authority
                        </label>
                        <label style={{ display: "flex", alignItems: "center", gap: 5 }}>
                          <input
                            type="radio"
                            name="contactedVia"
                            checked={directContactLog.contactedVia === "email"}
                            onChange={() =>
                              setDirectContactLog((prev) => ({
                                ...prev,
                                contactedVia: "email",
                              }))
                            }
                          />
                          Emailed authority
                        </label>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <p className="nx-authority-empty">
                  {contactLookup.message ||
                    "No verified lower-level authority contact is currently available for this department and location. Please submit your complaint below through NagrikX so it is tracked and routed automatically."}
                </p>
              )}
            </div>

            <div className="form-field">
              <label htmlFor="attachment">
                4. Supporting photographs or PDF documents (optional, up to 5 files, max 5 MB each)
              </label>
              <input
                id="attachment"
                type="file"
                multiple
                accept="image/jpeg,image/png,image/webp,image/gif,.pdf"
                onChange={handleFilesSelected}
              />
              <small>
                Permitted formats: JPG, PNG, WEBP, GIF, and PDF. Files are validated securely.
              </small>

              {selectedFiles.length > 0 && (
                <div className="file-chip-list">
                  {selectedFiles.map((file, idx) => (
                    <div className="file-chip-row" key={`${file.name}-${idx}`}>
                      <span>
                        <Upload size={12} style={{ marginRight: 6 }} />
                        {file.name} ({Math.max(1, Math.round(file.size / 1024))} KB)
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setSelectedFiles((prev) => prev.filter((_, i) => i !== idx))
                        }
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="form-actions">
              <button
                type="button"
                className="dash-secondary-btn"
                disabled={submittingComplaint}
                onClick={() => selectPage("Overview")}
              >
                Cancel
              </button>
              <button
                type="submit"
                className="dash-primary-btn"
                disabled={submittingComplaint || needsDuplicateConfirm}
              >
                {submittingComplaint ? (
                  <>
                    <Loader2 size={16} className="spin" /> Submitting Complaint...
                  </>
                ) : (
                  <>
                    5. Submit Through NagrikX <ArrowRight size={16} />
                  </>
                )}
              </button>
            </div>
          </form>
            </>
          )}
        </section>
      );
    }

    if (activePage === "Rewards") {
      const totalPts = rewardsSummary?.totalPoints ?? user?.rewardPoints ?? 0;
      const threshold = rewardsSummary?.threshold ?? 20;
      const progressPct =
        rewardsSummary?.progressPercent ??
        Math.min(100, Math.round((totalPts / threshold) * 100));
      const remainingPts =
        rewardsSummary?.remainingPoints ?? Math.max(0, threshold - totalPts);
      const earnedTransactions = rewardsSummary?.earnedTransactions || [];
      const vouchers = rewardsSummary?.vouchers || [];

      return (
        <>
          <section className="nx-rewards-hero">
            <div>
              <span className="welcome-label">
                <Award size={14} /> CITIZEN PARTICIPATION REWARDS
              </span>
              <h2>{totalPts} Reward Points</h2>
              <p>
                You earn <strong>1 reward point</strong> each time one of your submitted civic complaints reaches <strong>Resolved</strong> status. Reach <strong>{threshold} points</strong> to become eligible for a civic reward voucher.
              </p>

              <div className="nx-progress-wrap">
                <div className="nx-progress-labels">
                  <span>Progress to {threshold}-point voucher milestone</span>
                  <strong>
                    {Math.min(totalPts, threshold)} / {threshold} pts ({progressPct}%)
                  </strong>
                </div>
                <div className="nx-progress-track" role="progressbar" aria-valuenow={progressPct} aria-valuemin={0} aria-valuemax={100}>
                  <div className="nx-progress-fill" style={{ width: `${progressPct}%` }} />
                </div>
                <small>
                  {rewardsSummary?.eligible
                    ? "Congratulations! You have unlocked demo reward voucher eligibility."
                    : `${remainingPts} more resolved complaint${remainingPts === 1 ? "" : "s"} needed to unlock a voucher.`}
                </small>
              </div>
            </div>

            <div className="nx-rewards-cta-box">
              <div className="nx-rewards-badge">
                <Gift size={26} />
              </div>
              <strong>
                {rewardsSummary?.eligible ? "Voucher Eligible" : "Keep Reporting"}
              </strong>
              <p>
                {rewardsSummary?.redemptionDisclaimer ||
                  "Evaluation voucher subject to administrator approval. Third-party payouts are not active."}
              </p>
              <button
                type="button"
                className="dash-primary-btn"
                disabled={!rewardsSummary?.eligible || voucherBusy}
                onClick={handleRequestVoucher}
              >
                <Gift size={15} />
                {voucherBusy ? "Submitting Request..." : `Request Voucher (${threshold} pts)`}
              </button>
            </div>
          </section>

          {rewardsNotice.text && (
            <div className={`citizen-alert ${rewardsNotice.type}`} role="alert" style={{ marginTop: 16 }}>
              {rewardsNotice.type === "success" ? <CheckCircle2 size={16} /> : <AlertCircle size={16} />}
              {rewardsNotice.text}
            </div>
          )}

          <div className="profile-grid-two" style={{ marginTop: 22 }}>
            <section className="page-card" style={{ marginTop: 0 }}>
              <div className="dash-section-heading">
                <div>
                  <h3>Point-Earning Complaints ({earnedTransactions.length})</h3>
                  <p>1 point awarded once per verified resolved grievance.</p>
                </div>
              </div>

              {loadingRewards ? (
                <p style={{ fontSize: 13, color: "#5B5374" }}>Loading rewards history...</p>
              ) : earnedTransactions.length === 0 ? (
                <div className="c-empty-state" style={{ minHeight: 160 }}>
                  <Award size={28} />
                  <h3>No points earned yet</h3>
                  <p>Points are credited once a submitted complaint is verified and marked Resolved.</p>
                </div>
              ) : (
                <div className="citizen-table-wrap">
                  <table className="citizen-table">
                    <thead>
                      <tr>
                        <th>Complaint</th>
                        <th>Points</th>
                        <th>Awarded On</th>
                      </tr>
                    </thead>
                    <tbody>
                      {earnedTransactions.map((tx) => (
                        <tr key={tx._id}>
                          <td>
                            <strong>{tx.complaintCode || "Complaint"}</strong>
                            <div style={{ fontSize: 11.5, color: "#6F6A8A" }}>
                              {tx.complaintTitle || tx.description}
                            </div>
                          </td>
                          <td>
                            <span className="c-badge c-badge-resolved">+{tx.points} pt</span>
                          </td>
                          <td>{formatDate(tx.createdAt)}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            <section className="page-card" style={{ marginTop: 0 }}>
              <div className="dash-section-heading">
                <div>
                  <h3>Reward Vouchers ({vouchers.length})</h3>
                  <p>Voucher approval and redemption status.</p>
                </div>
              </div>

              {vouchers.length === 0 ? (
                <div className="c-empty-state" style={{ minHeight: 160 }}>
                  <Gift size={28} />
                  <h3>No voucher requests yet</h3>
                  <p>Reach {threshold} points to request a reward voucher for administrator approval.</p>
                </div>
              ) : (
                <div className="citizen-table-wrap">
                  <table className="citizen-table">
                    <thead>
                      <tr>
                        <th>Voucher Code</th>
                        <th>Status</th>
                        <th>Note</th>
                      </tr>
                    </thead>
                    <tbody>
                      {vouchers.map((v) => (
                        <tr key={v._id}>
                          <td>
                            <strong>{v.voucherCode}</strong>
                            <div style={{ fontSize: 11, color: "#6F6A8A" }}>
                              {v.pointsUsed} pts · {formatDate(v.createdAt)}
                            </div>
                          </td>
                          <td>
                            <span
                              className={`c-badge ${
                                v.status === "approved_demo_issued"
                                  ? "c-badge-resolved"
                                  : v.status === "rejected"
                                  ? "c-badge-rejected"
                                  : "c-badge-review"
                              }`}
                            >
                              {v.status === "approved_demo_issued"
                                ? "Demo Voucher Approved"
                                : v.status === "rejected"
                                ? "Declined (Points Refunded)"
                                : "Pending Admin Approval"}
                            </span>
                          </td>
                          <td style={{ fontSize: 11.5, color: "#4D4B68" }}>
                            {v.adminNote || v.title}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </section>
          </div>
        </>
      );
    }

    if (activePage === "Notifications") {
      return (
        <NotificationCenterPanel
          onCountChange={setUnreadCount}
          onNavigateRoute={(route, notif) => {
            if (notif?.complaint) {
              openComplaintDetail(notif.complaint);
            } else {
              selectPage(route || "My Complaints");
            }
          }}
        />
      );
    }

    if (activePage === "My Profile") {
      return (
        <div className="profile-grid-two">
          <section className="page-card" style={{ marginTop: 0 }}>
            <div className="dash-section-heading">
              <div>
                <h3>Citizen Profile</h3>
                <p>View and update your account details.</p>
              </div>
            </div>

            <div className="c-detail-grid" style={{ marginBottom: 18 }}>
              <div>
                <small>Registered Email</small>
                <strong>{user?.email || "Not available"}</strong>
              </div>
              <div>
                <small>Account Role</small>
                <strong>Citizen</strong>
              </div>
              <div>
                <small>Account Status</small>
                <strong style={{ textTransform: "capitalize" }}>
                  {user?.accountStatus || "Active"}
                </strong>
              </div>
              <div>
                <small>Member Since</small>
                <strong>{formatDate(user?.createdAt)}</strong>
              </div>
            </div>

            {profileNotice.text && (
              <div className={`citizen-alert ${profileNotice.type}`}>
                {profileNotice.text}
              </div>
            )}

            <form className="complaint-form" onSubmit={handleSaveProfile}>
              <div className="form-field">
                <label htmlFor="cit-name">Full Name</label>
                <input
                  id="cit-name"
                  value={profileForm.name}
                  onChange={(e) => setProfileForm({ ...profileForm, name: e.target.value })}
                  maxLength={100}
                  required
                />
              </div>
              <div className="form-field">
                <label htmlFor="cit-phone">Phone Number</label>
                <input
                  id="cit-phone"
                  value={profileForm.phone}
                  onChange={(e) => setProfileForm({ ...profileForm, phone: e.target.value })}
                  maxLength={20}
                  required
                />
              </div>
              <div className="form-actions">
                <button
                  type="submit"
                  className="dash-primary-btn"
                  disabled={savingProfile}
                >
                  {savingProfile ? "Saving..." : "Save Profile"}
                </button>
              </div>
            </form>
          </section>

          <section className="page-card" style={{ marginTop: 0 }}>
            <div className="dash-section-heading">
              <div>
                <h3>Security & Password</h3>
                <p>Update your password regularly to keep your account safe.</p>
              </div>
            </div>

            {passwordNotice.text && (
              <div className={`citizen-alert ${passwordNotice.type}`}>
                {passwordNotice.text}
              </div>
            )}

            <form className="complaint-form" onSubmit={handleChangePassword}>
              <div className="form-field">
                <label htmlFor="cit-curr-pw">Current Password</label>
                <input
                  id="cit-curr-pw"
                  type="password"
                  autoComplete="current-password"
                  value={passwordForm.currentPassword}
                  onChange={(e) =>
                    setPasswordForm({ ...passwordForm, currentPassword: e.target.value })
                  }
                  required
                />
              </div>
              <div className="form-field">
                <label htmlFor="cit-new-pw">New Password</label>
                <input
                  id="cit-new-pw"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  value={passwordForm.newPassword}
                  onChange={(e) =>
                    setPasswordForm({ ...passwordForm, newPassword: e.target.value })
                  }
                  required
                />
              </div>
              <div className="form-field">
                <label htmlFor="cit-conf-pw">Confirm New Password</label>
                <input
                  id="cit-conf-pw"
                  type="password"
                  autoComplete="new-password"
                  minLength={8}
                  maxLength={128}
                  value={passwordForm.confirmPassword}
                  onChange={(e) =>
                    setPasswordForm({ ...passwordForm, confirmPassword: e.target.value })
                  }
                  required
                />
              </div>
              <div className="form-actions" style={{ justifyContent: "space-between" }}>
                {onLogout && (
                  <button
                    type="button"
                    className="dash-secondary-btn"
                    onClick={onLogout}
                  >
                    <LogOut size={14} style={{ marginRight: 5 }} /> Sign Out
                  </button>
                )}
                <button
                  type="submit"
                  className="dash-primary-btn"
                  disabled={savingPassword}
                >
                  <KeyRound size={14} />
                  {savingPassword ? "Updating..." : "Update Password"}
                </button>
              </div>
            </form>
          </section>

          <div style={{ gridColumn: "1 / -1" }}>
            <NotificationPreferencesCard user={user} onUserUpdate={onUserUpdate} />
          </div>
        </div>
      );
    }

    return null;
  };

  const canProvideFeedback =
    detailComplaint &&
    ["Verified Resolved", "Resolved"].includes(detailComplaint.status) &&
    !detailComplaint.citizenReviewedAt &&
    detailComplaint.citizenRating === null;

  const canReopen =
    detailComplaint &&
    ["Verified Resolved", "Resolved", "Resolution Submitted"].includes(
      detailComplaint.status
    );

  const openInfoRequest = detailComplaint
    ? [...(detailComplaint.infoRequests || [])]
        .reverse()
        .find((item) => !item.response)
    : null;

  return (
    <div className="citizen-dashboard">
      {sidebarOpen && (
        <button
          className="sidebar-backdrop"
          aria-label="Close sidebar"
          onClick={() => setSidebarOpen(false)}
        />
      )}

      <aside className={`dash-sidebar ${sidebarOpen ? "sidebar-open" : ""}`}>
        <div className="dash-brand-row">
          <button className="dash-brand" onClick={onBack}>
            <span className="dash-brand-icon"><MapPin size={22} /></span>
            <span>Nagrik<span>X</span></span>
          </button>
          <button
            className="sidebar-close"
            onClick={() => setSidebarOpen(false)}
            aria-label="Close sidebar"
          >
            <X size={20} />
          </button>
        </div>

        <div className="sidebar-caption">CITIZEN PORTAL</div>
        <nav className="sidebar-nav">
          {navigation.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                className={`sidebar-link ${activePage === item.label ? "active" : ""}`}
                aria-current={activePage === item.label ? "page" : undefined}
                onClick={() => selectPage(item.label)}
              >
                <Icon size={19} />
                <span>{item.label}</span>
                {activePage === item.label && <span className="active-indicator" />}
              </button>
            );
          })}
        </nav>

        <div className="sidebar-bottom">
          <div className="sidebar-help">
            <div className="help-icon"><MessageSquare size={19} /></div>
            <strong>Need to raise an issue?</strong>
            <p>Submit a grievance with map pinpointing and photo evidence.</p>
            <button onClick={() => selectPage("Submit Complaint")}>
              File complaint <ArrowRight size={14} />
            </button>
          </div>
          {onLogout && (
            <button className="sidebar-link" onClick={onLogout}>
              <LogOut size={18} />
              <span>Sign Out</span>
            </button>
          )}
        </div>
      </aside>

      <div className="dash-main">
        <header className="dash-topbar">
          <div className="topbar-left">
            <button
              className="mobile-sidebar-toggle"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open navigation"
            >
              <Menu size={22} />
            </button>
            <div>
              <div className="breadcrumb">NagrikX / Citizen Portal</div>
              <h1>{activePage}</h1>
            </div>
          </div>

          <div className="topbar-actions">
            <label className="dash-search">
              <Search size={17} />
              <input
                placeholder="Search ID & press Enter..."
                value={searchQuery}
                onChange={(event) => setSearchQuery(event.target.value)}
                onKeyDown={handleTopbarSearch}
              />
            </label>
            <NotificationBellButton
              unreadCount={unreadCount}
              onClick={() => selectPage("Notifications")}
            />
            <button
              className="topbar-profile"
              onClick={() => selectPage("My Profile")}
            >
              <span className="topbar-avatar">
                {user?.name?.charAt(0)?.toUpperCase() || "C"}
              </span>

              <span className="topbar-profile-text">
                <strong>{user?.name || "Citizen"}</strong>
                <small>Citizen Account</small>
              </span>

              <ChevronDown size={15} />
            </button>
          </div>
        </header>

        <main className="dash-content">
          <div className="dash-date-line">
            <span>Citizen workspace</span>
            <span><ShieldCheck size={14} /> Verified Citizen Session</span>
          </div>

          {pageBanner.text && (
            <div className={`citizen-alert ${pageBanner.type}`} role="alert">
              {pageBanner.text}
            </div>
          )}

          {renderContent()}

          <footer className="dash-footer">
            <span>© 2026 NagrikX</span>
            <span>Your Voice. Our Action.</span>
          </footer>
        </main>
      </div>

      {(detailComplaint || loadingDetail) && (
        <div className="c-modal-backdrop" role="dialog" aria-modal="true">
          <div className="c-modal">
            <div className="c-modal-head">
              <div>
                <small style={{ color: "#9190A9", fontWeight: 700 }}>
                  {detailComplaint?.complaintId || "Loading..."} · {detailComplaint?.category}
                </small>
                <h3>{detailComplaint?.title || "Loading complaint details..."}</h3>
              </div>
              <button
                className="dash-secondary-btn"
                onClick={() => setDetailComplaint(null)}
                aria-label="Close complaint modal"
              >
                <X size={16} />
              </button>
            </div>

            {loadingDetail ? (
              <div className="c-modal-body"><p>Loading details...</p></div>
            ) : (
              <div className="c-modal-body">
                {modalNotice.text && (
                  <div className={`citizen-alert ${modalNotice.type}`}>
                    {modalNotice.text}
                  </div>
                )}

                <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
                  <CitizenStatusBadge status={detailComplaint.status} />
                  <span className="c-badge c-badge-submitted">
                    Priority: {detailComplaint.priority || "Medium"}
                  </span>
                  {(detailComplaint.escalationLevel || 0) > 0 && (
                    <span className="c-badge c-badge-escalated">
                      Escalated (Level {detailComplaint.escalationLevel})
                    </span>
                  )}
                  {detailComplaint.rewardAwarded && (
                    <span className="c-badge c-badge-resolved">
                      <Award size={12} style={{ marginRight: 4 }} /> +1 Reward Point Earned
                    </span>
                  )}
                </div>

                {(() => {
                  const guide = getCitizenGuidance(detailComplaint);
                  return (
                    <div className="nx-next-steps-card">
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                        <strong style={{ fontSize: 13, color: "#2B1E68" }}>
                          {guide.summary}
                        </strong>
                        {guide.actionRequired && (
                          <span className="ai-badge-chip warn">
                            Action Needed: {guide.actionLabel}
                          </span>
                        )}
                      </div>
                      <small style={{ fontSize: 12.5, color: "#5B5374", lineHeight: 1.55 }}>
                        <strong>What happens next:</strong> {guide.nextStep}
                      </small>
                    </div>
                  );
                })()}

                <div className="c-detail-grid">
                  <div>
                    <small>Assigned Department</small>
                    <strong>{detailComplaint.assignedDepartment}</strong>
                  </div>
                  <div>
                    <small>Assigned Authority</small>
                    <strong>
                      {detailComplaint.assignedOfficer
                        ? `${detailComplaint.assignedOfficer.name} (${detailComplaint.assignedOfficer.role?.replace(/_/g, " ")})`
                        : "Pending assignment"}
                    </strong>
                  </div>
                  <div>
                    <small>Location</small>
                    <strong>{detailComplaint.location?.address}</strong>
                    {typeof detailComplaint.location?.coordinates?.latitude === "number" &&
                      typeof detailComplaint.location?.coordinates?.longitude === "number" && (
                        <div style={{ marginTop: 4 }}>
                          <a
                            href={`https://www.openstreetmap.org/?mlat=${detailComplaint.location.coordinates.latitude}&mlon=${detailComplaint.location.coordinates.longitude}#map=16/${detailComplaint.location.coordinates.latitude}/${detailComplaint.location.coordinates.longitude}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            style={{ color: "#5C49E6", fontSize: 11, display: "inline-flex", alignItems: "center", gap: 4 }}
                          >
                            <MapPin size={12} /> View Pin on Map <ExternalLink size={11} />
                          </a>
                        </div>
                      )}
                  </div>
                  <div>
                    <small>Submitted On</small>
                    <strong>{formatDateTime(detailComplaint.createdAt)}</strong>
                  </div>
                  <div>
                    <small>Complainant Contact</small>
                    <strong>
                      {detailComplaint.complainantContact?.name ||
                        detailComplaint.citizen?.name ||
                        user?.name}
                    </strong>
                    <div style={{ fontSize: 11.5, color: "#5B5374", marginTop: 2 }}>
                      {detailComplaint.complainantContact?.email ||
                        detailComplaint.citizen?.email ||
                        user?.email}{" "}
                      ·{" "}
                      {detailComplaint.complainantContact?.phone ||
                        detailComplaint.citizen?.phone ||
                        user?.phone ||
                        "No phone"}
                    </div>
                  </div>
                  <div>
                    <small>21-Day SLA Deadline & Escalation</small>
                    <strong>
                      {detailComplaint.dueDate ? formatDate(detailComplaint.dueDate) : "Not set"}
                    </strong>
                    <div style={{ fontSize: 11.5, color: "#5B5374", marginTop: 2 }}>
                      {formatRemainingSla(detailComplaint.dueDate, detailComplaint.status).label}
                      {(detailComplaint.escalationLevel || 0) > 0
                        ? ` · Escalated L${detailComplaint.escalationLevel}`
                        : " · Standard Tier"}
                    </div>
                  </div>
                </div>

                {detailComplaint.directContactLog?.contactedVia && (
                  <div className="nx-next-steps-card" style={{ background: "#FAF8FF" }}>
                    <strong style={{ fontSize: 12.5, color: "#2B1E68" }}>
                      Logged Direct Authority Contact ({detailComplaint.directContactLog.contactedVia})
                    </strong>
                    <small style={{ color: "#5B5374" }}>
                      {detailComplaint.directContactLog.authorityName || "Verified Official"}
                      {detailComplaint.directContactLog.authorityDesignation
                        ? ` · ${detailComplaint.directContactLog.authorityDesignation}`
                        : ""}
                    </small>
                  </div>
                )}

                {detailComplaint.escalationHistory?.length > 0 && (
                  <div
                    style={{
                      padding: 13,
                      borderRadius: 12,
                      background: "#FFF5F5",
                      border: "1px solid #F5D5D5",
                    }}
                  >
                    <strong style={{ display: "block", fontSize: 12, color: "#A72828", marginBottom: 6 }}>
                      Automatic & Authority Escalation History
                    </strong>
                    <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                      {detailComplaint.escalationHistory.map((esc, idx) => (
                        <div key={`${esc.level}-${idx}`} style={{ fontSize: 12, color: "#4D4B68" }}>
                          <strong>Level {esc.level}:</strong>{" "}
                          {esc.previousAuthorityName || formatRoleLabel(esc.previousAuthorityRole)} {"->"}{" "}
                          {esc.newAuthorityName || formatRoleLabel(esc.newAuthorityRole)}{" "}
                          <span style={{ color: "#89839b" }}>
                            ({formatDateTime(esc.escalatedAt)})
                          </span>
                          <div style={{ fontSize: 11.5, color: "#6F6A8A" }}>{esc.reason}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                <div>
                  <strong style={{ display: "block", fontSize: 12, marginBottom: 5 }}>
                    Description
                  </strong>
                  <p style={{ fontSize: 12, lineHeight: 1.7, color: "#4D4B68" }}>
                    {detailComplaint.description}
                  </p>
                </div>

                {detailComplaint.evidence?.length > 0 && (
                  <div>
                    <strong style={{ display: "block", fontSize: 12, marginBottom: 8 }}>
                      Submitted Evidence
                    </strong>
                    <EvidenceGallery items={detailComplaint.evidence} label="Evidence" />
                  </div>
                )}

                {detailComplaint.authorityResolution?.message && (
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      background: "#EBF8F0",
                      border: "1px solid #CCEBD8",
                    }}
                  >
                    <strong style={{ display: "block", fontSize: 12, color: "#1B7F52", marginBottom: 4 }}>
                      Resolution Details ({formatDateTime(detailComplaint.authorityResolution.submittedAt)})
                    </strong>
                    <p style={{ fontSize: 12, color: "#285540" }}>
                      {detailComplaint.authorityResolution.message}
                    </p>
                    {detailComplaint.authorityResolution.evidence?.length > 0 && (
                      <div style={{ marginTop: 8 }}>
                        <EvidenceGallery
                          items={detailComplaint.authorityResolution.evidence}
                          label="Resolution Proof"
                        />
                      </div>
                    )}
                  </div>
                )}

                {openInfoRequest && (
                  <form
                    onSubmit={handleRespondInfo}
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      background: "#FFF7E6",
                      border: "1px solid #F5DFB0",
                      display: "flex",
                      flexDirection: "column",
                      gap: 10,
                    }}
                  >
                    <strong style={{ fontSize: 12, color: "#9C5B00" }}>
                      Authority Requested Additional Information
                    </strong>
                    <p style={{ fontSize: 12, color: "#5C451A" }}>{openInfoRequest.message}</p>
                    <textarea
                      rows="3"
                      className="c-filter-input"
                      placeholder="Provide the requested details..."
                      value={infoReply}
                      onChange={(e) => setInfoReply(e.target.value)}
                      required
                    />
                    <div>
                      <button
                        type="submit"
                        className="dash-primary-btn"
                        disabled={lifecycleBusy}
                      >
                        {lifecycleBusy ? "Sending..." : "Send Response"}
                      </button>
                    </div>
                  </form>
                )}

                {detailComplaint.citizenReviewedAt && (
                  <div
                    style={{
                      padding: 14,
                      borderRadius: 12,
                      background: "#F8F7FE",
                      border: "1px solid #E3E1F5",
                    }}
                  >
                    <strong style={{ fontSize: 12 }}>
                      Your Submitted Feedback · {detailComplaint.citizenRating}/5 Stars
                    </strong>
                    {detailComplaint.citizenReview && (
                      <p style={{ fontSize: 12, color: "#4D4B68", marginTop: 4 }}>
                        {detailComplaint.citizenReview}
                      </p>
                    )}
                  </div>
                )}

                {canProvideFeedback && (
                  <form
                    onSubmit={handleSubmitFeedback}
                    style={{
                      padding: 15,
                      borderRadius: 12,
                      background: "#FAF9FE",
                      border: "1px solid #E3E1F5",
                      display: "flex",
                      flexDirection: "column",
                      gap: 12,
                    }}
                  >
                    <strong style={{ fontSize: 13 }}>Rate Resolution & Submit Feedback</strong>
                    <div className="star-row">
                      {[1, 2, 3, 4, 5].map((num) => (
                        <button
                          key={num}
                          type="button"
                          className={`star-btn ${feedbackRating >= num ? "active" : ""}`}
                          onClick={() => setFeedbackRating(num)}
                          aria-label={`Rate ${num} stars`}
                        >
                          <Star size={16} fill={feedbackRating >= num ? "#D99B00" : "none"} />
                        </button>
                      ))}
                      <span style={{ fontSize: 11, fontWeight: 700, marginLeft: 6 }}>
                        {feedbackRating} / 5
                      </span>
                    </div>

                    <div style={{ display: "flex", gap: 14, fontSize: 12 }}>
                      <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <input
                          type="radio"
                          checked={feedbackSatisfied}
                          onChange={() => setFeedbackSatisfied(true)}
                        />
                        Satisfied with resolution
                      </label>
                      <label style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        <input
                          type="radio"
                          checked={!feedbackSatisfied}
                          onChange={() => setFeedbackSatisfied(false)}
                        />
                        Unsatisfactory resolution
                      </label>
                    </div>

                    <textarea
                      rows="3"
                      className="c-filter-input"
                      placeholder="Share your comments on the resolution..."
                      value={feedbackComment}
                      onChange={(e) => setFeedbackComment(e.target.value)}
                      maxLength={1500}
                    />

                    <div>
                      <button
                        type="submit"
                        className="dash-primary-btn"
                        disabled={lifecycleBusy}
                      >
                        {lifecycleBusy ? "Submitting..." : "Submit Feedback"}
                      </button>
                    </div>
                  </form>
                )}

                {canReopen && (
                  <div>
                    {!showReopenForm ? (
                      <button
                        type="button"
                        className="dash-secondary-btn"
                        onClick={() => setShowReopenForm(true)}
                      >
                        <RotateCcw size={14} style={{ marginRight: 5 }} />
                        Report Unsatisfactory Resolution & Request Reopening
                      </button>
                    ) : (
                      <form
                        onSubmit={handleReopenSubmit}
                        style={{
                          padding: 14,
                          borderRadius: 12,
                          background: "#FFF5F5",
                          border: "1px solid #F5D5D5",
                          display: "flex",
                          flexDirection: "column",
                          gap: 10,
                        }}
                      >
                        <strong style={{ fontSize: 12, color: "#B73535" }}>
                          Request Complaint Reopening
                        </strong>
                        <textarea
                          rows="3"
                          className="c-filter-input"
                          placeholder="Explain why the issue requires further action (minimum 5 characters)..."
                          value={reopenReason}
                          onChange={(e) => setReopenReason(e.target.value)}
                          minLength={5}
                          maxLength={1000}
                          required
                        />
                        <div style={{ display: "flex", gap: 8 }}>
                          <button
                            type="submit"
                            className="dash-primary-btn"
                            disabled={lifecycleBusy}
                          >
                            {lifecycleBusy ? "Reopening..." : "Confirm Reopen Request"}
                          </button>
                          <button
                            type="button"
                            className="dash-secondary-btn"
                            onClick={() => setShowReopenForm(false)}
                          >
                            Cancel
                          </button>
                        </div>
                      </form>
                    )}
                  </div>
                )}

                <div>
                  <strong style={{ display: "block", fontSize: 12, marginBottom: 8 }}>
                    Complaint Progress Timeline
                  </strong>
                  <div className="c-timeline-list">
                    {[...(detailComplaint.timeline || [])].reverse().map((ev, idx) => (
                      <div className="c-timeline-item" key={ev._id || idx}>
                        <div className="c-timeline-top">
                          <strong>
                            {ev.action} ·{" "}
                            <span style={{ textTransform: "capitalize", color: "#5C49E6" }}>
                              {ev.performedByRole?.replace(/_/g, " ")}
                            </span>
                          </strong>
                          <span style={{ color: "#9190A9" }}>
                            {formatDateTime(ev.createdAt)}
                          </span>
                        </div>
                        <p>{ev.description}</p>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default Dashboard;
