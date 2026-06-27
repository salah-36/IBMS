const target = process.env.LOAD_TEST_URL ?? "http://127.0.0.1:4000/api/health";
const requests = Number(process.env.LOAD_TEST_REQUESTS ?? 200);
const concurrency = Number(process.env.LOAD_TEST_CONCURRENCY ?? 20);
const maxErrorRate = Number(process.env.LOAD_TEST_MAX_ERROR_RATE ?? 0.01);
const maxP95Ms = Number(process.env.LOAD_TEST_MAX_P95_MS ?? 1500);

const latencies = [];
let cursor = 0;
let failures = 0;
const startedAt = Date.now();

async function runner() {
  while (cursor < requests) {
    cursor += 1;
    const start = performance.now();
    try {
      const response = await fetch(target, { signal: AbortSignal.timeout(10_000) });
      if (!response.ok) failures += 1;
      await response.arrayBuffer();
    } catch {
      failures += 1;
    } finally {
      latencies.push(performance.now() - start);
    }
  }
}

await Promise.all(Array.from({ length: concurrency }, () => runner()));
latencies.sort((a, b) => a - b);
const durationMs = Date.now() - startedAt;
const percentile = (value) => latencies[Math.min(latencies.length - 1, Math.floor(latencies.length * value))] ?? 0;
const report = {
  target,
  requests,
  concurrency,
  failures,
  errorRate: failures / requests,
  durationMs,
  throughputPerSecond: requests / (durationMs / 1000),
  latencyMs: { p50: percentile(0.5), p95: percentile(0.95), p99: percentile(0.99), max: latencies.at(-1) ?? 0 },
  thresholds: { maxErrorRate, maxP95Ms }
};
console.log(JSON.stringify(report, null, 2));
if (report.errorRate > maxErrorRate || report.latencyMs.p95 > maxP95Ms) process.exitCode = 1;
