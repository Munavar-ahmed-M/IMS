import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { errorResponse, requireAuth } from "@/app/lib/pos-auth";

const SALES_TYPES = ["sale_invoice", "pos_bill", "sale_return"];
const CUSTOMER_CHARGES = new Set(["sale_invoice", "pos_bill"]);
const CUSTOMER_CREDITS = new Set(["sale_return", "credit_note"]);
const round2 = (value: number) => Math.round((value + Number.EPSILON) * 100) / 100;
const dateKey = (date: Date) => date.toISOString().slice(0, 10);

function startOfUtcDay(date: Date) {
  const result = new Date(date);
  result.setUTCHours(0, 0, 0, 0);
  return result;
}

function documentSettlement(payments: { direction: string; amount: unknown }[]) {
  return payments.reduce((total, payment) => total + (payment.direction === "in" ? Number(payment.amount) : -Number(payment.amount)), 0);
}

function weekStart(date: Date) {
  const result = startOfUtcDay(date);
  const day = result.getUTCDay();
  result.setUTCDate(result.getUTCDate() - (day === 0 ? 6 : day - 1));
  return result;
}

function monthKey(date: Date) {
  return date.toISOString().slice(0, 7);
}

function documentLabel(type: string) {
  const labels: Record<string, string> = {
    sale_invoice: "Sales invoice", pos_bill: "POS sale", sale_return: "Sales return",
    purchase_order: "Purchase order", goods_receipt: "Goods receipt",
    purchase_bill: "Supplier bill", purchase_return: "Purchase return",
    quotation: "Quotation",
  };
  return labels[type] ?? type.replaceAll("_", " ");
}

export async function GET() {
  try {
    const auth = await requireAuth(["owner", "manager"]);

    const now = new Date();
    const todayStart = startOfUtcDay(now);
    const tomorrowStart = new Date(todayStart); tomorrowStart.setUTCDate(tomorrowStart.getUTCDate() + 1);
    const yesterdayStart = new Date(todayStart); yesterdayStart.setUTCDate(yesterdayStart.getUTCDate() - 1);
    const rangeStart = new Date(todayStart); rangeStart.setUTCDate(rangeStart.getUTCDate() - 364);
    const activityStart = new Date(todayStart); activityStart.setUTCDate(activityStart.getUTCDate() - 30);

    const [sales, purchaseOrders, parties, products, recentDocuments, payments, expenses, stockMovements] = await Promise.all([
      prisma.document.findMany({
        where: { businessId: auth.businessId, status: { not: "cancelled" }, docType: { in: SALES_TYPES }, docDate: { gte: rangeStart, lt: tomorrowStart } },
        select: {
          id: true, docType: true, docDate: true, subtotal: true, grandTotal: true,
          items: { select: { qty: true, costPrice: true } },
        },
        orderBy: { docDate: "asc" },
      }),
      prisma.document.findMany({
        where: { businessId: auth.businessId, docType: "purchase_order", status: { in: ["draft", "sent", "partially_fulfilled"] } },
        select: { id: true, docNumber: true, docDate: true, status: true, grandTotal: true, party: { select: { name: true } } },
        orderBy: { updatedAt: "desc" },
      }),
      prisma.party.findMany({
        where: { businessId: auth.businessId, isActive: true, partyType: { not: "supplier" } },
        select: {
          id: true, name: true, openingBalance: true, creditLimit: true,
          documents: {
            where: { status: { not: "cancelled" }, docType: { in: ["sale_invoice", "pos_bill", "sale_return", "credit_note"] } },
            select: { id: true, docType: true, docNumber: true, docDate: true, dueDate: true, grandTotal: true, payments: { select: { direction: true, amount: true } } },
          },
          payments: { select: { direction: true, amount: true } },
        },
      }),
      prisma.product.findMany({
        where: { businessId: auth.businessId, isActive: true, trackStock: true },
        select: {
          id: true, name: true, sku: true, reorderLevel: true, costPrice: true,
          unit: { select: { symbol: true } }, category: { select: { name: true } },
          stockLevels: { where: { businessId: auth.businessId }, select: { qtyOnHand: true } },
        },
      }),
      prisma.document.findMany({
        where: { businessId: auth.businessId, createdAt: { gte: activityStart } },
        select: { id: true, docType: true, docNumber: true, status: true, grandTotal: true, createdAt: true, party: { select: { name: true } } },
        orderBy: { createdAt: "desc" }, take: 15,
      }),
      prisma.payment.findMany({
        where: { businessId: auth.businessId, createdAt: { gte: activityStart } },
        select: { id: true, direction: true, amount: true, paymentMode: true, createdAt: true, party: { select: { name: true } }, document: { select: { docNumber: true } } },
        orderBy: { createdAt: "desc" }, take: 15,
      }),
      prisma.expense.findMany({
        where: { businessId: auth.businessId, createdAt: { gte: activityStart } },
        select: { id: true, category: true, description: true, amount: true, createdAt: true },
        orderBy: { createdAt: "desc" }, take: 10,
      }),
      prisma.stockMovement.findMany({
        where: { businessId: auth.businessId, createdAt: { gte: rangeStart } },
        select: { id: true, movementType: true, qtyChange: true, createdAt: true, reason: true, product: { select: { name: true, sku: true } }, document: { select: { docNumber: true } } },
        orderBy: { createdAt: "desc" },
      }),
    ]);

    let todayRevenue = 0; let yesterdayRevenue = 0; let todayTaxable = 0; let todayCogs = 0; let todayTransactions = 0;
    const daily = new Map<string, { key: string; label: string; revenue: number; profit: number; transactions: number }>();
    for (let offset = 13; offset >= 0; offset -= 1) {
      const day = new Date(todayStart); day.setUTCDate(day.getUTCDate() - offset);
      const key = dateKey(day);
      daily.set(key, { key, label: day.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", timeZone: "UTC" }), revenue: 0, profit: 0, transactions: 0 });
    }
    const weekly = new Map<string, { key: string; label: string; revenue: number; profit: number; transactions: number }>();
    for (let offset = 11; offset >= 0; offset -= 1) {
      const date = weekStart(todayStart); date.setUTCDate(date.getUTCDate() - offset * 7);
      const key = dateKey(date);
      weekly.set(key, { key, label: date.toLocaleDateString("en-IN", { day: "numeric", month: "short", timeZone: "UTC" }), revenue: 0, profit: 0, transactions: 0 });
    }
    const monthly = new Map<string, { key: string; label: string; revenue: number; profit: number; transactions: number }>();
    for (let offset = 11; offset >= 0; offset -= 1) {
      const date = new Date(Date.UTC(todayStart.getUTCFullYear(), todayStart.getUTCMonth() - offset, 1));
      const key = monthKey(date);
      monthly.set(key, { key, label: date.toLocaleDateString("en-IN", { month: "short", year: "2-digit", timeZone: "UTC" }), revenue: 0, profit: 0, transactions: 0 });
    }

    for (const sale of sales) {
      const sign = sale.docType === "sale_return" ? -1 : 1;
      const revenue = Number(sale.grandTotal) * sign;
      const taxable = Number(sale.subtotal) * sign;
      const cogs = sale.items.reduce((sum, item) => sum + Number(item.qty) * Number(item.costPrice ?? 0), 0) * sign;
      const profit = taxable - cogs;
      if (sale.docDate >= todayStart) {
        todayRevenue += revenue; todayTaxable += taxable; todayCogs += cogs; todayTransactions += sign;
      } else if (sale.docDate >= yesterdayStart) yesterdayRevenue += revenue;
      const day = daily.get(dateKey(sale.docDate));
      if (day) { day.revenue += revenue; day.profit += profit; day.transactions += sign; }
      const week = weekly.get(dateKey(weekStart(sale.docDate)));
      if (week) { week.revenue += revenue; week.profit += profit; week.transactions += sign; }
      const month = monthly.get(monthKey(sale.docDate));
      if (month) { month.revenue += revenue; month.profit += profit; month.transactions += sign; }
    }

    let outstandingCredit = 0; let overdueCredit = 0; let openInvoices = 0;
    const creditCustomers = parties.map((party) => {
      let balance = Number(party.openingBalance);
      let overdue = 0;
      for (const document of party.documents) {
        const total = Number(document.grandTotal);
        if (CUSTOMER_CHARGES.has(document.docType)) balance += total;
        if (CUSTOMER_CREDITS.has(document.docType)) balance -= total;
        if (!CUSTOMER_CHARGES.has(document.docType)) continue;
        const outstanding = Math.max(0, total - documentSettlement(document.payments));
        if (outstanding > 0.009) {
          openInvoices += 1;
          const dueDate = document.dueDate ?? document.docDate;
          if (dueDate < todayStart) overdue += outstanding;
        }
      }
      for (const payment of party.payments) balance += payment.direction === "out" ? Number(payment.amount) : -Number(payment.amount);
      const finalBalance = Math.max(0, round2(balance));
      outstandingCredit += finalBalance;
      overdueCredit += Math.min(finalBalance, overdue);
      return { id: String(party.id), name: party.name, balance: finalBalance, overdue: round2(overdue), creditLimit: party.creditLimit === null ? null : Number(party.creditLimit) };
    }).filter((party) => party.balance > 0).sort((a, b) => b.balance - a.balance).slice(0, 5);

    const lowStock = products.map((product) => {
      const quantity = Number(product.stockLevels[0]?.qtyOnHand ?? 0);
      const reorderLevel = Number(product.reorderLevel);
      return {
        id: String(product.id), name: product.name, sku: product.sku, unit: product.unit.symbol,
        category: product.category?.name ?? "Uncategorised", quantity, reorderLevel,
        severity: quantity <= 0 ? "stockout" : quantity <= reorderLevel * 0.5 ? "critical" : "low",
        suggestedOrder: Math.max(0, round2(reorderLevel * 2 - quantity)),
      };
    }).filter((product) => product.reorderLevel > 0 && product.quantity <= product.reorderLevel)
      .sort((a, b) => a.quantity / a.reorderLevel - b.quantity / b.reorderLevel);

    const stockDaily = new Map<string, { key: string; label: string; stockIn: number; stockOut: number }>();
    for (let offset = 13; offset >= 0; offset -= 1) {
      const day = new Date(todayStart); day.setUTCDate(day.getUTCDate() - offset);
      const key = dateKey(day);
      stockDaily.set(key, { key, label: day.toLocaleDateString("en-IN", { weekday: "short", day: "numeric", timeZone: "UTC" }), stockIn: 0, stockOut: 0 });
    }
    let todayStockIn = 0; let todayStockOut = 0;
    for (const movement of stockMovements) {
      const quantity = Number(movement.qtyChange);
      const day = stockDaily.get(dateKey(movement.createdAt));
      if (day) {
        if (quantity >= 0) day.stockIn += quantity;
        else day.stockOut += Math.abs(quantity);
      }
      if (movement.createdAt >= todayStart) {
        if (quantity >= 0) todayStockIn += quantity;
        else todayStockOut += Math.abs(quantity);
      }
    }

    const activity = [
      ...recentDocuments.map((document) => ({
        id: `document-${document.id}`, type: "document", occurredAt: document.createdAt,
        title: `${documentLabel(document.docType)} ${document.docNumber}`,
        detail: `${document.party?.name ?? "Walk-in customer"} · ${document.status.replaceAll("_", " ")}`,
        amount: Number(document.grandTotal), direction: document.docType.includes("return") ? "out" : document.docType.startsWith("sale") || document.docType === "pos_bill" ? "in" : "neutral",
      })),
      ...payments.map((payment) => ({
        id: `payment-${payment.id}`, type: "payment", occurredAt: payment.createdAt,
        title: payment.direction === "in" ? `Payment received from ${payment.party?.name ?? "customer"}` : `Payment made to ${payment.party?.name ?? "supplier"}`,
        detail: `${payment.paymentMode.replaceAll("_", " ")}${payment.document ? ` · ${payment.document.docNumber}` : " · On account"}`,
        amount: Number(payment.amount), direction: payment.direction,
      })),
      ...expenses.map((expense) => ({
        id: `expense-${expense.id}`, type: "expense", occurredAt: expense.createdAt,
        title: expense.description, detail: `${expense.category} expense`, amount: Number(expense.amount), direction: "out",
      })),
      ...stockMovements.slice(0, 15).map((movement) => ({
        id: `stock-${movement.id}`, type: "stock", occurredAt: movement.createdAt,
        title: `${movement.product.name} stock ${Number(movement.qtyChange) >= 0 ? "in" : "out"}`,
        detail: `${movement.movementType.replaceAll("_", " ")}${movement.document ? ` · ${movement.document.docNumber}` : movement.reason ? ` · ${movement.reason}` : ""}`,
        amount: Math.abs(Number(movement.qtyChange)), direction: Number(movement.qtyChange) >= 0 ? "in" : "out", unit: "units",
      })),
    ].sort((a, b) => b.occurredAt.getTime() - a.occurredAt.getTime()).slice(0, 15);

    const shapeSeries = (values: Map<string, { key: string; label: string; revenue: number; profit: number; transactions: number }>) =>
      [...values.values()].map((item) => ({ ...item, revenue: round2(item.revenue), profit: round2(item.profit) }));
    const change = yesterdayRevenue === 0 ? (todayRevenue > 0 ? 100 : 0) : round2((todayRevenue - yesterdayRevenue) / Math.abs(yesterdayRevenue) * 100);

    return NextResponse.json({
      generatedAt: now,
      kpis: {
        todayRevenue: round2(todayRevenue), yesterdayRevenue: round2(yesterdayRevenue), revenueChange: change,
        todayProfit: round2(todayTaxable - todayCogs), profitMargin: todayTaxable ? round2((todayTaxable - todayCogs) / todayTaxable * 100) : 0,
        todayTransactions: Math.max(0, todayTransactions), activeOrders: purchaseOrders.length,
        lowStockAlerts: lowStock.length, stockouts: lowStock.filter((item) => item.severity === "stockout").length,
        outstandingCredit: round2(outstandingCredit), overdueCredit: round2(overdueCredit), openInvoices,
      },
      trends: { daily: shapeSeries(daily), weekly: shapeSeries(weekly), monthly: shapeSeries(monthly) },
      stock: {
        todayIn: round2(todayStockIn), todayOut: round2(todayStockOut),
        series: [...stockDaily.values()].map((item) => ({ ...item, stockIn: round2(item.stockIn), stockOut: round2(item.stockOut) })),
      },
      lowStock,
      creditCustomers,
      activeOrders: purchaseOrders.slice(0, 5).map((order) => ({ ...order, id: String(order.id), grandTotal: Number(order.grandTotal) })),
      activity,
    });
  } catch (error) {
    return errorResponse(error);
  }
}
