export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    // Node's default 250 ms IPv4/IPv6 attempt timeout makes fetch() to some hosts (openrouter.ai) fail with ETIMEDOUT on slower networks.
    (await import("node:net")).setDefaultAutoSelectFamilyAttemptTimeout(3000);
  }
}
