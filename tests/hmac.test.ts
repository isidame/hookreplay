import test from "node:test";
import assert from "node:assert/strict";
import { SIGNATURE_HEADER, signedHeaders, verifyPayload } from "../src/hmac.ts";

test("signature header wins over caller headers", () => {
  const headers = signedHeaders("{}", "secret", {
    "x-trace": "abc",
    [SIGNATURE_HEADER]: "stale",
  });
  assert.equal(headers["x-trace"], "abc");
  assert.equal(headers["content-type"], "application/json");
  assert.equal(headers[SIGNATURE_HEADER].length, 64);
  assert.equal(verifyPayload("{}", "secret", headers[SIGNATURE_HEADER]), true);
  assert.equal(verifyPayload("{}", "wrong", headers[SIGNATURE_HEADER]), false);
});
