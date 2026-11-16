import type { Prisma } from "@/app/generated/prisma/client";
import { calcBill, isInterstateSupply, round2 } from "@/app/lib/gst";

export const SALES_DOCUMENT_TYPES = [
  "sale_invoice",
  "quotation",
  "sale_return",
] as const;

export type SalesDocumentType = (typeof SALES_DOCUMENT_TYPES)[number];

export interface SalesLineInput {
  id?: string;
  productId?: string;
  quantity: number | string;
  salePrice: number | string;
  discountPct?: number | string;
}

export interface CreateSalesDocumentInput {
  docType: SalesDocumentType;
  partyId: string;
  docDate?: string | null;
  dueDate?: string | null;
  items: SalesLineInput[];
  discountTotal?: number | string;
  amountPaid?: number | string;
  paymentMode?: string;
  notes?: string | null;
  terms?: string | null;
  convertedFromId?: string | null;
}

export class SalesDocumentError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

const toFinite = (value: unknown, label: string) => {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new SalesDocumentError(`${label} is invalid`);
  return number;
};

const parseDate = (value: string | null | undefined, label: string) => {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new SalesDocumentError(`${label} is invalid`);
  return date;
};

export async function createSalesDocument(
  tx: Prisma.TransactionClient,
  businessId: bigint,
  userId: bigint,
  input: CreateSalesDocumentInput,
) {
  if (!SALES_DOCUMENT_TYPES.includes(input.docType)) {
    throw new SalesDocumentError("Invalid document type");
  }
  if (!input.partyId) throw new SalesDocumentError("Select a customer");
  if (!Array.isArray(input.items) || input.items.length === 0) {
    throw new SalesDocumentError("Add at least one item");
  }

  const partyId = BigInt(input.partyId);
  const [business, settings, party] = await Promise.all([
    tx.business.findUnique({ where: { id: businessId }, select: { state: true } }),
    tx.businessSetting.findUnique({ where: { businessId } }),
    tx.party.findFirst({
      where: { id: partyId, businessId, isActive: true },
      select: { id: true, state: true },
    }),
  ]);
  if (!business) throw new SalesDocumentError("Business not found", 404);
  if (!party) throw new SalesDocumentError("Customer not found", 404);

  const productIds = input.items.map((item, index) => {
    const id = item.productId ?? item.id;
    if (!id) throw new SalesDocumentError(`Item ${index + 1} has no product`);
    return BigInt(id);
  });
  const products = await tx.product.findMany({
    where: { businessId, id: { in: productIds }, isActive: true },
    include: { unit: true, taxRate: true },
  });
  const productsById = new Map(products.map((product) => [product.id, product]));
  if (products.length !== new Set(productIds).size) {
    throw new SalesDocumentError("One or more products are unavailable");
  }

  const normalizedLines = input.items.map((item, index) => {
    const productId = productIds[index];
    const product = productsById.get(productId)!;
    const quantity = toFinite(item.quantity, `${product.name} quantity`);
    const salePrice = toFinite(item.salePrice, `${product.name} rate`);
    const discountPct = toFinite(item.discountPct ?? 0, `${product.name} discount`);
    if (quantity <= 0) throw new SalesDocumentError(`${product.name} quantity must be above zero`);
    if (salePrice < 0) throw new SalesDocumentError(`${product.name} rate cannot be negative`);
    if (discountPct < 0 || discountPct > 100) {
      throw new SalesDocumentError(`${product.name} discount must be between 0 and 100`);
    }
    return { product, quantity, salePrice, discountPct };
  });

  const discountTotal = toFinite(input.discountTotal ?? 0, "Additional discount");
  const amountPaid = toFinite(input.amountPaid ?? 0, "Payment received");
  if (discountTotal < 0) throw new SalesDocumentError("Additional discount cannot be negative");
  if (amountPaid < 0) throw new SalesDocumentError("Payment received cannot be negative");
  if (input.docType !== "sale_invoice" && amountPaid > 0) {
    throw new SalesDocumentError("Payments can only be recorded against invoices");
  }

  const gstEnabled = settings?.gstEnabled ?? false;
  const calculated = calcBill(
    normalizedLines.map(({ product, quantity, salePrice, discountPct }) => ({
      qty: quantity,
      unitPrice: salePrice,
      discountPct,
      taxRatePct: gstEnabled ? Number(product.taxRate?.ratePct ?? 0) : 0,
      priceIncludesTax: product.priceIncludesTax,
    })),
    {
      billDiscount: { type: "amount", value: discountTotal },
      roundOff: settings?.roundOffTotal ?? true,
    },
  );
  if (amountPaid > calculated.grandTotal) {
    throw new SalesDocumentError("Payment received cannot exceed the document total");
  }

  const docDate = parseDate(input.docDate, "Document date") ?? new Date();
  const dueDate = parseDate(input.dueDate, "Due date");
  if (dueDate && dueDate < docDate) {
    throw new SalesDocumentError("Due date cannot be before the document date");
  }

  let convertedFromId: bigint | null = null;
  if (input.convertedFromId) {
    convertedFromId = BigInt(input.convertedFromId);
    const quotation = await tx.document.findFirst({
      where: { id: convertedFromId, businessId, docType: "quotation" },
      select: { id: true },
    });
    if (!quotation) throw new SalesDocumentError("Source quotation not found", 404);
    const existingConversion = await tx.document.findFirst({
      where: { businessId, convertedFromId, docType: "sale_invoice" },
      select: { id: true },
    });
    if (existingConversion) throw new SalesDocumentError("Quotation is already converted", 409);
  }

  const prefixes: Record<SalesDocumentType, string> = {
    sale_invoice: "INV-",
    quotation: "QT-",
    sale_return: "CN-",
  };
  const sequence = await tx.documentSequence.upsert({
    where: { businessId_docType: { businessId, docType: input.docType } },
    create: {
      businessId,
      docType: input.docType,
      prefix: prefixes[input.docType],
      nextNumber: BigInt(2),
    },
    update: { nextNumber: { increment: BigInt(1) } },
  });
  const docNumber = `${sequence.prefix}${String(sequence.nextNumber - BigInt(1)).padStart(6, "0")}`;
  const paymentStatus =
    input.docType !== "sale_invoice"
      ? "UNPAID"
      : amountPaid >= calculated.grandTotal
        ? "PAID"
        : amountPaid > 0
          ? "PARTIAL"
          : "UNPAID";

  const document = await tx.document.create({
    data: {
      businessId,
      docType: input.docType,
      docNumber,
      docDate,
      dueDate,
      partyId,
      status: "confirmed",
      paymentStatus,
      convertedFromId,
      isInterstate:
        gstEnabled && isInterstateSupply(business.state, party.state),
      subtotal: calculated.subtotal,
      discountTotal: calculated.discountTotal,
      taxTotal: calculated.taxTotal,
      roundOff: calculated.roundOff,
      grandTotal: calculated.grandTotal,
      notes: input.notes?.trim() || null,
      terms: input.terms?.trim() || settings?.invoiceTerms || null,
      createdBy: userId,
      items: {
        create: normalizedLines.map((line, index) => ({
          businessId,
          lineNo: index + 1,
          productId: line.product.id,
          itemName: line.product.name,
          hsnCode: line.product.hsnCode,
          qty: line.quantity,
          unitSymbol: line.product.unit.symbol,
          unitPrice: line.salePrice,
          discountPct: line.discountPct,
          discountAmount: calculated.lines[index].discountAmount,
          taxRatePct: gstEnabled ? Number(line.product.taxRate?.ratePct ?? 0) : 0,
          taxAmount: calculated.lines[index].taxAmount,
          lineTotal: calculated.lines[index].lineTotal,
          costPrice: line.product.costPrice,
        })),
      },
    },
    select: { id: true },
  });

  if (amountPaid > 0) {
    await tx.payment.create({
      data: {
        businessId,
        partyId,
        documentId: document.id,
        direction: "in",
        amount: round2(amountPaid),
        paymentMode: input.paymentMode || "cash",
        createdBy: userId,
      },
    });
  }

  if (input.docType === "sale_invoice" || input.docType === "sale_return") {
    const isReturn = input.docType === "sale_return";
    const changes = new Map<bigint, number>();
    for (const line of normalizedLines) {
      if (!line.product.trackStock || line.product.itemType === "service") continue;
      const quantityChange = isReturn ? line.quantity : -line.quantity;
      await tx.stockMovement.create({
        data: {
          businessId,
          productId: line.product.id,
          movementType: isReturn ? "sale_return" : "sale",
          qtyChange: quantityChange,
          unitCost: line.product.costPrice,
          documentId: document.id,
          createdBy: userId,
          reason: `${isReturn ? "Credit Note" : "Tax Invoice"} #${docNumber}`,
        },
      });
      changes.set(
        line.product.id,
        (changes.get(line.product.id) ?? 0) + quantityChange,
      );
    }

    for (const [productId, quantityChange] of changes) {
      const level = await tx.stockLevel.upsert({
        where: { businessId_productId: { businessId, productId } },
        update: { qtyOnHand: { increment: quantityChange } },
        create: { businessId, productId, qtyOnHand: quantityChange },
      });
      if (!(settings?.allowNegativeStock ?? true) && Number(level.qtyOnHand) < 0) {
        throw new SalesDocumentError(
          `Not enough stock for ${productsById.get(productId)?.name ?? "this product"}`,
          409,
        );
      }
    }
  }

  if (convertedFromId) {
    await tx.document.update({
      where: { id: convertedFromId },
      data: { status: "converted" },
    });
  }

  const auditActions: Record<SalesDocumentType, string> = {
    sale_invoice: convertedFromId ? "sales.quotation.converted" : "sales.invoice.created",
    quotation: "sales.quotation.created",
    sale_return: "sales.return.created",
  };
  await tx.auditLog.create({
    data: {
      businessId,
      userId,
      action: auditActions[input.docType],
      entityType: "document",
      entityId: document.id,
      newValues: {
        docNumber,
        documentType: input.docType,
        partyId: String(partyId),
        grandTotal: calculated.grandTotal,
        paymentStatus,
        convertedFromId: convertedFromId ? String(convertedFromId) : null,
        lines: normalizedLines.length,
      },
    },
  });

  return document.id;
}
