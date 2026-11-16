import { createHash } from "node:crypto";
import { prisma } from "@/app/lib/prisma";

const LOGIN_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_BLOCK_MS = 30 * 60 * 1000;
const EMAIL_LIMIT = 5;
const IP_LIMIT = 30;

export class AuthRateLimitError extends Error {
  constructor(public retryAfterSeconds: number) {
    super("Too many sign-in attempts");
  }
}

function key(scope: string, identifier: string) {
  return createHash("sha256").update(`${scope}:${identifier.trim().toLowerCase()}`).digest("hex");
}

async function assertLimit(scope: string, identifier: string) {
  const record = await prisma.authRateLimit.findUnique({ where: { id: key(scope, identifier) } });
  if (record?.blockedUntil && record.blockedUntil > new Date()) {
    throw new AuthRateLimitError(Math.max(1, Math.ceil((record.blockedUntil.getTime() - Date.now()) / 1000)));
  }
}

async function recordFailure(scope: string, identifier: string, limit: number, windowMs = LOGIN_WINDOW_MS, blockMs = LOGIN_BLOCK_MS) {
  const id = key(scope, identifier);
  const now = new Date();
  return prisma.$transaction(async (tx) => {
    const current = await tx.authRateLimit.findUnique({ where: { id } });
    const expired = !current || now.getTime() - current.windowStartedAt.getTime() >= windowMs;
    const attempts = expired ? 1 : current.attempts + 1;
    const blockedUntil = attempts >= limit ? new Date(now.getTime() + blockMs) : null;
    await tx.authRateLimit.upsert({
      where: { id },
      create: { id, scope, attempts, windowStartedAt: now, blockedUntil },
      update: { attempts, windowStartedAt: expired ? now : current!.windowStartedAt, blockedUntil },
    });
    return { attempts, blocked: Boolean(blockedUntil) };
  });
}

export function clientIp(request: Request) {
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  return forwarded || request.headers.get("x-real-ip") || "unknown";
}

export async function assertLoginAllowed(email: string, ip: string) {
  await Promise.all([assertLimit("login-email", email), assertLimit("login-ip", ip)]);
}

export async function recordLoginFailure(email: string, ip: string) {
  const [emailResult] = await Promise.all([
    recordFailure("login-email", email, EMAIL_LIMIT),
    recordFailure("login-ip", ip, IP_LIMIT),
  ]);
  return emailResult;
}

export async function clearLoginFailures(email: string) {
  await prisma.authRateLimit.deleteMany({ where: { id: key("login-email", email) } });
}

export async function consumeSignupLimit(ip: string) {
  await assertLimit("signup-ip", ip);
  const result = await recordFailure("signup-ip", ip, 5);
  if (result.blocked) throw new AuthRateLimitError(Math.ceil(LOGIN_BLOCK_MS / 1000));
}

export async function consumeActionLimit(scope: string, identifier: string, limit = 5, windowMs = 15 * 60_000, blockMs = 30 * 60_000) {
  await assertLimit(scope, identifier);
  const result = await recordFailure(scope, identifier, limit, windowMs, blockMs);
  if (result.blocked) throw new AuthRateLimitError(Math.ceil(blockMs / 1000));
  return result;
}

export function retryAfterResponse(error: AuthRateLimitError) {
  return {
    status: 429,
    headers: { "Retry-After": String(error.retryAfterSeconds) },
    body: { error: "Too many attempts. Please wait before trying again." },
  };
}
