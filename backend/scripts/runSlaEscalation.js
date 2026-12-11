require("dotenv").config();

const mongoose = require("mongoose");
const { runLockedSlaSweep } = require("../utils/slaEscalationService");

async function main() {
  if (!process.env.MONGO_URI) {
    throw new Error("MONGO_URI is missing.");
  }

  await mongoose.connect(process.env.MONGO_URI);
  try {
    const result = await runLockedSlaSweep();
    console.log("NagrikX SLA Escalation Sweep:", JSON.stringify(result));
  } finally {
    await mongoose.disconnect().catch(() => {});
  }
}

main().catch((err) => {
  console.error("SLA escalation job failed:", err.message);
  process.exit(1);
});
