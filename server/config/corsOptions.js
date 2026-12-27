const developmentOrigins = ["http://localhost:5173", "http://127.0.0.1:5173"];

export function getAllowedOrigins() {
  const configuredOrigins = (process.env.CLIENT_URL || "")
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean);

  if (configuredOrigins.length) return configuredOrigins;
  return process.env.NODE_ENV === "production" ? [] : developmentOrigins;
}

export const corsOptions = {
  credentials: true,
  methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
  allowedHeaders: ["Content-Type", "Authorization"],
  origin(origin, callback) {
    // Requests without an Origin header (such as health probes and CLI clients)
    // are not browser CORS requests, so allow them through.
    if (!origin) return callback(null, true);

    if (getAllowedOrigins().includes(origin)) return callback(null, true);

    const error = new Error("Origin not allowed by CORS");
    error.status = 403;
    return callback(error);
  },
};
