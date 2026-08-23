# hookreplay

Replays signed webhook payloads from a JSONL archive against a local endpoint,
recomputing an HMAC-SHA256 header for each request.

    node --experimental-strip-types src/cli.ts events.jsonl --secret-env HOOK_SECRET

Records look like `{"id":"evt-1","path":"/hook","body":"{}","offsetMs":250}`.
Offsets are divided by `--speed`; `--retries` controls 5xx retries; `--dry-run`
prints the schedule and sends nothing.

Tests:

    node --experimental-strip-types --test tests/
