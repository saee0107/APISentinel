import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User from "../models/User.js";
import { asyncHandler } from "../utils/asyncHandler.js";
import { getJwtSecret, JWT_ALGORITHM, JWT_AUDIENCE, JWT_ISSUER } from "../utils/generateToken.js";

function rejectAuthentication(response, message = "Authentication required") {
  response.set("WWW-Authenticate", "Bearer");
  return response.status(401).json({ success: false, message });
}

export const authMiddleware = asyncHandler(async (request, response, next) => {
  const authorization = request.get("Authorization") || "";
  const match = authorization.match(/^Bearer\s+([^\s]+)$/i);
  if (!match) return rejectAuthentication(response);

  let secret;
  try {
    secret = getJwtSecret();
  } catch (error) {
    return next(error);
  }

  let payload;
  try {
    payload = jwt.verify(match[1], secret, {
      algorithms: [JWT_ALGORITHM],
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    });
  } catch {
    return rejectAuthentication(response, "Invalid or expired token");
  }

  if (typeof payload !== "object" || typeof payload.sub !== "string" || !mongoose.isValidObjectId(payload.sub)) {
    return rejectAuthentication(response, "Invalid or expired token");
  }

  const user = await User.findById(payload.sub)
    .select("name email role theme defaultTimeout createdAt updatedAt")
    .lean();

  if (!user) return rejectAuthentication(response, "Authentication is no longer valid");

  request.user = {
    id: String(user._id),
    name: user.name,
    email: user.email,
    role: user.role,
    theme: user.theme || "Dark",
    defaultTimeout: user.defaultTimeout ?? 30000,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };

  return next();
});

export { rejectAuthentication };
