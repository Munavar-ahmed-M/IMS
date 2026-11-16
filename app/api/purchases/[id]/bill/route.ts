import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { errorResponse, requireAuth, parseId } from "@/app/lib/pos-auth";
import { createPurchaseDocument, PurchaseError, type PurchaseDocumentInput } from "@/app/lib/purchase-document";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAuth(["owner", "manager"]);
    const sourceId = parseId((await context.params).id, "source document"); const body = await req.json() as Partial<PurchaseDocumentInput>;
    const source = await prisma.document.findFirst({
      where: { id: sourceId, businessId: auth.businessId, docType: { in: ["purchase_order", "goods_receipt"] }, status: { not: "cancelled" } },
      select: {
        id: true, docType: true, partyId: true,
        items: { select: { productId: true, qty: true, unitPrice: true, discountPct: true } },
        convertedTo: { select: { docType: true } },
      },
    });
    if (!source || !source.partyId) throw new PurchaseError("Source PO or GRN was not found", 404);
    if (source.docType === "purchase_order" && source.convertedTo.some((doc) => doc.docType === "goods_receipt")) throw new PurchaseError("Create the bill from a GRN to avoid duplicate stock", 409);
    const input: PurchaseDocumentInput = {
      partyId: String(source.partyId), convertedFromId: String(source.id), supplierBillNo: body.supplierBillNo,
      docDate: body.docDate, dueDate: body.dueDate, amountPaid: body.amountPaid, paymentMode: body.paymentMode,
      notes: body.notes, terms: body.terms, discountTotal: body.discountTotal,
      items: body.items?.length ? body.items : source.items.map((item) => ({
        productId: String(item.productId), quantity: Number(item.qty), unitPrice: Number(item.unitPrice), discountPct: Number(item.discountPct),
      })),
    };
    const billId = await prisma.$transaction((tx) => createPurchaseDocument(tx, auth.businessId, auth.userId, "purchase_bill", input), { timeout: 20_000, maxWait: 5_000 });
    return NextResponse.json({ success: true, id: String(billId) }, { status: 201 });
  } catch (error) {
    if (error instanceof PurchaseError) return NextResponse.json({ error: error.message }, { status: error.status });
    return errorResponse(error);
  }
}
