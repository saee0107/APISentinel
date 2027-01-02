import api from "./api";

export async function getDashboardData(range) {
  const params = {};
  if (range.startDate) params.startDate = range.startDate;
  if (range.endDate) params.endDate = range.endDate;
  const [execution, tests, quality, recent] = await Promise.all([
    api.get("/history/stats", { params: { ...params, executionType: "request", includeCharts: "true" } }),
    api.get("/tests/results/stats", { params }),
    api.get("/quality/stats", { params }),
    api.get("/history", { params: { ...params, executionType: "request", page: 1, limit: 6 } }),
  ]);
  return {
    execution: execution.data.data,
    tests: tests.data.data,
    quality: quality.data.data,
    recent: recent.data.data,
  };
}

export async function getAnalyticsData(range) {
  const params = {};
  if (range.startDate) params.startDate = range.startDate;
  if (range.endDate) params.endDate = range.endDate;
  const [execution, quality] = await Promise.all([
    api.get("/history/stats", { params: { ...params, executionType: "request", includeCharts: "true" } }),
    api.get("/quality/stats", { params }),
  ]);
  return { execution: execution.data.data, quality: quality.data.data };
}

export function notifyDashboardDataChanged() {
  window.dispatchEvent(new CustomEvent("apisentinel:dashboard-data-changed"));
}
