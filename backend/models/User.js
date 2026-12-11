
const mongoose = require("mongoose");

const userSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      trim: true
    },

    email: {
      type: String,
      required: true,
      unique: true,
      lowercase: true,
      trim: true
    },

    phone: {
      type: String,
      required: true,
      trim: true
    },

    password: {
      type: String,
      required: true
    },

    role: {
      type: String,
      enum: [
        "citizen",
        "admin",
        "officer",
        "field_officer",
        "senior_officer",
        "district_authority"
      ],
      default: "citizen"
    },

    department: {
      type: String,
      trim: true,
      default: ""
    },

    administrativeArea: {
      type: String,
      trim: true,
      default: ""
    },

    reportsTo: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null
    },

    accountStatus: {
      type: String,
      enum: ["active", "inactive"],
      default: "active"
    }
  },
  {
    timestamps: true
  }
);

module.exports = mongoose.model("User", userSchema);
