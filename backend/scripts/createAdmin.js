require("dotenv").config();

const mongoose = require("mongoose");
const bcrypt = require("bcryptjs");
const readline = require("readline");
const User = require("../models/User");

const rl = readline.createInterface({
  input: process.stdin,
  output: process.stdout
});

const ask = (question) =>
  new Promise((resolve) => rl.question(question, resolve));

const askPassword = (question) =>
  new Promise((resolve) => {
    process.stdout.write(question);

    let password = "";
    const stdin = process.stdin;

    stdin.setRawMode(true);
    stdin.resume();
    stdin.setEncoding("utf8");

    const cleanup = () => {
      stdin.setRawMode(false);
      stdin.pause();
      stdin.removeListener("data", onData);
    };

    const onData = (key) => {
      if (key === "\u0003") {
        cleanup();
        process.stdout.write("\n");
        process.exit(1);
      }

      if (key === "\r" || key === "\n") {
        cleanup();
        process.stdout.write("\n");
        resolve(password);
        return;
      }

      if (key === "\u007f" || key === "\b") {
        password = password.slice(0, -1);
        return;
      }

      if (key >= " ") {
        password += key;
      }
    };

    stdin.on("data", onData);
  });

async function createAdmin() {
  try {
    if (!process.env.MONGO_URI) {
      throw new Error("MONGO_URI is missing from .env");
    }

    await mongoose.connect(process.env.MONGO_URI);
    console.log("\nMongoDB connected.");

    const existingAdmin = await User.exists({ role: "admin" });

    if (existingAdmin) {
      console.log("An admin account already exists. Setup stopped.");
      return;
    }

    const email = (await ask("Enter your existing account email: "))
      .trim()
      .toLowerCase();

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new Error("Enter a valid email address.");
    }

    const user = await User.findOne({ email });

    if (!user) {
      throw new Error("No account found with this email.");
    }

    if (user.role !== "citizen") {
      throw new Error(
        "Only an existing citizen account can be promoted."
      );
    }

    if (user.accountStatus !== "active") {
      throw new Error("This account is not active.");
    }

    const password = await askPassword(
      "Enter your existing account password: "
    );

    const isMatch = await bcrypt.compare(password, user.password);

    if (!isMatch) {
      throw new Error("Incorrect account password. Promotion stopped.");
    }

    user.role = "admin";
    await user.save();

    console.log("\nAdmin promotion successful!");
    console.log("Name:", user.name);
    console.log("Email:", user.email);
    console.log("Role:", user.role);

    console.log("\nYou can now log in through NagrikX.");
  } catch (error) {
    console.error("\nAdmin setup failed:", error.message);
  } finally {
    rl.close();
    await mongoose.disconnect().catch(() => {});
  }
}

createAdmin();
