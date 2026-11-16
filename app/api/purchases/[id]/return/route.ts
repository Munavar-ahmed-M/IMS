import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { errorResponse, requireAuth, parseId } from "@/app/lib/pos-auth";
import { PurchaseError, returnPurchaseBill } from "@/app/lib/purchase-document";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAuth(["owner", "manager"]);
    const id = parseId((await context.params).id, "purchase bill"); const body = await req.json();
    const returnId = await prisma.$transaction((tx) => returnPurchaseBill(tx, auth.businessId, auth.userId, id, body.lines, body.reason), { timeout: 20_000, maxWait: 5_000 });
    return NextResponse.json({ success: true, id: String(returnId) }, { status: 201 });
  } catch (error) {
    if (error instanceof PurchaseError) return NextResponse.json({ error: error.message }, { status: error.status });
    return errorResponse(error);
  }
}
