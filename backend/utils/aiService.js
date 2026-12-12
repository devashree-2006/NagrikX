const axios = require("axios");
const Complaint = require("../models/Complaint");
const Department = require("../models/Department");
const { ensureDefaultDepartments } = require("./departmentDefaults");
const { buildContainsInsensitiveRegex } = require("./jurisdiction");

const ALLOWED_CATEGORIES = [
  "Roads and Infrastructure",
  "Water Supply",
  "Electricity",
  "Streetlights",
  "Sanitation and Waste",
  "Drainage",
  "Public Safety",
  "Other",
];

const CLOSED_STATUSES = ["Verified Resolved", "Resolved", "Rejected"];
const AI_TIMEOUT_MS = 20000;

const extractJsonObject = (rawText) => {
  const cleaned = String(rawText || "")
    .trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/i, "")
    .trim();
  if (!cleaned) return null;
  try {
    const direct = JSON.parse(cleaned);
    if (direct && typeof direct === "object" && !Array.isArray(direct)) return direct;
  } catch {
    // Fall through to brace extraction
  }
  const firstBrace = cleaned.indexOf("{");
  const lastBrace = cleaned.lastIndexOf("}");
  if (firstBrace !== -1 && lastBrace > firstBrace) {
    try {
      const sliced = JSON.parse(cleaned.slice(firstBrace, lastBrace + 1));
      if (sliced && typeof sliced === "object" && !Array.isArray(sliced)) return sliced;
    } catch {
      return null;
    }
  }
  return null;
};

const redactSecretsFromLog = (msg) =>
  String(msg || "Unknown error")
    .replace(/([?&]key=)[^&\s]+/gi, "$1[REDACTED]")
    .replace(/AIza[0-9A-Za-z_-]{20,}/g, "[REDACTED_KEY]");

const STOP_WORDS = new Set([
  "the", "and", "for", "with", "that", "this", "from", "near", "have", "has",
  "been", "very", "there", "here", "issue", "problem", "complaint", "area",
  "road", "please", "kindly", "since", "days", "week", "into", "around", "about",
]);

const tokenize = (text) =>
  String(text || "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .split(/\s+/)
    .filter((tok) => tok.length >= 3 && !STOP_WORDS.has(tok));

const computeJaccardSimilarity = (tokensA, tokensB) => {
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  setA.forEach((token) => {
    if (setB.has(token)) intersection += 1;
  });
  const union = setA.size + setB.size - intersection;
  return union > 0 ? intersection / union : 0;
};

const haversineDistanceKm = (lat1, lon1, lat2, lon2) => {
  if (
    !Number.isFinite(lat1) ||
    !Number.isFinite(lon1) ||
    !Number.isFinite(lat2) ||
    !Number.isFinite(lon2)
  ) {
    return null;
  }
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  return R * (2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a)));
};

const sanitizeForPrompt = (value, maxLen = 600) =>
  String(value || "")
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[REDACTED_EMAIL]")
    .replace(/(?:\+?\d[\d\s()-]{8,16}\d)/g, "[REDACTED_PHONE]")
    .replace(/[\r\n\t]+/g, " ")
    .replace(/[<>`]/g, "")
    .trim()
    .slice(0, maxLen);

/**
 * Find candidate open/recent complaints for potential duplicate comparison without exposing citizen PII.
 */
const findCandidateComplaints = async ({
  title,
  description,
  category,
  location,
  administrativeArea,
  latitude,
  longitude,
  excludeComplaintId = null,
}) => {
  const since = new Date(Date.now() - 90 * 24 * 60 * 60 * 1000);
  const orFilters = [];

  if (category && ALLOWED_CATEGORIES.includes(category)) {
    orFilters.push({ category });
  }
  if (administrativeArea && administrativeArea.trim()) {
    orFilters.push({
      administrativeArea: buildContainsInsensitiveRegex(administrativeArea),
    });
  }
  if (location && location.trim()) {
    const firstWord = tokenize(location)[0];
    if (firstWord) {
      orFilters.push({
        "location.address": buildContainsInsensitiveRegex(firstWord),
      });
    }
  }
  if (Number.isFinite(latitude) && Number.isFinite(longitude)) {
    orFilters.push({
      "location.coordinates.latitude": { $gte: latitude - 0.05, $lte: latitude + 0.05 },
      "location.coordinates.longitude": { $gte: longitude - 0.05, $lte: longitude + 0.05 },
    });
  }

  const baseQuery = {
    createdAt: { $gte: since },
    status: { $ne: "Rejected" },
    ...(excludeComplaintId ? { _id: { $ne: excludeComplaintId } } : {}),
    ...(orFilters.length > 0 ? { $or: orFilters } : {}),
  };

  const candidates = await Complaint.find(baseQuery)
    .select(
      "complaintId title description category assignedDepartment administrativeArea location.address location.coordinates status createdAt"
    )
    .sort({ createdAt: -1 })
    .limit(35)
    .lean();

  const inputTokens = tokenize(`${title} ${description}`);
  const locationTokens = tokenize(`${location} ${administrativeArea}`);

  const scored = candidates
    .map((c) => {
      const candidateTokens = tokenize(`${c.title} ${c.description}`);
      const candidateLocTokens = tokenize(
        `${c.location?.address || ""} ${c.administrativeArea || ""}`
      );
      const textSim = computeJaccardSimilarity(inputTokens, candidateTokens);
      const locTextSim = computeJaccardSimilarity(locationTokens, candidateLocTokens);
      const distanceKm = haversineDistanceKm(
        latitude,
        longitude,
        c.location?.coordinates?.latitude,
        c.location?.coordinates?.longitude
      );

      let geoScore = 0;
      if (distanceKm !== null) {
        if (distanceKm <= 0.3) geoScore = 0.35;
        else if (distanceKm <= 1.0) geoScore = 0.25;
        else if (distanceKm <= 3.0) geoScore = 0.12;
      } else if (locTextSim >= 0.35) {
        geoScore = 0.2;
      }

      const categoryBonus = category && c.category === category ? 0.15 : 0;
      const combinedScore = Math.min(
        0.99,
        Number((textSim * 0.65 + geoScore + categoryBonus).toFixed(2))
      );

      const reasons = [];
      if (textSim >= 0.25) reasons.push("Similar issue description");
      if (category && c.category === category) reasons.push("Same civic category");
      if (distanceKm !== null && distanceKm <= 1.0) {
        reasons.push(`Within ${Math.max(50, Math.round(distanceKm * 1000))}m`);
      } else if (locTextSim >= 0.35) {
        reasons.push("Matching locality");
      }

      return {
        complaintObjectId: c._id,
        complaintId: c.complaintId,
        title: c.title,
        descriptionSnippet: String(c.description || "").slice(0, 180),
        category: c.category,
        assignedDepartment: c.assignedDepartment,
        status: c.status,
        area: c.administrativeArea || "Civic Zone",
        distanceKm: distanceKm !== null ? Number(distanceKm.toFixed(2)) : null,
        similarityScore: combinedScore,
        textOverlap: Number(textSim.toFixed(2)),
        matchReasons: reasons,
        createdAt: c.createdAt,
        isClosed: CLOSED_STATUSES.includes(c.status),
      };
    })
    .filter((item) => item.similarityScore >= 0.35 || item.textOverlap >= 0.3)
    .sort((a, b) => b.similarityScore - a.similarityScore)
    .slice(0, 5);

  return scored;
};

/**
 * Call Google Gemini HTTPS API cleanly using backend credentials only.
 * Returns structured AI categorization, active DB department routing, and semantic duplicate evaluation.
 */
const invokeGeminiAnalysis = async ({
  title,
  description,
  categoryHint,
  locationArea,
  departments,
  duplicateCandidates,
}) => {
  const apiKey = (process.env.GEMINI_API_KEY || "")
    .trim()
    .replace(/^["']|["']$/g, "");
  if (!apiKey) {
    return {
      available: false,
      reason: "AI_PROVIDER_NOT_CONFIGURED",
      message:
        "AI analysis is unavailable because GEMINI_API_KEY is not configured on the backend. Select a category and department manually.",
    };
  }

  const rawModel = (process.env.GEMINI_MODEL || "gemini-2.5-flash")
    .trim()
    .replace(/^["']|["']$/g, "")
    .replace(/^models\//i, "");
  const model = rawModel || "gemini-2.5-flash";
  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(
    model
  )}:generateContent?key=${encodeURIComponent(apiKey)}`;

  const deptCatalog = departments.map((d) => ({
    name: d.name,
    code: d.code,
    responsibilities: (d.responsibilities || []).slice(0, 5),
    mappedCategories: d.mappedCategories || [],
    administrativeArea: d.administrativeArea || "All Areas",
  }));

  const candidateSummaries = duplicateCandidates.map((c) => ({
    complaintId: c.complaintId,
    title: sanitizeForPrompt(c.title, 120),
    descriptionSnippet: sanitizeForPrompt(c.descriptionSnippet, 180),
    category: c.category,
    area: sanitizeForPrompt(c.area, 80),
    distanceKm: c.distanceKm,
  }));

  const promptPayload = {
    task: "Analyze a citizen civic grievance without inventing categories or departments.",
    allowedCategories: ALLOWED_CATEGORIES,
    activeDepartments: deptCatalog,
    grievance: {
      title: sanitizeForPrompt(title, 120),
      description: sanitizeForPrompt(description, 1500),
      citizenCategoryHint: categoryHint || null,
      generalLocality: sanitizeForPrompt(locationArea, 100),
    },
    candidateExistingComplaints: candidateSummaries,
    requiredJsonFormat: {
      suggestedCategory: "one exact string from allowedCategories",
      categoryConfidence: "number between 0 and 1",
      categoryReason: "1 concise plain-language sentence",
      recommendedDepartment: "one exact name from activeDepartments",
      departmentConfidence: "number between 0 and 1",
      departmentReason: "1 concise plain-language sentence explaining why this department fits",
      semanticDuplicates: [
        {
          complaintId: "exact complaintId from candidateExistingComplaints",
          isPotentialDuplicate: "boolean",
          semanticSimilarity: "number between 0 and 1",
          explanation: "short reason comparing the issues",
        },
      ],
    },
  };

  try {
    const generationConfig = {
      temperature: 0.1,
      responseMimeType: "application/json",
    };
    if (/^gemini-2\.5-/i.test(model)) {
      generationConfig.thinkingConfig = { thinkingBudget: 0 };
    }

    const response = await axios.post(
      endpoint,
      {
        contents: [
          {
            role: "user",
            parts: [
              {
                text: `You are a civic grievance triage assistant for NagrikX. Respond ONLY with strict valid JSON matching requiredJsonFormat. Never include personal data. Never select a category or department outside the provided lists.\n\nInput:\n${JSON.stringify(
                  promptPayload
                )}`,
              },
            ],
          },
        ],
        generationConfig,
      },
      {
        headers: { "Content-Type": "application/json" },
        timeout: AI_TIMEOUT_MS,
      }
    );

    const candidate = response.data?.candidates?.[0];
    const parts = Array.isArray(candidate?.content?.parts) ? candidate.content.parts : [];
    const rawText =
      parts
        .filter((p) => p && !p.thought && typeof p.text === "string")
        .map((p) => p.text)
        .join("\n") ||
      parts[0]?.text ||
      "";
    if (!rawText) {
      return {
        available: false,
        reason: "AI_EMPTY_OUTPUT",
        message: "AI provider returned an empty response. Please review fields manually.",
      };
    }

    const parsed = extractJsonObject(rawText);
    if (!parsed) {
      return {
        available: false,
        reason: "AI_INVALID_OUTPUT",
        message: "AI provider returned an invalid response format. Please select category and department manually.",
      };
    }

    const categoryByLower = new Map(
      ALLOWED_CATEGORIES.map((c) => [c.toLowerCase(), c])
    );
    const deptByLower = new Map(
      departments.map((d) => [String(d.name || "").trim().toLowerCase(), d.name])
    );

    const rawSuggestedCat = String(parsed?.suggestedCategory || "").trim().toLowerCase();
    const rawRecommendedDept = String(parsed?.recommendedDepartment || "").trim().toLowerCase();

    const suggestedCategory = categoryByLower.get(rawSuggestedCat) || null;
    const recommendedDepartment = deptByLower.get(rawRecommendedDept) || null;

    if (!suggestedCategory || !recommendedDepartment) {
      return {
        available: false,
        reason: "AI_INVALID_OUTPUT",
        message:
          "AI recommendation did not match configured civic categories or active departments. Please select manually.",
      };
    }

    const clampConfidence = (val, fallback = 0.75) => {
      const n = Number(val);
      if (!Number.isFinite(n)) return fallback;
      return Number(Math.max(0, Math.min(1, n)).toFixed(2));
    };

    const semanticDuplicates = Array.isArray(parsed.semanticDuplicates)
      ? parsed.semanticDuplicates
          .filter(
            (item) =>
              item &&
              typeof item.complaintId === "string" &&
              candidateSummaries.some((cand) => cand.complaintId === item.complaintId)
          )
          .map((item) => ({
            complaintId: item.complaintId,
            isPotentialDuplicate: Boolean(item.isPotentialDuplicate),
            semanticSimilarity: clampConfidence(item.semanticSimilarity, 0),
            explanation: sanitizeForPrompt(item.explanation, 220),
          }))
      : [];

    return {
      available: true,
      isAiGenerated: true,
      provider: "gemini",
      model,
      suggestedCategory,
      categoryConfidence: clampConfidence(parsed.categoryConfidence, 0.8),
      categoryReason: sanitizeForPrompt(
        parsed.categoryReason || "Matched complaint description to civic issue category.",
        260
      ),
      recommendedDepartment,
      departmentConfidence: clampConfidence(parsed.departmentConfidence, 0.8),
      departmentReason: sanitizeForPrompt(
        parsed.departmentReason || "Matched issue requirements to department responsibilities.",
        260
      ),
      semanticDuplicates,
    };
  } catch (err) {
    const isTimeout = err.code === "ECONNABORTED" || /timeout/i.test(err.message || "");
    const status = err.response?.status;
    const providerMsg = String(err.response?.data?.error?.message || err.message || "");

    console.error(
      "AI provider call failed:",
      isTimeout ? "Request timed out" : `[HTTP ${status || "NET"}] ${redactSecretsFromLog(providerMsg)}`
    );

    if (isTimeout) {
      return {
        available: false,
        reason: "AI_PROVIDER_TIMEOUT",
        message: "AI analysis timed out. You can still select category and department manually.",
      };
    }

    if (
      status === 401 ||
      status === 403 ||
      /api[_ ]?key|permission[_ ]?denied|unauthorized/i.test(providerMsg)
    ) {
      return {
        available: false,
        reason: "AI_AUTH_ERROR",
        message:
          "Gemini API key is invalid or unauthorized on the backend. Please verify GEMINI_API_KEY and select category manually.",
      };
    }

    if (status === 429 || /quota|rate[_ ]?limit|resource[_ ]?exhausted/i.test(providerMsg)) {
      return {
        available: false,
        reason: "AI_RATE_LIMITED",
        message:
          "Gemini AI quota or rate limit was exceeded. Please select category and department manually.",
      };
    }

    if (
      status === 404 ||
      (/model/i.test(providerMsg) && /(not found|unsupported|not supported)/i.test(providerMsg))
    ) {
      return {
        available: false,
        reason: "AI_MODEL_UNSUPPORTED",
        message:
          "Configured Gemini model is unavailable on this API version. Please check GEMINI_MODEL on the backend and select category manually.",
      };
    }

    return {
      available: false,
      reason: "AI_PROVIDER_ERROR",
      message:
        "AI analysis service is temporarily unavailable. Please choose category and department manually.",
    };
  }
};

/**
 * Unified complaint analysis entry point used by citizen filing & admin triage.
 * Never fabricates AI results when AI is unavailable; transparently distinguishes
 * actual AI semantic analysis from deterministic text/geo duplicate checks.
 */
const analyzeComplaintSubmission = async ({
  title = "",
  description = "",
  category = "",
  location = "",
  administrativeArea = "",
  latitude = null,
  longitude = null,
  excludeComplaintId = null,
}) => {
  await ensureDefaultDepartments();

  const activeDepartments = await Department.find({ isActive: true })
    .select("name code description responsibilities mappedCategories administrativeArea slaHours")
    .lean();

  const numericLat =
    latitude === null || latitude === undefined || latitude === ""
      ? null
      : Number(latitude);
  const numericLng =
    longitude === null || longitude === undefined || longitude === ""
      ? null
      : Number(longitude);

  const duplicateCandidates = await findCandidateComplaints({
    title,
    description,
    category,
    location,
    administrativeArea,
    latitude: Number.isFinite(numericLat) ? numericLat : null,
    longitude: Number.isFinite(numericLng) ? numericLng : null,
    excludeComplaintId,
  });

  // Pass anonymized locality only (avoid sending street house numbers unnecessarily)
  const safeAreaForAi =
    administrativeArea?.trim() ||
    tokenize(location).slice(-2).join(" ") ||
    "Municipal Zone";

  const aiResult = await invokeGeminiAnalysis({
    title,
    description,
    categoryHint: ALLOWED_CATEGORIES.includes(category) ? category : "",
    locationArea: safeAreaForAi,
    departments: activeDepartments,
    duplicateCandidates,
  });

  // Merge AI semantic duplicate confirmation with candidate records cleanly
  const semanticMap = new Map();
  if (aiResult.available && Array.isArray(aiResult.semanticDuplicates)) {
    aiResult.semanticDuplicates.forEach((item) => {
      semanticMap.set(item.complaintId, item);
    });
  }

  const potentialDuplicates = duplicateCandidates
    .map((cand) => {
      const aiDup = semanticMap.get(cand.complaintId);
      const effectiveSimilarity = aiDup
        ? Math.max(cand.similarityScore, aiDup.semanticSimilarity)
        : cand.similarityScore;

      return {
        complaintId: cand.complaintId,
        title: cand.title,
        category: cand.category,
        assignedDepartment: cand.assignedDepartment,
        status: cand.status,
        area: cand.area,
        distanceKm: cand.distanceKm,
        similarityScore: Number(effectiveSimilarity.toFixed(2)),
        aiConfirmedPotentialDuplicate: aiDup ? aiDup.isPotentialDuplicate : null,
        explanation: aiDup?.explanation || cand.matchReasons.join(" · "),
        createdAt: cand.createdAt,
      };
    })
    .filter((d) =>
      aiResult.available
        ? d.aiConfirmedPotentialDuplicate === true || d.similarityScore >= 0.45
        : d.similarityScore >= 0.4
    );

  return {
    ai: {
      available: aiResult.available,
      isAiGenerated: Boolean(aiResult.isAiGenerated),
      provider: aiResult.provider || null,
      model: aiResult.model || null,
      reason: aiResult.reason || null,
      message: aiResult.message || null,
      suggestedCategory: aiResult.available ? aiResult.suggestedCategory : null,
      categoryConfidence: aiResult.available ? aiResult.categoryConfidence : null,
      categoryReason: aiResult.available ? aiResult.categoryReason : null,
      recommendedDepartment: aiResult.available ? aiResult.recommendedDepartment : null,
      departmentConfidence: aiResult.available ? aiResult.departmentConfidence : null,
      departmentReason: aiResult.available ? aiResult.departmentReason : null,
    },
    duplicateCheck: {
      detectionMethod: aiResult.available
        ? "ai_semantic_plus_text_geo"
        : "deterministic_text_and_geo",
      aiSemanticUsed: Boolean(aiResult.available),
      checkedCandidateCount: duplicateCandidates.length,
      potentialDuplicates,
      limitationsNote: aiResult.available
        ? "Evaluates semantic description similarity, category, and geographic proximity against complaints from the past 90 days."
        : "AI provider unavailable; checks keyword overlap, category match, and geographic proximity only (not semantic AI).",
    },
  };
};

module.exports = {
  ALLOWED_CATEGORIES,
  findCandidateComplaints,
  invokeGeminiAnalysis,
  analyzeComplaintSubmission,
};
