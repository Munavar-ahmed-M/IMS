import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { passwordSchema } from "@/app/lib/password-policy";
import { hashToken } from "@/app/lib/security-crypto";
import { emitSecurityEvent } from "@/app/lib/security-events";
import { AuthRateLimitError, clientIp, consumeActionLimit, retryAfterResponse } from "@/app/lib/auth-security";

export async function POST(request: Request) {
  const parsed = z.object({ token: z.string().min(32).max(256), password: passwordSchema }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid reset details" }, { status: 400 });
  try {
    await consumeActionLimit("password-reset-submit-ip", clientIp(request), 10, 15 * 60_000, 30 * 60_000);
    const existing = await prisma.emailToken.findUnique({ where: { id: hashToken(parsed.data.token) } });
    if (!existing || existing.type !== "password_reset" || existing.usedAt || existing.expiresAt <= new Date()) return NextResponse.json({ error: "This reset link is invalid or has expired" }, { status: 400 });
    const passwordHash = await bcrypt.hash(parsed.data.password, 12);
    const user = await prisma.$transaction(async (tx) => {
      const record = await tx.emailToken.findUnique({ where: { id: hashToken(parsed.data.token) }, include: { user: true } });
      if (!record || record.type !== "password_reset" || record.usedAt || record.expiresAt <= new Date()) return null;
      await tx.emailToken.update({ where: { id: record.id }, data: { usedAt: new Date() } });
      const updated = await tx.user.update({ where: { id: record.userId }, data: { passwordHash, passwordChangedAt: new Date(), sessionVersion: { increment: 1 } } });
      await tx.authGrant.deleteMany({ where: { userId: updated.id } });
      await tx.auditLog.create({ data: { businessId: updated.businessId, userId: updated.id, action: "auth.password.reset", entityType: "user", entityId: updated.id } });
      return updated;
    });
    if (!user) return NextResponse.json({ error: "This reset link is invalid or has expired" }, { status: 400 });
    await emitSecurityEvent({ businessId: user.businessId, userId: user.id, severity: "warning", category: "password", action: "password_reset" });
    return NextResponse.json({ success: true });
  } catch (error) {
    if (error instanceof AuthRateLimitError) { const limited = retryAfterResponse(error); return NextResponse.json(limited.body, { status: limited.status, headers: limited.headers }); }
    console.error("Password reset failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Unable to reset password" }, { status: 500 });
  }
}
