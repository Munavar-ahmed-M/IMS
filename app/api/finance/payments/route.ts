import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { errorResponse, requireAuth, parseId, PosError } from "@/app/lib/pos-auth";

const MODES = new Set(["cash", "upi", "card", "bank_transfer", "cheque", "other"]);

export async function POST(req: Request) {
  try {
    const auth = await requireAuth(["owner", "manager", "cashier"]);
    const body = await req.json().catch(() => null);
    const partyId = parseId(body?.partyId, "party");
    const documentId = body?.documentId ? parseId(body.documentId, "document") : null;
    const amount = Number(body?.amount);
    const paymentMode = String(body?.paymentMode ?? "").trim();
    const referenceNo = String(body?.referenceNo ?? "").trim() || null;
    const note = String(body?.note ?? "").trim() || null;
    const paidAt = body?.paidAt ? new Date(`${body.paidAt}T12:00:00`) : new Date();
    if (!Number.isFinite(amount) || amount <= 0) throw new PosError("Amount must be greater than zero");
    if (!MODES.has(paymentMode)) throw new PosError("Choose a valid payment mode");
    if (Number.isNaN(paidAt.getTime())) throw new PosError("Payment date is invalid");

    const party = await prisma.party.findFirst({
      where: { id: partyId, businessId: auth.businessId, isActive: true },
      select: { id: true, name: true, partyType: true },
    });
    if (!party) throw new PosError("Party was not found", 404);
    if (party.partyType === "supplier" && auth.role === "cashier") throw new PosError("Supplier payouts require an owner or manager", 403);
    const direction = party.partyType === "supplier" ? "out" : "in";

    const payment = await prisma.$transaction(async (tx) => {
      let document: { id: bigint; grandTotal: unknown; payments: { direction: string; amount: unknown }[] } | null = null;
      if (documentId) {
        document = await tx.document.findFirst({
          where: { id: documentId, businessId: auth.businessId, partyId, status: { not: "cancelled" } },
          select: { id: true, grandTotal: true, payments: { select: { direction: true, amount: true } } },
        });
        if (!document) throw new PosError("The selected document does not belong to this party", 404);
        const settled = document.payments.reduce((sum, row) => {
          const value = Number(row.amount);
          return sum + (party.partyType === "supplier" ? row.direction === "out" ? value : -value : row.direction === "in" ? value : -value);
        }, 0);
        const remaining = Math.max(0, Number(document.grandTotal) - settled);
        if (amount > remaining + 0.009) throw new PosError(`Allocated amount cannot exceed the document balance of ₹${remaining.toFixed(2)}`);
      }

      const created = await tx.payment.create({
        data: { businessId: auth.businessId, partyId, documentId, direction, amount, paymentMode, referenceNo, paidAt, note, createdBy: auth.userId },
      });
      if (document) {
        const priorSettled = document.payments.reduce((sum, row) => {
          const value = Number(row.amount);
          return sum + (party.partyType === "supplier" ? row.direction === "out" ? value : -value : row.direction === "in" ? value : -value);
        }, 0);
        const newSettled = priorSettled + amount;
        const paymentStatus = newSettled >= Number(document.grandTotal) - 0.009 ? "PAID" : newSettled > 0 ? "PARTIAL" : "UNPAID";
        await tx.document.update({ where: { id: document.id }, data: { paymentStatus } });
      }
      await tx.auditLog.create({
        data: {
          businessId: auth.businessId, userId: auth.userId,
          action: direction === "in" ? "finance.receipt.recorded" : "finance.payout.recorded",
          entityType: "payment", entityId: created.id,
          newValues: { partyId: String(partyId), documentId: documentId ? String(documentId) : null, direction, amount, paymentMode, referenceNo },
        },
      });
      return created;
    });
    return NextResponse.json({ success: true, payment: { ...payment, id: String(payment.id), amount: Number(payment.amount) } }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
