import { NextResponse } from "next/server";
import { requireAuth, errorResponse } from "@/app/lib/pos-auth";
import { prisma } from "@/app/lib/prisma";
import { generateRegistrationOptions, webAuthnConfig } from "@/app/lib/webauthn";

export async function POST() {
  try {
    const auth = await requireAuth();
    const user = await prisma.user.findUnique({ where: { id: auth.userId }, include: { passkeys: true } });
    if (!user) return NextResponse.json({ error: "User not found" }, { status: 404 });
    const config = webAuthnConfig();
    const options = await generateRegistrationOptions({
      rpName: config.rpName,
      rpID: config.rpID,
      userName: user.email,
      userDisplayName: user.name,
      userID: new TextEncoder().encode(String(user.id)),
      attestationType: "none",
      excludeCredentials: user.passkeys.map((item) => ({ id: item.id, transports: item.transports })),
      authenticatorSelection: { residentKey: "required", requireResidentKey: true, userVerification: "required" },
    });
    const challenge = await prisma.webAuthnChallenge.create({ data: { userId: user.id, type: "registration", challenge: options.challenge, expiresAt: new Date(Date.now() + 5 * 60_000) } });
    return NextResponse.json({ options, challengeId: challenge.id });
  } catch (error) { return errorResponse(error); }
}
