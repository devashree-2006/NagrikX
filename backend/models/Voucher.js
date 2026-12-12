const mongoose = require("mongoose");

const voucherSchema = new mongoose.Schema(
  {
    citizen: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },
    pointsUsed: {
      type: Number,
      default: 20,
      min: 1,
    },
    voucherCode: {
      type: String,
      trim: true,
      default: "",
    },
    title: {
      type: String,
      trim: true,
      default: "NagrikX Civic Appreciation Evaluation Voucher (Demo)",
    },
    status: {
      type: String,
      enum: ["pending_admin_approval", "approved_demo_issued", "rejected"],
      default: "pending_admin_approval",
      index: true,
    },
    isDemoVoucher: {
      type: Boolean,
      default: true,
    },
    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    reviewedAt: {
      type: Date,
      default: null,
    },
    adminNote: {
      type: String,
      trim: true,
      default: "",
      maxlength: 500,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Voucher", voucherSchema);
