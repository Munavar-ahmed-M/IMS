import { NextResponse } from "next/server";
import { z } from "zod";
import type { RegistrationResponseJSON } from "webauthn-server";
import { requireAuth, errorResponse, PosError } from "@/app/lib/pos-auth";
import { prisma } from "@/app/lib/prisma";
import { verifyRegistrationResponse, webAuthnConfig } from "@/app/lib/webauthn";
import { emitSecurityEvent } from "@/app/lib/security-events";

export async function POST(request: Request) {
  try {
    const auth = await requireAuth();
    const parsed = z.object({ challengeId: z.string().uuid(), name: z.string().trim().min(1).max(60).optional(), response: z.unknown() }).safeParse(await request.json().catch(() => null));
    if (!parsed.success) throw new PosError("Invalid passkey response", 400);
    const challenge = await prisma.webAuthnChallenge.findFirst({ where: { id: parsed.data.challengeId, userId: auth.userId, type: "registration", expiresAt: { gt: new Date() } } });
    if (!challenge) throw new PosError("Passkey request expired. Please try again.", 400);
    const config = webAuthnConfig();
    const result = await verifyRegistrationResponse({ response: parsed.data.response as RegistrationResponseJSON, expectedChallenge: challenge.challenge, expectedOrigin: config.origin, expectedRPID: config.rpID, requireUserVerification: true });
    if (!result.verified) throw new PosError("Passkey could not be verified", 400);
    const info = result.registrationInfo;
    await prisma.$transaction(async (tx) => {
      await tx.webAuthnCredential.create({ data: { id: info.credential.id, userId: auth.userId, publicKey: Buffer.from(info.credential.publicKey), counter: BigInt(info.credential.counter), transports: info.credential.transports ?? [], deviceType: info.credentialDeviceType, backedUp: info.credentialBackedUp, name: parsed.data.name || "Passkey" } });
      await tx.webAuthnChallenge.delete({ where: { id: challenge.id } });
      await tx.auditLog.create({ data: { businessId: auth.businessId, userId: auth.userId, action: "auth.passkey.added", entityType: "user", entityId: auth.userId, newValues: { credentialId: info.credential.id, deviceType: info.credentialDeviceType } } });
    });
    await emitSecurityEvent({ businessId: auth.businessId, userId: auth.userId, category: "passkey", action: "passkey_added", metadata: { deviceType: info.credentialDeviceType, backedUp: info.credentialBackedUp } });
    return NextResponse.json({ success: true });
  } catch (error) { return errorResponse(error); }
}
