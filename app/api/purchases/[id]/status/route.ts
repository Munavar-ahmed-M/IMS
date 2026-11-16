import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { errorResponse, requireAuth, parseId, PosError } from "@/app/lib/pos-auth";

export async function POST(req: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAuth(["owner", "manager", "stock_keeper"]);
    const id = parseId((await context.params).id, "purchase order");
    const body = await req.json().catch(() => ({})); const action = String(body.action ?? "send");
    if (action === "cancel" && auth.role === "stock_keeper") throw new PosError("Cancelling purchase orders requires an owner or manager", 403);
    const order = await prisma.document.findFirst({
      where: { id, businessId: auth.businessId, docType: "purchase_order" },
      select: { id: true, status: true, convertedTo: { select: { id: true, docType: true } } },
    });
    if (!order) throw new PosError("Purchase order was not found", 404);
    let status: string;
    if (action === "send") {
      if (order.status !== "draft") throw new PosError("Only draft purchase orders can be sent", 409);
      status = "sent";
    } else if (action === "cancel") {
      if (!["draft", "sent"].includes(order.status) || order.convertedTo.some((doc) => doc.docType === "goods_receipt")) throw new PosError("An order with receipts cannot be cancelled", 409);
      status = "cancelled";
    } else throw new PosError("Invalid status action");
    await prisma.$transaction(async (tx) => {
      await tx.document.update({ where: { id }, data: { status, ...(status === "cancelled" ? { cancelledAt: new Date(), cancelReason: String(body.reason ?? "Cancelled") } : {}) } });
      await tx.auditLog.create({ data: { businessId: auth.businessId, userId: auth.userId, action: `purchase.order.${status}`, entityType: "document", entityId: id, newValues: { status } } });
    });
    return NextResponse.json({ success: true, status });
  } catch (error) { return errorResponse(error); }
}
