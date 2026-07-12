# hookreplay

Replays signed webhook payloads from a JSONL archive against a local endpoint.

    node --experimental-strip-types src/cli.ts events.jsonl --secret-env HOOK_SECRET
