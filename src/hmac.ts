import { createHmac, timingSafeEqual } from "node:crypto";

export const SIGNATURE_HEADER = "x-hook-signature";

export function signPayload(body: string, secret: string): string {
  return createHmac("sha256", secret).update(body, "utf8").digest("hex");
}

export function verifyPayload(body: string, secret: string, received: string): boolean {
  const expected = Buffer.from(signPayload(body, secret), "utf8");
  const candidate = Buffer.from(received.trim().toLowerCase(), "utf8");
  if (expected.length !== candidate.length) {
    return false;
  }
  return timingSafeEqual(expected, candidate);
}

export function signedHeaders(
  body: string,
  secret: string,
  extra: Record<string, string> = {},
): Record<string, string> {
  return {
    "content-type": "application/json",
    ...extra,
    [SIGNATURE_HEADER]: signPayload(body, secret),
  };
}
