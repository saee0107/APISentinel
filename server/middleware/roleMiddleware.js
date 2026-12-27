export function requireRole(...allowedRoles) {
  return function roleAuthorization(request, response, next) {
    if (!request.user) {
      response.set("WWW-Authenticate", "Bearer");
      return response.status(401).json({ success: false, message: "Authentication required" });
    }

    if (!allowedRoles.includes(request.user.role)) {
      return response.status(403).json({ success: false, message: "You do not have permission to access this resource" });
    }

    return next();
  };
}

export const adminOnly = requireRole("admin");
