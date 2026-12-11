
const Complaint = require("../models/Complaint");

const departmentMapping = {
  "Roads and Infrastructure": "Public Works Department",
  "Water Supply": "Water Supply Department",
  Electricity: "Electricity Department",
  Streetlights: "Municipal Electrical Department",
  "Sanitation and Waste": "Sanitation Department",
  Drainage: "Drainage Department",
  "Public Safety": "Public Safety Department",
  Other: "Municipal Administration",
};

// Submit a new complaint
const createComplaint = async (req, res) => {
  try {
    const {
      title,
      description,
      category,
      location,
      latitude,
      longitude,
    } = req.body;

    if (!title || !description || !category || !location) {
      return res.status(400).json({
        success: false,
        message: "Please provide all required complaint details.",
      });
    }

    if (title.trim().length > 120 || description.trim().length > 3000) {
      return res.status(400).json({
        success: false,
        message: "Complaint title or description exceeds the allowed length.",
      });
    }

    const allowedCategories = Object.keys(departmentMapping);

    if (!allowedCategories.includes(category)) {
      return res.status(400).json({
        success: false,
        message: "Invalid complaint category.",
      });
    }

    const parsedLatitude =
      latitude === undefined || latitude === null || latitude === ""
        ? null
        : Number(latitude);

    const parsedLongitude =
      longitude === undefined || longitude === null || longitude === ""
        ? null
        : Number(longitude);

    if (
      (parsedLatitude !== null &&
        (!Number.isFinite(parsedLatitude) ||
          parsedLatitude < -90 ||
          parsedLatitude > 90)) ||
      (parsedLongitude !== null &&
        (!Number.isFinite(parsedLongitude) ||
          parsedLongitude < -180 ||
          parsedLongitude > 180))
    ) {
      return res.status(400).json({
        success: false,
        message: "Invalid GPS coordinates.",
      });
    }

    const complaint = await Complaint.create({
      citizen: req.user._id,
      title: title.trim(),
      description: description.trim(),
      category,
      location: {
        address: location.trim(),
        coordinates: {
          latitude: parsedLatitude,
          longitude: parsedLongitude,
        },
      },
      assignedDepartment: departmentMapping[category],
      status: "Submitted",
      timeline: [
        {
          action: "Complaint Submitted",
          description: "Citizen submitted a new complaint.",
          performedBy: req.user._id,
          performedByRole: "citizen",
        },
      ],
    });

    return res.status(201).json({
      success: true,
      message: "Complaint submitted successfully.",
      complaint,
    });
  } catch (error) {
    console.error("Create complaint error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to submit complaint right now.",
    });
  }
};

// Get all complaints submitted by the logged-in citizen
const getMyComplaints = async (req, res) => {
  try {
    const complaints = await Complaint.find({
      citizen: req.user._id,
    }).sort({ createdAt: -1 });

    return res.status(200).json({
      success: true,
      count: complaints.length,
      complaints,
    });
  } catch (error) {
    console.error("Get complaints error:", error);

    return res.status(500).json({
      success: false,
      message: "Unable to fetch complaints right now.",
    });
  }
};

// Get one complaint belonging to the logged-in citizen
const getComplaintById = async (req, res) => {
  try {
    const complaint = await Complaint.findOne({
      _id: req.params.id,
      citizen: req.user._id,
    })
      .populate("citizen", "name email")
      .populate("assignedOfficer", "name email");

    if (!complaint) {
      return res.status(404).json({
        success: false,
        message: "Complaint not found.",
      });
    }

    return res.status(200).json({
      success: true,
      complaint,
    });
  } catch (error) {
    console.error("Get complaint details error:", error);

    if (error.name === "CastError") {
      return res.status(400).json({
        success: false,
        message: "Invalid complaint ID.",
      });
    }

    return res.status(500).json({
      success: false,
      message: "Unable to fetch complaint details right now.",
    });
  }
};

module.exports = {
  createComplaint,
  getMyComplaints,
  getComplaintById,
};
