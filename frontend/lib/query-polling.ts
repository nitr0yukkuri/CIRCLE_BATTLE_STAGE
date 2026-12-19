function errorProperty(error: unknown, key: string): unknown {
  return typeof error === "object" && error !== null && key in error
    ? (error as Record<string, unknown>)[key] : undefined;
}

export function isDatabaseQuotaError(error: unknown): boolean {
  return errorProperty(error, "code") === "database_quota_exceeded";
}

export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  const status = errorProperty(error, "status");
  return failureCount < 1 && !isDatabaseQuotaError(error)
    && !(typeof status === "number" && status >= 400 && status < 500);
}

export function pollingDelay(error: unknown, normalMs: number, now = Date.now()): number {
  if (isDatabaseQuotaError(error)) {
    const date = new Date(now);
    const reset = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() + 1);
    return Math.max(normalMs, reset - now + 5_000);
  }
  return error ? Math.max(normalMs, 300_000) : normalMs;
}
