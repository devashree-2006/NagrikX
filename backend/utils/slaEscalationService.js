const os = require("os");
const Complaint = require("../models/Complaint");
const Department = require("../models/Department");
const SchedulerLock = require("../models/SchedulerLock");
const {
  createAndDispatchNotification,
  notifyUsers,
  findJurisdictionSeniorOfficers,
  findDistrictAuthorities,
  findActiveAdmins,
} = require("./notificationService");

const CLOSED_STATUSES = ["Verified Resolved", "Resolved", "Rejected"];
const DEFAULT_SLA_HOURS = 72;
const APPROACHING_WINDOW_MS = 12 * 60 * 60 * 1000;
const ESCALATION_STEP_GRACE_MS = 24 * 60 * 60 * 1000;

const computeEffectiveDueDate = (complaint, deptSlaMap) => {
  if (complaint.dueDate) {
    return new Date(complaint.dueDate);
  }
  const slaHours =
    deptSlaMap.get(complaint.assignedDepartment) || DEFAULT_SLA_HOURS;
  const createdMs = new Date(complaint.createdAt || Date.now()).getTime();
  return new Date(createdMs + slaHours * 60 * 60 * 1000);
};

const runSlaEscalationCycle = async (options = {}) => {
  const now = options.now ? new Date(options.now) : new Date();
  const graceMs =
    typeof options.escalationGraceMs === "number"
      ? options.escalationGraceMs
      : ESCALATION_STEP_GRACE_MS;

  const departments = await Department.find({}).select("name slaHours").lean();
  const deptSlaMap = new Map();
  departments.forEach((d) => deptSlaMap.set(d.name, d.slaHours || DEFAULT_SLA_HOURS));

  const candidates = await Complaint.find({
    status: { $nin: CLOSED_STATUSES },
  })
    .select(
      "_id complaintId title citizen assignedDepartment assignedOfficer administrativeArea location status dueDate createdAt escalationLevel lastSlaEscalatedLevel lastSlaEscalatedAt slaApproachingNotifiedAt"
    )
    .lean();

  let warningsSent = 0;
  let escalatedLevel1 = 0;
  let escalatedLevel2 = 0;
  let escalatedLevel3 = 0;

  for (const candidate of candidates) {
    try {
      const effectiveDue = computeEffectiveDueDate(candidate, deptSlaMap);
    const msRemaining = effectiveDue.getTime() - now.getTime();

    // 1. Approaching SLA deadline warning (within 12 hours)
    if (
      msRemaining > 0 &&
      msRemaining <= APPROACHING_WINDOW_MS &&
      !candidate.slaApproachingNotifiedAt
    ) {
      const claimedWarn = await Complaint.findOneAndUpdate(
        {
          _id: candidate._id,
          status: { $nin: CLOSED_STATUSES },
          slaApproachingNotifiedAt: null,
        },
        {
          $set: {
            slaApproachingNotifiedAt: now,
            dueDate: effectiveDue,
          },
        },
        { returnDocument: "after" }
      );

      if (claimedWarn) {
        let targets = [];
        if (claimedWarn.assignedOfficer) {
          targets = [claimedWarn.assignedOfficer];
        } else {
          targets = await findJurisdictionSeniorOfficers(claimedWarn);
        }

        await notifyUsers(targets, () => ({
          complaint: claimedWarn,
          title: `SLA Deadline Approaching: ${claimedWarn.complaintId}`,
          message: `Complaint "${claimedWarn.title}" is due on ${effectiveDue.toLocaleString()}. Please prioritize action.`,
          notificationType: "sla_warning",
          deduplicationKey: `sla_warning:${claimedWarn._id}:${effectiveDue.toISOString()}`,
          actionRoute: claimedWarn.assignedOfficer
            ? "My Assignments"
            : "Jurisdiction Queue",
          preferenceKey: "emailEscalations",
          emailConfig: {
            subject: `[NagrikX] SLA Deadline Approaching — ${claimedWarn.complaintId}`,
            heading: "SLA Deadline Approaching",
            summary: `Complaint ${claimedWarn.complaintId} ("${claimedWarn.title}") is approaching its SLA target (${effectiveDue.toLocaleString()}).`,
          },
        }));
        warningsSent += 1;
      }
      continue;
    }

    // 2. Overdue SLA escalation across Field -> Senior -> District -> Admin
    if (now >= effectiveDue) {
      const currentEscalation = Math.max(
        candidate.escalationLevel || 0,
        candidate.lastSlaEscalatedLevel || 0
      );

      let targetLevel = null;
      let targetLabel = "";
      let actionRoute = "";

      if (currentEscalation < 1) {
        targetLevel = 1;
        targetLabel = "Senior Officer";
        actionRoute = "Jurisdiction Queue";
      } else if (
        currentEscalation === 1 &&
        (candidate.lastSlaEscalatedAt
          ? now.getTime() - new Date(candidate.lastSlaEscalatedAt).getTime() >= graceMs
          : now.getTime() - effectiveDue.getTime() >= graceMs)
      ) {
        targetLevel = 2;
        targetLabel = "District Authority";
        actionRoute = "Escalations & High Priority";
      } else if (
        currentEscalation === 2 &&
        (candidate.lastSlaEscalatedAt
          ? now.getTime() - new Date(candidate.lastSlaEscalatedAt).getTime() >= graceMs
          : now.getTime() - effectiveDue.getTime() >= graceMs * 2)
      ) {
        targetLevel = 3;
        targetLabel = "Platform Admin";
        actionRoute = "Complaint Management";
      }

      if (!targetLevel) continue;

      const reason = `Automatic SLA escalation (Level ${targetLevel} — ${targetLabel}): complaint exceeded deadline (${effectiveDue.toISOString().slice(0, 10)}).`;

      const escalated = await Complaint.findOneAndUpdate(
        {
          _id: candidate._id,
          status: { $nin: CLOSED_STATUSES },
          lastSlaEscalatedLevel: { $lt: targetLevel },
        },
        {
          $set: {
            status: "Escalated",
            escalationLevel: targetLevel,
            lastSlaEscalatedLevel: targetLevel,
            lastSlaEscalatedAt: now,
            escalatedAt: now,
            dueDate: effectiveDue,
            escalationReason: reason,
          },
          $push: {
            timeline: {
              action: `Automatic SLA Escalation (Level ${targetLevel})`,
              description: reason,
              performedByRole: "system",
              createdAt: now,
            },
          },
        },
        { returnDocument: "after" }
      );

      if (!escalated) continue;

      let authorityTargets = [];
      if (targetLevel === 1) {
        authorityTargets = await findJurisdictionSeniorOfficers(escalated);
        if (authorityTargets.length === 0) {
          authorityTargets = await findDistrictAuthorities(escalated);
        }
        escalatedLevel1 += 1;
      } else if (targetLevel === 2) {
        authorityTargets = await findDistrictAuthorities(escalated);
        if (authorityTargets.length === 0) {
          authorityTargets = await findActiveAdmins();
        }
        escalatedLevel2 += 1;
      } else {
        authorityTargets = await findActiveAdmins();
        escalatedLevel3 += 1;
      }

      // Fallback to active admins if no local authority exists for jurisdiction
      if (authorityTargets.length === 0) {
        authorityTargets = await findActiveAdmins();
      }

      await notifyUsers(authorityTargets, () => ({
        complaint: escalated,
        title: `SLA Breach Escalated (Level ${targetLevel}): ${escalated.complaintId}`,
        message: reason,
        notificationType: "sla_overdue",
        deduplicationKey: `sla_escalate:${escalated._id}:L${targetLevel}`,
        actionRoute,
        preferenceKey: "emailEscalations",
        emailConfig: {
          subject: `[NagrikX] SLA Escalation Level ${targetLevel} — ${escalated.complaintId}`,
          heading: `Automatic SLA Escalation (Level ${targetLevel})`,
          summary: reason,
        },
      }));

      // Notify citizen of escalation status update
      await createAndDispatchNotification({
        recipientId: escalated.citizen,
        complaint: escalated,
        title: `Complaint Escalated: ${escalated.complaintId}`,
        message: `Your complaint "${escalated.title}" exceeded its target timeline and was escalated to ${targetLabel} for priority attention.`,
        notificationType: "complaint_escalated",
        deduplicationKey: `citizen_sla_escalate:${escalated._id}:L${targetLevel}`,
        actionRoute: "My Complaints",
        preferenceKey: "emailEscalations",
        emailConfig: {
          subject: `[NagrikX] Priority Escalation Update — ${escalated.complaintId}`,
          heading: "Your Complaint Has Been Escalated",
          summary: `Your complaint ${escalated.complaintId} ("${escalated.title}") has been automatically escalated to ${targetLabel} because it exceeded its SLA target.`,
        },
      });
    }
    } catch (candidateErr) {
      console.error(
        `SLA cycle skipped complaint ${candidate?._id}:`,
        candidateErr?.message || candidateErr
      );
    }
  }

  return {
    checked: candidates.length,
    warningsSent,
    escalatedLevel1,
    escalatedLevel2,
    escalatedLevel3,
    ranAt: now.toISOString(),
  };
};

const runLockedSlaSweep = async (options = {}) => {
  const jobName = "sla_escalation_sweep";
  const now = new Date();
  const lockTtlMs = 5 * 60 * 1000;
  const instanceId = `${os.hostname()}-${process.pid}`;

  let lockDoc = null;
  try {
    lockDoc = await SchedulerLock.findOneAndUpdate(
      {
        jobName,
        $or: [{ lockedUntil: { $lte: now } }, { lockedUntil: null }],
      },
      {
        $set: {
          jobName,
          lockedUntil: new Date(now.getTime() + lockTtlMs),
          lockedBy: instanceId,
          lastRunAt: now,
          lastError: "",
        },
      },
      { upsert: true, returnDocument: "after" }
    );
  } catch (err) {
    if (err.code === 11000) {
      return { skipped: true, reason: "concurrent_lock_acquisition" };
    }
    throw err;
  }

  if (!lockDoc) {
    return { skipped: true, reason: "lock_held" };
  }

  try {
    const summary = await runSlaEscalationCycle(options);
    await SchedulerLock.updateOne(
      { _id: lockDoc._id },
      {
        $set: {
          lockedUntil: new Date(0),
          lastCompletedAt: new Date(),
          lastSummary: summary,
          lastError: "",
        },
      }
    );
    return { skipped: false, summary };
  } catch (err) {
    await SchedulerLock.updateOne(
      { _id: lockDoc._id },
      {
        $set: {
          lockedUntil: new Date(0),
          lastError: String(err.message || "SLA sweep error").slice(0, 300),
        },
      }
    ).catch(() => {});
    throw err;
  }
};

module.exports = {
  computeEffectiveDueDate,
  runSlaEscalationCycle,
  runLockedSlaSweep,
};
