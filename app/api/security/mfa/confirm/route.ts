import { NextResponse } from "next/server";
import { verify } from "otplib";
import { z } from "zod";
import { requireAuth, errorResponse, PosError } from "@/app/lib/pos-auth";
import { prisma } from "@/app/lib/prisma";
import { decryptSecret, generateRecoveryCodes, hashRecoveryCode } from "@/app/lib/security-crypto";
import { emitSecurityEvent } from "@/app/lib/security-events";

export async function POST(request: Request) {
  try {
    const auth = await requireAuth();
    const parsed = z.object({ code: z.string().regex(/^\d{6}$/) }).safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new PosError("Enter the 6-digit code", 400);
    const user = await prisma.user.findUnique({ where: { id: auth.userId }, select: { mfaEnabled: true, mfaPendingSecretEncrypted: true } });
    if (!user?.mfaPendingSecretEncrypted || user.mfaEnabled) throw new PosError("Start MFA setup first", 409);
    const secret = decryptSecret(user.mfaPendingSecretEncrypted);
    if (!(await verify({ secret, token: parsed.data.code })).valid) throw new PosError("That authentication code is not valid", 400);
    const recoveryCodes = generateRecoveryCodes();
    await prisma.$transaction(async (tx) => {
      await tx.user.update({ where: { id: auth.userId }, data: { mfaEnabled: true, mfaSecretEncrypted: user.mfaPendingSecretEncrypted, mfaPendingSecretEncrypted: null, mfaRecoveryCodes: recoveryCodes.map(hashRecoveryCode) } });
      await tx.auditLog.create({ data: { businessId: auth.businessId, userId: auth.userId, action: "auth.mfa.enabled", entityType: "user", entityId: auth.userId } });
    });
    await emitSecurityEvent({ businessId: auth.businessId, userId: auth.userId, category: "mfa", action: "mfa_enabled" });
    return NextResponse.json({ success: true, recoveryCodes });
  } catch (error) { return errorResponse(error); }
}
