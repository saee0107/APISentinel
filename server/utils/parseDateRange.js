export function parseDateRange(query) {
  const output = {};
  for (const key of ["startDate", "endDate"]) {
    const value = query[key];
    if (value === undefined) continue;
    if (typeof value !== "string") throw new Error(`${key} must be a single date value`);
    const date = new Date(value);
    if (!Number.isFinite(date.getTime())) throw new Error(`${key} must be a valid date`);
    output[key] = date;
  }
  if (output.startDate && output.endDate && output.startDate > output.endDate) throw new Error("startDate must be before or equal to endDate");
  return output;
}

export function dateRangeMatch(range, field) {
  const bounds = {};
  if (range.startDate) bounds.$gte = range.startDate;
  if (range.endDate) bounds.$lte = range.endDate;
  return Object.keys(bounds).length ? { [field]: bounds } : {};
}

export function dateBucket(field, range) {
  return { $dateToString: { format: range.startDate || range.endDate ? "%Y-%m-%d" : "%Y-%m", date: `$${field}`, timezone: "UTC" } };
}
