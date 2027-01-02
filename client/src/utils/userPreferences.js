export function defaultRequestTimeout(user) {
  const timeout = Number(user?.defaultTimeout);
  return Number.isInteger(timeout) && timeout >= 1000 && timeout <= 30000 ? timeout : 30000;
}
