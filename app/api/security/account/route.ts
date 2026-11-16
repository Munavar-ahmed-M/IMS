import { NextResponse } from "next/server";
import { requireAuth, errorResponse } from "@/app/lib/pos-auth";
import { prisma } from "@/app/lib/prisma";

export async function GET() {
  try {
    const auth = await requireAuth();
    const user = await prisma.user.findUnique({
      where: { id: auth.userId },
      select: { email: true, emailVerifiedAt: true, mfaEnabled: true, mfaRecoveryCodes: true, passkeys: { select: { id: true, name: true, deviceType: true, backedUp: true, createdAt: true, lastUsedAt: true }, orderBy: { createdAt: "desc" } } },
    });
    return NextResponse.json({
      email: user?.email,
      emailVerified: Boolean(user?.emailVerifiedAt),
      mfaEnabled: Boolean(user?.mfaEnabled),
      recoveryCodesRemaining: Array.isArray(user?.mfaRecoveryCodes) ? user.mfaRecoveryCodes.length : 0,
      passkeys: user?.passkeys ?? [],
    });
  } catch (error) { return errorResponse(error); }
}
