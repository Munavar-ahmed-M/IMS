import { NextResponse } from "next/server";
import { serializeBigInt } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";
import { getAuth, requireAuth } from "@/app/lib/pos-auth";

// GET: Fetch customers or suppliers
export async function GET(req: Request) {
  try {
    const auth = await getAuth();

    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const businessId = auth.businessId;

    const { searchParams } = new URL(req.url);
    const type = searchParams.get("type");

    if (type && !["customer", "supplier"].includes(type)) {
      return NextResponse.json(
        { error: "Invalid party type" },
        { status: 400 },
      );
    }

    const parties = await prisma.party.findMany({
      where: {
        businessId,
        isActive: true,
        ...(type ? { partyType: type } : {}),
      },
      orderBy: {
        createdAt: "desc",
      },
    });

    const partyIds = parties.map((party) => party.id);
    const [documentTotals, paymentTotals] = partyIds.length
      ? await Promise.all([
          prisma.document.groupBy({
            by: ["partyId", "docType"],
            where: {
              businessId,
              partyId: { in: partyIds },
              status: { not: "cancelled" },
              docType: { in: ["sale_invoice", "pos_bill", "sale_return"] },
            },
            _sum: { grandTotal: true },
          }),
          prisma.payment.groupBy({
            by: ["partyId", "direction"],
            where: { businessId, partyId: { in: partyIds } },
            _sum: { amount: true },
          }),
        ])
      : [[], []];

    const balances = new Map(
      parties.map((party) => [party.id, Number(party.openingBalance)]),
    );

    for (const total of documentTotals) {
      if (total.partyId === null) continue;
      const amount = Number(total._sum.grandTotal ?? 0);
      const signedAmount = total.docType === "sale_return" ? -amount : amount;
      balances.set(total.partyId, (balances.get(total.partyId) ?? 0) + signedAmount);
    }

    for (const total of paymentTotals) {
      if (total.partyId === null) continue;
      const amount = Number(total._sum.amount ?? 0);
      const signedAmount = total.direction === "out" ? amount : -amount;
      balances.set(total.partyId, (balances.get(total.partyId) ?? 0) + signedAmount);
    }

    const partiesWithBalances = parties.map((party) => ({
      ...party,
      currentBalance: Math.round((balances.get(party.id) ?? 0) * 100) / 100,
    }));

    return NextResponse.json({
      success: true,
      parties: serializeBigInt(partiesWithBalances),
    });
  } catch (error: unknown) {
    console.error("Fetch parties error:", error);

    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal Server Error" },
      { status: 500 },
    );
  }
}

// POST: Create customer or supplier
export async function POST(req: Request) {
  try {
    const auth = await requireAuth(["owner", "manager", "cashier"]);
    const businessId = auth.businessId;
    const body = await req.json();

    const { name, type, phone, email, gstin, address, creditLimit } = body;

    if (!name || !type) {
      return NextResponse.json(
        { error: "Name and Party Type are required" },
        { status: 400 },
      );
    }

    if (!["customer", "supplier"].includes(type)) {
      return NextResponse.json(
        { error: "Invalid party type" },
        { status: 400 },
      );
    }

    const party = await prisma.$transaction(async (tx) => {
      const created = await tx.party.create({
        data: {
          businessId,
          name,
          partyType: type,
          phone: phone || null,
          email: email || null,
          gstin: gstin || null,
          billingAddress: address || null,
          creditLimit: creditLimit ? Number(creditLimit) : null,
        },
      });
      await tx.auditLog.create({
        data: {
          businessId,
          userId: BigInt(auth.userId),
          action: `party.${type}.created`,
          entityType: "party",
          entityId: created.id,
          newValues: {
            name: created.name,
            partyType: created.partyType,
            gstin: created.gstin,
            creditLimit: created.creditLimit ? Number(created.creditLimit) : null,
          },
        },
      });
      return created;
    });

    return NextResponse.json({
      success: true,
      party: serializeBigInt(party),
    });
  } catch (error: unknown) {
    console.error("Create party error:", error);

    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal Server Error" },
      { status: 500 },
    );
  }
}
