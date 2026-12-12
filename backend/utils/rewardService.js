const crypto = require("crypto");
const Complaint = require("../models/Complaint");
const RewardTransaction = require("../models/RewardTransaction");
const User = require("../models/User");
const Voucher = require("../models/Voucher");

const RESOLVED_STATUSES = ["Verified Resolved", "Resolved"];
const VOUCHER_THRESHOLD = 20;

/**
 * Atomically awards exactly 1 citizen reward point when a complaint is marked Resolved.
 * Protected against concurrent double-awards and reopen-then-resolve cycles by both
 * Complaint.rewardAwarded atomic flag and a unique partial index on RewardTransaction.
 */
const awardPointForResolvedComplaint = async (complaintInput) => {
  if (!complaintInput?._id) return { awarded: false, reason: "invalid_complaint" };

  const claimed = await Complaint.findOneAndUpdate(
    {
      _id: complaintInput._id,
      status: { $in: RESOLVED_STATUSES },
      rewardAwarded: { $ne: true },
    },
    {
      $set: {
        rewardAwarded: true,
        rewardAwardedAt: new Date(),
      },
    },
    { returnDocument: "after" }
  ).select("_id citizen complaintId title status");

  if (!claimed) {
    return { awarded: false, reason: "already_awarded_or_not_resolved" };
  }

  try {
    await RewardTransaction.create({
      citizen: claimed.citizen,
      complaint: claimed._id,
      complaintCode: claimed.complaintId || "",
      complaintTitle: claimed.title || "",
      type: "complaint_resolved",
      points: 1,
      description: `Earned 1 civic reward point for resolved complaint ${claimed.complaintId}.`,
    });
  } catch (err) {
    if (err.code === 11000) {
      return { awarded: false, reason: "duplicate_transaction_prevented" };
    }
    throw err;
  }

  await User.updateOne({ _id: claimed.citizen }, { $inc: { rewardPoints: 1 } });
  return { awarded: true, points: 1 };
};

const getCitizenRewardSummary = async (citizenId) => {
  const [userDoc, transactions, vouchers] = await Promise.all([
    User.findById(citizenId).select("name rewardPoints"),
    RewardTransaction.find({ citizen: citizenId }).sort({ createdAt: -1 }).lean(),
    Voucher.find({ citizen: citizenId })
      .populate("reviewedBy", "name role")
      .sort({ createdAt: -1 })
      .lean(),
  ]);

  const totalPoints = Math.max(0, Number(userDoc?.rewardPoints || 0));
  const earnedTransactions = transactions.filter((t) => t.type === "complaint_resolved");
  const lifetimeEarnedPoints = earnedTransactions.reduce(
    (sum, t) => sum + (Number(t.points) || 0),
    0
  );

  return {
    totalPoints,
    lifetimeEarnedPoints,
    threshold: VOUCHER_THRESHOLD,
    eligible: totalPoints >= VOUCHER_THRESHOLD,
    remainingPoints: Math.max(0, VOUCHER_THRESHOLD - totalPoints),
    progressPercent: Math.min(100, Math.round((totalPoints / VOUCHER_THRESHOLD) * 100)),
    earnedCount: earnedTransactions.length,
    earnedTransactions,
    transactions,
    vouchers,
    redemptionDisclaimer:
      "Evaluation / Admin-Approved Civic Voucher: no external third-party merchant API is connected.",
  };
};

const requestCitizenVoucher = async (citizenId) => {
  const existingPending = await Voucher.findOne({
    citizen: citizenId,
    status: "pending_admin_approval",
  });
  if (existingPending) {
    return {
      ok: false,
      status: 409,
      message: "You already have a reward voucher request awaiting administrator approval.",
    };
  }

  const updatedUser = await User.findOneAndUpdate(
    { _id: citizenId, rewardPoints: { $gte: VOUCHER_THRESHOLD } },
    { $inc: { rewardPoints: -VOUCHER_THRESHOLD } },
    { returnDocument: "after" }
  ).select("rewardPoints");

  if (!updatedUser) {
    return {
      ok: false,
      status: 400,
      message: `You need at least ${VOUCHER_THRESHOLD} reward points to request a reward voucher.`,
    };
  }

  const voucherCode = `NGX-VCH-${crypto.randomBytes(4).toString("hex").toUpperCase()}`;
  const voucher = await Voucher.create({
    citizen: citizenId,
    pointsUsed: VOUCHER_THRESHOLD,
    voucherCode,
    title: "NagrikX Civic Appreciation Evaluation Voucher (Demo)",
    status: "pending_admin_approval",
    isDemoVoucher: true,
  });

  await RewardTransaction.create({
    citizen: citizenId,
    type: "voucher_requested",
    points: -VOUCHER_THRESHOLD,
    description: `Requested evaluation reward voucher (${voucherCode}) using ${VOUCHER_THRESHOLD} points.`,
  });

  return {
    ok: true,
    status: 201,
    voucher,
    message:
      "Evaluation reward voucher requested and queued for administrator approval.",
  };
};

const adminReviewVoucher = async ({ voucherId, adminId, decision, adminNote = "" }) => {
  if (!["approve", "reject"].includes(decision)) {
    return { ok: false, status: 400, message: "Decision must be 'approve' or 'reject'." };
  }

  const nextStatus = decision === "approve" ? "approved_demo_issued" : "rejected";
  const voucher = await Voucher.findOneAndUpdate(
    { _id: voucherId, status: "pending_admin_approval" },
    {
      $set: {
        status: nextStatus,
        reviewedBy: adminId,
        reviewedAt: new Date(),
        adminNote: String(adminNote || "").trim().slice(0, 500),
      },
    },
    { returnDocument: "after" }
  ).populate("citizen", "name email rewardPoints");

  if (!voucher) {
    return {
      ok: false,
      status: 404,
      message: "Pending voucher request not found or already reviewed.",
    };
  }

  if (decision === "reject") {
    await User.updateOne(
      { _id: voucher.citizen._id },
      { $inc: { rewardPoints: voucher.pointsUsed } }
    );
    await RewardTransaction.create({
      citizen: voucher.citizen._id,
      type: "voucher_refunded",
      points: voucher.pointsUsed,
      description: `Refunded ${voucher.pointsUsed} points for rejected voucher request (${voucher.voucherCode}).`,
    });
  }

  return {
    ok: true,
    status: 200,
    voucher,
    message:
      decision === "approve"
        ? `Evaluation voucher ${voucher.voucherCode} approved and issued.`
        : `Voucher request rejected and ${voucher.pointsUsed} points refunded to citizen.`,
  };
};

module.exports = {
  VOUCHER_THRESHOLD,
  awardPointForResolvedComplaint,
  getCitizenRewardSummary,
  requestCitizenVoucher,
  adminReviewVoucher,
};
