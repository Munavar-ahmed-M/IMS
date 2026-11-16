import NextAuth, { CredentialsSignin } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { assertLoginAllowed, AuthRateLimitError, clearLoginFailures, clientIp, recordLoginFailure } from "@/app/lib/auth-security";
import { hashToken } from "@/app/lib/security-crypto";
import { emitSecurityEvent } from "@/app/lib/security-events";
import { verifyMfaCode } from "@/app/lib/mfa";

const DUMMY_PASSWORD_HASH = "$2b$12$cytMGvrVcul.Dvc48ezVkuiM.t8OKteGHUrlNqwNAYhDPpzawVml6";
const credentialSchema = z.object({
  email: z.string().trim().toLowerCase().email().max(254),
  password: z.string().min(1).max(128),
  otp: z.string().trim().max(32).optional(),
});

class InvalidCredentialsError extends CredentialsSignin { code = "invalid_credentials"; }
class RateLimitedCredentialsError extends CredentialsSignin { code = "rate_limited"; }
class EmailUnverifiedError extends CredentialsSignin { code = "email_unverified"; }
class MfaRequiredError extends CredentialsSignin { code = "mfa_required"; }

function authUserPayload(user: { id: bigint; name: string; email: string; role: string; businessId: bigint; sessionVersion: number }) {
  return { id: String(user.id), name: user.name, email: user.email, role: user.role, businessId: String(user.businessId), sessionVersion: user.sessionVersion };
}

export const { handlers, auth, signIn, signOut } = NextAuth({
  secret: process.env.AUTH_SECRET,
  trustHost: process.env.NODE_ENV !== "production" || process.env.AUTH_TRUST_HOST === "true",
  pages: { signIn: "/login" },
  session: { strategy: "jwt", maxAge: 8 * 60 * 60, updateAge: 30 * 60 },
  providers: [
    Credentials({
      id: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
        otp: { label: "Authentication code", type: "text" },
      },
      async authorize(rawCredentials, request) {
        const parsed = credentialSchema.safeParse(rawCredentials);
        if (!parsed.success) throw new InvalidCredentialsError();
        const { email, password, otp } = parsed.data;
        const ip = clientIp(request);
        try { await assertLoginAllowed(email, ip); }
        catch (error) {
          if (error instanceof AuthRateLimitError) throw new RateLimitedCredentialsError();
          throw error;
        }
        const user = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } } });
        const validPassword = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_PASSWORD_HASH);
        if (!user || !user.isActive || !validPassword) {
          const limit = await recordLoginFailure(email, ip);
          if (user) {
            await prisma.auditLog.create({ data: { businessId: user.businessId, userId: user.id, action: limit.blocked ? "auth.login.locked" : "auth.login.failed", entityType: "user", entityId: user.id, newValues: { reason: !user.isActive ? "inactive_account" : "invalid_credentials" } } });
            await emitSecurityEvent({ businessId: user.businessId, userId: user.id, severity: limit.blocked ? "critical" : "warning", category: "authentication", action: limit.blocked ? "login_locked" : "login_failed", ip });
          }
          throw limit.blocked ? new RateLimitedCredentialsError() : new InvalidCredentialsError();
        }
        if (!user.emailVerifiedAt) {
          await emitSecurityEvent({ businessId: user.businessId, userId: user.id, severity: "warning", category: "identity", action: "unverified_login_blocked", ip });
          throw new EmailUnverifiedError();
        }
        if (user.mfaEnabled) {
          if (!otp) throw new MfaRequiredError();
          if (!(await verifyMfaCode(user, otp))) {
            const limit = await recordLoginFailure(email, ip);
            await emitSecurityEvent({ businessId: user.businessId, userId: user.id, severity: "warning", category: "mfa", action: "mfa_failed", ip });
            throw limit.blocked ? new RateLimitedCredentialsError() : new InvalidCredentialsError();
          }
        }
        const needsRehash = bcrypt.getRounds(user.passwordHash) < 12;
        const upgradedHash = needsRehash ? await bcrypt.hash(password, 12) : undefined;
        await prisma.$transaction(async (tx) => {
          await tx.user.update({ where: { id: user.id }, data: { lastLoginAt: new Date(), ...(upgradedHash ? { passwordHash: upgradedHash, passwordChangedAt: new Date() } : {}) } });
          await tx.auditLog.create({ data: { businessId: user.businessId, userId: user.id, action: "auth.login.succeeded", entityType: "user", entityId: user.id, newValues: { role: user.role, passwordHashUpgraded: needsRehash, mfa: user.mfaEnabled } } });
        });
        await Promise.all([clearLoginFailures(email), emitSecurityEvent({ businessId: user.businessId, userId: user.id, category: "authentication", action: "login_succeeded", ip, metadata: { method: user.mfaEnabled ? "password_mfa" : "password" } })]);
        return authUserPayload(user);
      },
    }),
    Credentials({
      id: "passkey",
      credentials: { grantToken: { label: "Passkey grant", type: "text" } },
      async authorize(rawCredentials) {
        const parsed = z.object({ grantToken: z.string().min(32).max(256) }).safeParse(rawCredentials);
        if (!parsed.success) throw new InvalidCredentialsError();
        const user = await prisma.$transaction(async (tx) => {
          const grant = await tx.authGrant.findUnique({ where: { id: hashToken(parsed.data.grantToken) }, include: { user: true } });
          if (!grant || grant.purpose !== "passkey_signin" || grant.expiresAt <= new Date()) return null;
          await tx.authGrant.delete({ where: { id: grant.id } });
          if (!grant.user.isActive || !grant.user.emailVerifiedAt) return null;
          await tx.user.update({ where: { id: grant.user.id }, data: { lastLoginAt: new Date() } });
          await tx.auditLog.create({ data: { businessId: grant.user.businessId, userId: grant.user.id, action: "auth.login.succeeded", entityType: "user", entityId: grant.user.id, newValues: { role: grant.user.role, method: "passkey" } } });
          return grant.user;
        });
        if (!user) throw new InvalidCredentialsError();
        await emitSecurityEvent({ businessId: user.businessId, userId: user.id, category: "authentication", action: "login_succeeded", metadata: { method: "passkey" } });
        return authUserPayload(user);
      },
    }),
  ],
  callbacks: {
    jwt({ token, user }) {
      if (user) { token.role = user.role; token.businessId = user.businessId; token.sessionVersion = user.sessionVersion; }
      return token;
    },
    session({ session, token }) {
      if (session.user) { session.user.id = token.sub ?? ""; session.user.role = String(token.role ?? ""); session.user.businessId = String(token.businessId ?? ""); session.user.sessionVersion = Number(token.sessionVersion ?? 0); }
      return session;
    },
  },
  events: {
    async signOut(message) {
      const userId = "token" in message ? message.token?.sub : undefined;
      if (!userId) return;
      const user = await prisma.user.findUnique({ where: { id: BigInt(userId) }, select: { id: true, businessId: true } });
      if (user) {
        await prisma.auditLog.create({ data: { businessId: user.businessId, userId: user.id, action: "auth.logout", entityType: "user", entityId: user.id } });
        await emitSecurityEvent({ businessId: user.businessId, userId: user.id, category: "authentication", action: "logout" });
      }
    },
  },
});
