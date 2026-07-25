import { readFileSync } from "node:fs";

export interface ReplayEvent {
  id: string;
  path: string;
  body: string;
  offsetMs: number;
  headers: Record<string, string>;
}

export class EventFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EventFormatError";
  }
}

function parseHeaders(value: unknown, lineNumber: number): Record<string, string> {
  if (value === undefined || value === null) {
    return {};
  }
  if (typeof value !== "object" || Array.isArray(value)) {
    throw new EventFormatError(`line ${lineNumber}: headers must be an object`);
  }
  const headers: Record<string, string> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item !== "string") {
      throw new EventFormatError(`line ${lineNumber}: header ${key} must be a string`);
    }
    headers[key.toLowerCase()] = item;
  }
  return headers;
}

export function parseEventLine(line: string, lineNumber: number): ReplayEvent {
  let raw: unknown;
  try {
    raw = JSON.parse(line);
  } catch {
    throw new EventFormatError(`line ${lineNumber}: not valid JSON`);
  }
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new EventFormatError(`line ${lineNumber}: expected a JSON object`);
  }
  const record = raw as Record<string, unknown>;
  const id =
    typeof record.id === "string" && record.id.length > 0 ? record.id : `line-${lineNumber}`;
  const path = typeof record.path === "string" ? record.path : "/";
  if (!path.startsWith("/")) {
    throw new EventFormatError(`line ${lineNumber}: path must start with "/"`);
  }
  const body =
    typeof record.body === "string" ? record.body : JSON.stringify(record.body ?? {});
  const offsetMs =
    typeof record.offsetMs === "number" && Number.isFinite(record.offsetMs) && record.offsetMs >= 0
      ? record.offsetMs
      : 0;
  return { id, path, body, offsetMs, headers: parseHeaders(record.headers, lineNumber) };
}

export function parseEventLog(text: string): ReplayEvent[] {
  const events: ReplayEvent[] = [];
  const lines = text.split(/\r?\n/);
  for (let index = 0; index < lines.length; index += 1) {
    const trimmed = lines[index].trim();
    if (trimmed.length === 0 || trimmed.startsWith("#")) {
      continue;
    }
    events.push(parseEventLine(trimmed, index + 1));
  }
  if (events.length === 0) {
    throw new EventFormatError("event log contained no events");
  }
  return events;
}

export function loadEventLog(file: string): ReplayEvent[] {
  return parseEventLog(readFileSync(file, "utf8"));
}
