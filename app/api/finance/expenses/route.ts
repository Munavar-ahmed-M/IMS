import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { errorResponse, requireAuth, PosError } from "@/app/lib/pos-auth";

const MODES = new Set(["cash", "upi", "card", "bank_transfer", "cheque", "other"]);
const CATEGORIES = new Set(["Rent", "Utilities", "Salaries", "Transport", "Maintenance", "Marketing", "Taxes & Fees", "Office Supplies", "Other"]);

export async function POST(req: Request) {
  try {
    const auth = await requireAuth(["owner", "manager"]);
    const body = await req.json().catch(() => null);
    const category = String(body?.category ?? "").trim();
    const description = String(body?.description ?? "").trim();
    const amount = Number(body?.amount);
    const paymentMode = String(body?.paymentMode ?? "").trim();
    const referenceNo = String(body?.referenceNo ?? "").trim() || null;
    const vendorName = String(body?.vendorName ?? "").trim() || null;
    const notes = String(body?.notes ?? "").trim() || null;
    const incurredAt = body?.incurredAt ? new Date(`${body.incurredAt}T12:00:00`) : new Date();
    if (!CATEGORIES.has(category)) throw new PosError("Choose a valid expense category");
    if (!description) throw new PosError("Expense description is required");
    if (!Number.isFinite(amount) || amount <= 0) throw new PosError("Amount must be greater than zero");
    if (!MODES.has(paymentMode)) throw new PosError("Choose a valid payment mode");
    if (Number.isNaN(incurredAt.getTime())) throw new PosError("Expense date is invalid");

    const expense = await prisma.$transaction(async (tx) => {
      const created = await tx.expense.create({
        data: { businessId: auth.businessId, category, description, amount, paymentMode, referenceNo, vendorName, incurredAt, notes, createdBy: auth.userId },
      });
      await tx.auditLog.create({
        data: {
          businessId: auth.businessId, userId: auth.userId, action: "finance.expense.recorded",
          entityType: "expense", entityId: created.id,
          newValues: { category, description, amount, paymentMode, referenceNo, vendorName },
        },
      });
      return created;
    });
    return NextResponse.json({ success: true, expense: { ...expense, id: String(expense.id), amount: Number(expense.amount) } }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
