const Department = require("../models/Department");

const PRIMARY_CITIZEN_DEPARTMENTS = [
  "Electricity Department",
  "Roadways Department",
  "Water Supply Department",
];

const PRIMARY_CATEGORY_TO_DEPARTMENT = {
  Electricity: "Electricity Department",
  Streetlights: "Electricity Department",
  "Roads and Infrastructure": "Roadways Department",
  Drainage: "Roadways Department",
  "Public Safety": "Roadways Department",
  Other: "Roadways Department",
  "Water Supply": "Water Supply Department",
  "Sanitation and Waste": "Water Supply Department",
};

const DEFAULT_DEPARTMENTS = [
  {
    name: "Electricity Department",
    code: "ELC",
    description: "Handles civic power distribution, transformers, streetlights, and electrical hazards.",
    responsibilities: ["Power outage resolution", "Transformer and pole safety", "Streetlight maintenance"],
    mappedCategories: ["Electricity", "Streetlights"],
    administrativeArea: "All Areas",
    slaHours: 504,
  },
  {
    name: "Roadways Department",
    code: "RDW",
    description: "Maintains civic roads, potholes, storm drainage footpaths, and roadway safety.",
    responsibilities: ["Road repairs and pothole filling", "Footpath and drain slabs", "Roadway public safety"],
    mappedCategories: ["Roads and Infrastructure", "Public Safety", "Drainage", "Other"],
    administrativeArea: "All Areas",
    slaHours: 504,
  },
  {
    name: "Water Supply Department",
    code: "WSD",
    description: "Manages municipal drinking water pipelines, supply schedules, and sanitation water lines.",
    responsibilities: ["Pipeline leak repairs", "Water supply restoration", "Valve and sanitation upkeep"],
    mappedCategories: ["Water Supply", "Sanitation and Waste"],
    administrativeArea: "All Areas",
    slaHours: 504,
  },
  {
    name: "Public Works Department",
    code: "PWD",
    description: "Maintains public roads, potholes, bridges, and civic roadworks.",
    responsibilities: ["Road repairs and pothole filling", "Footpaths and civic pavements", "Public works maintenance"],
    mappedCategories: ["Roads and Infrastructure"],
    administrativeArea: "All Areas",
    slaHours: 504,
  },
  {
    name: "Municipal Electrical Department",
    code: "MED",
    description: "Maintains street lighting networks and public illumination.",
    responsibilities: ["Streetlight bulb and fixture replacement", "Timer and feeder faults", "Dark-zone lighting upgrades"],
    mappedCategories: ["Streetlights"],
    administrativeArea: "All Areas",
    slaHours: 504,
  },
  {
    name: "Sanitation Department",
    code: "SAN",
    description: "Oversees waste collection, street sweeping, and public hygiene.",
    responsibilities: ["Door-to-door garbage collection", "Public bin clearance", "Sanitation drives"],
    mappedCategories: ["Sanitation and Waste"],
    administrativeArea: "All Areas",
    slaHours: 504,
  },
  {
    name: "Drainage Department",
    code: "DRN",
    description: "Manages storm-water drains, sewage lines, and desilting.",
    responsibilities: ["Blocked drain clearance", "Sewage overflow resolution", "Storm-water channel maintenance"],
    mappedCategories: ["Drainage"],
    administrativeArea: "All Areas",
    slaHours: 504,
  },
  {
    name: "Public Safety Department",
    code: "PSF",
    description: "Coordinates civic safety hazards, open manholes, and public infrastructure safety.",
    responsibilities: ["Open hazard barricading", "Public space safety inspections", "Emergency civic coordination"],
    mappedCategories: ["Public Safety"],
    administrativeArea: "All Areas",
    slaHours: 504,
  },
  {
    name: "Municipal Administration",
    code: "ADM",
    description: "Handles general municipal grievances and cross-departmental civic matters.",
    responsibilities: ["General civic grievance triage", "Inter-departmental coordination", "Citizen service support"],
    mappedCategories: ["Other"],
    administrativeArea: "All Areas",
    slaHours: 504,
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
  } else {
    // Idempotently ensure the three primary citizen departments exist without altering historical records
    const primaryDefs = DEFAULT_DEPARTMENTS.filter((d) =>
      PRIMARY_CITIZEN_DEPARTMENTS.includes(d.name)
    );
    for (const def of primaryDefs) {
      await Department.updateOne(
        { name: def.name },
        { $setOnInsert: def },
        { upsert: true }
      ).catch(() => {});
    }
  }
  seededCheckDone = true;
};

module.exports = {
  PRIMARY_CITIZEN_DEPARTMENTS,
  PRIMARY_CATEGORY_TO_DEPARTMENT,
  DEFAULT_DEPARTMENTS,
  ensureDefaultDepartments,
};
