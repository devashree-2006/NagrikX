const mongoose = require("mongoose");

const notificationSchema = new mongoose.Schema(
  {
    recipient: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    complaint: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Complaint",
      default: null,
      index: true,
    },

    complaintCode: {
      type: String,
      trim: true,
      default: "",
    },

    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 160,
    },

    message: {
      type: String,
      required: true,
      trim: true,
      maxlength: 1000,
    },

    notificationType: {
      type: String,
      required: true,
      enum: [
        "complaint_submitted",
        "complaint_verified",
        "complaint_rejected",
        "complaint_assigned",
        "complaint_reassigned",
        "status_updated",
        "info_requested",
        "info_responded",
        "resolution_submitted",
        "resolution_approved",
        "resolution_returned",
        "complaint_resolved",
        "complaint_reopened",
        "complaint_escalated",
        "sla_warning",
        "sla_overdue",
        "system",
      ],
      default: "status_updated",
    },

    isRead: {
      type: Boolean,
      default: false,
      index: true,
    },

    readAt: {
      type: Date,
      default: null,
    },

    deduplicationKey: {
      type: String,
      required: true,
      trim: true,
    },

    actionRoute: {
      type: String,
      trim: true,
      default: "",
    },

    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    emailDelivery: {
      sent: { type: Boolean, default: false },
      sentAt: { type: Date, default: null },
      skippedReason: { type: String, default: "" },
      error: { type: String, default: "" },
    },
  },
  { timestamps: true }
);

// Fast inbox & unread queries
notificationSchema.index({ recipient: 1, isRead: 1, createdAt: -1 });
notificationSchema.index({ recipient: 1, createdAt: -1 });

// Prevent duplicate notifications & emails for the same recipient and event
notificationSchema.index(
  { recipient: 1, deduplicationKey: 1 },
  { unique: true }
);

module.exports = mongoose.model("Notification", notificationSchema);
