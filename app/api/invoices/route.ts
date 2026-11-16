import { unstable_rethrow } from "next/navigation";
import { NextResponse } from "next/server";
import { getAuth, requireAuth } from "@/app/lib/pos-auth";
import { loadInvoice } from "@/app/lib/invoice-data";
import { prisma } from "@/app/lib/prisma";
import {
  createSalesDocument,
  SALES_DOCUMENT_TYPES,
  SalesDocumentError,
  type CreateSalesDocumentInput,
  type SalesDocumentType,
} from "@/app/lib/sales-document";

const jsonSafe = (data: unknown) =>
  JSON.parse(
    JSON.stringify(data, (_, value) =>
      typeof value === "bigint"
        ? value.toString()
        : value && typeof value === "object" && value.constructor?.name === "Decimal"
          ? Number(value)
          : value,
    ),
  );

export async function GET(req: Request) {
  try {
    const auth = await getAuth();
    if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const requestedType = new URL(req.url).searchParams.get("type") ?? "sale_invoice";
    if (!SALES_DOCUMENT_TYPES.includes(requestedType as SalesDocumentType)) {
      return NextResponse.json({ error: "Invalid document type" }, { status: 400 });
    }

    const businessId = auth.businessId;
    const [documents, settings] = await Promise.all([
      prisma.document.findMany({
        where: { businessId, docType: requestedType },
        select: {
          id: true,
          docNumber: true,
          docDate: true,
          dueDate: true,
          status: true,
          paymentStatus: true,
          grandTotal: true,
          party: { select: { id: true, name: true, phone: true } },
          payments: { select: { amount: true, direction: true } },
        },
        orderBy: [{ docDate: "desc" }, { createdAt: "desc" }],
      }),
      prisma.businessSetting.findUnique({
        where: { businessId },
        select: { gstEnabled: true, roundOffTotal: true },
      }),
    ]);

    return NextResponse.json({
      success: true,
      config: {
        gstEnabled: settings?.gstEnabled ?? false,
        roundOffTotal: settings?.roundOffTotal ?? true,
      },
      documents: jsonSafe(
        documents.map(({ payments, ...document }) => {
          const amountPaid = payments.reduce(
            (total, payment) =>
              total +
              (payment.direction === "out"
                ? -Number(payment.amount)
                : Number(payment.amount)),
            0,
          );
          return {
            ...document,
            amountPaid: Math.round(amountPaid * 100) / 100,
            balanceDue:
              document.status === "cancelled"
                ? 0
                : Math.max(
                    0,
                    Math.round((Number(document.grandTotal) - amountPaid) * 100) / 100,
                  ),
          };
        }),
      ),
    });
  } catch (error) {
    unstable_rethrow(error);
    console.error("Fetch invoices error:", error);
    return NextResponse.json({ error: "Could not load sales documents" }, { status: 500 });
  }
}

export async function POST(req: Request) {
  try {
    const auth = await requireAuth(["owner", "manager", "cashier"]);

    const input = (await req.json()) as CreateSalesDocumentInput;
    const businessId = auth.businessId;
    const userId = auth.userId;
    const invoice = await prisma.$transaction(
      async (tx) => {
        const documentId = await createSalesDocument(tx, businessId, userId, input);
        return loadInvoice(tx, businessId, documentId);
      },
      { timeout: 20_000, maxWait: 5_000 },
    );
    if (!invoice) throw new SalesDocumentError("Could not load the saved document", 500);

    return NextResponse.json({ success: true, document: invoice }, { status: 201 });
  } catch (error) {
    unstable_rethrow(error);
    console.error("Create invoice error:", error);
    const status = error instanceof SalesDocumentError ? error.status : 500;
    const message =
      error instanceof SalesDocumentError ? error.message : "Could not save the document";
    return NextResponse.json({ error: message }, { status });
  }
}
