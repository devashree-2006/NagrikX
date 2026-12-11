const axios = require("axios");

const sendAuthorityInviteEmail = async ({
  email,
  name,
  role,
  token
}) => {
  const apiKey = process.env.BREVO_API_KEY;
  const senderEmail = process.env.BREVO_SENDER_EMAIL;
  const frontendUrl = process.env.FRONTEND_URL;

  if (!apiKey || !senderEmail || !frontendUrl) {
    throw new Error("Brevo email configuration is incomplete.");
  }

  const invitationLink =
    `${frontendUrl.replace(/\/$/, "")}/accept-authority-invite?token=${encodeURIComponent(token)}`;

  const response = await axios.post(
    "https://api.brevo.com/v3/smtp/email",
    {
      sender: {
        name: "NagrikX Administration",
        email: senderEmail
      },
      to: [
        {
          email,
          name
        }
      ],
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
      `
    },
    {
      headers: {
        "api-key": apiKey,
        "Content-Type": "application/json",
        Accept: "application/json"
      },
      timeout: 15000
    }
  );

  return response.data;
};

const escapeHtml = (value) =>
  String(value).replace(/[&<>"']/g, (character) => {
    const entities = {
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;"
    };

    return entities[character];
  });

module.exports = {
  sendAuthorityInviteEmail
};