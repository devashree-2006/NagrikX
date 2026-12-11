
const crypto = require("crypto");
const bcrypt = require("bcryptjs");

const AuthorityInvite = require("../models/AuthorityInvite");
const User = require("../models/User");

const acceptAuthorityInvite = async (req, res) => {
  let claimedInvite = null;

  try {
    const { token, password } = req.body || {};

    // Validate input types
    if (
      typeof token !== "string" ||
      typeof password !== "string"
    ) {
      return res.status(400).json({
        success: false,
        message: "Invitation token and password are required."
      });
    }

    // Validate invitation token format
    if (!/^[a-f0-9]{64}$/i.test(token)) {
      return res.status(400).json({
        success: false,
        message: "Invalid invitation link."
      });
    }

    // Validate password length
    if (password.length < 8 || password.length > 128) {
      return res.status(400).json({
        success: false,
        message: "Password must be between 8 and 128 characters."
      });
    }

    // Hash the invitation token
    const tokenHash = crypto
      .createHash("sha256")
      .update(token)
      .digest("hex");

    // Find invitation
    const invite = await AuthorityInvite.findOne({
      tokenHash
    }).select("+tokenHash");

    if (!invite) {
      return res.status(400).json({
        success: false,
        message: "Invalid invitation link."
      });
    }

    if (invite.acceptedAt) {
      return res.status(400).json({
        success: false,
        message: "This invitation has already been used."
      });
    }

    if (invite.expiresAt <= new Date()) {
      return res.status(400).json({
        success: false,
        message: "This invitation has expired."
      });
    }

    // Atomically claim the invitation
    const claimedAt = new Date();

    claimedInvite = await AuthorityInvite.findOneAndUpdate(
      {
        _id: invite._id,
        acceptedAt: null,
        expiresAt: { $gt: claimedAt }
      },
      {
        $set: { acceptedAt: claimedAt }
      },
      { new: true }
    );

    if (!claimedInvite) {
      return res.status(400).json({
        success: false,
        message: "This invitation is no longer available."
      });
    }

    // Check whether the email already belongs to an account
    const existingUser = await User.findOne({
      email: invite.email
    });

    if (existingUser) {
      await AuthorityInvite.updateOne(
        {
          _id: claimedInvite._id,
          acceptedAt: claimedAt
        },
        {
          $set: { acceptedAt: null }
        }
      );

      claimedInvite = null;

      return res.status(409).json({
        success: false,
        message: "An account with this email already exists."
      });
    }

    // Hash password
    const hashedPassword = await bcrypt.hash(password, 12);

    // Create authority account
    const authority = await User.create({
      name: invite.name,
      email: invite.email,
      phone: invite.phone,
      password: hashedPassword,
      role: invite.role,
      department: invite.department,
      administrativeArea: invite.administrativeArea,
      reportsTo: invite.reportsTo,
      accountStatus: "active"
    });

    // Invitation remains claimed permanently after successful creation
    claimedInvite = null;

    return res.status(201).json({
      success: true,
      message: "Authority account created successfully. You can now log in.",
      user: {
        id: authority._id,
        name: authority.name,
        email: authority.email,
        role: authority.role,
        department: authority.department
      }
    });

  } catch (error) {
    // Release invitation if account creation failed
    if (claimedInvite) {
      await AuthorityInvite.updateOne(
        {
          _id: claimedInvite._id,
          acceptedAt: claimedInvite.acceptedAt
        },
        {
          $set: { acceptedAt: null }
        }
      ).catch(() => {});
    }

    console.error(
      "Accept authority invitation error:",
      error.message
    );

    if (error.code === 11000) {
      return res.status(409).json({
        success: false,
        message: "An account with this email already exists."
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to create the authority account."
    });
  }
};

module.exports = {
  acceptAuthorityInvite
};
