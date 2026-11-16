import { NextResponse } from "next/server";
import { z } from "zod";
import type { AuthenticationResponseJSON } from "webauthn-server";
import { prisma } from "@/app/lib/prisma";
import { verifyAuthenticationResponse, webAuthnConfig } from "@/app/lib/webauthn";
import { issueAuthGrant } from "@/app/lib/auth-tokens";
import { emitSecurityEvent } from "@/app/lib/security-events";
import { clientIp } from "@/app/lib/auth-security";

export async function POST(request: Request) {
  const parsed = z.object({ challengeId: z.string().uuid(), response: z.object({ id: z.string().min(1) }).passthrough() }).safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid passkey response" }, { status: 400 });
  try {
    const [challenge, credential] = await Promise.all([
      prisma.webAuthnChallenge.findFirst({ where: { id: parsed.data.challengeId, type: "authentication", expiresAt: { gt: new Date() } } }),
      prisma.webAuthnCredential.findUnique({ where: { id: parsed.data.response.id }, include: { user: true } }),
    ]);
    if (!challenge || !credential || !credential.user.isActive || !credential.user.emailVerifiedAt) return NextResponse.json({ error: "Passkey sign-in failed" }, { status: 400 });
    const config = webAuthnConfig();
    const result = await verifyAuthenticationResponse({
      response: parsed.data.response as unknown as AuthenticationResponseJSON,
      expectedChallenge: challenge.challenge,
      expectedOrigin: config.origin,
      expectedRPID: config.rpID,
      credential: { id: credential.id, publicKey: new Uint8Array(credential.publicKey), counter: Number(credential.counter), transports: credential.transports },
      requireUserVerification: true,
    });
    if (!result.verified) return NextResponse.json({ error: "Passkey sign-in failed" }, { status: 400 });
    await prisma.$transaction([
      prisma.webAuthnCredential.update({ where: { id: credential.id }, data: { counter: BigInt(result.authenticationInfo.newCounter), lastUsedAt: new Date() } }),
      prisma.webAuthnChallenge.delete({ where: { id: challenge.id } }),
    ]);
    const grantToken = await issueAuthGrant(credential.userId);
    await emitSecurityEvent({ businessId: credential.user.businessId, userId: credential.user.id, category: "passkey", action: "passkey_verified", ip: clientIp(request) });
    return NextResponse.json({ grantToken });
  } catch (error) {
    console.error("Passkey verification failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Passkey sign-in failed" }, { status: 400 });
  }
}
