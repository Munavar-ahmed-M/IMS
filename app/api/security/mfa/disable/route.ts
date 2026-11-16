import { NextResponse } from "next/server";
import { z } from "zod";
import { requireAuth, errorResponse, PosError } from "@/app/lib/pos-auth";
import { prisma } from "@/app/lib/prisma";
import { verifyMfaCode } from "@/app/lib/mfa";
import { emitSecurityEvent } from "@/app/lib/security-events";
import { Prisma } from "@/app/generated/prisma/client";

export async function POST(request: Request) {
  try {
    const auth = await requireAuth();
    const parsed = z.object({ code: z.string().trim().min(6).max(32) }).safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new PosError("Enter an authenticator or recovery code", 400);
    const user = await prisma.user.findUnique({ where: { id: auth.userId } });
    if (!user?.mfaEnabled || !(await verifyMfaCode(user, parsed.data.code))) throw new PosError("That authentication code is not valid", 400);
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: auth.userId }, data: { mfaEnabled: false, mfaSecretEncrypted: null, mfaPendingSecretEncrypted: null, mfaRecoveryCodes: Prisma.DbNull, sessionVersion: { increment: 1 } } });
      await tx.auditLog.create({ data: { businessId: auth.businessId, userId: auth.userId, action: "auth.mfa.disabled", entityType: "user", entityId: auth.userId } });
    });
    await emitSecurityEvent({ businessId: auth.businessId, userId: auth.userId, severity: "warning", category: "mfa", action: "mfa_disabled" });
    return NextResponse.json({ success: true, signedOut: true });
  } catch (error) { return errorResponse(error); }
}
