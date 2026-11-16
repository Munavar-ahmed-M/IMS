import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { errorResponse, requireAuth, PosError } from "@/app/lib/pos-auth";
import { round2 } from "@/app/lib/gst";

export async function POST(req: Request) {
  try {
    const auth = await requireAuth(["owner", "manager"]);
    const body = await req.json().catch(() => null);
    const closureDate = String(body?.closureDate ?? ""); const countedCash = Number(body?.countedCash); const notes = String(body?.notes ?? "").trim() || null;
    if (!/^\d{4}-\d{2}-\d{2}$/.test(closureDate)) throw new PosError("Closure date is invalid");
    if (!Number.isFinite(countedCash) || countedCash < 0) throw new PosError("Counted cash must be zero or above");
    const start = new Date(`${closureDate}T00:00:00.000Z`); const end = new Date(start); end.setUTCDate(end.getUTCDate() + 1);
    const documents = await prisma.document.findMany({
      where: { businessId: auth.businessId, status: { not: "cancelled" }, docType: { in: ["pos_bill", "sale_return"] }, docDate: { gte: start, lt: end } },
      select: { docType: true, grandTotal: true, payments: { select: { amount: true, direction: true, paymentMode: true } } },
    });
    const bills = documents.filter((doc) => doc.docType === "pos_bill"); const returns = documents.filter((doc) => doc.docType === "sale_return");
    const totalSales = round2(bills.reduce((sum, doc) => sum + Number(doc.grandTotal), 0));
    const totalReturns = round2(returns.reduce((sum, doc) => sum + Number(doc.grandTotal), 0));
    const expectedCash = round2(bills.flatMap((doc) => doc.payments).filter((payment) => payment.paymentMode === "cash").reduce((sum, payment) => sum + (payment.direction === "in" ? Number(payment.amount) : -Number(payment.amount)), 0));
    const closure = await prisma.$transaction(async (tx) => {
      const created = await tx.posClosure.create({ data: {
        businessId: auth.businessId, closureDate: start, totalSales, totalReturns, netSales: round2(totalSales - totalReturns),
        expectedCash, countedCash: round2(countedCash), variance: round2(countedCash - expectedCash), transactionCount: bills.length,
        notes, closedBy: auth.userId,
      } });
      await tx.auditLog.create({ data: {
        businessId: auth.businessId, userId: auth.userId, action: "pos.closure.completed", entityType: "pos_closure", entityId: created.id,
        newValues: { closureDate, totalSales, totalReturns, expectedCash, countedCash: round2(countedCash), variance: round2(countedCash - expectedCash), transactionCount: bills.length },
      } });
      return created;
    });
    return NextResponse.json({ success: true, closure: { ...closure, id: String(closure.id) } }, { status: 201 });
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "P2002") return NextResponse.json({ error: "This business day is already closed" }, { status: 409 });
    return errorResponse(error);
  }
}
