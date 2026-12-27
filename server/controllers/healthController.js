import { isDatabaseConnected } from "../config/database.js";

export function getHealth(_request, response) {
  response.status(200).json({
    success: true,
    message: "APISentinel backend is running",
    environment: process.env.NODE_ENV || "development",
    timestamp: new Date().toISOString(),
  });
}

export function getDatabaseHealth(_request, response) {
  const connected = isDatabaseConnected();

  if (!connected) {
    return response.status(503).json({
      success: false,
      database: "disconnected",
      message: "MongoDB is not connected",
      status: "disconnected",
    });
  }

  return response.status(200).json({
    success: true,
    database: "connected",
    message: "MongoDB is connected",
    status: "connected",
  });
}
