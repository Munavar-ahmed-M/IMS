import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { requireAuth, errorResponse } from "@/app/lib/pos-auth";

/** GET /api/pos/bills?q=  — most recent POS bills (max 40) for reprint / cancel. */
export async function GET(req: Request) {
  try {
    const auth = await requireAuth(["owner", "manager", "cashier"]);

    const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
    const docs = await prisma.document.findMany({
      where: {
        businessId: auth.businessId,
        docType: "pos_bill",
        ...(q
          ? {
              OR: [
                { docNumber: { contains: q, mode: "insensitive" } },
                { party: { name: { contains: q, mode: "insensitive" } } },
                { party: { phone: { contains: q } } },
              ],
            }
          : {}),
      },
      orderBy: { createdAt: "desc" },
      take: 40,
      select: {
        id: true,
        docNumber: true,
        createdAt: true,
        grandTotal: true,
        status: true,
        paymentStatus: true,
        party: { select: { name: true } },
      },
    });

    return NextResponse.json({
      bills: docs.map((d) => ({
        id: String(d.id),
        docNumber: d.docNumber,
        createdAt: d.createdAt.toISOString(),
        grandTotal: Number(d.grandTotal),
        status: d.status,
        paymentStatus: d.paymentStatus,
        customer: d.party?.name ?? null,
      })),
    });
  } catch (error) {
    return errorResponse(error);
  }
}
