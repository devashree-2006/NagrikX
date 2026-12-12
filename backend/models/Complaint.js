
const mongoose = require("mongoose");
const crypto = require("crypto");

const verificationSchema = new mongoose.Schema(
  {
    citizenDecision: {
      type: String,
      enum: ["pending", "confirmed", "rejected"],
      default: "pending",
    },
    citizenFeedback: {
      type: String,
      trim: true,
      default: "",
    },
    citizenEvidence: {
      type: String,
      default: "",
    },
    citizenRespondedAt: {
      type: Date,
      default: null,
    },
  },
  { _id: false }
);

const timelineSchema = new mongoose.Schema(
  {
    action: {
      type: String,
      required: true,
      trim: true,
    },
    description: {
      type: String,
      required: true,
      trim: true,
    },
    performedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    performedByRole: {
      type: String,
      enum: [
        "citizen",
        "officer",
        "field_officer",
        "senior_officer",
        "district_authority",
        "admin",
        "system",
      ],
      default: "system",
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const complaintSchema = new mongoose.Schema(
  {
    complaintId: {
      type: String,
      unique: true,
      index: true,
    },

    citizen: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    complainantContact: {
      name: {
        type: String,
        trim: true,
        default: "",
        maxlength: 120,
      },
      email: {
        type: String,
        lowercase: true,
        trim: true,
        default: "",
        maxlength: 180,
      },
      phone: {
        type: String,
        trim: true,
        default: "",
        maxlength: 25,
      },
    },

    title: {
      type: String,
      required: true,
      trim: true,
      maxlength: 120,
    },

    description: {
      type: String,
      required: true,
      trim: true,
      maxlength: 3000,
    },

    category: {
      type: String,
      required: true,
      enum: [
        "Roads and Infrastructure",
        "Water Supply",
        "Electricity",
        "Streetlights",
        "Sanitation and Waste",
        "Drainage",
        "Public Safety",
        "Other",
      ],
    },

    location: {
      address: {
        type: String,
        required: true,
        trim: true,
      },
      coordinates: {
        latitude: {
          type: Number,
          default: null,
        },
        longitude: {
          type: Number,
          default: null,
        },
      },
    },

    administrativeArea: {
      type: String,
      trim: true,
      default: "",
      index: true,
    },

    priority: {
      type: String,
      enum: ["Low", "Medium", "High", "Critical"],
      default: "Medium",
      index: true,
    },

    evidence: [
      {
        filename: String,
        originalName: String,
        mimeType: String,
        size: Number,
        url: String,
        publicId: String,
        uploadedAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],

    assignedDepartment: {
      type: String,
      default: "Unassigned",
      trim: true,
    },

    assignedOfficer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    assignedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    assignedAt: {
      type: Date,
      default: null,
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

    rejectedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    rejectedAt: {
      type: Date,
      default: null,
    },

    rejectionReason: {
      type: String,
      trim: true,
      default: "",
    },

    status: {
      type: String,
      enum: [
        "Submitted",
        "Under Review",
        "Under Verification",
        "Verified",
        "Assigned",
        "In Progress",
        "Resolution Submitted",
        "Reopened",
        "Verified Resolved",
        "Resolved",
        "Escalated",
        "Rejected",
      ],
      default: "Submitted",
      index: true,
    },

    authorityResolution: {
      message: {
        type: String,
        default: "",
        trim: true,
      },
      evidence: [
        {
          url: String,
          publicId: String,
          uploadedAt: {
            type: Date,
            default: Date.now,
          },
        },
      ],
      submittedAt: {
        type: Date,
        default: null,
      },
      submittedBy: {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
        default: null,
      },
    },

    verification: {
      type: verificationSchema,
      default: () => ({}),
    },

    timeline: {
      type: [timelineSchema],
      default: [],
    },

    dueDate: {
      type: Date,
      default: null,
      index: true,
    },

    slaApproachingNotifiedAt: {
      type: Date,
      default: null,
    },

    lastSlaEscalatedLevel: {
      type: Number,
      default: 0,
      min: 0,
    },

    lastSlaEscalatedAt: {
      type: Date,
      default: null,
    },

    inspectionNotes: [
      {
        note: {
          type: String,
          required: true,
          trim: true,
          maxlength: 2000,
        },
        addedBy: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
          required: true,
        },
        addedByRole: {
          type: String,
          default: "field_officer",
        },
        addedAt: {
          type: Date,
          default: Date.now,
        },
      },
    ],

    infoRequests: [
      {
        message: {
          type: String,
          required: true,
          trim: true,
          maxlength: 1000,
        },
        requestedBy: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
          required: true,
        },
        requestedAt: {
          type: Date,
          default: Date.now,
        },
        response: {
          type: String,
          trim: true,
          default: "",
        },
        respondedAt: {
          type: Date,
          default: null,
        },
      },
    ],

    reviewedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    reviewedAt: {
      type: Date,
      default: null,
    },

    reviewRemarks: {
      type: String,
      trim: true,
      default: "",
    },

    escalatedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },

    escalatedAt: {
      type: Date,
      default: null,
    },

    escalationReason: {
      type: String,
      trim: true,
      default: "",
    },

    escalationLevel: {
      type: Number,
      default: 0,
      min: 0,
    },

    escalationHistory: [
      {
        level: { type: Number, required: true },
        reason: { type: String, trim: true, default: "" },
        previousAuthority: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
          default: null,
        },
        previousAuthorityName: { type: String, trim: true, default: "" },
        previousAuthorityRole: { type: String, trim: true, default: "" },
        newAuthority: {
          type: mongoose.Schema.Types.ObjectId,
          ref: "User",
          default: null,
        },
        newAuthorityName: { type: String, trim: true, default: "" },
        newAuthorityRole: { type: String, trim: true, default: "" },
        escalatedAt: { type: Date, default: Date.now },
        triggeredBy: { type: String, trim: true, default: "system" },
      },
    ],

    directContactLog: {
      contactedVia: { type: String, enum: ["", "call", "email"], default: "" },
      authorityName: { type: String, trim: true, default: "" },
      authorityDesignation: { type: String, trim: true, default: "" },
      authorityEmail: { type: String, trim: true, default: "" },
      authorityPhone: { type: String, trim: true, default: "" },
      contactedAt: { type: Date, default: null },
    },

    rewardAwarded: {
      type: Boolean,
      default: false,
    },

    rewardAwardedAt: {
      type: Date,
      default: null,
    },

    upvotes: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    isDuplicate: {
      type: Boolean,
      default: false,
    },

    duplicateOf: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "Complaint",
      default: null,
    },

    aiMetadata: {
      aiAnalyzed: { type: Boolean, default: false },
      provider: { type: String, trim: true, default: "" },
      model: { type: String, trim: true, default: "" },
      suggestedCategory: { type: String, trim: true, default: "" },
      categoryConfidence: { type: Number, min: 0, max: 1, default: null },
      categoryReason: { type: String, trim: true, default: "" },
      recommendedDepartment: { type: String, trim: true, default: "" },
      departmentConfidence: { type: Number, min: 0, max: 1, default: null },
      departmentReason: { type: String, trim: true, default: "" },
      citizenOverrodeCategory: { type: Boolean, default: false },
      citizenOverrodeDepartment: { type: Boolean, default: false },
      duplicateCheckMethod: { type: String, trim: true, default: "" },
      duplicateFlaggedCount: { type: Number, min: 0, default: 0 },
      analyzedAt: { type: Date, default: null },
    },

    citizenRating: {
      type: Number,
      min: 1,
      max: 5,
      default: null,
    },

    citizenReview: {
      type: String,
      trim: true,
      default: "",
    },

    citizenReviewedAt: {
      type: Date,
      default: null,
    },

    reopenCount: {
      type: Number,
      default: 0,
      min: 0,
    },

    reopenReason: {
      type: String,
      trim: true,
      default: "",
    },
  },
  { timestamps: true }
);

complaintSchema.pre("validate", function () {
  if (!this.complaintId) {
    this.complaintId = `NGX-${crypto.randomBytes(4)
      .toString("hex")
      .toUpperCase()}`;
  }
});

complaintSchema.index({ createdAt: -1, status: 1 });
complaintSchema.index({ assignedDepartment: 1, createdAt: -1 });
complaintSchema.index({ assignedOfficer: 1, status: 1 });
complaintSchema.index({ category: 1, createdAt: -1 });

module.exports = mongoose.model("Complaint", complaintSchema);
