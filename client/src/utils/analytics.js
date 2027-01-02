export const ANALYTICS_RANGES = { "Last 7 days": 7, "Last 30 days": 30, "Last 90 days": 90 };

export function analyticsDateRange(label, now = new Date()) {
  const days = ANALYTICS_RANGES[label];
  if (!days) return {};
  const end = new Date(now);
  const start = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()));
  start.setUTCDate(start.getUTCDate() - (days - 1));
  return { startDate: start.toISOString(), endDate: end.toISOString() };
}

export function buildAnalyticsActivity(records = [], label, range = {}) {
  const days = ANALYTICS_RANGES[label];
  const byDate = new Map(records.map((record) => [record.date, record]));
  const dates = days && range.startDate
    ? Array.from({ length: days }, (_item, index) => {
      const date = new Date(range.startDate);
      date.setUTCDate(date.getUTCDate() + index);
      return date.toISOString().slice(0, 10);
    })
    : records.map((record) => record.date);
  return dates.map((date) => {
    const record = byDate.get(date) || {};
    return {
      ...record,
      date,
      time: date.length === 7 ? date : date.slice(5),
      executions: record.executions ?? 0,
      successful: record.successful ?? 0,
      failed: record.failed ?? 0,
      averageResponseTime: record.averageResponseTime ?? null,
      averageScore: record.averageScore ?? null,
    };
  });
}
