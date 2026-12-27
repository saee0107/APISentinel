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
