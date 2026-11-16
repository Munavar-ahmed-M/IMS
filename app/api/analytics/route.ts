import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { errorResponse, requireAuth } from "@/app/lib/pos-auth";
import { round2 } from "@/app/lib/gst";

const SALES_TYPES = ["sale_invoice", "pos_bill", "sale_return"];
const rangeOptions = new Set([7, 30, 90, 365]);
const dateOnly = (date: Date) => date.toISOString().slice(0, 10);
const startOfDate = (value: string) => new Date(`${value}T00:00:00.000Z`);

type InventoryProduct = Awaited<ReturnType<typeof loadInventory>>[number];

async function loadInventory(businessId: bigint) {
  return prisma.product.findMany({
    where: { businessId, isActive: true, trackStock: true },
    select: {
      id: true, name: true, sku: true, costPrice: true, reorderLevel: true,
      category: { select: { name: true } }, unit: { select: { symbol: true } },
      stockLevels: { where: { businessId }, select: { qtyOnHand: true } },
      stockMovs: { select: { qtyChange: true, unitCost: true, createdAt: true }, orderBy: { createdAt: "asc" } },
    },
    orderBy: { name: "asc" },
  });
}

function fifoValue(product: InventoryProduct) {
  const fallbackCost = Number(product.costPrice);
  const layers: { quantity: number; cost: number }[] = [];
  for (const movement of product.stockMovs) {
    let quantity = Number(movement.qtyChange);
    if (quantity > 0) {
      layers.push({ quantity, cost: Number(movement.unitCost ?? fallbackCost) });
      continue;
    }
    quantity = Math.abs(quantity);
    while (quantity > 0.000001 && layers.length) {
      const layer = layers[0];
      const used = Math.min(quantity, layer.quantity);
      layer.quantity -= used;
      quantity -= used;
      if (layer.quantity <= 0.000001) layers.shift();
    }
  }
  const targetQuantity = Math.max(0, Number(product.stockLevels[0]?.qtyOnHand ?? 0));
  let layerQuantity = layers.reduce((sum, layer) => sum + layer.quantity, 0);
  if (layerQuantity > targetQuantity) {
    let excess = layerQuantity - targetQuantity;
    while (excess > 0.000001 && layers.length) {
      const used = Math.min(excess, layers[0].quantity);
      layers[0].quantity -= used;
      excess -= used;
      if (layers[0].quantity <= 0.000001) layers.shift();
    }
  } else if (layerQuantity < targetQuantity) {
    layers.push({ quantity: targetQuantity - layerQuantity, cost: fallbackCost });
  }
  layerQuantity = layers.reduce((sum, layer) => sum + layer.quantity, 0);
  return { quantity: round2(layerQuantity), value: round2(layers.reduce((sum, layer) => sum + layer.quantity * layer.cost, 0)), layers: layers.length };
}

export async function GET(req: Request) {
  try {
    const auth = await requireAuth(["owner", "manager"]);
    const params = new URL(req.url).searchParams;
    const requestedRange = Number(params.get("days") ?? 30);
    const days = rangeOptions.has(requestedRange) ? requestedRange : 30;
    const closureDate = params.get("closureDate") || dateOnly(new Date());
    if (!/^\d{4}-\d{2}-\d{2}$/.test(closureDate)) return NextResponse.json({ error: "Invalid closure date" }, { status: 400 });
    const periodEnd = new Date(); periodEnd.setUTCHours(23, 59, 59, 999);
    const periodStart = new Date(periodEnd); periodStart.setUTCDate(periodStart.getUTCDate() - days + 1); periodStart.setUTCHours(0, 0, 0, 0);
    const closeStart = startOfDate(closureDate); const closeEnd = new Date(closeStart); closeEnd.setUTCDate(closeEnd.getUTCDate() + 1);

    const [documents, dayDocuments, inventoryProducts, audits, users, closures] = await Promise.all([
      prisma.document.findMany({
        where: { businessId: auth.businessId, status: { not: "cancelled" }, docType: { in: SALES_TYPES }, docDate: { gte: periodStart, lte: periodEnd } },
        select: {
          id: true, docType: true, docDate: true, grandTotal: true, subtotal: true, taxTotal: true,
          items: { select: { productId: true, itemName: true, qty: true, lineTotal: true, taxAmount: true, costPrice: true, product: { select: { category: { select: { name: true } } } } } },
        }, orderBy: { docDate: "asc" },
      }),
      prisma.document.findMany({
        where: { businessId: auth.businessId, status: { not: "cancelled" }, docType: { in: SALES_TYPES }, docDate: { gte: closeStart, lt: closeEnd } },
        select: { id: true, docType: true, grandTotal: true, payments: { select: { direction: true, amount: true, paymentMode: true } } },
      }),
      loadInventory(auth.businessId),
      prisma.auditLog.findMany({
        where: { businessId: auth.businessId },
        select: { id: true, action: true, entityType: true, entityId: true, oldValues: true, newValues: true, createdAt: true, user: { select: { id: true, name: true, email: true, role: true } } },
        orderBy: { createdAt: "desc" }, take: 250,
      }),
      prisma.user.findMany({ where: { businessId: auth.businessId }, select: { id: true, name: true, email: true, role: true, lastLoginAt: true, isActive: true }, orderBy: { name: "asc" } }),
      prisma.posClosure.findMany({
        where: { businessId: auth.businessId },
        select: { id: true, closureDate: true, totalSales: true, totalReturns: true, netSales: true, expectedCash: true, countedCash: true, variance: true, transactionCount: true, notes: true, closedAt: true, closer: { select: { name: true } } },
        orderBy: { closureDate: "desc" }, take: 31,
      }),
    ]);

    const seriesMap = new Map<string, { date: string; revenue: number; taxableRevenue: number; cogs: number; profit: number; transactions: number; units: number }>();
    for (let offset = 0; offset < days; offset += 1) {
      const date = new Date(periodStart); date.setUTCDate(date.getUTCDate() + offset);
      const key = dateOnly(date); seriesMap.set(key, { date: key, revenue: 0, taxableRevenue: 0, cogs: 0, profit: 0, transactions: 0, units: 0 });
    }
    const productMap = new Map<string, { productId: string; name: string; units: number; revenue: number; cogs: number; profit: number }>();
    const categoryMap = new Map<string, { category: string; revenue: number; profit: number }>();
    let revenue = 0; let taxableRevenue = 0; let cogs = 0; let transactions = 0; let units = 0;
    for (const document of documents) {
      const sign = document.docType === "sale_return" ? -1 : 1;
      const day = seriesMap.get(dateOnly(document.docDate));
      const documentCogs = document.items.reduce((sum, item) => sum + Number(item.qty) * Number(item.costPrice ?? 0), 0) * sign;
      const documentRevenue = Number(document.grandTotal) * sign;
      const documentTaxable = Number(document.subtotal) * sign;
      revenue += documentRevenue; taxableRevenue += documentTaxable; cogs += documentCogs; transactions += sign; units += document.items.reduce((sum, item) => sum + Number(item.qty), 0) * sign;
      if (day) {
        day.revenue += documentRevenue; day.taxableRevenue += documentTaxable; day.cogs += documentCogs; day.profit += documentTaxable - documentCogs; day.transactions += sign; day.units += document.items.reduce((sum, item) => sum + Number(item.qty), 0) * sign;
      }
      for (const item of document.items) {
        const id = String(item.productId); const itemRevenue = (Number(item.lineTotal) - Number(item.taxAmount)) * sign; const itemCogs = Number(item.qty) * Number(item.costPrice ?? 0) * sign;
        const product = productMap.get(id) ?? { productId: id, name: item.itemName, units: 0, revenue: 0, cogs: 0, profit: 0 };
        product.units += Number(item.qty) * sign; product.revenue += itemRevenue; product.cogs += itemCogs; product.profit += itemRevenue - itemCogs; productMap.set(id, product);
        const categoryName = item.product.category?.name ?? "Uncategorised"; const category = categoryMap.get(categoryName) ?? { category: categoryName, revenue: 0, profit: 0 };
        category.revenue += itemRevenue; category.profit += itemRevenue - itemCogs; categoryMap.set(categoryName, category);
      }
    }
    const grossProfit = round2(taxableRevenue - cogs);

    let weightedValue = 0; let fifoTotal = 0; let stockUnits = 0;
    const inventory = inventoryProducts.map((product) => {
      const quantity = Number(product.stockLevels[0]?.qtyOnHand ?? 0); const weighted = round2(Math.max(0, quantity) * Number(product.costPrice)); const fifo = fifoValue(product);
      weightedValue += weighted; fifoTotal += fifo.value; stockUnits += quantity;
      return {
        id: String(product.id), name: product.name, sku: product.sku, category: product.category?.name ?? "Uncategorised", unit: product.unit.symbol,
        quantity, reorderLevel: Number(product.reorderLevel), averageCost: Number(product.costPrice), weightedValue: weighted, fifoValue: fifo.value,
        valuationDifference: round2(fifo.value - weighted), fifoLayers: fifo.layers,
      };
    });
    const lowStock = inventory.filter((item) => item.reorderLevel > 0 && item.quantity <= item.reorderLevel).map((item) => ({
      ...item, severity: item.quantity <= 0 ? "stockout" : item.quantity <= item.reorderLevel * 0.5 ? "critical" : "low",
      suggestedOrder: Math.max(0, round2(item.reorderLevel * 2 - item.quantity)),
    })).sort((a, b) => a.quantity / a.reorderLevel - b.quantity / b.reorderLevel);

    const posBills = dayDocuments.filter((doc) => doc.docType === "pos_bill"); const returns = dayDocuments.filter((doc) => doc.docType === "sale_return");
    const paymentModes = new Map<string, number>();
    for (const bill of posBills) for (const payment of bill.payments) paymentModes.set(payment.paymentMode, (paymentModes.get(payment.paymentMode) ?? 0) + (payment.direction === "in" ? Number(payment.amount) : -Number(payment.amount)));
    const totalSales = round2(posBills.reduce((sum, doc) => sum + Number(doc.grandTotal), 0));
    const totalReturns = round2(returns.reduce((sum, doc) => sum + Number(doc.grandTotal), 0));
    const expectedCash = round2(paymentModes.get("cash") ?? 0);
    const existingClosure = closures.find((closure) => dateOnly(closure.closureDate) === closureDate) ?? null;
    const loginFailures = audits.filter((audit) => audit.action === "auth.login.failed" && audit.createdAt >= periodStart).length;
    const sensitiveActions = audits.filter((audit) => /cancel|adjust|return|login\.failed|expense/.test(audit.action)).length;

    return NextResponse.json({
      range: { days, start: dateOnly(periodStart), end: dateOnly(periodEnd) },
      overview: {
        revenue: round2(revenue), taxableRevenue: round2(taxableRevenue), grossProfit, margin: taxableRevenue ? round2(grossProfit / taxableRevenue * 100) : 0,
        transactions: Math.max(0, transactions), averageTicket: transactions > 0 ? round2(revenue / transactions) : 0, units: round2(units),
        inventoryWeighted: round2(weightedValue), inventoryFifo: round2(fifoTotal), stockUnits: round2(stockUnits), lowStockCount: lowStock.length, stockoutCount: lowStock.filter((item) => item.severity === "stockout").length,
      },
      salesSeries: [...seriesMap.values()].map((day) => Object.fromEntries(Object.entries(day).map(([key, value]) => [key, typeof value === "number" ? round2(value) : value]))),
      topProducts: [...productMap.values()].sort((a, b) => b.revenue - a.revenue).slice(0, 10).map((item) => ({ ...item, units: round2(item.units), revenue: round2(item.revenue), cogs: round2(item.cogs), profit: round2(item.profit), margin: item.revenue ? round2(item.profit / item.revenue * 100) : 0 })),
      categories: [...categoryMap.values()].sort((a, b) => b.revenue - a.revenue).map((item) => ({ ...item, revenue: round2(item.revenue), profit: round2(item.profit) })),
      inventory: { weightedValue: round2(weightedValue), fifoValue: round2(fifoTotal), items: inventory },
      lowStock,
      closure: {
        date: closureDate, totalSales, totalReturns, netSales: round2(totalSales - totalReturns), expectedCash,
        transactionCount: posBills.length, paymentModes: [...paymentModes.entries()].map(([mode, amount]) => ({ mode, amount: round2(amount) })), existing: existingClosure ? { ...existingClosure, id: String(existingClosure.id) } : null,
      },
      closureHistory: closures.map((closure) => ({ ...closure, id: String(closure.id) })),
      audit: {
        logs: audits.map((audit) => ({ ...audit, id: String(audit.id), entityId: audit.entityId ? String(audit.entityId) : null, user: audit.user ? { ...audit.user, id: String(audit.user.id) } : null })),
        users: users.map((user) => ({ ...user, id: String(user.id) })),
        summary: { total: audits.length, loginFailures, sensitiveActions, activeUsers: users.filter((user) => user.isActive).length },
      },
    });
  } catch (error) { return errorResponse(error); }
}
