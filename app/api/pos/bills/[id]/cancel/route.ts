import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { requireAuth, PosError, parseId, errorResponse } from "@/app/lib/pos-auth";
import { loadInvoice } from "@/app/lib/invoice-data";

/**
 * POST /api/pos/bills/:id/cancel   { reason }
 * Marks the bill cancelled, puts stock back, and records a refund for whatever
 * was actually paid. Nothing is deleted, so the audit trail stays intact.
 *
 * TODO: restrict to owner/manager once your token carries the role.
 */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAuth(["owner", "manager"]);
    const { businessId, userId } = auth;

    const { id } = await ctx.params;
    const docId = parseId(id, "bill id");
    const body = await req.json().catch(() => ({}));
    const reason = String(body?.reason ?? "").trim().slice(0, 300);
    if (!reason) throw new PosError("Please give a reason for cancelling");

    const invoice = await prisma.$transaction(
      async (tx) => {
        const doc = await tx.document.findFirst({
          where: { id: docId, businessId, docType: "pos_bill" },
          include: { items: true, payments: true },
        });
        if (!doc) throw new PosError("Bill not found", 404);
        if (doc.status === "cancelled") throw new PosError("Bill is already cancelled", 409);

        await tx.document.update({
          where: { id: doc.id },
          data: { status: "cancelled", cancelledAt: new Date(), cancelReason: reason },
        });

        const products = await tx.product.findMany({
          where: { businessId, id: { in: doc.items.map((i) => i.productId) } },
          select: { id: true, trackStock: true, itemType: true },
        });
        const tracked = new Set(
          products.filter((p) => p.trackStock && p.itemType !== "service").map((p) => p.id),
        );

        const restore = new Map<bigint, number>();
        for (const it of doc.items) {
          if (!tracked.has(it.productId)) continue;
          await tx.stockMovement.create({
            data: {
              businessId,
              productId: it.productId,
              movementType: "sale_cancel",
              qtyChange: it.qty,
              unitCost: it.costPrice,
              reason: `Cancelled ${doc.docNumber}: ${reason}`,
              documentId: doc.id,
              documentItemId: it.id,
              createdBy: userId,
            },
          });
          restore.set(it.productId, (restore.get(it.productId) ?? 0) + Number(it.qty));
        }
        for (const [productId, qty] of restore) {
          await tx.stockLevel.upsert({
            where: { businessId_productId: { businessId, productId } },
            update: { qtyOnHand: { increment: qty } },
            create: { businessId, productId, qtyOnHand: qty },
          });
        }

        const netPaid = doc.payments.reduce(
          (a, p) => a + (p.direction === "out" ? -Number(p.amount) : Number(p.amount)),
          0,
        );
        if (netPaid > 0.001) {
          const lastIn = [...doc.payments].reverse().find((p) => p.direction === "in");
          await tx.payment.create({
            data: {
              businessId,
              documentId: doc.id,
              partyId: doc.partyId,
              direction: "out",
              amount: Math.round(netPaid * 100) / 100,
              paymentMode: lastIn?.paymentMode ?? "cash",
              note: `Refund for cancelled bill ${doc.docNumber}`,
              createdBy: userId,
            },
          });
        }

        await tx.auditLog.create({
          data: {
            businessId,
            userId,
            action: "pos.cancel",
            entityType: "document",
            entityId: doc.id,
            oldValues: { status: doc.status },
            newValues: { status: "cancelled", reason, refunded: netPaid },
          },
        });

        const inv = await loadInvoice(tx, businessId, doc.id);
        if (!inv) throw new PosError("Could not reload bill", 500);
        return inv;
      },
      { timeout: 20000 },
    );

    return NextResponse.json({ success: true, invoice });
  } catch (error) {
    return errorResponse(error);
  }
}
