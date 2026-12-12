const mongoose = require("mongoose");

const rewardTransactionSchema = new mongoose.Schema(
  {
    citizen: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    complaint: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Complaint",
      default: null,
    },
    complaintCode: {
      type: String,
      trim: true,
      default: "",
    },
    complaintTitle: {
      type: String,
      trim: true,
      default: "",
    },
    type: {
      type: String,
      required: true,
      enum: ["complaint_resolved", "voucher_requested", "voucher_refunded"],
    },
    points: {
      type: Number,
      required: true,
    },
    description: {
      type: String,
      trim: true,
      default: "",
    },
  },
  { timestamps: true }
);

// Guarantees a resolved complaint can award at most ONE point even under concurrent requests
rewardTransactionSchema.index(
  { complaint: 1, type: 1 },
  {
    unique: true,
    partialFilterExpression: {
      complaint: { $type: "objectId" },
      type: "complaint_resolved",
    },
  }
);

module.exports = mongoose.model("RewardTransaction", rewardTransactionSchema);
