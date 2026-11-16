import { NextResponse } from "next/server";
import { serializeBigInt } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";
import { getAuth, requireAuth } from "@/app/lib/pos-auth";

// GET: List all products with current stock level, category, and unit
export async function GET() {
  try {
    const auth = await getAuth();
    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const businessId = auth.businessId;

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
  } catch (error: unknown) {
    console.error("Fetch products error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal Server Error" },
      { status: 500 },
    );
  }
}

// POST: Create a new product and optionally log opening stock ledger movement
export async function POST(req: Request) {
  try {
    const auth = await requireAuth(["owner", "manager", "stock_keeper"]);
    const businessId = auth.businessId;
    const userId = auth.userId;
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

      const initialQty = Number(openingQty || 0);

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

      await tx.auditLog.create({
        data: {
          businessId,
          userId,
          action: "catalog.product.created",
          entityType: "product",
          entityId: product.id,
          newValues: {
            name: product.name,
            sku: product.sku,
            costPrice: Number(product.costPrice),
            salePrice: Number(product.salePrice),
            openingQty: initialQty,
            reorderLevel: Number(product.reorderLevel),
          },
        },
      });

      return product;
    });

    return NextResponse.json({
      success: true,
      product: serializeBigInt(result),
    });
  } catch (error: unknown) {
    console.error("Create product error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal Server Error" },
      { status: 500 },
    );
  }
}
