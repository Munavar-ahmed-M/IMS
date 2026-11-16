import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { requireAuth, parseId, errorResponse } from "@/app/lib/pos-auth";
import { loadInvoice } from "@/app/lib/invoice-data";

/** GET /api/pos/bills/:id — full invoice data (for preview / reprint). */
export async function GET(_req: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    const auth = await requireAuth(["owner", "manager", "cashier"]);

    const { id } = await ctx.params;
    const invoice = await loadInvoice(prisma, auth.businessId, parseId(id, "bill id"));
    if (!invoice) return NextResponse.json({ error: "Bill not found" }, { status: 404 });

    return NextResponse.json({ invoice });
  } catch (error) {
    return errorResponse(error);
  }
}
