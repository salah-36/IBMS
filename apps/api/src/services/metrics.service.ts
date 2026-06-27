type HttpMetricInput = {
  method: string;
  path: string;
  statusCode: number;
  durationMs: number;
};

type RouteStats = {
  count: number;
  errorCount: number;
  totalDurationMs: number;
  maxDurationMs: number;
};

const maxRecentDurations = 500;
const startedAt = new Date();
const byRoute = new Map<string, RouteStats>();
const recentDurationsMs: number[] = [];

let requestCount = 0;
let errorCount = 0;

function percentile(values: number[], target: number) {
  if (!values.length) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(sorted.length - 1, Math.ceil((target / 100) * sorted.length) - 1);
  return sorted[index] ?? 0;
}

function routeKey(input: HttpMetricInput) {
  return `${input.method.toUpperCase()} ${input.path.split("?")[0]}`;
}

export function recordHttpMetric(input: HttpMetricInput) {
  requestCount += 1;
  if (input.statusCode >= 500) errorCount += 1;

  recentDurationsMs.push(input.durationMs);
  if (recentDurationsMs.length > maxRecentDurations) recentDurationsMs.shift();

  const key = routeKey(input);
  const current = byRoute.get(key) ?? { count: 0, errorCount: 0, totalDurationMs: 0, maxDurationMs: 0 };
  current.count += 1;
  current.errorCount += input.statusCode >= 500 ? 1 : 0;
  current.totalDurationMs += input.durationMs;
  current.maxDurationMs = Math.max(current.maxDurationMs, input.durationMs);
  byRoute.set(key, current);
}

export function getMetricsSnapshot() {
  const routes = [...byRoute.entries()]
    .map(([route, stats]) => ({
      route,
      count: stats.count,
      errorCount: stats.errorCount,
      averageDurationMs: Math.round(stats.totalDurationMs / Math.max(1, stats.count)),
      maxDurationMs: stats.maxDurationMs
    }))
    .sort((left, right) => right.count - left.count)
    .slice(0, 25);

  return {
    service: "ibms-api",
    startedAt: startedAt.toISOString(),
    uptimeSeconds: Math.round((Date.now() - startedAt.getTime()) / 1000),
    requests: {
      total: requestCount,
      errors: errorCount,
      errorRate: requestCount ? Number((errorCount / requestCount).toFixed(4)) : 0,
      averageDurationMs: recentDurationsMs.length
        ? Math.round(recentDurationsMs.reduce((sum, item) => sum + item, 0) / recentDurationsMs.length)
        : 0,
      p95DurationMs: percentile(recentDurationsMs, 95),
      p99DurationMs: percentile(recentDurationsMs, 99)
    },
    memory: process.memoryUsage(),
    routes
  };
}
