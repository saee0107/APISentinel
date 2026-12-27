import { executeApiRequest } from "./requestExecutionService.js";
import { runAssertions, validateAssertionDefinitions } from "./assertionEngine.js";
import { RequestInputError, validateApiRequest } from "../utils/validateApiRequest.js";

export async function executeTest(requestConfiguration, assertions, dependencies = {}) {
  const request = validateApiRequest(requestConfiguration);
  const definitions = validateAssertionDefinitions(assertions);
  const executeRequest = dependencies.executeRequest || executeApiRequest;

  let apiResponse;
  try {
    apiResponse = await executeRequest({ ...request, url: request.url.toString() }, dependencies.requestDependencies);
  } catch (error) {
    if (error instanceof RequestInputError) throw error;
    const code = typeof error?.code === "string" ? error.code : "NETWORK_ERROR";
    const knownMessages = new Set([
      "The external request timed out",
      "The destination hostname could not be resolved",
      "Requests to private or reserved network addresses are not allowed",
      "The destination resolves to a private or reserved network address",
      "Could not connect to the external API",
      "The external response exceeded the 5 MB limit",
      "The external API request could not be completed",
      "A valid HTTP or HTTPS URL is required",
      "Internal or non-public hostnames are not allowed",
    ]);
    const message = knownMessages.has(error?.message) ? error.message : "The API request could not be executed.";
    const result = {
      status: "error",
      summary: { total: 0, passed: 0, failed: 0 },
      assertions: [],
      responseStatus: null,
      responseTime: null,
      responseSize: null,
      executionError: { code, message },
    };
    return result;
  }

  const assertionResults = runAssertions(definitions, apiResponse);
  const passed = assertionResults.filter(({ passed: didPass }) => didPass).length;
  const failed = assertionResults.length - passed;
  return {
    status: failed === 0 ? "passed" : "failed",
    summary: { total: assertionResults.length, passed, failed },
    assertions: assertionResults,
    responseStatus: apiResponse.status,
    responseTime: apiResponse.responseTime,
    responseSize: apiResponse.responseSize,
    responseHeaderNames: Object.keys(apiResponse.headers || {}).map((name) => name.toLowerCase()).filter((name) => ["content-type", "content-encoding", "cache-control", "vary", "content-security-policy", "strict-transport-security", "x-content-type-options", "x-frame-options", "referrer-policy", "permissions-policy"].includes(name)),
    executionError: null,
  };
}
