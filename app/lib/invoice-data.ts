import type { InvoiceData } from "@/app/lib/gst";

/**
 * Loads one POS document in the flat, JSON-safe shape used by the invoice
 * printer. `db` can be the prisma client or a transaction client.
 */
export async function loadInvoice(
  db: any,
  businessId: bigint,
  documentId: bigint,
): Promise<InvoiceData | null> {
  const doc = await db.document.findFirst({
    where: { id: documentId, businessId },
    include: {
      party: true,
      items: { orderBy: { lineNo: "asc" } },
      payments: { orderBy: { paidAt: "asc" } },
      creator: { select: { name: true } },
      business: { include: { settings: true } },
    },
  });
  if (!doc) return null;

  const num = (v: any) => Number(v ?? 0);

  const payments = doc.payments.map((p: any) => ({
    mode: p.paymentMode,
    amount: num(p.amount),
    direction: p.direction,
    referenceNo: p.referenceNo,
    paidAt: p.paidAt.toISOString(),
  }));

  const amountPaid = payments.reduce(
    (a: number, p: any) => a + (p.direction === "out" ? -p.amount : p.amount),
    0,
  );
  const grandTotal = num(doc.grandTotal);
  const cancelled = doc.status === "cancelled";

  return {
    id: String(doc.id),
    docType: doc.docType,
    docNumber: doc.docNumber,
    docDate: doc.docDate.toISOString(),
    dueDate: doc.dueDate?.toISOString() ?? null,
    createdAt: doc.createdAt.toISOString(),
    status: doc.status,
    paymentStatus: doc.paymentStatus,
    isInterstate: doc.isInterstate,
    notes: doc.notes,
    terms: doc.terms,
    cancelReason: doc.cancelReason,
    subtotal: num(doc.subtotal),
    discountTotal: num(doc.discountTotal),
    taxTotal: num(doc.taxTotal),
    roundOff: num(doc.roundOff),
    grandTotal,
    amountPaid: Math.round(amountPaid * 100) / 100,
    balanceDue: cancelled || !["sale_invoice", "pos_bill"].includes(doc.docType)
      ? 0
      : Math.max(0, Math.round((grandTotal - amountPaid) * 100) / 100),
    cashier: doc.creator?.name ?? null,
    business: {
      name: doc.business.name,
      phone: doc.business.phone,
      email: doc.business.email,
      gstin: doc.business.gstin,
      address: doc.business.address,
      state: doc.business.state,
      logoUrl: doc.business.logoUrl,
      gstEnabled: doc.business.settings?.gstEnabled ?? false,
      timezone: doc.business.settings?.timezone ?? "Asia/Kolkata",
    },
    party: doc.party
      ? {
          id: String(doc.party.id),
          name: doc.party.name,
          phone: doc.party.phone,
          gstin: doc.party.gstin,
          billingAddress: doc.party.billingAddress,
          state: doc.party.state,
        }
      : null,
    items: doc.items.map((i: any) => ({
      lineNo: i.lineNo,
      itemName: i.itemName,
      hsnCode: i.hsnCode,
      qty: num(i.qty),
      unitSymbol: i.unitSymbol,
      unitPrice: num(i.unitPrice),
      discountPct: num(i.discountPct),
      discountAmount: num(i.discountAmount),
      taxRatePct: num(i.taxRatePct),
      taxAmount: num(i.taxAmount),
      lineTotal: num(i.lineTotal),
      taxable: Math.round((num(i.lineTotal) - num(i.taxAmount)) * 100) / 100,
    })),
    payments,
  };
}
