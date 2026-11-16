import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { errorResponse, requireAuth, parseId } from "@/app/lib/pos-auth";
import { PurchaseError, receivePurchaseOrder } from "@/app/lib/purchase-document";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAuth(["owner", "manager", "stock_keeper"]);
    const id = parseId((await context.params).id, "purchase order"); const body = await req.json();
    const receiptId = await prisma.$transaction((tx) => receivePurchaseOrder(tx, auth.businessId, auth.userId, id, body.lines, body.notes), { timeout: 20_000, maxWait: 5_000 });
    return NextResponse.json({ success: true, id: String(receiptId) }, { status: 201 });
  } catch (error) {
    if (error instanceof PurchaseError) return NextResponse.json({ error: error.message }, { status: error.status });
    return errorResponse(error);
  }
}
