const Notification = require("../models/Notification");
const User = require("../models/User");
const { sendComplaintLifecycleEmail } = require("./emailService");
const {
  buildExactInsensitiveRegex,
  buildContainsInsensitiveRegex,
} = require("./jurisdiction");

/**
 * Create an in-app notification with DB-level deduplication and optional Brevo email delivery.
 * Email delivery failures are recorded safely and never roll back the parent workflow.
 */
const createAndDispatchNotification = async ({
  recipientId,
  recipientUser = null,
  complaint = null,
  title,
  message,
  notificationType = "status_updated",
  deduplicationKey,
  actionRoute = "",
  metadata = {},
  preferenceKey = null,
  emailConfig = null,
}) => {
  try {
    let user = recipientUser;
    if (!user && recipientId) {
      user = await User.findById(recipientId).select(
        "name email role accountStatus notificationPreferences"
      );
    }

    if (!user || user.accountStatus === "inactive") {
      return { created: false, skipped: "user_unavailable" };
    }

    let doc;
    try {
      doc = await Notification.create({
        recipient: user._id,
        complaint: complaint?._id || null,
        complaintCode: complaint?.complaintId || "",
        title: String(title).slice(0, 160),
        message: String(message).slice(0, 1000),
        notificationType,
        deduplicationKey: String(deduplicationKey),
        actionRoute,
        metadata,
      });
    } catch (err) {
      if (err.code === 11000) {
        return { created: false, deduplicated: true };
      }
      throw err;
    }

    if (emailConfig && user.email) {
      const prefEnabled =
        !preferenceKey ||
        user.notificationPreferences?.[preferenceKey] !== false;

      if (!prefEnabled) {
        await Notification.updateOne(
          { _id: doc._id },
          { $set: { "emailDelivery.skippedReason": "user_opted_out" } }
        ).catch(() => {});
        return { created: true, notification: doc, emailSent: false };
      }

      try {
        await sendComplaintLifecycleEmail({
          toEmail: user.email,
          toName: user.name,
          subject: emailConfig.subject,
          heading: emailConfig.heading || title,
          complaintCode: complaint?.complaintId || "",
          title: complaint?.title || "",
          status: complaint?.status || "",
          department: complaint?.assignedDepartment || "",
          summary: emailConfig.summary || message,
          actionText: emailConfig.actionText || "View in NagrikX",
        });

        await Notification.updateOne(
          { _id: doc._id },
          {
            $set: {
              "emailDelivery.sent": true,
              "emailDelivery.sentAt": new Date(),
            },
          }
        ).catch(() => {});
        return { created: true, notification: doc, emailSent: true };
      } catch (emailErr) {
        const safeErr =
          emailErr.response?.data?.message ||
          emailErr.message ||
          "Email delivery failed";
        console.error(
          `Brevo lifecycle email failed for notification ${doc._id}:`,
          safeErr
        );
        await Notification.updateOne(
          { _id: doc._id },
          {
            $set: {
              "emailDelivery.sent": false,
              "emailDelivery.error": String(safeErr).slice(0, 250),
            },
          }
        ).catch(() => {});
        return { created: true, notification: doc, emailSent: false };
      }
    }

    return { created: true, notification: doc, emailSent: false };
  } catch (error) {
    console.error("Notification dispatch error:", error.message);
    return { created: false, error: error.message };
  }
};

const notifyUsers = async (users, buildPayload) => {
  if (!Array.isArray(users) || users.length === 0) return [];
  const seen = new Set();
  const uniqueUsers = users.filter((u) => {
    const id = String(u?._id || u || "");
    if (!id || seen.has(id)) return false;
    seen.add(id);
    return true;
  });

  return Promise.allSettled(
    uniqueUsers.map((u) => {
      const payload = buildPayload(u);
      return createAndDispatchNotification({
        recipientUser: typeof u === "object" && u.email ? u : null,
        recipientId: u?._id || u,
        ...payload,
      });
    })
  );
};

const findJurisdictionSeniorOfficers = async (complaint) => {
  const orConditions = [];

  if (complaint.assignedOfficer) {
    const officer = await User.findById(complaint.assignedOfficer).select("reportsTo");
    if (officer?.reportsTo) {
      orConditions.push({ _id: officer.reportsTo });
    }
  }

  const dept = (complaint.assignedDepartment || "").trim();
  const area = (complaint.administrativeArea || "").trim();

  if (dept && dept !== "Unassigned" && area) {
    orConditions.push({
      department: buildExactInsensitiveRegex(dept),
      administrativeArea: buildExactInsensitiveRegex(area),
    });
  } else if (dept && dept !== "Unassigned") {
    orConditions.push({ department: buildExactInsensitiveRegex(dept) });
  }

  if (orConditions.length === 0) return [];

  return User.find({
    role: "senior_officer",
    accountStatus: "active",
    $or: orConditions,
  }).select("name email role department administrativeArea accountStatus notificationPreferences");
};

const findDistrictAuthorities = async (complaint) => {
  const area =
    (complaint.administrativeArea || "").trim() ||
    (complaint.location?.address || "").trim();
  if (!area) return [];

  const candidates = await User.find({
    role: "district_authority",
    accountStatus: "active",
  }).select("name email role administrativeArea accountStatus notificationPreferences");

  const lowerArea = area.toLowerCase();
  return candidates.filter((da) => {
    const daArea = (da.administrativeArea || "").trim().toLowerCase();
    if (!daArea) return false;
    return (
      daArea === lowerArea ||
      lowerArea.includes(daArea) ||
      buildContainsInsensitiveRegex(daArea).test(area)
    );
  });
};

const findActiveAdmins = async () =>
  User.find({
    role: "admin",
    accountStatus: "active",
  }).select("name email role accountStatus notificationPreferences");

module.exports = {
  createAndDispatchNotification,
  notifyUsers,
  findJurisdictionSeniorOfficers,
  findDistrictAuthorities,
  findActiveAdmins,
};
