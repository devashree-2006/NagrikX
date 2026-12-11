
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const connectDB = require("./config/db");
const { runLockedSlaSweep } = require("./utils/slaEscalationService");

const authRoutes = require("./routes/authRoutes");
const complaintRoutes = require("./routes/complaintRoutes");
const authorityInviteRoutes = require("./routes/authorityInviteRoutes");
const authorityRegistrationRoutes = require("./routes/authorityRegistrationRoutes");
const authorityDashboardRoutes = require("./routes/authorityDashboardRoutes");
const adminRoutes = require("./routes/adminRoutes");
const notificationRoutes = require("./routes/notificationRoutes");
const analyticsRoutes = require("./routes/analyticsRoutes");

const app = express();
app.disable("x-powered-by");

const allowedOrigins = new Set(
  [
    process.env.FRONTEND_URL,
    ...(process.env.CORS_ORIGINS || "").split(","),
  ]
    .map((origin) => String(origin || "").trim().replace(/\/$/, ""))
    .filter(Boolean)
);

const isLocalDevOrigin = (origin) =>
  /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/i.test(origin);

// Middleware
app.use(
  cors({
    origin: (origin, callback) => {
      if (!origin) return callback(null, true);
      const cleanOrigin = origin.replace(/\/$/, "");
      if (
        allowedOrigins.size === 0 ||
        allowedOrigins.has(cleanOrigin) ||
        isLocalDevOrigin(cleanOrigin)
      ) {
        return callback(null, true);
      }
      return callback(new Error("Origin not allowed by CORS policy."));
    },
    credentials: true,
  })
);

app.use((req, res, next) => {
  res.setHeader("X-Content-Type-Options", "nosniff");
  res.setHeader("X-Frame-Options", "DENY");
  res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
  res.setHeader("Permissions-Policy", "geolocation=(self)");
  next();
});

app.use(express.json({ limit: "1mb" }));
app.use(express.urlencoded({ extended: true, limit: "1mb" }));

// Health check
app.get("/", (req, res) => {
  res.json({
    success: true,
    message: "NagrikX Backend is running!"
  });
});

// Authentication routes
app.use("/api/auth", authRoutes);
app.use("/api/complaints", complaintRoutes);
app.use("/api/authority-invites", authorityInviteRoutes);
app.use("/api/authority-registration", authorityRegistrationRoutes);
app.use("/api/authority", authorityDashboardRoutes);
app.use("/api/admin", adminRoutes);
app.use("/api/notifications", notificationRoutes);
app.use("/api/analytics", analyticsRoutes);

app.use("/api", (req, res) => {
  res.status(404).json({
    success: false,
    message: "Requested API endpoint not found.",
  });
});

// Safe global error handler (never expose internal stack traces or secrets)
app.use((err, req, res, next) => {
  if (err && err.type === "entity.parse.failed") {
    return res.status(400).json({
      success: false,
      message: "Malformed JSON request payload.",
    });
  }

  if (err && err.message === "Origin not allowed by CORS policy.") {
    return res.status(403).json({
      success: false,
      message: "Cross-origin request blocked.",
    });
  }

  console.error("Unhandled server error:", err?.message || err);
  if (res.headersSent) {
    return next(err);
  }
  return res.status(err?.statusCode || 500).json({
    success: false,
    message: "An unexpected server error occurred.",
  });
});

// Start server
const PORT = process.env.PORT || 5000;

const startServer = async () => {
  try {
    await connectDB();

    app.listen(PORT, () => {
      console.log(`NagrikX server running on port ${PORT}`);
    });

    if (process.env.ENABLE_IN_PROCESS_SLA_SCHEDULER !== "false") {
      const intervalMs = Math.max(
        60 * 1000,
        Number(process.env.SLA_SWEEP_INTERVAL_MS) || 15 * 60 * 1000
      );
      setTimeout(() => {
        runLockedSlaSweep().catch((err) =>
          console.error("Initial SLA sweep failed:", err.message)
        );
      }, 30 * 1000).unref();

      setInterval(() => {
        runLockedSlaSweep().catch((err) =>
          console.error("Scheduled SLA sweep failed:", err.message)
        );
      }, intervalMs).unref();
    }
  } catch (error) {
    console.error("Server startup failed:", error.message);
    process.exit(1);
  }
};

startServer();
