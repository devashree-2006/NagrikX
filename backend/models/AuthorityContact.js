const mongoose = require("mongoose");

const authorityContactSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    designation: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },
    department: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
      index: true,
    },
    phone: {
      type: String,
      trim: true,
      default: "",
      maxlength: 25,
    },
    email: {
      type: String,
      lowercase: true,
      trim: true,
      default: "",
      maxlength: 180,
    },
    ward: {
      type: String,
      trim: true,
      default: "",
      maxlength: 120,
    },
    locality: {
      type: String,
      trim: true,
      default: "",
      maxlength: 150,
    },
    administrativeArea: {
      type: String,
      required: true,
      trim: true,
      maxlength: 150,
      index: true,
    },
    coordinates: {
      latitude: { type: Number, default: null },
      longitude: { type: Number, default: null },
    },
    linkedOfficer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
    verificationStatus: {
      type: String,
      enum: ["verified", "pending", "unverified"],
      default: "pending",
      index: true,
    },
    verifiedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    verifiedAt: {
      type: Date,
      default: null,
    },
  },
  { timestamps: true }
);

authorityContactSchema.index({ department: 1, administrativeArea: 1, isActive: 1, verificationStatus: 1 });

module.exports = mongoose.model("AuthorityContact", authorityContactSchema);
