import { signedHeaders } from "./hmac.ts";
import type { ReplayEvent } from "./events.ts";

export interface ReplayOptions {
  target: string;
  secret: string;
  speed: number;
  retries: number;
  dryRun: boolean;
}

export interface ReplayResult {
  id: string;
  url: string;
  status: number | null;
  attempts: number;
  skipped: boolean;
}

export function buildUrl(target: string, path: string): string {
  const base = target.endsWith("/") ? target.slice(0, -1) : target;
  return `${base}${path.startsWith("/") ? path : `/${path}`}`;
}

export function scaledDelay(offsetMs: number, speed: number): number {
  if (!Number.isFinite(offsetMs) || offsetMs <= 0) {
    return 0;
  }
  if (!Number.isFinite(speed) || speed <= 0) {
    return Math.round(offsetMs);
  }
  return Math.round(offsetMs / speed);
}

export function describeSchedule(events: ReplayEvent[], speed: number): string[] {
  let elapsed = 0;
  return events.map((event) => {
    elapsed += scaledDelay(event.offsetMs, speed);
    return `${event.id}\t+${elapsed}ms\t${event.path}`;
  });
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function backoff(attempt: number): number {
  return 100 * 2 ** Math.max(0, attempt - 1);
}

async function postOnce(
  url: string,
  body: string,
  headers: Record<string, string>,
): Promise<number | null> {
  try {
    const response = await fetch(url, { method: "POST", headers, body });
    await response.arrayBuffer();
    return response.status;
  } catch {
    return null;
  }
}

export async function replayEvents(
  events: ReplayEvent[],
  options: ReplayOptions,
): Promise<ReplayResult[]> {
  const results: ReplayResult[] = [];
  for (const event of events) {
    const url = buildUrl(options.target, event.path);
    if (options.dryRun) {
      results.push({ id: event.id, url, status: null, attempts: 0, skipped: true });
      continue;
    }
    const delay = scaledDelay(event.offsetMs, options.speed);
    if (delay > 0) {
      await sleep(delay);
    }
    const headers = signedHeaders(event.body, options.secret, event.headers);
    let status: number | null = null;
    let attempts = 0;
    while (attempts <= options.retries) {
      attempts += 1;
      status = await postOnce(url, event.body, headers);
      if (status !== null && status < 500) {
        break;
      }
      if (attempts <= options.retries) {
        await sleep(backoff(attempts));
      }
    }
    results.push({ id: event.id, url, status, attempts, skipped: false });
  }
  return results;
}
