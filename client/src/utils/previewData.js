export const requestTrend = [
  { time: "09:00", requests: 22, success: 19, failed: 3, responseMs: 242 }, { time: "10:00", requests: 34, success: 31, failed: 3, responseMs: 216 },
  { time: "11:00", requests: 28, success: 25, failed: 3, responseMs: 231 }, { time: "12:00", requests: 45, success: 42, failed: 3, responseMs: 193 },
  { time: "13:00", requests: 39, success: 35, failed: 4, responseMs: 207 }, { time: "14:00", requests: 57, success: 53, failed: 4, responseMs: 184 },
  { time: "15:00", requests: 49, success: 45, failed: 4, responseMs: 196 }, { time: "16:00", requests: 68, success: 63, failed: 5, responseMs: 172 },
];

export const statusBreakdown = [{ name: "200 OK", value: 64 }, { name: "2xx other", value: 18 }, { name: "4xx", value: 12 }, { name: "5xx", value: 6 }];

export const sampleRequests = [
  { id: "1", method: "GET", endpoint: "/v1/users/me", status: 200, latency: "124 ms", date: "Today, 4:18 PM", outcome: "success" },
  { id: "2", method: "POST", endpoint: "/v1/orders", status: 201, latency: "286 ms", date: "Today, 4:12 PM", outcome: "success" },
  { id: "3", method: "GET", endpoint: "/v1/inventory", status: 503, latency: "1.2 s", date: "Today, 3:56 PM", outcome: "failed" },
  { id: "4", method: "PATCH", endpoint: "/v1/users/482", status: 200, latency: "198 ms", date: "Today, 3:41 PM", outcome: "success" },
  { id: "5", method: "DELETE", endpoint: "/v1/sessions/old", status: 204, latency: "91 ms", date: "Today, 3:28 PM", outcome: "success" },
];

export const methodColors = { GET: "get", POST: "post", PUT: "put", PATCH: "patch", DELETE: "delete" };
