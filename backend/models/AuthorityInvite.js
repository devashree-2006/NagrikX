
const mongoose = require("mongoose");

const authorityInviteSchema = new mongoose.Schema(
  {
    email: {
      type: String,
      required: true,
      lowercase: true,
      trim: true
    },

    name: {
      type: String,
      required: true,
      trim: true
    },

    phone: {
      type: String,
      required: true,
      trim: true
    },

    role: {
      type: String,
      required: true,
      enum: [
        "field_officer",
        "senior_officer",
        "district_authority"
      ]
    },

    department: {
      type: String,
      required: true,
      trim: true
    },

    administrativeArea: {
      type: String,
      required: true,
      trim: true
    },

    reportsTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },

    tokenHash: {
      type: String,
      required: true,
      select: false
    },

    expiresAt: {
      type: Date,
      required: true
    },

    acceptedAt: {
      type: Date,
      default: null
    },

    invitedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true
    }
  },
  {
    timestamps: true
  }
);

// Automatically remove expired invitations after their expiry.
// Automatically remove expired invitations.
authorityInviteSchema.index(
  { expiresAt: 1 },
  { expireAfterSeconds: 0 }
);

// Allow only one pending invitation per email.
authorityInviteSchema.index(
  { email: 1 },
  {
    unique: true,
    partialFilterExpression: {
      acceptedAt: null
    }
  }
);

module.exports = mongoose.model(
  "AuthorityInvite",
  authorityInviteSchema
);