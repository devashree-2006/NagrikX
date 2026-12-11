const Department = require("../models/Department");

const DEFAULT_DEPARTMENTS = [
  {
    name: "Public Works Department",
    code: "PWD",
    description: "Maintains public roads, potholes, bridges, and civic roadworks.",
    responsibilities: ["Road repairs and pothole filling", "Footpaths and civic pavements", "Public works maintenance"],
    mappedCategories: ["Roads and Infrastructure"],
    administrativeArea: "All Areas",
    slaHours: 72,
  },
  {
    name: "Water Supply Department",
    code: "WSD",
    description: "Manages municipal drinking water pipelines, supply schedules, and leaks.",
    responsibilities: ["Pipeline leak repairs", "Water supply restoration", "Valve and pressure management"],
    mappedCategories: ["Water Supply"],
    administrativeArea: "All Areas",
    slaHours: 48,
  },
  {
    name: "Electricity Department",
    code: "ELC",
    description: "Handles civic power distribution, transformers, and electrical hazards.",
    responsibilities: ["Power outage resolution", "Transformer and pole safety", "Electrical line maintenance"],
    mappedCategories: ["Electricity"],
    administrativeArea: "All Areas",
    slaHours: 24,
  },
  {
    name: "Municipal Electrical Department",
    code: "MED",
    description: "Maintains street lighting networks and public illumination.",
    responsibilities: ["Streetlight bulb and fixture replacement", "Timer and feeder faults", "Dark-zone lighting upgrades"],
    mappedCategories: ["Streetlights"],
    administrativeArea: "All Areas",
    slaHours: 48,
  },
  {
    name: "Sanitation Department",
    code: "SAN",
    description: "Oversees waste collection, street sweeping, and public hygiene.",
    responsibilities: ["Door-to-door garbage collection", "Public bin clearance", "Sanitation drives"],
    mappedCategories: ["Sanitation and Waste"],
    administrativeArea: "All Areas",
    slaHours: 24,
  },
  {
    name: "Drainage Department",
    code: "DRN",
    description: "Manages storm-water drains, sewage lines, and desilting.",
    responsibilities: ["Blocked drain clearance", "Sewage overflow resolution", "Storm-water channel maintenance"],
    mappedCategories: ["Drainage"],
    administrativeArea: "All Areas",
    slaHours: 48,
  },
  {
    name: "Public Safety Department",
    code: "PSF",
    description: "Coordinates civic safety hazards, open manholes, and public infrastructure safety.",
    responsibilities: ["Open hazard barricading", "Public space safety inspections", "Emergency civic coordination"],
    mappedCategories: ["Public Safety"],
    administrativeArea: "All Areas",
    slaHours: 24,
  },
  {
    name: "Municipal Administration",
    code: "ADM",
    description: "Handles general municipal grievances and cross-departmental civic matters.",
    responsibilities: ["General civic grievance triage", "Inter-departmental coordination", "Citizen service support"],
    mappedCategories: ["Other"],
    administrativeArea: "All Areas",
    slaHours: 72,
  },
];

let seededCheckDone = false;

const ensureDefaultDepartments = async () => {
  if (seededCheckDone) return;
  const count = await Department.countDocuments();
  if (count === 0) {
    await Department.insertMany(DEFAULT_DEPARTMENTS, { ordered: false }).catch(
      () => {}
    );
  }
  seededCheckDone = true;
};

module.exports = {
  DEFAULT_DEPARTMENTS,
  ensureDefaultDepartments,
};
