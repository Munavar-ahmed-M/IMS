import { NextResponse } from "next/server";
import { serializeBigInt } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";
import { requireAuth } from "@/app/lib/pos-auth";

export async function POST(req: Request) {
  try {
    const auth = await requireAuth(["owner", "manager", "stock_keeper"]);
    const businessId = auth.businessId;
    const userId = auth.userId;
    const { productId, qtyChange, movementType, reason } = await req.json();

    if (!productId || qtyChange === undefined || !movementType || !reason) {
      return NextResponse.json(
        {
          error:
            "Product ID, quantity change, movement type, and reason are required",
        },
        { status: 400 },
      );
    }

    const changeNum = Number(qtyChange);
    if (changeNum === 0) {
      return NextResponse.json(
        { error: "Quantity change cannot be zero" },
        { status: 400 },
      );
    }

    const result = await prisma.$transaction(async (tx) => {
      // 1. Write immutable ledger movement
      const movement = await tx.stockMovement.create({
        data: {
          businessId,
          productId: BigInt(productId),
          movementType, // adjustment, damage, expiry, theft, count_correction
          qtyChange: changeNum,
          reason,
          createdBy: userId,
        },
      });

      // 2. Update stock level cache
      const updatedLevel = await tx.stockLevel.upsert({
        where: {
          businessId_productId: { businessId, productId: BigInt(productId) },
        },
        update: { qtyOnHand: { increment: changeNum } },
        create: {
          businessId,
          productId: BigInt(productId),
          qtyOnHand: changeNum,
        },
      });

      await tx.auditLog.create({
        data: {
          businessId,
          userId,
          action: "inventory.stock.adjusted",
          entityType: "stock_movement",
          entityId: movement.id,
          newValues: {
            productId: String(productId),
            quantityChange: changeNum,
            movementType,
            reason,
            resultingQuantity: Number(updatedLevel.qtyOnHand),
          },
        },
      });

      return { movement, updatedLevel };
    });

    return NextResponse.json({ success: true, data: serializeBigInt(result) });
  } catch (error: unknown) {
    console.error("Stock adjustment error:", error);
    return NextResponse.json(
      { error: error instanceof Error ? error.message : "Internal Server Error" },
      { status: 500 },
    );
  }
}
