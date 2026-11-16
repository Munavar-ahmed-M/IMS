import { NextResponse } from "next/server";
import { requireAuth, errorResponse, PosError } from "@/app/lib/pos-auth";
import { prisma } from "@/app/lib/prisma";
import { emitSecurityEvent } from "@/app/lib/security-events";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAuth();
    const { id } = await params;
    const credential = await prisma.webAuthnCredential.findFirst({ where: { id, userId: auth.userId } });
    if (!credential) throw new PosError("Passkey not found", 404);
    await prisma.$transaction([
      prisma.webAuthnCredential.delete({ where: { id } }),
      prisma.auditLog.create({ data: { businessId: auth.businessId, userId: auth.userId, action: "auth.passkey.removed", entityType: "user", entityId: auth.userId, oldValues: { credentialId: id } } }),
    ]);
    await emitSecurityEvent({ businessId: auth.businessId, userId: auth.userId, severity: "warning", category: "passkey", action: "passkey_removed" });
    return NextResponse.json({ success: true });
  } catch (error) { return errorResponse(error); }
}
