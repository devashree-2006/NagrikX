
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
      enum: ["citizen", "officer", "admin", "system"],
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

    status: {
      type: String,
      enum: [
        "Submitted",
        "Under Review",
        "Assigned",
        "In Progress",
        "Resolution Submitted",
        "Reopened",
        "Verified Resolved",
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
    },

    escalationLevel: {
      type: Number,
      default: 0,
      min: 0,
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

module.exports = mongoose.model("Complaint", complaintSchema);
