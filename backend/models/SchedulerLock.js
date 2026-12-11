const mongoose = require("mongoose");

const schedulerLockSchema = new mongoose.Schema(
  {
    jobName: {
      type: String,
      required: true,
      unique: true,
      trim: true,
    },

    lockedUntil: {
      type: Date,
      required: true,
    },

    lockedBy: {
      type: String,
      default: "",
    },

    lastRunAt: {
      type: Date,
      default: null,
    },

    lastCompletedAt: {
      type: Date,
      default: null,
    },

    lastSummary: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
    },

    lastError: {
      type: String,
      default: "",
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model("SchedulerLock", schedulerLockSchema);
