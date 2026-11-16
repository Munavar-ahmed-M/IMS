import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { requireAuth, PosError, errorResponse } from "@/app/lib/pos-auth";

const GSTIN_RE = /^\d{2}[A-Z]{5}\d{4}[A-Z][1-9A-Z]Z[0-9A-Z]$/;

interface CustomerShape { id: bigint; name: string; phone: string | null; gstin: string | null; state: string | null; billingAddress: string | null }
const shape = (p: CustomerShape) => ({
  id: String(p.id),
  name: p.name,
  phone: p.phone,
  gstin: p.gstin,
  state: p.state,
  billingAddress: p.billingAddress,
});

/** GET /api/pos/customers?q=  — search by name or phone (max 20). */
export async function GET(req: Request) {
  try {
    const auth = await requireAuth(["owner", "manager", "cashier"]);

    const q = new URL(req.url).searchParams.get("q")?.trim() ?? "";
    const parties = await prisma.party.findMany({
      where: {
        businessId: auth.businessId,
        isActive: true,
        partyType: { not: "supplier" },
        ...(q
          ? {
              OR: [
                { name: { contains: q, mode: "insensitive" } },
                { phone: { contains: q } },
              ],
            }
          : {}),
      },
      orderBy: q ? { name: "asc" } : { createdAt: "desc" },
      take: 20,
    });
    return NextResponse.json({ customers: parties.map(shape) });
  } catch (error) {
    return errorResponse(error);
  }
}

/** POST /api/pos/customers — quick-add a customer from the POS screen. */
export async function POST(req: Request) {
  try {
    const auth = await requireAuth(["owner", "manager", "cashier"]);

    const b = await req.json().catch(() => null);
    const name = String(b?.name ?? "").trim();
    const phone = String(b?.phone ?? "").replace(/\s+/g, "").trim() || null;
    const gstin = String(b?.gstin ?? "").toUpperCase().trim() || null;
    const state = String(b?.state ?? "").trim() || null;
    const billingAddress = String(b?.billingAddress ?? "").trim() || null;

    if (!name) throw new PosError("Customer name is required");
    if (gstin && !GSTIN_RE.test(gstin)) throw new PosError("GSTIN format is invalid");

    // Same phone number = same customer; return the existing one.
    if (phone) {
      const existing = await prisma.party.findFirst({
        where: { businessId: auth.businessId, phone, isActive: true },
      });
      if (existing) return NextResponse.json({ customer: shape(existing), existing: true });
    }

    const created = await prisma.party.create({
      data: {
        businessId: auth.businessId,
        name,
        partyType: "customer",
        phone,
        gstin,
        state,
        billingAddress,
      },
    });
    return NextResponse.json({ customer: shape(created) }, { status: 201 });
  } catch (error) {
    return errorResponse(error);
  }
}
