import type { Prisma } from "@/app/generated/prisma/client";
import { calcBill, isInterstateSupply, round2 } from "@/app/lib/gst";

export class PurchaseError extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export interface PurchaseLineInput {
  productId: string;
  quantity: number | string;
  unitPrice: number | string;
  discountPct?: number | string;
}
export interface PurchaseDocumentInput {
  partyId: string;
  docDate?: string;
  dueDate?: string;
  supplierBillNo?: string;
  items: PurchaseLineInput[];
  discountTotal?: number | string;
  amountPaid?: number | string;
  paymentMode?: string;
  notes?: string;
  terms?: string;
  convertedFromId?: string;
}

const numberValue = (value: unknown, label: string) => {
  const number = Number(value);
  if (!Number.isFinite(number)) throw new PurchaseError(`${label} is invalid`);
  return number;
};
const dateValue = (value: string | undefined, label: string) => {
  if (!value) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new PurchaseError(`${label} is invalid`);
  return date;
};

async function nextDocumentNumber(tx: Prisma.TransactionClient, businessId: bigint, docType: string) {
  const prefixes: Record<string, string> = {
    purchase_order: "PO-", goods_receipt: "GRN-", purchase_bill: "PB-", purchase_return: "DN-",
  };
  const sequence = await tx.documentSequence.upsert({
    where: { businessId_docType: { businessId, docType } },
    create: { businessId, docType, prefix: prefixes[docType] ?? "", nextNumber: BigInt(2) },
    update: { nextNumber: { increment: BigInt(1) } },
  });
  return `${sequence.prefix}${String(sequence.nextNumber - BigInt(1)).padStart(6, "0")}`;
}

async function normalizeLines(tx: Prisma.TransactionClient, businessId: bigint, input: PurchaseDocumentInput) {
  if (!Array.isArray(input.items) || !input.items.length) throw new PurchaseError("Add at least one item");
  const ids = input.items.map((item) => {
    try { return BigInt(item.productId); } catch { throw new PurchaseError("One or more products are invalid"); }
  });
  if (new Set(ids).size !== ids.length) throw new PurchaseError("Combine duplicate products into a single line");
  const products = await tx.product.findMany({
    where: { businessId, id: { in: ids }, isActive: true }, include: { unit: true, taxRate: true, stockLevels: { where: { businessId } } },
  });
  if (products.length !== ids.length) throw new PurchaseError("One or more products are unavailable");
  const map = new Map(products.map((product) => [product.id, product]));
  const lines = input.items.map((item, index) => {
    const product = map.get(ids[index])!;
    const quantity = numberValue(item.quantity, `${product.name} quantity`);
    const unitPrice = numberValue(item.unitPrice, `${product.name} rate`);
    const discountPct = numberValue(item.discountPct ?? 0, `${product.name} discount`);
    if (quantity <= 0) throw new PurchaseError(`${product.name} quantity must be above zero`);
    if (unitPrice < 0) throw new PurchaseError(`${product.name} rate cannot be negative`);
    if (discountPct < 0 || discountPct > 100) throw new PurchaseError(`${product.name} discount must be between 0 and 100`);
    return { product, quantity, unitPrice, discountPct };
  });
  return lines;
}

export async function createPurchaseDocument(
  tx: Prisma.TransactionClient,
  businessId: bigint,
  userId: bigint,
  docType: "purchase_order" | "purchase_bill",
  input: PurchaseDocumentInput,
) {
  let partyId: bigint;
  try { partyId = BigInt(input.partyId); } catch { throw new PurchaseError("Select a supplier"); }
  const [business, settings, supplier] = await Promise.all([
    tx.business.findUnique({ where: { id: businessId }, select: { state: true } }),
    tx.businessSetting.findUnique({ where: { businessId } }),
    tx.party.findFirst({ where: { id: partyId, businessId, isActive: true, partyType: "supplier" }, select: { id: true, state: true } }),
  ]);
  if (!business || !supplier) throw new PurchaseError("Supplier was not found", 404);
  const lines = await normalizeLines(tx, businessId, input);
  const discountTotal = numberValue(input.discountTotal ?? 0, "Additional discount");
  const amountPaid = numberValue(input.amountPaid ?? 0, "Payment made");
  if (discountTotal < 0 || amountPaid < 0) throw new PurchaseError("Discount and payment cannot be negative");
  if (docType === "purchase_order" && amountPaid > 0) throw new PurchaseError("Payments cannot be recorded against purchase orders");
  const gstEnabled = settings?.gstEnabled ?? false;
  const calculation = calcBill(lines.map((line) => ({
    qty: line.quantity, unitPrice: line.unitPrice, discountPct: line.discountPct,
    taxRatePct: gstEnabled ? Number(line.product.taxRate?.ratePct ?? 0) : 0, priceIncludesTax: false,
  })), { billDiscount: { type: "amount", value: discountTotal }, roundOff: settings?.roundOffTotal ?? true });
  if (amountPaid > calculation.grandTotal) throw new PurchaseError("Payment cannot exceed the bill total");

  const docDate = dateValue(input.docDate, "Document date") ?? new Date();
  const dueDate = dateValue(input.dueDate, "Due date");
  if (dueDate && dueDate < docDate) throw new PurchaseError("Due date cannot be before the document date");
  const supplierBillNo = input.supplierBillNo?.trim() || null;
  if (docType === "purchase_bill" && !supplierBillNo) throw new PurchaseError("Supplier bill number is required");
  if (supplierBillNo) {
    const duplicate = await tx.document.findFirst({ where: { businessId, docType: "purchase_bill", supplierBillNo }, select: { id: true } });
    if (duplicate) throw new PurchaseError("This supplier bill number is already recorded", 409);
  }
  let convertedFromId: bigint | null = null;
  if (input.convertedFromId) {
    try { convertedFromId = BigInt(input.convertedFromId); } catch { throw new PurchaseError("Source document is invalid"); }
    const source = await tx.document.findFirst({
      where: { id: convertedFromId, businessId, partyId, docType: { in: ["purchase_order", "goods_receipt"] } },
      select: { id: true, status: true },
    });
    if (!source) throw new PurchaseError("Source PO or GRN was not found", 404);
    const existingBill = await tx.document.findFirst({ where: { businessId, docType: "purchase_bill", convertedFromId }, select: { id: true } });
    if (existingBill) throw new PurchaseError("This source document is already billed", 409);
  }

  const docNumber = await nextDocumentNumber(tx, businessId, docType);
  const paymentStatus = docType === "purchase_bill"
    ? amountPaid >= calculation.grandTotal ? "PAID" : amountPaid > 0 ? "PARTIAL" : "UNPAID"
    : "UNPAID";
  const document = await tx.document.create({
    data: {
      businessId, docType, docNumber, docDate, dueDate, partyId,
      status: docType === "purchase_order" ? "draft" : "confirmed", paymentStatus,
      convertedFromId, supplierBillNo,
      isInterstate: gstEnabled && isInterstateSupply(business.state, supplier.state),
      subtotal: calculation.subtotal, discountTotal: calculation.discountTotal, taxTotal: calculation.taxTotal,
      roundOff: calculation.roundOff, grandTotal: calculation.grandTotal,
      notes: input.notes?.trim() || null, terms: input.terms?.trim() || settings?.invoiceTerms || null, createdBy: userId,
      items: { create: lines.map((line, index) => ({
        businessId, lineNo: index + 1, productId: line.product.id, itemName: line.product.name,
        hsnCode: line.product.hsnCode, qty: line.quantity, unitSymbol: line.product.unit.symbol,
        unitPrice: line.unitPrice, discountPct: line.discountPct, discountAmount: calculation.lines[index].discountAmount,
        taxRatePct: gstEnabled ? Number(line.product.taxRate?.ratePct ?? 0) : 0,
        taxAmount: calculation.lines[index].taxAmount, lineTotal: calculation.lines[index].lineTotal,
        costPrice: line.unitPrice,
      })) },
    },
    include: { items: true },
  });

  if (docType === "purchase_bill") {
    for (let index = 0; index < lines.length; index += 1) {
      const line = lines[index];
      const item = document.items[index];
      if (!line.product.trackStock || line.product.itemType === "service") continue;
      const oldQty = Number(line.product.stockLevels[0]?.qtyOnHand ?? 0);
      const oldCost = Number(line.product.costPrice);
      const landedUnitCost = round2(calculation.lines[index].taxable / line.quantity);
      const newCost = oldQty + line.quantity > 0
        ? round2(((Math.max(0, oldQty) * oldCost) + (line.quantity * landedUnitCost)) / (Math.max(0, oldQty) + line.quantity))
        : landedUnitCost;
      await tx.stockMovement.create({ data: {
        businessId, productId: line.product.id, movementType: "purchase_in", qtyChange: line.quantity,
        unitCost: landedUnitCost, documentId: document.id, documentItemId: item.id, createdBy: userId,
        reason: `Purchase Bill #${docNumber}`,
      } });
      await tx.stockLevel.upsert({
        where: { businessId_productId: { businessId, productId: line.product.id } },
        update: { qtyOnHand: { increment: line.quantity } },
        create: { businessId, productId: line.product.id, qtyOnHand: line.quantity },
      });
      await tx.product.update({ where: { id: line.product.id }, data: { costPrice: newCost } });
    }
    if (amountPaid > 0) {
      await tx.payment.create({ data: {
        businessId, partyId, documentId: document.id, direction: "out", amount: round2(amountPaid),
        paymentMode: input.paymentMode || "bank_transfer", createdBy: userId,
      } });
    }
    if (convertedFromId) await tx.document.update({ where: { id: convertedFromId }, data: { status: "billed" } });
  }
  await tx.auditLog.create({ data: {
    businessId, userId, action: docType === "purchase_order" ? "purchase.order.created" : "purchase.bill.created",
    entityType: "document", entityId: document.id,
    newValues: { docType, docNumber, supplierId: String(partyId), grandTotal: calculation.grandTotal, convertedFromId: convertedFromId ? String(convertedFromId) : null },
  } });
  return document.id;
}

export async function receivePurchaseOrder(
  tx: Prisma.TransactionClient, businessId: bigint, userId: bigint, orderId: bigint,
  linesInput: { itemId: string; quantity: number | string }[], notes?: string,
) {
  const order = await tx.document.findFirst({
    where: { id: orderId, businessId, docType: "purchase_order" }, include: { items: { include: { product: true } } },
  });
  if (!order) throw new PurchaseError("Purchase order was not found", 404);
  if (!["sent", "partially_fulfilled"].includes(order.status)) throw new PurchaseError("Send the purchase order before receiving stock", 409);
  if (!Array.isArray(linesInput) || !linesInput.length) throw new PurchaseError("Enter at least one received quantity");
  const inputMap = new Map(linesInput.map((line) => [line.itemId, numberValue(line.quantity, "Received quantity")]));
  const received = order.items.flatMap((item) => {
    const quantity = inputMap.get(String(item.id)) ?? 0;
    if (quantity < 0) throw new PurchaseError("Received quantity cannot be negative");
    const remaining = Number(item.qty) - Number(item.receivedQty);
    if (quantity > remaining + 0.0001) throw new PurchaseError(`${item.itemName}: received quantity exceeds ${remaining}`);
    return quantity > 0 ? [{ item, quantity }] : [];
  });
  if (!received.length) throw new PurchaseError("Enter a received quantity above zero");
  const ratioLines = received.map(({ item, quantity }) => ({
    subtotal: (Number(item.lineTotal) - Number(item.taxAmount)) * quantity / Number(item.qty),
    tax: Number(item.taxAmount) * quantity / Number(item.qty), line: Number(item.lineTotal) * quantity / Number(item.qty),
  }));
  const docNumber = await nextDocumentNumber(tx, businessId, "goods_receipt");
  const receipt = await tx.document.create({ data: {
    businessId, docType: "goods_receipt", docNumber, docDate: new Date(), partyId: order.partyId,
    status: "received", convertedFromId: order.id, isInterstate: order.isInterstate,
    subtotal: round2(ratioLines.reduce((sum, row) => sum + row.subtotal, 0)), discountTotal: 0,
    taxTotal: round2(ratioLines.reduce((sum, row) => sum + row.tax, 0)), roundOff: 0,
    grandTotal: round2(ratioLines.reduce((sum, row) => sum + row.line, 0)), notes: notes?.trim() || null,
    createdBy: userId,
    items: { create: received.map(({ item, quantity }, index) => ({
      businessId, lineNo: index + 1, productId: item.productId, itemName: item.itemName, hsnCode: item.hsnCode,
      qty: quantity, unitSymbol: item.unitSymbol, unitPrice: item.unitPrice, discountPct: item.discountPct,
      discountAmount: Number(item.discountAmount) * quantity / Number(item.qty), taxRatePct: item.taxRatePct,
      taxAmount: ratioLines[index].tax, lineTotal: ratioLines[index].line, costPrice: item.costPrice,
    })) },
  }, include: { items: true } });
  for (const { item, quantity } of received) {
    await tx.documentItem.update({ where: { id: item.id }, data: { receivedQty: { increment: quantity } } });
  }
  const completed = order.items.every((item) => {
    const added = inputMap.get(String(item.id)) ?? 0;
    return Number(item.receivedQty) + added >= Number(item.qty) - 0.0001;
  });
  await tx.document.update({ where: { id: order.id }, data: { status: completed ? "completed" : "partially_fulfilled" } });
  await tx.auditLog.create({ data: {
    businessId, userId, action: "purchase.grn.created", entityType: "document", entityId: receipt.id,
    newValues: { docNumber, purchaseOrderId: String(order.id), lines: received.length, status: completed ? "completed" : "partially_fulfilled" },
  } });
  return receipt.id;
}

export async function returnPurchaseBill(
  tx: Prisma.TransactionClient, businessId: bigint, userId: bigint, billId: bigint,
  linesInput: { itemId: string; quantity: number | string }[], reason?: string,
) {
  const [bill, settings] = await Promise.all([
    tx.document.findFirst({ where: { id: billId, businessId, docType: "purchase_bill", status: { not: "cancelled" } }, include: { items: { include: { product: true } } } }),
    tx.businessSetting.findUnique({ where: { businessId } }),
  ]);
  if (!bill) throw new PurchaseError("Purchase bill was not found", 404);
  const inputMap = new Map(linesInput.map((line) => [line.itemId, numberValue(line.quantity, "Return quantity")]));
  const returned = bill.items.flatMap((item) => {
    const quantity = inputMap.get(String(item.id)) ?? 0;
    const remaining = Number(item.qty) - Number(item.returnedQty);
    if (quantity < 0 || quantity > remaining + 0.0001) throw new PurchaseError(`${item.itemName}: return quantity exceeds ${remaining}`);
    return quantity > 0 ? [{ item, quantity }] : [];
  });
  if (!returned.length) throw new PurchaseError("Enter at least one return quantity");
  const values = returned.map(({ item, quantity }) => ({
    subtotal: (Number(item.lineTotal) - Number(item.taxAmount)) * quantity / Number(item.qty),
    tax: Number(item.taxAmount) * quantity / Number(item.qty), line: Number(item.lineTotal) * quantity / Number(item.qty),
  }));
  const docNumber = await nextDocumentNumber(tx, businessId, "purchase_return");
  const debit = await tx.document.create({ data: {
    businessId, docType: "purchase_return", docNumber, docDate: new Date(), partyId: bill.partyId,
    status: "confirmed", convertedFromId: bill.id, isInterstate: bill.isInterstate,
    subtotal: round2(values.reduce((sum, row) => sum + row.subtotal, 0)), discountTotal: 0,
    taxTotal: round2(values.reduce((sum, row) => sum + row.tax, 0)), roundOff: 0,
    grandTotal: round2(values.reduce((sum, row) => sum + row.line, 0)), notes: reason?.trim() || "Purchase return",
    createdBy: userId,
    items: { create: returned.map(({ item, quantity }, index) => ({
      businessId, lineNo: index + 1, productId: item.productId, itemName: item.itemName, hsnCode: item.hsnCode,
      qty: quantity, unitSymbol: item.unitSymbol, unitPrice: item.unitPrice, discountPct: item.discountPct,
      discountAmount: Number(item.discountAmount) * quantity / Number(item.qty), taxRatePct: item.taxRatePct,
      taxAmount: values[index].tax, lineTotal: values[index].line, costPrice: item.costPrice,
    })) },
  }, include: { items: true } });
  for (let index = 0; index < returned.length; index += 1) {
    const { item, quantity } = returned[index];
    await tx.documentItem.update({ where: { id: item.id }, data: { returnedQty: { increment: quantity } } });
    if (!item.product.trackStock || item.product.itemType === "service") continue;
    const level = await tx.stockLevel.upsert({
      where: { businessId_productId: { businessId, productId: item.productId } },
      update: { qtyOnHand: { decrement: quantity } }, create: { businessId, productId: item.productId, qtyOnHand: -quantity },
    });
    if (!(settings?.allowNegativeStock ?? true) && Number(level.qtyOnHand) < 0) throw new PurchaseError(`Not enough stock to return ${item.itemName}`, 409);
    await tx.stockMovement.create({ data: {
      businessId, productId: item.productId, movementType: "purchase_return", qtyChange: -quantity,
      unitCost: item.costPrice ?? item.unitPrice, documentId: debit.id, documentItemId: debit.items[index].id,
      createdBy: userId, reason: `Debit Note #${docNumber}`,
    } });
  }
  await tx.auditLog.create({ data: {
    businessId, userId, action: "purchase.return.created", entityType: "document", entityId: debit.id,
    newValues: { docNumber, purchaseBillId: String(bill.id), amount: Number(debit.grandTotal), reason: reason ?? null },
  } });
  return debit.id;
}
