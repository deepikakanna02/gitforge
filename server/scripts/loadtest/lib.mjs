// Shared helpers for the load-test scripts.
//
// Every script talks to a LOCAL GitForge API (default http://localhost:5055) that runs
// against a throwaway database. They refuse any other host unless LOADTEST_ALLOW_REMOTE=1,
// because a load test on a shared or free-tier host measures the host and its rate limits,
// not the code, and can break fair-use terms.
import autocannon from 'autocannon';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const HERE = path.dirname(fileURLToPath(import.meta.url));
export const RESULTS_DIR = path.join(HERE, 'results');

export function baseUrl(raw = process.env.LOADTEST_URL || 'http://localhost:5055') {
  const url = new URL(raw);
  const local = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (!local && process.env.LOADTEST_ALLOW_REMOTE !== '1') {
    console.error(`Refusing to load-test ${url.origin}: only localhost is allowed. Set LOADTEST_ALLOW_REMOTE=1 to override.`);
    process.exit(1);
  }
  return url.origin;
}

/** Signs in as the seeded demo account and returns an access token. */
export async function demoToken(base) {
  const res = await fetch(`${base}/api/auth/demo`, { method: 'POST' });
  if (!res.ok) throw new Error(`Demo sign-in failed (${res.status}). Did you run "npm run loadtest:seed"?`);
  return (await res.json()).data.accessToken;
}

/** One autocannon run, reduced to the numbers we report. */
export function bench(url, { connections = 50, duration = 10, headers = {}, timeout = 60 } = {}) {
  return new Promise((resolve, reject) => {
    autocannon({ url, connections, duration, headers, timeout }, (err, r) => {
      if (err) return reject(err);
      resolve({
        reqPerSec: Math.round(r.requests.average * 10) / 10,
        p50: r.latency.p50,
        p90: r.latency.p90,
        p99: r.latency.p99,
        total: r.requests.total,
        non2xx: r.non2xx,
        errors: r.errors + r.timeouts,
      });
    });
  });
}

/** A short run that is thrown away, so JIT and connection pools are warm before measuring. */
export const warmUp = (url, headers = {}) => bench(url, { connections: 5, duration: 2, headers });

export const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

export function machine() {
  const cpus = os.cpus();
  return {
    cpu: cpus[0]?.model.trim(),
    threads: cpus.length,
    memoryGb: Math.round(os.totalmem() / 2 ** 30),
    os: `${os.type()} ${os.release()}`,
    node: process.version,
  };
}

/** Writes results/<name>-<date>.json and returns its path. */
export function save(name, settings, rows) {
  fs.mkdirSync(RESULTS_DIR, { recursive: true });
  const date = new Date().toISOString().slice(0, 10);
  const file = path.join(RESULTS_DIR, `${name}-${date}.json`);
  fs.writeFileSync(file, JSON.stringify({ name, date: new Date().toISOString(), machine: machine(), settings, results: rows }, null, 2) + '\n');
  return file;
}

export const arg = (i, fallback) => (process.argv[i] === undefined ? fallback : process.argv[i]);
