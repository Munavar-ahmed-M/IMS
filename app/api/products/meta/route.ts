import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifyToken, serializeBigInt } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";

export async function GET() {
  try {
    const cookieStore = await cookies();
    const token = cookieStore.get("apex_token")?.value;
    if (!token)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const auth = verifyToken(token);
    if (!auth)
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

    const businessId = BigInt(auth.businessId);

    const [units, categories, taxRates] = await Promise.all([
      prisma.unit.findMany({ where: { businessId } }),
      prisma.category.findMany({ where: { businessId } }),
      prisma.taxRate.findMany({ where: { businessId, isActive: true } }),
    ]);

    return NextResponse.json({
      success: true,
      meta: serializeBigInt({ units, categories, taxRates }),
    });
  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}
