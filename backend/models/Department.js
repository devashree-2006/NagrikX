const mongoose = require("mongoose");

const departmentSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      maxlength: 120,
    },

    code: {
      type: String,
      required: true,
      unique: true,
      uppercase: true,
      trim: true,
      maxlength: 20,
    },

    description: {
      type: String,
      trim: true,
      default: "",
      maxlength: 1000,
    },

    responsibilities: {
      type: [String],
      default: [],
    },

    mappedCategories: {
      type: [String],
      default: [],
    },

    administrativeArea: {
      type: String,
      trim: true,
      default: "All Areas",
      maxlength: 150,
    },

    assignedAuthorities: [
      {
        type: mongoose.Schema.Types.ObjectId,
        ref: "User",
      },
    ],

    slaHours: {
      type: Number,
      default: 72,
      min: 1,
      max: 8760,
    },

    isActive: {
      type: Boolean,
      default: true,
      index: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("Department", departmentSchema);
