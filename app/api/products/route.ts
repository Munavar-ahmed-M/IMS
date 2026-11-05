import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifyToken, serializeBigInt } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";

// Helper to extract verified tenant business ID
async function getAuthBusiness() {
  const cookieStore = await cookies();
  const token = cookieStore.get("apex_token")?.value;
  if (!token) return null;
  return verifyToken(token);
}

// GET: List all products with current stock level, category, and unit
export async function GET() {
  try {
    const auth = await getAuthBusiness();
    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const businessId = BigInt(auth.businessId);

    const products = await prisma.product.findMany({
      where: { businessId, isActive: true },
      include: {
        category: true,
        unit: true,
        taxRate: true,
      },
      orderBy: { createdAt: "desc" },
    });

    // Fetch stock levels cache for these products
    const stockLevels = await prisma.stockLevel.findMany({
      where: { businessId },
    });
    const stockMap = new Map(
      stockLevels.map((s) => [s.productId.toString(), Number(s.qtyOnHand)]),
    );

    const data = products.map((p) => ({
      ...p,
      qtyOnHand: stockMap.get(p.id.toString()) || 0,
    }));

    return NextResponse.json({
      success: true,
      products: serializeBigInt(data),
    });
  } catch (error: any) {
    console.error("Fetch products error:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}

// POST: Create a new product and optionally log opening stock ledger movement
export async function POST(req: Request) {
  try {
    const auth = await getAuthBusiness();
    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const businessId = BigInt(auth.businessId);
    const userId = BigInt(auth.userId);
    const body = await req.json();

    const {
      name,
      sku,
      barcode,
      categoryId,
      unitId,
      hsnCode,
      taxRateId,
      salePrice,
      mrp,
      costPrice,
      reorderLevel,
      trackStock,
      openingQty, // Optional opening stock
    } = body;

    if (!name || !sku || !unitId) {
      return NextResponse.json(
        { error: "Name, SKU, and Unit are required" },
        { status: 400 },
      );
    }

    // Run creation in a transaction (Product + Stock Movement Ledger + Stock Level Cache)
    const result = await prisma.$transaction(async (tx) => {
      const product = await tx.product.create({
        data: {
          businessId,
          name,
          sku,
          barcode: barcode || null,
          categoryId: categoryId ? BigInt(categoryId) : null,
          unitId: BigInt(unitId),
          hsnCode: hsnCode || null,
          taxRateId: taxRateId ? BigInt(taxRateId) : null,
          salePrice: salePrice ? Number(salePrice) : 0,
          mrp: mrp ? Number(mrp) : null,
          costPrice: costPrice ? Number(costPrice) : 0,
          reorderLevel: reorderLevel ? Number(reorderLevel) : 0,
          trackStock: trackStock ?? true,
        },
      });

      let initialQty = Number(openingQty || 0);

      // If trackStock is true and openingQty is provided, write to stock_movements ledger
      if (product.trackStock && initialQty !== 0) {
        await tx.stockMovement.create({
          data: {
            businessId,
            productId: product.id,
            movementType: "opening",
            qtyChange: initialQty,
            unitCost: product.costPrice,
            reason: "Opening stock initialization",
            createdBy: userId,
          },
        });

        // Upsert stock level cache
        await tx.stockLevel.upsert({
          where: {
            businessId_productId: { businessId, productId: product.id },
          },
          update: { qtyOnHand: { increment: initialQty } },
          create: { businessId, productId: product.id, qtyOnHand: initialQty },
        });
      } else {
        // Initialize zero stock cache entry
        await tx.stockLevel
          .create({
            data: { businessId, productId: product.id, qtyOnHand: 0 },
          })
          .catch(() => {});
      }

      return product;
    });

    return NextResponse.json({
      success: true,
      product: serializeBigInt(result),
    });
  } catch (error: any) {
    console.error("Create product error:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}
