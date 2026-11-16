import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { errorResponse, requireAuth } from "@/app/lib/pos-auth";
import { createPurchaseDocument, PurchaseError, type PurchaseDocumentInput } from "@/app/lib/purchase-document";

const jsonSafe = (value: unknown) => JSON.parse(JSON.stringify(value, (_, item) =>
  typeof item === "bigint" ? item.toString() : item && typeof item === "object" && item.constructor?.name === "Decimal" ? Number(item) : item,
));

export async function GET() {
  try {
    const auth = await requireAuth(["owner", "manager", "stock_keeper"]);
    const monthStart = new Date(); monthStart.setDate(1); monthStart.setHours(0, 0, 0, 0);
    const [documents, suppliers, products, settings] = await Promise.all([
      prisma.document.findMany({
        where: { businessId: auth.businessId, docType: { in: ["purchase_order", "goods_receipt", "purchase_bill", "purchase_return"] } },
        select: {
          id: true, docType: true, docNumber: true, docDate: true, dueDate: true, status: true,
          paymentStatus: true, supplierBillNo: true, subtotal: true, taxTotal: true, grandTotal: true,
          notes: true, convertedFromId: true, createdAt: true,
          party: { select: { id: true, name: true, phone: true, gstin: true } },
          convertedFrom: { select: { id: true, docType: true, docNumber: true } },
          convertedTo: { select: { id: true, docType: true, docNumber: true, status: true } },
          payments: { select: { amount: true, direction: true } },
          items: {
            orderBy: { lineNo: "asc" },
            select: {
              id: true, lineNo: true, productId: true, itemName: true, hsnCode: true, qty: true,
              receivedQty: true, returnedQty: true, unitSymbol: true, unitPrice: true, discountPct: true,
              taxRatePct: true, taxAmount: true, lineTotal: true,
              product: { select: { sku: true, trackStock: true } },
            },
          },
        },
        orderBy: [{ docDate: "desc" }, { createdAt: "desc" }],
      }),
      prisma.party.findMany({
        where: { businessId: auth.businessId, isActive: true, partyType: "supplier" },
        select: { id: true, name: true, phone: true, gstin: true, state: true }, orderBy: { name: "asc" },
      }),
      prisma.product.findMany({
        where: { businessId: auth.businessId, isActive: true },
        select: {
          id: true, name: true, sku: true, hsnCode: true, costPrice: true, trackStock: true, itemType: true,
          unit: { select: { symbol: true } }, taxRate: { select: { ratePct: true } },
          stockLevels: { where: { businessId: auth.businessId }, select: { qtyOnHand: true } },
        }, orderBy: { name: "asc" },
      }),
      prisma.businessSetting.findUnique({ where: { businessId: auth.businessId }, select: { gstEnabled: true, roundOffTotal: true } }),
    ]);

    const shaped = documents.map(({ payments, ...document }) => {
      const amountPaid = payments.reduce((sum, row) => sum + (row.direction === "out" ? Number(row.amount) : -Number(row.amount)), 0);
      return { ...document, amountPaid, balanceDue: document.docType === "purchase_bill" ? Math.max(0, Number(document.grandTotal) - amountPaid) : 0 };
    });
    const purchaseOrders = shaped.filter((doc) => doc.docType === "purchase_order");
    const bills = shaped.filter((doc) => doc.docType === "purchase_bill");
    const monthSpend = bills.filter((doc) => new Date(doc.docDate) >= monthStart && doc.status !== "cancelled").reduce((sum, doc) => sum + Number(doc.grandTotal), 0);
    return NextResponse.json(jsonSafe({
      summary: {
        openOrders: purchaseOrders.filter((doc) => ["draft", "sent", "partially_fulfilled"].includes(doc.status)).length,
        awaitingReceipt: purchaseOrders.filter((doc) => ["sent", "partially_fulfilled"].includes(doc.status)).length,
        unpaidBills: bills.filter((doc) => doc.paymentStatus !== "PAID" && doc.status !== "cancelled").length,
        monthSpend,
      },
      documents: shaped, suppliers,
      products: products.map((product) => ({ ...product, qtyOnHand: Number(product.stockLevels[0]?.qtyOnHand ?? 0), stockLevels: undefined })),
      config: { gstEnabled: settings?.gstEnabled ?? false, roundOffTotal: settings?.roundOffTotal ?? true },
    }));
  } catch (error) { return errorResponse(error); }
}

export async function POST(req: Request) {
  try {
    const auth = await requireAuth(["owner", "manager", "stock_keeper"]);
    const body = await req.json() as PurchaseDocumentInput & { docType?: string };
    if (!body.docType || !["purchase_order", "purchase_bill"].includes(body.docType)) throw new PurchaseError("Invalid purchase document type");
    if (body.docType === "purchase_bill" && auth.role === "stock_keeper") throw new PurchaseError("Supplier bills require an owner or manager", 403);
    const id = await prisma.$transaction((tx) => createPurchaseDocument(tx, auth.businessId, auth.userId, body.docType as "purchase_order" | "purchase_bill", body), { timeout: 20_000, maxWait: 5_000 });
    return NextResponse.json({ success: true, id: String(id) }, { status: 201 });
  } catch (error) {
    if (error instanceof PurchaseError) return NextResponse.json({ error: error.message }, { status: error.status });
    return errorResponse(error);
  }
}
