import test from "node:test";
import assert from "node:assert/strict";
import { EventFormatError, parseEventLog } from "../src/events.ts";
import { buildUrl, describeSchedule, replayEvents, scaledDelay } from "../src/replay.ts";
import { signPayload, verifyPayload } from "../src/hmac.ts";
import { parseCli } from "../src/cli.ts";

test("parses events and defaults missing fields", () => {
  const events = parseEventLog('{"id":"a","path":"/hook","body":"{}","offsetMs":250}\n{"path":"/other"}');
  assert.equal(events.length, 2);
  assert.equal(events[0].offsetMs, 250);
  assert.equal(events[1].id, "line-2");
  assert.deepEqual(events[1].headers, {});
});

test("rejects malformed lines and unsafe paths", () => {
  assert.throws(() => parseEventLog("not json"), EventFormatError);
  assert.throws(() => parseEventLog('{"path":"hook"}'), /must start with/);
  assert.throws(() => parseEventLog("\n\n"), /no events/);
});

test("skips blank lines and comment lines", () => {
  const events = parseEventLog('# archive header\n{"id":"x"}\n\n');
  assert.equal(events.length, 1);
  assert.equal(events[0].path, "/");
});

test("signs payloads deterministically", () => {
  const digest = signPayload('{"a":1}', "s3cret");
  assert.equal(digest.length, 64);
  assert.equal(digest, signPayload('{"a":1}', "s3cret"));
  assert.equal(verifyPayload('{"a":1}', "s3cret", digest.toUpperCase()), true);
  assert.equal(verifyPayload('{"a":1}', "other", digest), false);
});

test("builds target urls without duplicate slashes", () => {
  assert.equal(buildUrl("http://127.0.0.1:8080/", "/hook"), "http://127.0.0.1:8080/hook");
  assert.equal(buildUrl("http://127.0.0.1:8080", "hook"), "http://127.0.0.1:8080/hook");
});

test("scales offsets and accumulates the schedule", () => {
  const events = parseEventLog('{"id":"a","offsetMs":1000}\n{"id":"b","offsetMs":500}');
  assert.equal(scaledDelay(1000, 4), 250);
  assert.equal(scaledDelay(-5, 1), 0);
  const schedule = describeSchedule(events, 2);
  assert.equal(schedule[1], "b\t+750ms\t/");
});

test("dry runs report every event as skipped", async () => {
  const events = parseEventLog('{"id":"a","path":"/hook"}');
  const results = await replayEvents(events, {
    target: "http://127.0.0.1:9",
    secret: "s",
    speed: 1,
    retries: 0,
    dryRun: true,
  });
  assert.equal(results.length, 1);
  assert.equal(results[0].skipped, true);
  assert.equal(results[0].url, "http://127.0.0.1:9/hook");
});

test("cli parsing keeps defaults and rejects bad input", () => {
  const options = parseCli(["events.jsonl", "--speed", "3", "--dry-run"]);
  assert.equal(options.file, "events.jsonl");
  assert.equal(options.speed, 3);
  assert.equal(options.dryRun, true);
  assert.equal(options.secretEnv, "HOOK_SECRET");
  assert.throws(() => parseCli(["--nope"]), /unknown flag/);
  assert.throws(() => parseCli(["events.jsonl", "--speed", "0"]), /positive number/);
});
