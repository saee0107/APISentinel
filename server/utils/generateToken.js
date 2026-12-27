import jwt from "jsonwebtoken";

export const JWT_ISSUER = "apisentinel-api";
export const JWT_AUDIENCE = "apisentinel-client";
export const JWT_ALGORITHM = "HS256";

export function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (
    typeof secret !== "string"
    || Buffer.byteLength(secret, "utf8") < 32
    || /^replace_with_/i.test(secret.trim())
  ) {
    const error = new Error("JWT_SECRET must be configured with a random value of at least 32 bytes");
    error.code = "JWT_CONFIGURATION_ERROR";
    throw error;
  }

  return secret;
}

export function generateToken(userId) {
  return jwt.sign(
    { sub: String(userId) },
    getJwtSecret(),
    {
      algorithm: JWT_ALGORITHM,
      expiresIn: "7d",
      issuer: JWT_ISSUER,
      audience: JWT_AUDIENCE,
    },
  );
}
