import { NextResponse } from "next/server";
import { serializeBigInt } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";
import { getAuth } from "@/app/lib/pos-auth";

export async function GET() {
  try {
    const auth = await getAuth();
    if (!auth)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const businessId = auth.businessId;

    const [units, categories, taxRates] = await Promise.all([
      prisma.unit.findMany({ where: { businessId } }),
      prisma.category.findMany({ where: { businessId } }),
      prisma.taxRate.findMany({ where: { businessId, isActive: true } }),
    ]);

    return NextResponse.json({
      success: true,
      meta: serializeBigInt({ units, categories, taxRates }),
    });
  } catch (error: unknown) {
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal Server Error" },
      { status: 500 },
    );
  }
}
