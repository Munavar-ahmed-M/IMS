import { NextResponse } from "next/server";
import { loadInvoice } from "@/app/lib/invoice-data";
import { prisma } from "@/app/lib/prisma";
import { errorResponse, requireAuth, parseId } from "@/app/lib/pos-auth";

export async function GET(
  _req: Request,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const auth = await requireAuth(["owner", "manager", "cashier"]);
    const { id } = await context.params;
    const document = await loadInvoice(
      prisma,
      auth.businessId,
      parseId(id, "document id"),
    );
    if (!document) {
      return NextResponse.json({ error: "Document not found" }, { status: 404 });
    }
    return NextResponse.json({ document });
  } catch (error) {
    return errorResponse(error);
  }
}
