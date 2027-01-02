import { asyncHandler } from "../utils/asyncHandler.js";
import { generateToken } from "../utils/generateToken.js";
import User from "../models/User.js";

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const INVALID_CREDENTIALS = "Invalid email or password";

function safeUser(user) {
  return {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    theme: user.theme || "Dark",
    defaultTimeout: user.defaultTimeout ?? 30000,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

function isPasswordValid(password) {
  return Array.from(password).length >= 8 && Buffer.byteLength(password, "utf8") <= 72;
}

export const registerUser = asyncHandler(async (request, response) => {
  const { name: rawName, email: rawEmail, password } = request.body || {};
  const name = typeof rawName === "string" ? rawName.trim() : "";
  const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";

  if (!name || !email || typeof password !== "string" || !password) {
    return response.status(400).json({ success: false, message: "Name, email, and password are required" });
  }
  if (name.length > 100 || email.length > 254) {
    return response.status(400).json({ success: false, message: "Name or email is too long" });
  }
  if (!EMAIL_PATTERN.test(email)) {
    return response.status(400).json({ success: false, message: "Enter a valid email address" });
  }
  if (Array.from(password).length < 8) {
    return response.status(400).json({ success: false, message: "Password must be at least 8 characters long" });
  }
  if (Buffer.byteLength(password, "utf8") > 72) {
    return response.status(400).json({ success: false, message: "Password must not exceed 72 UTF-8 bytes" });
  }

  // Whitelist writable registration fields: client supplied role or other fields are ignored.
  const user = new User({ name, email, password });
  const token = generateToken(user._id);

  try {
    await user.save();
  } catch (error) {
    if (error.code === 11000) {
      return response.status(409).json({ success: false, message: "An account with this email already exists" });
    }
    throw error;
  }

  return response.status(201).json({
    success: true,
    message: "Registration successful",
    user: safeUser(user),
    token,
  });
});

export const loginUser = asyncHandler(async (request, response) => {
  const { email: rawEmail, password } = request.body || {};
  if (typeof rawEmail !== "string" || !rawEmail.trim() || typeof password !== "string" || !password) {
    return response.status(400).json({ success: false, message: "Email and password are required" });
  }

  if (Buffer.byteLength(password, "utf8") > 72) {
    return response.status(401).json({ success: false, message: INVALID_CREDENTIALS });
  }

  const email = rawEmail.trim().toLowerCase();
  const user = await User.findOne({ email }).select("+password");
  if (!user || !(await user.comparePassword(password))) {
    return response.status(401).json({ success: false, message: INVALID_CREDENTIALS });
  }

  const token = generateToken(user._id);
  return response.status(200).json({ success: true, message: "Login successful", user: safeUser(user), token });
});

export function getCurrentUser(request, response) {
  response.status(200).json({ success: true, user: request.user });
}

export const updateCurrentUser = asyncHandler(async (request, response) => {
  const fields = ["name", "email", "theme", "defaultTimeout"];
  const input = request.body;
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return response.status(400).json({ success: false, message: "Profile details must be an object" });
  }
  if (Object.keys(input).some((key) => !fields.includes(key))) {
    return response.status(400).json({ success: false, message: "Only name, email, theme, and defaultTimeout can be updated" });
  }
  if (!Object.keys(input).length) {
    return response.status(400).json({ success: false, message: "Provide at least one profile or preference field" });
  }

  const updates = {};
  if (Object.hasOwn(input, "name")) {
    const name = typeof input.name === "string" ? input.name.trim() : "";
    if (!name || name.length > 100) return response.status(400).json({ success: false, message: "Name must be between 1 and 100 characters" });
    updates.name = name;
  }
  if (Object.hasOwn(input, "email")) {
    const email = typeof input.email === "string" ? input.email.trim().toLowerCase() : "";
    if (email.length > 254 || !EMAIL_PATTERN.test(email)) return response.status(400).json({ success: false, message: "Enter a valid email address" });
    updates.email = email;
  }
  if (Object.hasOwn(input, "theme")) {
    if (!["Light", "Dark", "System"].includes(input.theme)) return response.status(400).json({ success: false, message: "Theme must be Light, Dark, or System" });
    updates.theme = input.theme;
  }
  if (Object.hasOwn(input, "defaultTimeout")) {
    if (!Number.isInteger(input.defaultTimeout) || input.defaultTimeout < 1000 || input.defaultTimeout > 30000) {
      return response.status(400).json({ success: false, message: "Default timeout must be an integer between 1000 and 30000 milliseconds" });
    }
    updates.defaultTimeout = input.defaultTimeout;
  }

  if (updates.email) {
    const duplicate = await User.findOne({ email: updates.email, _id: { $ne: request.user.id } }).select("_id").lean();
    if (duplicate) return response.status(409).json({ success: false, message: "An account with this email already exists" });
  }

  const user = await User.findById(request.user.id);
  if (!user) return response.status(404).json({ success: false, message: "User account not found" });
  Object.assign(user, updates);
  try {
    await user.save();
  } catch (error) {
    if (error.code === 11000) return response.status(409).json({ success: false, message: "An account with this email already exists" });
    throw error;
  }
  return response.json({ success: true, message: "Profile and preferences updated", user: safeUser(user) });
});
