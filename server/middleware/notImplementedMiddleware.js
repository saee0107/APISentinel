export function notImplementedMiddleware(_request, response) {
  response.status(501).json({
    success: false,
    message: "This API route is planned but not implemented yet",
  });
}
