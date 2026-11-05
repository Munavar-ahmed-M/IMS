import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifyToken, serializeBigInt } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";

async function getAuthBusiness() {
  const cookieStore = await cookies();
  const token = cookieStore.get("apex_token")?.value;

  if (!token) return null;

  return verifyToken(token);
}

export async function POST(req: Request) {
  try {
    const auth = await getAuthBusiness();

    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const businessId = BigInt(auth.businessId);
    const userId = BigInt(auth.userId);

    const { items, partyId, paymentMode, amountPaid, notes } = await req.json();

    // Validate cart
    if (!Array.isArray(items) || items.length === 0) {
      return NextResponse.json({ error: "Cart is empty" }, { status: 400 });
    }

    const result = await prisma.$transaction(async (tx) => {
      // 1. Generate POS document number atomically

      const sequence = await tx.documentSequence.upsert({
        where: {
          businessId_docType: {
            businessId,
            docType: "pos_bill",
          },
        },
        create: {
          businessId,
          docType: "pos_bill",
          prefix: "POS-",
          nextNumber: 2n,
        },
        update: {
          nextNumber: {
            increment: 1n,
          },
        },
      });

      // The current transaction owns the previous number
      const nextNum = sequence.nextNumber - 1n;
      const docNo = `${sequence.prefix}${String(nextNum).padStart(6, "0")}`;

      // 2. Calculate item totals

      let subtotal = 0;
      let taxTotal = 0;

      const preparedItems = items.map((item: any, index: number) => {
        const qty = Number(item.quantity);
        const rate = Number(item.salePrice);
        const taxRate = Number(item.taxPercent || 0);

        const itemName = item.name || item.itemName;

        if (
          !Number.isFinite(qty) ||
          qty <= 0 ||
          !Number.isFinite(rate) ||
          rate < 0 ||
          !Number.isFinite(taxRate) ||
          taxRate < 0 ||
          !itemName ||
          !item.id
        ) {
          throw new Error(`Invalid product details at item ${index + 1}`);
        }

        const itemSubtotal = qty * rate;
        const itemTax =
          Math.round(((itemSubtotal * taxRate) / 100) * 100) / 100;

        const itemTotal = Math.round((itemSubtotal + itemTax) * 100) / 100;

        subtotal += itemSubtotal;
        taxTotal += itemTax;

        return {
          businessId,
          lineNo: index + 1,
          productId: BigInt(item.id),
          itemName,
          qty,
          unitPrice: rate,
          taxRatePct: taxRate,
          taxAmount: itemTax,
          lineTotal: itemTotal,
          costPrice: Number(item.costPrice || 0),
        };
      });

      subtotal = Math.round(subtotal * 100) / 100;
      taxTotal = Math.round(taxTotal * 100) / 100;

      const grandTotal = Math.round((subtotal + taxTotal) * 100) / 100;

      // 3. Calculate payment status

      const paid = amountPaid == null ? grandTotal : Number(amountPaid);

      if (!Number.isFinite(paid) || paid < 0 || paid > grandTotal) {
        throw new Error("Invalid payment amount");
      }

      const paymentStatus =
        paid >= grandTotal ? "PAID" : paid > 0 ? "PARTIAL" : "UNPAID";

      // 4. Create Document

      const document = await tx.document.create({
        data: {
          businessId,
          docType: "pos_bill",
          docNumber: docNo,
          docDate: new Date(),

          partyId: partyId ? BigInt(partyId) : null,

          status: "completed",
          paymentStatus,
          taxTotal,
          subtotal,

          grandTotal,

          createdBy: userId,

          items: {
            create: preparedItems,
          },
        },
      });

      // 5. Record Payment

      if (paid > 0) {
        await tx.payment.create({
          data: {
            businessId,
            documentId: document.id,

            partyId: partyId ? BigInt(partyId) : null,

            direction: "in",
            amount: paid,
            paymentMode: paymentMode || "cash",
            note: notes || null,
            createdBy: userId,
          },
        });
      }

      // 6. Update Stock Movement and Stock Level

      for (const item of items) {
        if (item.trackStock) {
          const qtyDeduction = -Math.abs(Number(item.quantity));

          await tx.stockMovement.create({
            data: {
              businessId,
              productId: BigInt(item.id),
              movementType: "sale",
              qtyChange: qtyDeduction,
              documentId: document.id,
              unitCost: Number(item.costPrice || 0),
              createdBy: userId,
            },
          });

          await tx.stockLevel.upsert({
            where: {
              businessId_productId: {
                businessId,
                productId: BigInt(item.id),
              },
            },

            update: {
              qtyOnHand: {
                increment: qtyDeduction,
              },
            },

            create: {
              businessId,
              productId: BigInt(item.id),
              qtyOnHand: qtyDeduction,
            },
          });
        }
      }

      return document;
    });

    return NextResponse.json({
      success: true,
      message: "POS checkout completed successfully",
      document: serializeBigInt(result),
    });
  } catch (error: any) {
    console.error("POS Checkout error:", error);

    return NextResponse.json(
      {
        error: error.message || "Internal Server Error",
      },
      { status: 500 },
    );
  }
}
