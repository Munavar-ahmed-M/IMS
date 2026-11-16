import { NextResponse } from "next/server";
import { generateSecret, generateURI } from "otplib";
import QRCode from "qrcode";
import { requireAuth, errorResponse, PosError } from "@/app/lib/pos-auth";
import { prisma } from "@/app/lib/prisma";
import { encryptSecret } from "@/app/lib/security-crypto";
import { emitSecurityEvent } from "@/app/lib/security-events";

export async function POST() {
  try {
    const auth = await requireAuth();
    const user = await prisma.user.findUnique({ where: { id: auth.userId }, select: { email: true, mfaEnabled: true } });
    if (!user) throw new PosError("User not found", 404);
    if (user.mfaEnabled) throw new PosError("MFA is already enabled", 409);
    const secret = generateSecret();
    const uri = generateURI({ issuer: "Apex Inventory", label: user.email, secret });
    await prisma.user.update({ where: { id: auth.userId }, data: { mfaPendingSecretEncrypted: encryptSecret(secret) } });
    await emitSecurityEvent({ businessId: auth.businessId, userId: auth.userId, category: "mfa", action: "setup_started" });
    return NextResponse.json({ secret, qrCode: await QRCode.toDataURL(uri, { width: 240, margin: 1 }) });
  } catch (error) { return errorResponse(error); }
}
