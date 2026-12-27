import api from "./api";
import { notifyDashboardDataChanged } from "./dashboard";

export async function listTestRequests() {
  const { data } = await api.get("/requests", { params: { page: 1, limit: 100 } });
  return data.data;
}

export async function executeTestRun(configuration) {
  const { data } = await api.post("/tests/execute", configuration, { timeout: 35_000 });
  notifyDashboardDataChanged();
  return data.data;
}

export async function listTestResults() {
  const { data } = await api.get("/tests/results", { params: { page: 1, limit: 100 } });
  return data.data;
}

export async function getTestResult(id) {
  const { data } = await api.get(`/tests/results/${encodeURIComponent(id)}`);
  return data.data;
}
