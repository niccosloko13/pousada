import { clearRateLimit, consumeRateLimit } from "@/lib/security/rateLimit";

const PAIR_WINDOW_MS = 10 * 60 * 1000;
const ACCOUNT_WINDOW_MS = 15 * 60 * 1000;
const IP_WINDOW_MS = 15 * 60 * 1000;

function pairKey(ip: string, email: string) {
  return `${ip}::${email.trim().toLowerCase()}`;
}

export async function assertAdminLoginRateLimit(ip: string, email: string) {
  const checks = [
    {
      scope: "admin_login_pair",
      identifier: pairKey(ip, email),
      limit: 5,
      windowMs: PAIR_WINDOW_MS,
      blockMs: 15 * 60 * 1000,
    },
    {
      scope: "admin_login_account",
      identifier: email.trim().toLowerCase(),
      limit: 10,
      windowMs: ACCOUNT_WINDOW_MS,
      blockMs: 30 * 60 * 1000,
    },
    {
      scope: "admin_login_ip",
      identifier: ip || "unknown",
      limit: 30,
      windowMs: IP_WINDOW_MS,
      blockMs: 30 * 60 * 1000,
    },
  ];

  for (const check of checks) {
    const result = await consumeRateLimit({ ...check, failClosed: true });
    if (!result.ok) return result;
  }

  return { ok: true as const, remaining: 0, resetAt: new Date(Date.now() + PAIR_WINDOW_MS) };
}

export async function clearAdminLoginAttempts(ip: string, email: string) {
  await Promise.all([
    clearRateLimit("admin_login_pair", pairKey(ip, email)),
    clearRateLimit("admin_login_account", email.trim().toLowerCase()),
  ]);
}
