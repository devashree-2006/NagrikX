const path = require("path");
const fs = require("fs");
require("dotenv").config({ path: path.join(__dirname, "../.env") });

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");

const User = require("../models/User");
const Department = require("../models/Department");
const Complaint = require("../models/Complaint");
const Notification = require("../models/Notification");
const { UPLOAD_DIR } = require("../middleware/uploadMiddleware");
const { ensureDefaultDepartments } = require("../utils/departmentDefaults");

const args = new Set(process.argv.slice(2));
const CONFIRMED = args.has("--confirm") || process.env.ALLOW_DEMO_SEED === "true";
const RESET_DEMO = args.has("--reset");
const FORCE_PROD = args.has("--force-demo");

const DEMO_PASSWORD =
  typeof process.env.DEMO_SEED_PASSWORD === "string"
    ? process.env.DEMO_SEED_PASSWORD
    : "";
const DEMO_AREA = "Mangalore";

// Minimal valid 1x1 PNG buffer for demo evidence previews (never claims real photo upload)
const DEMO_PNG_BUFFER = Buffer.from(
  "89504e470d0a1a0a0000000d4948445200000001000000010802000000907753de0000000c4944415408d763f8ffff3f0005fe02fea7d66b600000000049454e44ae426082",
  "hex"
);

const DEMO_USERS = [
  {
    key: "admin",
    name: "Aarav Deshmukh (Demo Admin)",
    email: "demo.admin@nagrikx.demo",
    phone: "9900000001",
    role: "admin",
    department: "",
    administrativeArea: "All Areas",
  },
  {
    key: "citizen",
    name: "Priya Nair (Demo Citizen)",
    email: "demo.citizen@nagrikx.demo",
    phone: "9900000002",
    role: "citizen",
    department: "",
    administrativeArea: DEMO_AREA,
  },
  {
    key: "district",
    name: "Dr. Kavita Rao (Demo District Authority)",
    email: "demo.district@nagrikx.demo",
    phone: "9900000006",
    role: "district_authority",
    department: "Municipal Administration",
    administrativeArea: DEMO_AREA,
    reportsToKey: "admin",
  },
  {
    key: "senior",
    name: "Meera Shenoy (Demo Senior Officer)",
    email: "demo.senior@nagrikx.demo",
    phone: "9900000005",
    role: "senior_officer",
    department: "Public Works Department",
    administrativeArea: DEMO_AREA,
    reportsToKey: "district",
  },
  {
    key: "field",
    name: "Rohan Kulkarni (Demo Field Officer)",
    email: "demo.field@nagrikx.demo",
    phone: "9900000004",
    role: "field_officer",
    department: "Public Works Department",
    administrativeArea: DEMO_AREA,
    reportsToKey: "senior",
  },
  {
    key: "department",
    name: "Vikram Bhat (Demo Dept Authority)",
    email: "demo.department@nagrikx.demo",
    phone: "9900000003",
    role: "officer",
    department: "Water Supply Department",
    administrativeArea: DEMO_AREA,
    reportsToKey: "senior",
  },
];

const ensureDemoFile = (filename) => {
  const filePath = path.join(UPLOAD_DIR, filename);
  if (!fs.existsSync(filePath)) {
    fs.writeFileSync(filePath, DEMO_PNG_BUFFER);
  }
  return fs.statSync(filePath).size;
};

async function run() {
  if (!CONFIRMED) {
    console.error(
      "Refusing to run demo seed without explicit confirmation.\n" +
        "Run with: node scripts/seedDemo.js --confirm\n" +
        "Or set ALLOW_DEMO_SEED=true."
    );
    process.exit(1);
  }

  if (process.env.NODE_ENV === "production" && !FORCE_PROD) {
    console.error(
      "Safety stop: NODE_ENV is 'production'. Pass --force-demo alongside --confirm only if you explicitly intend to seed a production database."
    );
    process.exit(1);
  }

  if (!DEMO_PASSWORD.trim()) {
    console.error(
      "Missing DEMO_SEED_PASSWORD. Set DEMO_SEED_PASSWORD privately in your backend environment before running the demo seed script."
    );
    process.exit(1);
  }

  if (!process.env.MONGO_URI) {
    console.error("MONGO_URI is missing in backend/.env.");
    process.exit(1);
  }

  await mongoose.connect(process.env.MONGO_URI);

  try {
    await ensureDefaultDepartments();

    if (RESET_DEMO) {
      const demoEmails = DEMO_USERS.map((u) => u.email);
      const existingDemoUsers = await User.find({ email: { $in: demoEmails } }).select("_id");
      const demoUserIds = existingDemoUsers.map((u) => u._id);
      const existingDemoComplaints = await Complaint.find({
        complaintId: /^NGX-DEMO-/,
      }).select("_id");
      const demoComplaintIds = existingDemoComplaints.map((c) => c._id);

      await Promise.all([
        Notification.deleteMany({
          $or: [
            { recipient: { $in: demoUserIds } },
            { complaint: { $in: demoComplaintIds } },
            { deduplicationKey: /^demo:/ },
          ],
        }),
        Complaint.deleteMany({ complaintId: /^NGX-DEMO-/ }),
        User.deleteMany({ email: { $in: demoEmails } }),
      ]);
      console.log("Reset previous demo accounts and NGX-DEMO-* complaints cleanly.");
    }

    const passwordHash = await bcrypt.hash(DEMO_PASSWORD, 12);
    const userMap = {};
    let accountsCreated = 0;

    for (const spec of DEMO_USERS) {
      let existing = await User.findOne({ email: spec.email });
      if (!existing) {
        existing = await User.create({
          name: spec.name,
          email: spec.email,
          phone: spec.phone,
          password: passwordHash,
          role: spec.role,
          department: spec.department,
          administrativeArea: spec.administrativeArea,
          reportsTo: spec.reportsToKey && userMap[spec.reportsToKey] ? userMap[spec.reportsToKey]._id : null,
          accountStatus: "active",
          // Prevent accidental Brevo email calls to fictional .demo addresses
          notificationPreferences: {
            emailStatusUpdates: false,
            emailAssignments: false,
            emailEscalations: false,
            emailInfoRequests: false,
          },
        });
        accountsCreated += 1;
      }
      userMap[spec.key] = existing;
    }

    // Link demo authorities to their civic departments idempotently
    await Promise.all([
      Department.updateOne(
        { name: "Public Works Department" },
        {
          $addToSet: {
            assignedAuthorities: {
              $each: [userMap.field._id, userMap.senior._id],
            },
          },
        }
      ),
      Department.updateOne(
        { name: "Water Supply Department" },
        { $addToSet: { assignedAuthorities: userMap.department._id } }
      ),
      Department.updateOne(
        { name: "Municipal Administration" },
        { $addToSet: { assignedAuthorities: userMap.district._id } }
      ),
    ]);

    const now = Date.now();
    const hoursAgo = (h) => new Date(now - h * 60 * 60 * 1000);
    const hoursFromNow = (h) => new Date(now + h * 60 * 60 * 1000);

    const citizenEvidenceSize = ensureDemoFile("ngx_demo_pothole.png");
    ensureDemoFile("ngx_demo_streetlight_fixed.png");

    const demoComplaintsSpec = [
      {
        complaintId: "NGX-DEMO-0001",
        citizen: userMap.citizen._id,
        title: "Major drinking water main leak near Central Market",
        description:
          "Clean drinking water has been leaking continuously from the roadside main valve outside Central Market gate since early morning, flooding pedestrian access.",
        category: "Water Supply",
        location: {
          address: "Central Market Main Gate, Hampankatta, Mangalore",
          coordinates: { latitude: 12.8698, longitude: 74.843 },
        },
        administrativeArea: DEMO_AREA,
        priority: "High",
        assignedDepartment: "Water Supply Department",
        assignedOfficer: null,
        status: "Submitted",
        dueDate: hoursFromNow(44),
        createdAt: hoursAgo(4),
        timeline: [
          {
            action: "Complaint Submitted",
            description: "Demo citizen filed grievance under Water Supply Department.",
            performedBy: userMap.citizen._id,
            performedByRole: "citizen",
            createdAt: hoursAgo(4),
          },
        ],
      },
      {
        complaintId: "NGX-DEMO-0002",
        citizen: userMap.citizen._id,
        title: "Damaged storm drain slab near Kadri Park Road",
        description:
          "Concrete footpath slab over the roadside drain has cracked and collapsed near Kadri Park bus bay, posing a hazard to commuters and schoolchildren.",
        category: "Roads and Infrastructure",
        location: {
          address: "Kadri Park Road Bus Bay, Mangalore",
          coordinates: { latitude: 12.8856, longitude: 74.8551 },
        },
        administrativeArea: DEMO_AREA,
        priority: "High",
        assignedDepartment: "Public Works Department",
        assignedOfficer: null,
        verifiedBy: userMap.admin._id,
        verifiedAt: hoursAgo(6),
        status: "Verified",
        dueDate: hoursFromNow(60),
        createdAt: hoursAgo(12),
        timeline: [
          {
            action: "Complaint Submitted",
            description: "Citizen reported collapsed footpath slab near Kadri Park.",
            performedBy: userMap.citizen._id,
            performedByRole: "citizen",
            createdAt: hoursAgo(12),
          },
          {
            action: "Complaint Verified",
            description: `Verified by Platform Admin (${userMap.admin.name}) and queued for department officer assignment.`,
            performedBy: userMap.admin._id,
            performedByRole: "admin",
            createdAt: hoursAgo(6),
          },
        ],
      },
      {
        complaintId: "NGX-DEMO-0003",
        citizen: userMap.citizen._id,
        title: "Low municipal water pressure in Bejai residential block",
        description:
          "Residents along Bejai Church Cross Road have received extremely low supply pressure for the past two morning cycles.",
        category: "Water Supply",
        location: {
          address: "Bejai Church Cross Road, Mangalore",
          coordinates: { latitude: 12.8891, longitude: 74.8414 },
        },
        administrativeArea: DEMO_AREA,
        priority: "Medium",
        assignedDepartment: "Water Supply Department",
        assignedOfficer: userMap.department._id,
        assignedBy: userMap.admin._id,
        assignedAt: hoursAgo(10),
        verifiedBy: userMap.admin._id,
        verifiedAt: hoursAgo(11),
        status: "Assigned",
        dueDate: hoursFromNow(36),
        createdAt: hoursAgo(16),
        timeline: [
          {
            action: "Complaint Submitted",
            description: "Citizen reported low municipal supply pressure.",
            performedBy: userMap.citizen._id,
            performedByRole: "citizen",
            createdAt: hoursAgo(16),
          },
          {
            action: "Complaint Verified",
            description: "Verified by Platform Admin and kept under Water Supply Department.",
            performedBy: userMap.admin._id,
            performedByRole: "admin",
            createdAt: hoursAgo(11),
          },
          {
            action: "Complaint Assigned",
            description: `Assigned to Water Supply Department (${userMap.department.name}) for valve inspection.`,
            performedBy: userMap.admin._id,
            performedByRole: "admin",
            createdAt: hoursAgo(10),
          },
        ],
      },
      {
        complaintId: "NGX-DEMO-0004",
        citizen: userMap.citizen._id,
        title: "Deep asphalt pothole at Lalbagh junction signal",
        description:
          "Wide pothole right before the zebra crossing at Lalbagh signal is forcing two-wheelers to swerve abruptly into fast lanes.",
        category: "Roads and Infrastructure",
        location: {
          address: "Lalbagh Junction, MG Road, Mangalore",
          coordinates: { latitude: 12.8794, longitude: 74.8417 },
        },
        administrativeArea: DEMO_AREA,
        priority: "High",
        assignedDepartment: "Public Works Department",
        assignedOfficer: userMap.field._id,
        assignedBy: userMap.senior._id,
        assignedAt: hoursAgo(5),
        verifiedBy: userMap.admin._id,
        verifiedAt: hoursAgo(7),
        status: "Assigned",
        dueDate: hoursFromNow(52),
        createdAt: hoursAgo(18),
        timeline: [
          {
            action: "Complaint Submitted",
            description: "Citizen submitted road pothole complaint with location pin.",
            performedBy: userMap.citizen._id,
            performedByRole: "citizen",
            createdAt: hoursAgo(18),
          },
          {
            action: "Complaint Verified",
            description: "Verified by Platform Admin.",
            performedBy: userMap.admin._id,
            performedByRole: "admin",
            createdAt: hoursAgo(7),
          },
          {
            action: "Complaint Assigned",
            description: `Senior Officer (${userMap.senior.name}) assigned this task to Field Officer (${userMap.field.name}).`,
            performedBy: userMap.senior._id,
            performedByRole: "senior_officer",
            createdAt: hoursAgo(5),
          },
        ],
      },
      {
        complaintId: "NGX-DEMO-0005",
        citizen: userMap.citizen._id,
        title: "Uneven manhole cover and road sinkage at Jyothi Circle",
        description:
          "Road tarmac around the storm manhole near Jyothi Circle has sunk by 10cm, creating severe vibration and safety risk during evening traffic.",
        category: "Roads and Infrastructure",
        location: {
          address: "Jyothi Circle East Approach, Mangalore",
          coordinates: { latitude: 12.8712, longitude: 74.8452 },
        },
        administrativeArea: DEMO_AREA,
        priority: "High",
        assignedDepartment: "Public Works Department",
        assignedOfficer: userMap.field._id,
        assignedBy: userMap.senior._id,
        assignedAt: hoursAgo(26),
        verifiedBy: userMap.admin._id,
        verifiedAt: hoursAgo(28),
        status: "In Progress",
        dueDate: hoursFromNow(30),
        createdAt: hoursAgo(36),
        inspectionNotes: [
          {
            note: "Site inspected with traffic cones placed. Cold-mix patching scheduled with civic crew.",
            addedBy: userMap.field._id,
            addedByRole: "field_officer",
            addedAt: hoursAgo(18),
          },
        ],
        infoRequests: [
          {
            message: "Please confirm the nearest shop landmark so crew arrives at exact side lane.",
            requestedBy: userMap.field._id,
            requestedAt: hoursAgo(20),
            response: "Right opposite Sapna Book House exit lane.",
            respondedAt: hoursAgo(19),
          },
        ],
        timeline: [
          {
            action: "Complaint Submitted",
            description: "Citizen reported sunken tarmac near Jyothi Circle.",
            performedBy: userMap.citizen._id,
            performedByRole: "citizen",
            createdAt: hoursAgo(36),
          },
          {
            action: "Complaint Assigned",
            description: `Assigned to Field Officer (${userMap.field.name}).`,
            performedBy: userMap.senior._id,
            performedByRole: "senior_officer",
            createdAt: hoursAgo(26),
          },
          {
            action: "Assignment Accepted",
            description: "Field officer accepted task and began site inspection.",
            performedBy: userMap.field._id,
            performedByRole: "field_officer",
            createdAt: hoursAgo(24),
          },
          {
            action: "Information Requested",
            description: "Field officer requested nearest landmark confirmation.",
            performedBy: userMap.field._id,
            performedByRole: "field_officer",
            createdAt: hoursAgo(20),
          },
          {
            action: "Citizen Info Response",
            description: "Citizen confirmed exact landmark opposite Sapna Book House.",
            performedBy: userMap.citizen._id,
            performedByRole: "citizen",
            createdAt: hoursAgo(19),
          },
          {
            action: "Progress Updated",
            description: "Barricaded area and scheduled road patching crew.",
            performedBy: userMap.field._id,
            performedByRole: "field_officer",
            createdAt: hoursAgo(18),
          },
        ],
      },
      {
        complaintId: "NGX-DEMO-0006",
        citizen: userMap.citizen._id,
        title: "Non-functional LED streetlights along Kankanady Hospital lane",
        description:
          "Four consecutive streetlight poles along Kankanady Hospital rear lane remained dark at night, creating visibility concerns for night-shift visitors.",
        category: "Streetlights",
        location: {
          address: "Kankanady Hospital Rear Lane, Mangalore",
          coordinates: { latitude: 12.8648, longitude: 74.8559 },
        },
        administrativeArea: DEMO_AREA,
        priority: "Medium",
        assignedDepartment: "Municipal Electrical Department",
        assignedOfficer: userMap.department._id,
        verifiedBy: userMap.admin._id,
        verifiedAt: hoursAgo(90),
        assignedBy: userMap.admin._id,
        assignedAt: hoursAgo(86),
        status: "Resolved",
        dueDate: hoursFromNow(24),
        createdAt: hoursAgo(96),
        authorityResolution: {
          message:
            "Replaced faulty timer relay and two LED driver fixtures across poles 14–17. Night illumination tested normal.",
          evidence: [
            {
              url: "/uploads/ngx_demo_streetlight_fixed.png",
              publicId: "ngx_demo_streetlight_fixed.png",
              uploadedAt: hoursAgo(48),
            },
          ],
          submittedAt: hoursAgo(48),
          submittedBy: userMap.department._id,
        },
        reviewedBy: userMap.senior._id,
        reviewedAt: hoursAgo(40),
        reviewRemarks: "Verified illumination restoration report.",
        citizenRating: 5,
        citizenReview: "All four streetlights are working brightly now. Thank you.",
        citizenReviewedAt: hoursAgo(30),
        verification: {
          citizenDecision: "confirmed",
          citizenFeedback: "Verified fixed at night.",
          citizenRespondedAt: hoursAgo(30),
        },
        timeline: [
          {
            action: "Complaint Submitted",
            description: "Citizen reported four dark streetlights near Kankanady.",
            performedBy: userMap.citizen._id,
            performedByRole: "citizen",
            createdAt: hoursAgo(96),
          },
          {
            action: "Resolution Submitted",
            description: "Timer relay and LED drivers replaced and tested.",
            performedBy: userMap.department._id,
            performedByRole: "officer",
            createdAt: hoursAgo(48),
          },
          {
            action: "Resolution Approved",
            description: "Supervisor approved closure following verification.",
            performedBy: userMap.senior._id,
            performedByRole: "senior_officer",
            createdAt: hoursAgo(40),
          },
        ],
      },
      {
        complaintId: "NGX-DEMO-0007",
        citizen: userMap.citizen._id,
        title: "Blocked storm drain overflowing onto Valencia Street",
        description:
          "Stormwater drain remains choked with silt near Valencia junction, causing rainwater runoff to spill across the pedestrian walkway.",
        category: "Drainage",
        location: {
          address: "Valencia Junction Corner, Mangalore",
          coordinates: { latitude: 12.8602, longitude: 74.853 },
        },
        administrativeArea: DEMO_AREA,
        priority: "High",
        assignedDepartment: "Drainage Department",
        assignedOfficer: null,
        verifiedBy: userMap.admin._id,
        verifiedAt: hoursAgo(70),
        status: "Reopened",
        dueDate: hoursFromNow(18),
        createdAt: hoursAgo(80),
        citizenRating: 2,
        citizenReview: "Water began overflowing again after evening rain; inner culvert still blocked.",
        citizenReviewedAt: hoursAgo(5),
        verification: {
          citizenDecision: "rejected",
          citizenFeedback: "Culvert still choked downstream.",
          citizenRespondedAt: hoursAgo(5),
        },
        timeline: [
          {
            action: "Complaint Submitted",
            description: "Citizen reported stormwater drain blockage at Valencia.",
            performedBy: userMap.citizen._id,
            performedByRole: "citizen",
            createdAt: hoursAgo(80),
          },
          {
            action: "Resolution Approved",
            description: "Initial silt clearance marked complete.",
            performedBy: userMap.senior._id,
            performedByRole: "senior_officer",
            createdAt: hoursAgo(24),
          },
          {
            action: "Complaint Reopened",
            description: "Citizen reported recurring overflow and reopened grievance for culvert desilting.",
            performedBy: userMap.citizen._id,
            performedByRole: "citizen",
            createdAt: hoursAgo(5),
          },
        ],
      },
      {
        complaintId: "NGX-DEMO-0008",
        citizen: userMap.citizen._id,
        title: "Missing open manhole barricade near Urwa Store Square",
        description:
          "Circular utility manhole cover near Urwa Store Square has slipped out of place, leaving a deep opening next to the bus stop.",
        category: "Public Safety",
        location: {
          address: "Urwa Store Square Bus Stop, Mangalore",
          coordinates: { latitude: 12.8935, longitude: 74.8328 },
        },
        administrativeArea: DEMO_AREA,
        priority: "Critical",
        assignedDepartment: "Public Safety Department",
        assignedOfficer: userMap.field._id,
        verifiedBy: userMap.admin._id,
        verifiedAt: hoursAgo(14),
        assignedBy: userMap.admin._id,
        assignedAt: hoursAgo(12),
        status: "In Progress",
        dueDate: hoursFromNow(8),
        createdAt: hoursAgo(16),
        timeline: [
          {
            action: "Complaint Submitted",
            description: "Citizen flagged open manhole hazard at Urwa Store Square.",
            performedBy: userMap.citizen._id,
            performedByRole: "citizen",
            createdAt: hoursAgo(16),
          },
          {
            action: "Complaint Assigned",
            description: `Assigned to Field Officer (${userMap.field.name}) with 24h SLA.`,
            performedBy: userMap.admin._id,
            performedByRole: "admin",
            createdAt: hoursAgo(12),
          },
          {
            action: "Progress Updated",
            description: "Temporary safety barricade installed; cast-iron replacement cover ordered.",
            performedBy: userMap.field._id,
            performedByRole: "field_officer",
            createdAt: hoursAgo(4),
          },
        ],
      },
      {
        complaintId: "NGX-DEMO-0009",
        citizen: userMap.citizen._id,
        title: "Sparking overhead service cable outside Mallikatte Colony",
        description:
          "Insulated feeder cable near pole #22 at Mallikatte Colony sparks intermittently whenever wind blows through tree branches.",
        category: "Electricity",
        location: {
          address: "Mallikatte Colony Road, Mangalore",
          coordinates: { latitude: 12.8781, longitude: 74.8538 },
        },
        administrativeArea: DEMO_AREA,
        priority: "Critical",
        assignedDepartment: "Electricity Department",
        assignedOfficer: userMap.department._id,
        verifiedBy: userMap.admin._id,
        verifiedAt: hoursAgo(42),
        assignedBy: userMap.admin._id,
        assignedAt: hoursAgo(40),
        status: "In Progress",
        dueDate: hoursAgo(14),
        createdAt: hoursAgo(46),
        timeline: [
          {
            action: "Complaint Submitted",
            description: "Citizen reported sparking electrical feeder cable.",
            performedBy: userMap.citizen._id,
            performedByRole: "citizen",
            createdAt: hoursAgo(46),
          },
          {
            action: "Complaint Assigned",
            description: `Assigned to ${userMap.department.name} for urgent line crew dispatch.`,
            performedBy: userMap.admin._id,
            performedByRole: "admin",
            createdAt: hoursAgo(40),
          },
        ],
      },
      {
        complaintId: "NGX-DEMO-0010",
        citizen: userMap.citizen._id,
        title: "Unrepaired road trench cut across Balmatta New Road",
        description:
          "Excavated utility trench cutting across two lanes of Balmatta New Road has remained unpatched for over four days.",
        category: "Roads and Infrastructure",
        location: {
          address: "Balmatta New Road, Mangalore",
          coordinates: { latitude: 12.8742, longitude: 74.8492 },
        },
        administrativeArea: DEMO_AREA,
        priority: "High",
        assignedDepartment: "Public Works Department",
        assignedOfficer: userMap.field._id,
        verifiedBy: userMap.admin._id,
        verifiedAt: hoursAgo(90),
        assignedBy: userMap.senior._id,
        assignedAt: hoursAgo(85),
        status: "Escalated",
        dueDate: hoursAgo(20),
        escalationLevel: 1,
        lastSlaEscalatedLevel: 1,
        lastSlaEscalatedAt: hoursAgo(10),
        escalatedBy: userMap.field._id,
        escalatedAt: hoursAgo(10),
        escalationReason: "Requires heavy roller equipment & contractor approval from Senior Officer.",
        timeline: [
          {
            action: "Complaint Submitted",
            description: "Citizen submitted unpatched utility trench complaint.",
            performedBy: userMap.citizen._id,
            performedByRole: "citizen",
            createdAt: hoursAgo(95),
          },
          {
            action: "Complaint Assigned",
            description: `Assigned to Field Officer (${userMap.field.name}).`,
            performedBy: userMap.senior._id,
            performedByRole: "senior_officer",
            createdAt: hoursAgo(85),
          },
          {
            action: "Complaint Escalated",
            description: "Escalated to Senior Officer for heavy road resurfacing contractor authorization.",
            performedBy: userMap.field._id,
            performedByRole: "field_officer",
            createdAt: hoursAgo(10),
          },
        ],
      },
      {
        complaintId: "NGX-DEMO-0011",
        citizen: userMap.citizen._id,
        title: "Overflowing community waste transfer point near State Bank",
        description:
          "Repeated missed pickups at the State Bank bus terminus transfer bin have caused solid waste accumulation across the adjoining footpath.",
        category: "Sanitation and Waste",
        location: {
          address: "State Bank Bus Terminus, Mangalore",
          coordinates: { latitude: 12.8639, longitude: 74.8364 },
        },
        administrativeArea: DEMO_AREA,
        priority: "Critical",
        assignedDepartment: "Sanitation Department",
        assignedOfficer: userMap.senior._id,
        verifiedBy: userMap.admin._id,
        verifiedAt: hoursAgo(110),
        status: "Escalated",
        dueDate: hoursAgo(32),
        escalationLevel: 2,
        lastSlaEscalatedLevel: 2,
        lastSlaEscalatedAt: hoursAgo(8),
        escalatedBy: userMap.senior._id,
        escalatedAt: hoursAgo(8),
        escalationReason: "Escalated to District Authority due to repeated route failure and public health risk.",
        timeline: [
          {
            action: "Complaint Submitted",
            description: "Citizen reported overflowing community waste point.",
            performedBy: userMap.citizen._id,
            performedByRole: "citizen",
            createdAt: hoursAgo(120),
          },
          {
            action: "Complaint Escalated",
            description: "Escalated to District Authority for cross-ward sanitation intervention.",
            performedBy: userMap.senior._id,
            performedByRole: "senior_officer",
            createdAt: hoursAgo(8),
          },
        ],
      },
    ];

    let complaintsCreated = 0;
    const complaintDocsByCode = {};

    for (const spec of demoComplaintsSpec) {
      let doc = await Complaint.findOne({ complaintId: spec.complaintId });
      if (!doc) {
        doc = new Complaint({
          ...spec,
          evidence:
            spec.complaintId === "NGX-DEMO-0004"
              ? [
                  {
                    filename: "ngx_demo_pothole.png",
                    originalName: "pothole-junction-demo.png",
                    mimeType: "image/png",
                    size: citizenEvidenceSize,
                    url: "/uploads/ngx_demo_pothole.png",
                  },
                ]
              : [],
        });
        await doc.save();
        if (doc.evidence?.length === 1) {
          doc.evidence[0].url = `/api/complaints/${doc._id}/evidence/${doc.evidence[0].filename}`;
          await doc.save();
        }
        complaintsCreated += 1;
      }
      complaintDocsByCode[spec.complaintId] = doc;
    }

    // Seed idempotent in-app notifications for all demo roles
    const demoNotifications = [
      {
        recipient: userMap.admin._id,
        complaint: complaintDocsByCode["NGX-DEMO-0001"]._id,
        complaintCode: "NGX-DEMO-0001",
        title: "New Complaint Awaiting Verification: NGX-DEMO-0001",
        message: "Drinking water main leak reported near Central Market requires verification.",
        notificationType: "complaint_submitted",
        deduplicationKey: "demo:admin:NGX-DEMO-0001",
        actionRoute: "Complaints",
      },
      {
        recipient: userMap.admin._id,
        complaint: complaintDocsByCode["NGX-DEMO-0011"]._id,
        complaintCode: "NGX-DEMO-0011",
        title: "District Escalation Active: NGX-DEMO-0011",
        message: "Critical sanitation issue at State Bank Bus Terminus is escalated and past SLA.",
        notificationType: "complaint_escalated",
        deduplicationKey: "demo:admin:NGX-DEMO-0011",
        actionRoute: "Complaints",
      },
      {
        recipient: userMap.citizen._id,
        complaint: complaintDocsByCode["NGX-DEMO-0006"]._id,
        complaintCode: "NGX-DEMO-0006",
        title: "Complaint Resolved: NGX-DEMO-0006",
        message: "Streetlights along Kankanady Hospital lane were restored and verified.",
        notificationType: "complaint_resolved",
        deduplicationKey: "demo:citizen:NGX-DEMO-0006",
        actionRoute: "My Complaints",
      },
      {
        recipient: userMap.department._id,
        complaint: complaintDocsByCode["NGX-DEMO-0003"]._id,
        complaintCode: "NGX-DEMO-0003",
        title: "Department Task Assigned: NGX-DEMO-0003",
        message: "Low water pressure grievance in Bejai assigned to Water Supply Department.",
        notificationType: "complaint_assigned",
        deduplicationKey: "demo:dept:NGX-DEMO-0003",
        actionRoute: "My Assignments",
      },
      {
        recipient: userMap.field._id,
        complaint: complaintDocsByCode["NGX-DEMO-0004"]._id,
        complaintCode: "NGX-DEMO-0004",
        title: "Field Inspection Assigned: NGX-DEMO-0004",
        message: "Deep asphalt pothole at Lalbagh Junction awaits your field acceptance.",
        notificationType: "complaint_assigned",
        deduplicationKey: "demo:field:NGX-DEMO-0004",
        actionRoute: "My Assignments",
      },
      {
        recipient: userMap.senior._id,
        complaint: complaintDocsByCode["NGX-DEMO-0010"]._id,
        complaintCode: "NGX-DEMO-0010",
        title: "Escalated to Senior Officer: NGX-DEMO-0010",
        message: "Field officer escalated Balmatta road trench repair for contractor authorization.",
        notificationType: "complaint_escalated",
        deduplicationKey: "demo:senior:NGX-DEMO-0010",
        actionRoute: "Jurisdiction Queue",
      },
      {
        recipient: userMap.district._id,
        complaint: complaintDocsByCode["NGX-DEMO-0011"]._id,
        complaintCode: "NGX-DEMO-0011",
        title: "Escalated to District Authority: NGX-DEMO-0011",
        message: "State Bank waste transfer point overflow escalated for district review.",
        notificationType: "complaint_escalated",
        deduplicationKey: "demo:district:NGX-DEMO-0011",
        actionRoute: "Escalations & High Priority",
      },
    ];

    let notificationsCreated = 0;
    for (const notif of demoNotifications) {
      const res = await Notification.updateOne(
        { recipient: notif.recipient, deduplicationKey: notif.deduplicationKey },
        { $setOnInsert: notif },
        { upsert: true }
      );
      if (res.upsertedCount > 0) notificationsCreated += 1;
    }

    console.log(
      JSON.stringify(
        {
          success: true,
          accountsCreated,
          totalDemoAccounts: DEMO_USERS.length,
          complaintsCreated,
          totalDemoComplaints: demoComplaintsSpec.length,
          notificationsCreated,
        },
        null,
        2
      )
    );
  } finally {
    await mongoose.disconnect();
  }
}

run().catch((err) => {
  console.error("Demo seed failed:", err);
  process.exit(1);
});
