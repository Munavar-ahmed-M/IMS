import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import { requireAuth } from "@/app/lib/pos-auth";
import { loadInvoice } from "@/app/lib/invoice-data";
import { prisma } from "@/app/lib/prisma";
import { createSalesDocument, SalesDocumentError } from "@/app/lib/sales-document";

export async function POST(req: Request) {
  try {
    const auth = await requireAuth(["owner", "manager", "cashier"]);

    const { quotationId } = (await req.json()) as { quotationId?: string };
    if (!quotationId) throw new SalesDocumentError("Quotation ID is required");

    const businessId = auth.businessId;
    const userId = auth.userId;
    const invoice = await prisma.$transaction(
      async (tx) => {
        const quotation = await tx.document.findFirst({
          where: { id: BigInt(quotationId), businessId, docType: "quotation" },
          include: { items: { orderBy: { lineNo: "asc" } } },
        });
        if (!quotation) throw new SalesDocumentError("Quotation not found", 404);
        if (quotation.status === "converted") {
          throw new SalesDocumentError("Quotation is already converted", 409);
        }

        const storedItemDiscount = quotation.items.reduce(
          (total, item) => total + Number(item.discountAmount),
          0,
        );
        const lineDiscountFromRates = quotation.items.reduce(
          (total, item) =>
            total +
            (Number(item.qty) *
              Number(item.unitPrice) *
              Number(item.discountPct)) /
              100,
          0,
        );
        const storedDocumentDiscount = Number(quotation.discountTotal);
        const usesCombinedDiscount =
          Math.abs(storedItemDiscount - storedDocumentDiscount) < 0.02;
        const additionalDiscount = usesCombinedDiscount
          ? Math.max(0, storedDocumentDiscount - lineDiscountFromRates)
          : storedDocumentDiscount;

        const documentId = await createSalesDocument(tx, businessId, userId, {
          docType: "sale_invoice",
          partyId: String(quotation.partyId),
          docDate: new Date().toISOString().slice(0, 10),
          dueDate: quotation.dueDate?.toISOString().slice(0, 10),
          items: quotation.items.map((item) => ({
            productId: String(item.productId),
            quantity: Number(item.qty),
            salePrice: Number(item.unitPrice),
            discountPct: Number(item.discountPct),
          })),
          discountTotal: additionalDiscount,
          notes: quotation.notes,
          terms: quotation.terms,
          convertedFromId: String(quotation.id),
        });
        return loadInvoice(tx, businessId, documentId);
      },
      { timeout: 20_000, maxWait: 5_000 },
    );
    if (!invoice) throw new SalesDocumentError("Could not load the invoice", 500);
    return NextResponse.json({ success: true, document: invoice }, { status: 201 });
  } catch (error) {
    unstable_rethrow(error);
    console.error("Convert quotation error:", error);
    const status = error instanceof SalesDocumentError ? error.status : 500;
    const message =
      error instanceof SalesDocumentError ? error.message : "Could not convert quotation";
    return NextResponse.json({ error: message }, { status });
  }
}
