import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { errorResponse, requireAuth } from "@/app/lib/pos-auth";

const CUSTOMER_CHARGES = new Set(["sale_invoice", "pos_bill"]);
const CUSTOMER_CREDITS = new Set(["sale_return", "credit_note"]);
const SUPPLIER_CHARGES = new Set(["purchase_bill"]);
const SUPPLIER_CREDITS = new Set(["purchase_return", "debit_note"]);
const roundMoney = (value: number) => Math.round(value * 100) / 100;

function documentSettlement(partyType: string, payments: { direction: string; amount: unknown }[]) {
  return payments.reduce((total, payment) => {
    const amount = Number(payment.amount);
    const settled = partyType === "supplier"
      ? payment.direction === "out" ? amount : -amount
      : payment.direction === "in" ? amount : -amount;
    return total + settled;
  }, 0);
}

export async function GET() {
  try {
    const auth = await requireAuth(["owner", "manager"]);
    const now = new Date();
    const monthStart = new Date(now.getFullYear(), now.getMonth(), 1);
    const [parties, recentPayments, expenses, monthPayments, monthExpenses] = await Promise.all([
      prisma.party.findMany({
        where: { businessId: auth.businessId, isActive: true },
        select: {
          id: true, name: true, phone: true, partyType: true, openingBalance: true, creditLimit: true,
          documents: {
            where: { status: { not: "cancelled" } },
            select: {
              id: true, docType: true, docNumber: true, docDate: true, dueDate: true, grandTotal: true,
              payments: { select: { direction: true, amount: true } },
            },
          },
          payments: { select: { direction: true, amount: true } },
        },
        orderBy: { name: "asc" },
      }),
      prisma.payment.findMany({
        where: { businessId: auth.businessId },
        select: {
          id: true, direction: true, amount: true, paymentMode: true, referenceNo: true, paidAt: true, note: true,
          party: { select: { id: true, name: true, partyType: true } },
          document: { select: { id: true, docNumber: true } },
        },
        orderBy: [{ paidAt: "desc" }, { createdAt: "desc" }],
        take: 40,
      }),
      prisma.expense.findMany({
        where: { businessId: auth.businessId },
        select: {
          id: true, category: true, description: true, amount: true, paymentMode: true,
          referenceNo: true, vendorName: true, incurredAt: true, notes: true,
        },
        orderBy: [{ incurredAt: "desc" }, { createdAt: "desc" }],
        take: 40,
      }),
      prisma.payment.groupBy({
        by: ["direction"],
        where: { businessId: auth.businessId, paidAt: { gte: monthStart } },
        _sum: { amount: true },
      }),
      prisma.expense.aggregate({
        where: { businessId: auth.businessId, incurredAt: { gte: monthStart } },
        _sum: { amount: true },
      }),
    ]);

    const ageing = { current: 0, days1to30: 0, days31to60: 0, days61plus: 0 };
    const openDocuments: Array<Record<string, unknown>> = [];
    const partyBalances = parties.map((party) => {
      const isSupplier = party.partyType === "supplier";
      let balance = Number(party.openingBalance);
      for (const doc of party.documents) {
        const total = Number(doc.grandTotal);
        if (isSupplier) {
          if (SUPPLIER_CHARGES.has(doc.docType)) balance += total;
          if (SUPPLIER_CREDITS.has(doc.docType)) balance -= total;
        } else {
          if (CUSTOMER_CHARGES.has(doc.docType)) balance += total;
          if (CUSTOMER_CREDITS.has(doc.docType)) balance -= total;
        }
        const isCharge = isSupplier ? SUPPLIER_CHARGES.has(doc.docType) : CUSTOMER_CHARGES.has(doc.docType);
        if (!isCharge) continue;
        const outstanding = Math.max(0, roundMoney(total - documentSettlement(party.partyType, doc.payments)));
        if (!outstanding) continue;
        const due = doc.dueDate ?? doc.docDate;
        const overdueDays = Math.max(0, Math.floor((now.getTime() - due.getTime()) / 86_400_000));
        if (!isSupplier) {
          if (overdueDays === 0) ageing.current += outstanding;
          else if (overdueDays <= 30) ageing.days1to30 += outstanding;
          else if (overdueDays <= 60) ageing.days31to60 += outstanding;
          else ageing.days61plus += outstanding;
        }
        openDocuments.push({
          id: String(doc.id), partyId: String(party.id), partyType: party.partyType,
          docNumber: doc.docNumber, docDate: doc.docDate, dueDate: doc.dueDate, outstanding, overdueDays,
        });
      }
      for (const payment of party.payments) {
        const amount = Number(payment.amount);
        if (isSupplier) balance += payment.direction === "in" ? amount : -amount;
        else balance += payment.direction === "out" ? amount : -amount;
      }
      return {
        id: String(party.id), name: party.name, phone: party.phone, partyType: party.partyType,
        creditLimit: party.creditLimit === null ? null : Number(party.creditLimit),
        balance: Math.max(0, roundMoney(balance)),
      };
    });

    const customers = partyBalances.filter((party) => party.partyType !== "supplier");
    const suppliers = partyBalances.filter((party) => party.partyType === "supplier");
    const totalReceivable = roundMoney(customers.reduce((sum, p) => sum + p.balance, 0));
    const totalPayable = roundMoney(suppliers.reduce((sum, p) => sum + p.balance, 0));
    const cashIn = Number(monthPayments.find((row) => row.direction === "in")?._sum.amount ?? 0);
    const partyCashOut = Number(monthPayments.find((row) => row.direction === "out")?._sum.amount ?? 0);
    const expenseOut = Number(monthExpenses._sum.amount ?? 0);
    const cashOut = roundMoney(partyCashOut + expenseOut);

    return NextResponse.json({
      summary: { totalReceivable, totalPayable, cashIn: roundMoney(cashIn), cashOut, expenses: roundMoney(expenseOut), netCash: roundMoney(cashIn - cashOut) },
      ageing: Object.fromEntries(Object.entries(ageing).map(([key, value]) => [key, roundMoney(value)])),
      customers, suppliers, openDocuments,
      payments: recentPayments.map((payment) => ({
        ...payment, id: String(payment.id), amount: Number(payment.amount),
        party: payment.party ? { ...payment.party, id: String(payment.party.id) } : null,
        document: payment.document ? { ...payment.document, id: String(payment.document.id) } : null,
      })),
      expenses: expenses.map((expense) => ({ ...expense, id: String(expense.id), amount: Number(expense.amount) })),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
