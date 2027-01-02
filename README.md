# APISentinel

**Project title:** Intelligent API Testing and Quality Management Platform

APISentinel is a full-stack web application designed to test REST APIs, validate responses, analyze API performance, identify failures, and manage API quality.

**Technology stack:** React, Vite, Node.js, Express, MongoDB, and Mongoose.

## Install

Requirements: Node.js and npm.

From the project root:

```bash
npm install
npm install --prefix server
npm install --prefix client
```

## MongoDB setup

Run a local MongoDB Community Server, or create an Atlas database and allow your development machine to connect. The local example URI is:

```text
mongodb://127.0.0.1:27017/apisentinel
```

Copy `server/.env.example` to `server/.env`, then set `MONGODB_URI` to your local or Atlas connection string. Keep credentials private; `.env` files are ignored by Git. APISentinel does not create a real `.env` automatically.

The API starts even when MongoDB is unavailable, but database health reports `503` until Mongoose is connected. The schemas are in `server/models/`. User passwords are hashed by the User model when saved.

## Start the backend

From the project root:

```bash
npm run dev:server
```

The server listens on port `5000` by default. Set `PORT` in `server/.env` to change it.

Verify general service health at `http://localhost:5000/api/health` and database connectivity at `http://localhost:5000/api/health/database`. A connected database returns `200` with `"database":"connected"`; a disconnected database returns `503` with `"database":"disconnected"`.

## Authentication API

Set `JWT_SECRET` in `server/.env` to a private random value of at least 32 bytes. The example placeholder is intentionally rejected. Registration and login return a seven-day HS256 bearer token; the frontend stores the current token in `sessionStorage`.

Register with `POST /api/auth/register`:

```json
{
  "name": "Jordan Davis",
  "email": "jordan@example.test",
  "password": "a-long-password"
}
```

Only `name`, `email`, and `password` are accepted for account creation; the server assigns the default `user` role. Passwords must contain at least 8 characters and no more than 72 UTF-8 bytes.

Log in with `POST /api/auth/login`:

```json
{
  "email": "jordan@example.test",
  "password": "a-long-password"
}
```

Retrieve the current profile with `GET /api/auth/me`, using the returned token in the request header:

```http
Authorization: Bearer <token>
```

Authentication requests have a stricter per-IP rate limit than other API routes. Password hashes are omitted from all authentication responses.

## API request execution

Authenticated users can execute one external REST request at a time using `POST /api/requests/execute`. Supported methods are `GET`, `POST`, `PUT`, `PATCH`, and `DELETE`. Executions are also written to the authenticated user's history when MongoDB is connected; a history write failure does not replace the execution response.

Include the access token as `Authorization: Bearer <token>`. For example:

```http
POST http://localhost:5000/api/requests/execute
Authorization: Bearer <token>
Content-Type: application/json
```

```json
{
  "method": "GET",
  "url": "https://jsonplaceholder.typicode.com/todos/1",
  "headers": { "Accept": "application/json" },
  "queryParams": {},
  "timeout": 10000
}
```

For POST, PUT, or PATCH, an optional JSON `body` can be included. Timeout defaults to 10 seconds and may be set from 1 to 30 seconds. Request bodies are limited to 1 MB; responses are limited to 5 MB. Execution returns the external status, status text, response headers, body, response time, and response size. Cookie, authorization, and credential-like response header values are removed before the response is sent to the client. An external 4xx or 5xx response is returned as a completed execution with its original status.

The execution service blocks non-HTTP protocols, credentials in URLs, local and reserved IP ranges, internal hostnames, and DNS results containing private addresses. DNS results are pinned to the validated address for the request, redirects are not followed, and proxy environment settings are ignored to prevent bypassing these checks. Execution errors use stable categories such as `INVALID_URL`, `REQUEST_TIMEOUT`, `DNS_ERROR`, `CONNECTION_ERROR`, `RESPONSE_TOO_LARGE`, and `NETWORK_ERROR`; low-level network details are not returned.

The API Tester page calls this backend endpoint rather than the external host directly. Its authenticated session token is used only for the APISentinel request; optional destination authorization (Bearer, Basic, or API key header) is added separately. These destination credentials stay in page memory and are not saved by this request workflow. Sensitive-looking response body fields are masked in the page, and sensitive response header values are omitted by the backend.

Test the endpoint with a valid bearer token from the authentication API. Automated execution tests use an injected Axios client and DNS resolver, so they do not rely on outbound internet access or private infrastructure:

```bash
npm test --prefix server
```

The API Tester uses the same request endpoint with the current authenticated session. Run its pure request-configuration checks with `npm test --prefix client`; these cover supported methods, JSON validation, query/header construction, and destination authorization modes.

## Automated API assertions

`POST /api/tests/execute` runs a validated request through the request execution service, evaluates the assertions, and stores a user-owned result in MongoDB. Test-run execution errors are saved with `status: "error"`; assertion mismatches use `status: "failed"`. Invalid request or assertion definitions return HTTP 400 before a run is stored. The authenticated Automated Tests page selects an owned saved request and sends its `savedRequestId`; the backend loads its encrypted configuration and executes it without returning saved credentials to the browser. A custom `request` configuration can be submitted instead, but it cannot be combined with `savedRequestId`.

The assertion allowlist is `STATUS_CODE`, `RESPONSE_TIME`, `RESPONSE_BODY_EQUALS`, `RESPONSE_BODY_CONTAINS`, `RESPONSE_BODY_EXISTS`, `RESPONSE_HEADER_EXISTS`, `RESPONSE_HEADER_EQUALS`, and `RESPONSE_SIZE`. Numeric time and size expectations are maximum thresholds. Body paths support dot properties and numeric array indexes, for example `user.profile.name` and `items[0].id`. No user-supplied code is evaluated.

Example:

```http
POST http://localhost:5000/api/tests/execute
Authorization: Bearer <token>
Content-Type: application/json
```

```json
{
  "request": {
    "method": "GET",
    "url": "https://jsonplaceholder.typicode.com/todos/1",
    "timeout": 10000
  },
  "assertions": [
    { "type": "STATUS_CODE", "expected": 200 },
    { "type": "RESPONSE_BODY_EXISTS", "path": "title" },
    { "type": "RESPONSE_TIME", "expected": 3000 }
  ]
}
```

A successful test-run API call returns a stored result in this form. Retrieve the user's recent results with `GET /api/tests/results?page=1&limit=20` and one owned result with `GET /api/tests/results/:id`; both endpoints require authentication and enforce ownership. The current UI keeps assertion definitions as a run draft; it persists each executed result but does not create reusable `TestSuite` records because there is no TestSuite management API yet.

```json
{
  "success": true,
  "data": {
    "id": "<result-id>",
    "status": "passed",
    "summary": { "total": 3, "passed": 3, "failed": 0 },
    "assertions": [
      { "type": "STATUS_CODE", "expected": 200, "actual": 200, "passed": true, "message": "Expected status code matched." }
    ],
    "executionError": null
  }
}
```

Use `GET /api/tests/results?page=1&limit=20` for the authenticated user's newest results, and `GET /api/tests/results/:id` for one owned result. Pagination limits are 1 to 100. Results store summary/assertion data and execution metrics, not request headers or request bodies. Sensitive values in assertion data are redacted before storage and when returned. The execution endpoint is limited to 10 runs per minute by default; set `TEST_EXECUTION_RATE_LIMIT_MAX` to override it.

The client request-configuration and assertion-form tests run with `npm test --prefix client`. Backend assertion, status summary, execution failure, auth, and route behavior tests run with `npm test --prefix server`. MongoDB persistence, saved-request ownership, and result retrieval integration tests run with `RUN_DB_TESTS=1`, `MONGODB_URI=<local-uri>`, then `npm run test:db --prefix server`. These tests use mocked responses for assertion outcomes and a blocked loopback URL for route persistence; they do not depend on outbound public network access.

## Collections and saved requests

Collections group a user's saved request configurations. All collection and saved-request endpoints require authentication and scope lookups to the current account. Collection lists include request counts and support `page`/`limit` pagination. Saved-request lists support pagination plus `collection=<id>` and `method=GET` filters; use `collection=none` for ungrouped requests.

Create a collection with `POST /api/collections`:

```json
{ "name": "Public API", "description": "Smoke test requests" }
```

Create a saved request with `POST /api/requests`:

```json
{
  "name": "Get todo",
  "method": "GET",
  "url": "https://jsonplaceholder.typicode.com/todos/1",
  "headers": { "Accept": "application/json", "Authorization": "Bearer <token>" },
  "queryParams": {},
  "collection": "<collection-id>",
  "timeout": 10000
}
```

The saved request is validated against the same method, URL, header, query, body, and timeout rules as direct API execution. Sensitive headers, query values, and request bodies are encrypted at rest using AES-256-GCM. Set `SAVED_REQUEST_ENCRYPTION_KEY` to a distinct random value of at least 32 bytes; if it is unset or left at the sample placeholder, the server derives the encryption key from `JWT_SECRET`. Keep the encryption key stable: changing it makes previously encrypted request values unreadable. API responses mask sensitive values, while authorized execution decrypts them in memory. Duplicating a saved request omits sensitive headers, query parameters, and body fields.

Manage collections with `GET /api/collections`, `GET /api/collections/:id`, `PUT /api/collections/:id`, and `DELETE /api/collections/:id`. Manage saved requests with `GET /api/requests`, `GET /api/requests/:id`, `PUT /api/requests/:id`, `DELETE /api/requests/:id`, and `POST /api/requests/:id/duplicate`. Run a saved request through `POST /api/requests/:id/execute`; it keeps the same SSRF checks and response structure as `POST /api/requests/execute`.

Deleting a collection keeps its saved requests and sets their collection to `null`. The collection and request reference list are removed; those requests can then be found with `GET /api/requests?collection=none`. Collection detail returns its owned saved requests with credentials masked. No collection or saved request can be read or modified by a different user.

Run all API and model tests with `npm test --prefix server`. Run database-backed collection and saved-request integration tests with `RUN_DB_TESTS=1`, `MONGODB_URI=<local-uri>`, then `npm run test:db --prefix server`.

## Execution history

Each direct or saved-request execution and each automated test run creates an `ExecutionHistory` record. It stores the owner, execution type, method, URL, external response status and metrics, outcome, optional saved request/test suite/TestResult references, safe error category/message, and execution time. It does not store request headers, bodies, response bodies, or credentials. Sensitive URL query parameters are removed. History references are not populated, so records remain readable after a saved request is deleted.

History outcome mapping is consistent: an HTTP response below 400 is `success`, an HTTP response of 400 or greater is `failed`, and a request or test execution error without a usable HTTP response is `error`. Thus an external 404 is retained with `responseStatus: 404` and status `failed`; a timeout has status `error` and an error code.

`GET /api/history?page=1&limit=20` returns the current user's newest records (maximum page size 100). Filter with `executionType=request|test`, `method=GET`, `status=success|failed|error`, `startDate=<ISO date>`, `endDate=<ISO date>`, `savedRequest=<id>`, and `search=<url or method text>`. For example:

```text
GET /api/history?method=GET&status=success&startDate=2025-01-01T00:00:00Z&endDate=2025-01-31T23:59:59Z&page=1&limit=25
```

Use `GET /api/history/:id` to inspect one owned record, `GET /api/history/stats` for the current user's total/success/failed/error counts, average response time and success rate, `DELETE /api/history/:id` to remove one record, or `DELETE /api/history` to clear only the current user's history. History is retained until a user deletes it; clearing history does not delete saved requests, collections, test suites, or TestResults. If MongoDB is disconnected or a history write fails, the execution/test result is still returned and the history row may be absent.

## Frontend authentication

The client provides login and registration pages connected to `POST /api/auth/register`, `POST /api/auth/login`, and `GET /api/auth/me`. Set `VITE_API_URL` in `client/.env` to the backend API base URL (the local default is `http://localhost:5000/api`). The pages use the backend's `{ name, email, password }` and `{ email, password }` inputs and consume its `{ user, token }` responses. Registration enforces the backend's 8-character minimum and 72 UTF-8 byte maximum.

The API issues stateless seven-day bearer JWTs and does not provide an HttpOnly cookie or logout endpoint. The frontend keeps the token in `sessionStorage` for the current tab, attaches it to authenticated requests, and clears it on logout or a 401 response. `sessionStorage` is accessible to JavaScript in the page and is not secure against cross-site scripting; logout removes the browser token but cannot revoke an already-issued JWT before its expiry. Use `client/.env.example` as the local configuration template; do not put backend secrets in Vite environment variables.

## Analytics and reports

The authenticated Home and Analytics pages load dashboard metrics from execution-history, test-result, and quality-analysis statistics endpoints. Analytics and Reports use the same backend aggregates for the selected last 7, 30, or 90 days. The backend filters records to the logged-in user and calculates totals, daily trends, response status counts, and quality averages across all matching records; results are not limited to one history page. Quality score summaries count analyzed runs only, since unanalyzed executions have no score.

Reports exports the selected period's aggregate metrics and daily trends as CSV or PDF. Exports omit request URLs, tokens, headers, request and response bodies, and query values. CSV cells are escaped against spreadsheet formula injection. The CSV contains aggregate rows for the selected period and has no per-record row limit.

## Settings

The authenticated Settings page loads the current user's name, email, theme, and default request timeout from `GET /api/auth/me`. Save changes with `PUT /api/auth/me`, sending only the allowed `name`, `email`, `theme`, and `defaultTimeout` fields. Names and emails are validated, email addresses are normalized to lowercase, and an email already used by another account returns HTTP 409. Attempts to update `role`, `password`, or other fields are rejected. Theme must be `Light`, `Dark`, or `System`; `defaultTimeout` is an integer in milliseconds from 1000 through 30000. New API Tester requests use the saved default timeout. Saved requests retain their own configured timeout.

Start the frontend with `npm run dev --prefix client` and the backend with `npm run dev --prefix server`.

## API quality analysis

The authenticated quality analyzer is rule-based: it applies fixed deterministic checks and does not use AI or machine learning. The Quality Analysis page lets a signed-in user analyze an owned execution history record or automated test result. `POST /api/quality/analyze` accepts `{ "historyId": "<owned-history-id>" }` or `{ "testResultId": "<owned-result-id>" }`; exactly one is required. Results are persisted per owner and can be listed with `GET /api/quality?page=1&limit=20` or loaded with `GET /api/quality/:id`. All three routes require a bearer token and enforce ownership.

The score uses configurable weighted means with defaults: HTTP status reliability 25, performance 20, response size 10, response headers 15, automated assertions 20, and security indicators 10. For available dimensions, score = round(sum(dimension score × configured weight) / sum(available dimension weights)); unavailable dimensions are omitted from both sums. Status scores are 2xx 100, 3xx 80, 4xx 50, 5xx 20, or execution error 0. Performance scores are 100 up to the time target, 75 up to 2×, 50 up to 5×, then 25. Size scores are 100 up to the size target, 70 up to 2.5×, 40 up to 5×, then 0. Assertion score is the passed percentage. Header and security scores use allowlisted header names recorded with execution; optional transient response body analysis checks field names only and never stores values. Ratings are Excellent (90–100), Good (75–89), Moderate (60–74), Needs Improvement (40–59), and Poor (0–39).

Configure weights with `QUALITY_SCORE_WEIGHTS` as a JSON object keyed by dimension, `QUALITY_RESPONSE_TIME_THRESHOLD_MS` (default 1000), `QUALITY_RESPONSE_SIZE_THRESHOLD_BYTES` (default 1048576), and optionally `QUALITY_SENSITIVE_FIELD_NAMES` as comma-separated field names. Each dimension weight is capped at 100. Security indicators are rule-based signals, not a complete security audit. Older history rows may not have response header names and those dimensions remain unavailable when evidence is missing. The authenticated quality page displays stored analysis results and explicitly shows unavailable dimensions when evidence is missing.

Run analyzer unit tests with `npm test --prefix server`. Run route persistence, authentication, and ownership integration coverage using `RUN_DB_TESTS=1`, `MONGODB_URI=<local-uri>`, then `npm run test:db --prefix server`.

## Tests

Run syntax checks, frontend tests, backend tests, and create a production frontend build:

```bash
npm run check --prefix server
npm test --prefix client
npm test --prefix server
npm run build --prefix client
```

To run all MongoDB integration tests, set `RUN_DB_TESTS=1` and `MONGODB_URI`, then run `npm run test:db --prefix server`. Each integration suite uses an isolated database name with a test-suite suffix and process ID, and drops only its own database afterward. Authentication and saved-request integration tests create temporary random signing/encryption secrets when needed.

PowerShell:

```powershell
$env:RUN_DB_TESTS = "1"
$env:MONGODB_URI = "mongodb://127.0.0.1:27017/apisentinel"
npm run test:db --prefix server
Remove-Item Env:RUN_DB_TESTS
Remove-Item Env:MONGODB_URI
```

The frontend is available separately from `client/` with `npm run dev --prefix client`.
