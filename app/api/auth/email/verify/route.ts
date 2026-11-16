import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { hashToken } from "@/app/lib/security-crypto";
import { emitSecurityEvent } from "@/app/lib/security-events";

export async function POST(request: Request) {
  const parsed = z.object({ token: z.string().min(32).max(256) }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid verification link" }, { status: 400 });
  const id = hashToken(parsed.data.token);
  try {
    const user = await prisma.$transaction(async (tx) => {
      const record = await tx.emailToken.findUnique({ where: { id }, include: { user: true } });
      if (!record || record.type !== "verify_email") return null;
      if (record.user.emailVerifiedAt) return record.user;
      if (record.usedAt || record.expiresAt <= new Date()) return null;
      await tx.emailToken.update({ where: { id }, data: { usedAt: new Date() } });
      const updated = await tx.user.update({ where: { id: record.userId }, data: { emailVerifiedAt: new Date() } });
      await tx.auditLog.create({ data: { businessId: updated.businessId, userId: updated.id, action: "auth.email.verified", entityType: "user", entityId: updated.id } });
      return updated;
    });
    if (!user) return NextResponse.json({ error: "This verification link is invalid or has expired" }, { status: 400 });
    await emitSecurityEvent({ businessId: user.businessId, userId: user.id, category: "identity", action: "email_verified" });
    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Email verification failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Unable to verify email" }, { status: 500 });
  }
}
