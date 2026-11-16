import { prisma } from "@/app/lib/prisma";
import { hashToken, randomToken } from "@/app/lib/security-crypto";

export type EmailTokenType = "verify_email" | "password_reset";

export async function issueEmailToken(userId: bigint, type: EmailTokenType, lifetimeMs: number) {
  const token = randomToken();
  const id = hashToken(token);
  await prisma.$transaction([
    prisma.emailToken.deleteMany({ where: { userId, type } }),
    prisma.emailToken.create({ data: { id, userId, type, expiresAt: new Date(Date.now() + lifetimeMs) } }),
  ]);
  return token;
}

export async function issueAuthGrant(userId: bigint) {
  const token = randomToken();
  await prisma.$transaction([
    prisma.authGrant.deleteMany({ where: { OR: [{ userId }, { expiresAt: { lte: new Date() } }] } }),
    prisma.authGrant.create({ data: { id: hashToken(token), userId, purpose: "passkey_signin", expiresAt: new Date(Date.now() + 2 * 60_000) } }),
  ]);
  return token;
}
