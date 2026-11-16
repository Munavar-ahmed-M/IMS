import { NextResponse } from "next/server";
import { clientIp, consumeActionLimit, AuthRateLimitError, retryAfterResponse } from "@/app/lib/auth-security";
import { prisma } from "@/app/lib/prisma";
import { generateAuthenticationOptions, webAuthnConfig } from "@/app/lib/webauthn";

export async function POST(request: Request) {
  try {
    await consumeActionLimit("passkey-auth-ip", clientIp(request), 20, 15 * 60_000, 30 * 60_000);
    const config = webAuthnConfig();
    const options = await generateAuthenticationOptions({ rpID: config.rpID, userVerification: "required" });
    const challenge = await prisma.webAuthnChallenge.create({ data: { type: "authentication", challenge: options.challenge, expiresAt: new Date(Date.now() + 5 * 60_000) } });
    return NextResponse.json({ options, challengeId: challenge.id });
  } catch (error) {
    if (error instanceof AuthRateLimitError) { const limited = retryAfterResponse(error); return NextResponse.json(limited.body, { status: limited.status, headers: limited.headers }); }
    console.error("Passkey options failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Unable to start passkey sign-in" }, { status: 500 });
  }
}
