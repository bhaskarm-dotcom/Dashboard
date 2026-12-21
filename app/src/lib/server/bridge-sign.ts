import { createHash, createHmac, randomBytes } from "node:crypto";

/** Must match wordpress-plugin/d2e-bridge/includes/class-d2e-signature.php. */
export function canonical(method: string, route: string, query: string, timestamp: string, nonce: string, body: string): string {
  return [method.toUpperCase(), route, query, timestamp, nonce, createHash("sha256").update(body).digest("hex")].join("\n");
}

export function sign(secret: string, method: string, route: string, query: string, timestamp: string, nonce: string, body: string): string {
  return createHmac("sha256", secret).update(canonical(method, route, query, timestamp, nonce, body)).digest("hex");
}

export function signedHeaders(secret: string, method: string, route: string, query: string, body: string, now = Date.now(), nonce = randomBytes(18).toString("base64url")) {
  const ts = String(Math.floor(now / 1000));
  return { "X-D2E-Timestamp": ts, "X-D2E-Nonce": nonce, "X-D2E-Signature": sign(secret, method, route, query, ts, nonce, body) };
}
