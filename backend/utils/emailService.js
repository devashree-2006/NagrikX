const axios = require("axios");

const escapeHtml = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    };

    return entities[character];
  });

const sendBrevoEmail = async ({ toEmail, toName, subject, htmlContent }) => {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.BREVO_SENDER_EMAIL;

  if (!apiKey || !senderEmail) {
    throw new Error("Brevo email configuration is incomplete.");
  }

  const response = await axios.post(
    "https://api.brevo.com/v3/smtp/email",
    {
      sender: {
        name: "NagrikX Administration",
        email: senderEmail,
      },
      to: [
        {
          email: toEmail,
          name: toName || toEmail,
        },
      ],
      subject,
      htmlContent,
    },
    {
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      timeout: 15000,
    }
  );

  return response.data;
};

const sendAuthorityInviteEmail = async ({ email, name, role, token }) => {
  const frontendUrl = process.env.FRONTEND_URL;

  if (!frontendUrl) {
    throw new Error("Brevo email configuration is incomplete.");
  }

  const invitationLink = `${frontendUrl.replace(/\/$/, "")}/#/accept-authority-invite?token=${encodeURIComponent(token)}`;

  return sendBrevoEmail({
    toEmail: email,
    toName: name,
    subject: "You're invited to join NagrikX",
    htmlContent: `
      <div style="font-family: Arial, sans-serif; max-width: 600px; margin: auto; padding: 24px; color: #29243b;">
        <h2>Welcome to NagrikX</h2>
        <p>Hello ${escapeHtml(name)},</p>
        <p>You have been invited to join NagrikX as a <strong>${escapeHtml(role.replace(/_/g, " "))}</strong>.</p>
        <p>Click the button below to create your authority account.</p>
        <p style="margin: 28px 0;">
          <a href="${invitationLink}"
             style="background: #7654d6; color: white; padding: 13px 22px; text-decoration: none; border-radius: 8px;">
            Accept Invitation
          </a>
        </p>
        <p>This invitation expires in 24 hours and can only be used once.</p>
        <p>If you were not expecting this invitation, you can ignore this email.</p>
        <p>Regards,<br>NagrikX Administration</p>
      </div>
    `,
  });
};

const buildLifecycleEmailHtml = ({
  recipientName,
  heading,
  complaintCode,
  title,
  status,
  department,
  summary,
  actionText = "Open NagrikX Portal",
}) => {
  const portalUrl = (process.env.FRONTEND_URL || "http://localhost:5173").replace(
    /\/$/,
    ""
  );

  return `
    <div style="background:#f8f7fc;padding:24px 12px;font-family:Arial,Helvetica,sans-serif;color:#241b44;">
      <div style="max-width:600px;margin:0 auto;background:#ffffff;border:1px solid #e7e2f4;border-radius:14px;overflow:hidden;">
        <div style="background:linear-gradient(120deg,#7654d6,#5c49e6);padding:20px 24px;color:#ffffff;">
          <div style="font-size:12px;letter-spacing:1px;font-weight:700;opacity:0.9;">NAGRIKX CIVIC PORTAL</div>
          <h2 style="margin:6px 0 0;font-size:20px;">${escapeHtml(heading)}</h2>
        </div>
        <div style="padding:24px;line-height:1.6;font-size:14px;">
          <p style="margin-top:0;">Hello ${escapeHtml(recipientName || "User")},</p>
          <p>${escapeHtml(summary)}</p>
          <div style="background:#f8f7fc;border:1px solid #eae6f5;border-radius:10px;padding:14px 16px;margin:18px 0;font-size:13px;">
            ${complaintCode ? `<div><strong>Complaint ID:</strong> ${escapeHtml(complaintCode)}</div>` : ""}
            ${title ? `<div><strong>Subject:</strong> ${escapeHtml(title)}</div>` : ""}
            ${department ? `<div><strong>Department:</strong> ${escapeHtml(department)}</div>` : ""}
            ${status ? `<div><strong>Current Status:</strong> ${escapeHtml(status)}</div>` : ""}
          </div>
          <p style="margin:24px 0;">
            <a href="${escapeHtml(portalUrl)}" style="display:inline-block;background:#6b4fd1;color:#ffffff;text-decoration:none;padding:11px 20px;border-radius:8px;font-weight:700;">
              ${escapeHtml(actionText)}
            </a>
          </p>
          <p style="font-size:12px;color:#7b7492;margin-bottom:0;">
            This is an automated notification from NagrikX. You can manage optional email preferences in your account settings.
          </p>
        </div>
      </div>
    </div>
  `;
};

const sendComplaintLifecycleEmail = async ({
  toEmail,
  toName,
  subject,
  heading,
  complaintCode,
  title,
  status,
  department,
  summary,
  actionText,
}) => {
  const htmlContent = buildLifecycleEmailHtml({
    recipientName: toName,
    heading,
    complaintCode,
    title,
    status,
    department,
    summary,
    actionText,
  });

  return sendBrevoEmail({
    toEmail,
    toName,
    subject,
    htmlContent,
  });
};

module.exports = {
  sendBrevoEmail,
  sendAuthorityInviteEmail,
  sendComplaintLifecycleEmail,
  escapeHtml,
};
