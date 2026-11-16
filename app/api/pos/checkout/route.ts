import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { requireAuth, PosError, parseId, errorResponse } from "@/app/lib/pos-auth";
import { calcBill, isInterstateSupply, round2 } from "@/app/lib/gst";
import { loadInvoice } from "@/app/lib/invoice-data";

const PAYMENT_MODES = ["cash", "upi", "card", "bank_transfer", "cheque", "other"];
type JsonRecord = Record<string, unknown>;

/**
 * POST /api/pos/checkout
 *
 * Body:
 * {
 *   items:    [{ productId, quantity, discountPct? }],
 *   partyId?: string,
 *   payments: [{ mode, amount, referenceNo? }],   // empty = full credit sale
 *   billDiscount?: { type: "amount" | "percent", value: number },
 *   notes?: string
 * }
 *
 * Prices, tax rates, HSN, unit and cost always come from the database, never
 * from the browser.
 */
export async function POST(req: Request) {
  try {
    const auth = await requireAuth(["owner", "manager", "cashier"]);
    const { businessId, userId } = auth;

    const body = await req.json().catch(() => null) as JsonRecord | null;
    if (!body) throw new PosError("Invalid request body");

    // ---------- validate input ----------
    const rawItems = body.items;
    if (!Array.isArray(rawItems) || rawItems.length === 0) throw new PosError("Cart is empty");
    if (rawItems.length > 200) throw new PosError("Too many line items in one bill");

    const cart = rawItems.map((value: unknown, i: number) => {
      if (!value || typeof value !== "object") throw new PosError(`Invalid item on line ${i + 1}`);
      const it = value as JsonRecord;
      const qty = Number(it.quantity);
      const discountPct = Number(it.discountPct ?? 0);
      if (!Number.isFinite(qty) || qty <= 0) throw new PosError(`Invalid quantity on line ${i + 1}`);
      if (Math.abs(qty * 1000 - Math.round(qty * 1000)) > 1e-6)
        throw new PosError(`Quantity on line ${i + 1} can have at most 3 decimals`);
      if (!Number.isFinite(discountPct) || discountPct < 0 || discountPct > 100)
        throw new PosError(`Invalid discount on line ${i + 1}`);
      return { productId: parseId(it.productId ?? it.id, "product"), qty, discountPct };
    });

    let billDiscount: { type: "amount" | "percent"; value: number } | null = null;
    const rawDiscount = body.billDiscount && typeof body.billDiscount === "object" ? body.billDiscount as JsonRecord : null;
    if (rawDiscount && Number(rawDiscount.value) > 0) {
      const type = rawDiscount.type === "percent" ? "percent" : "amount";
      const value = Number(rawDiscount.value);
      if (!Number.isFinite(value) || (type === "percent" && value > 100))
        throw new PosError("Invalid bill discount");
      billDiscount = { type, value };
    }

    // Accept the old single-payment shape too.
    let rawPayments: JsonRecord[] = Array.isArray(body.payments) ? body.payments.filter((item): item is JsonRecord => Boolean(item) && typeof item === "object") : [];
    if (!Array.isArray(body.payments) && body.paymentMode) {
      rawPayments = [{ mode: body.paymentMode, amount: body.amountPaid }];
    }
    const payments = rawPayments
      .map((p) => ({
        mode: String(p.mode ?? "cash"),
        amount: round2(Number(p.amount)),
        referenceNo: p.referenceNo ? String(p.referenceNo).slice(0, 60) : null,
      }))
      .filter((p) => p.amount !== 0);
    for (const p of payments) {
      if (!PAYMENT_MODES.includes(p.mode)) throw new PosError(`Unknown payment mode "${p.mode}"`);
      if (!Number.isFinite(p.amount) || p.amount < 0) throw new PosError("Invalid payment amount");
    }
    const notes = body.notes ? String(body.notes).slice(0, 500) : null;
    const partyId = body.partyId ? parseId(body.partyId, "customer") : null;

    // ---------- everything below is one atomic transaction ----------
    const invoice = await prisma.$transaction(
      async (tx) => {
        const business = await tx.business.findUnique({
          where: { id: businessId },
          include: { settings: true },
        });
        if (!business) throw new PosError("Business not found", 404);
        const settings = business.settings;
        const gstEnabled = settings?.gstEnabled ?? false;
        const allowNegativeStock = settings?.allowNegativeStock ?? true;
        const roundOffTotal = settings?.roundOffTotal ?? true;

        const party = partyId
          ? await tx.party.findFirst({ where: { id: partyId, businessId, isActive: true } })
          : null;
        if (partyId && !party) throw new PosError("Customer not found", 404);

        const ids = [...new Set(cart.map((c) => c.productId))];
        const products = await tx.product.findMany({
          where: { businessId, id: { in: ids }, isActive: true },
          include: { unit: true, taxRate: true },
        });
        const byId = new Map(products.map((p) => [p.id, p]));

        for (const c of cart) {
          const p = byId.get(c.productId);
          if (!p) throw new PosError("A product in the cart no longer exists or is inactive", 400);
          if (!p.unit.allowDecimal && !Number.isInteger(c.qty))
            throw new PosError(`"${p.name}" can only be sold in whole ${p.unit.symbol}`);
        }

        // ---------- totals (server-side, authoritative) ----------
        const calc = calcBill(
          cart.map((c) => {
            const p = byId.get(c.productId)!;
            return {
              qty: c.qty,
              unitPrice: Number(p.salePrice),
              discountPct: c.discountPct,
              taxRatePct: gstEnabled ? Number(p.taxRate?.ratePct ?? 0) : 0,
              priceIncludesTax: p.priceIncludesTax,
            };
          }),
          { billDiscount, roundOff: roundOffTotal },
        );

        // ---------- payments ----------
        const paid = round2(payments.reduce((a, p) => a + p.amount, 0));
        if (paid > calc.grandTotal + 0.001)
          throw new PosError("Payment is more than the bill total");
        if (paid < calc.grandTotal - 0.001 && !party)
          throw new PosError("Select a customer to bill on credit or accept part payment");
        const paymentStatus =
          paid >= calc.grandTotal - 0.001 ? "PAID" : paid > 0 ? "PARTIAL" : "UNPAID";

        // ---------- document number (atomic) ----------
        const sequence = await tx.documentSequence.upsert({
          where: { businessId_docType: { businessId, docType: "pos_bill" } },
          create: {
            businessId,
            docType: "pos_bill",
            prefix: "POS-",
            nextNumber: BigInt(2),
          },
          update: { nextNumber: { increment: BigInt(1) } },
        });
        const docNumber = `${sequence.prefix}${String(sequence.nextNumber - BigInt(1)).padStart(6, "0")}`;

        // Today's date in the business time zone (docDate is a DATE column).
        const tz = settings?.timezone ?? "Asia/Kolkata";
        const ymd = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
        const docDate = new Date(`${ymd}T00:00:00.000Z`);

        const isInterstate = gstEnabled && isInterstateSupply(business.state, party?.state);

        const document = await tx.document.create({
          data: {
            businessId,
            docType: "pos_bill",
            docNumber,
            docDate,
            partyId: party?.id ?? null,
            status: "completed",
            paymentStatus,
            isInterstate,
            subtotal: calc.subtotal,
            discountTotal: calc.discountTotal,
            taxTotal: calc.taxTotal,
            roundOff: calc.roundOff,
            grandTotal: calc.grandTotal,
            notes,
            terms: settings?.invoiceTerms ?? null,
            createdBy: userId,
            items: {
              create: cart.map((c, i) => {
                const p = byId.get(c.productId)!;
                const l = calc.lines[i];
                return {
                  businessId,
                  lineNo: i + 1,
                  productId: p.id,
                  itemName: p.name,
                  hsnCode: p.hsnCode,
                  qty: c.qty,
                  unitSymbol: p.unit.symbol,
                  unitPrice: Number(p.salePrice),
                  discountPct: c.discountPct,
                  discountAmount: l.discountAmount,
                  taxRatePct: gstEnabled ? Number(p.taxRate?.ratePct ?? 0) : 0,
                  taxAmount: l.taxAmount,
                  lineTotal: l.lineTotal,
                  costPrice: Number(p.costPrice),
                };
              }),
            },
          },
          include: { items: true },
        });

        // ---------- payments ----------
        for (const p of payments.filter((x) => x.amount > 0)) {
          await tx.payment.create({
            data: {
              businessId,
              documentId: document.id,
              partyId: party?.id ?? null,
              direction: "in",
              amount: p.amount,
              paymentMode: p.mode,
              referenceNo: p.referenceNo,
              note: notes,
              createdBy: userId,
            },
          });
        }

        // ---------- stock ----------
        const itemByLine = new Map(document.items.map((it) => [it.lineNo, it]));
        const deductions = new Map<bigint, number>();

        for (let i = 0; i < cart.length; i++) {
          const p = byId.get(cart[i].productId)!;
          if (!p.trackStock || p.itemType === "service") continue;

          await tx.stockMovement.create({
            data: {
              businessId,
              productId: p.id,
              movementType: "sale",
              qtyChange: -cart[i].qty,
              unitCost: Number(p.costPrice),
              documentId: document.id,
              documentItemId: itemByLine.get(i + 1)?.id ?? null,
              createdBy: userId,
            },
          });
          deductions.set(p.id, (deductions.get(p.id) ?? 0) + cart[i].qty);
        }

        for (const [productId, qty] of deductions) {
          const level = await tx.stockLevel.upsert({
            where: { businessId_productId: { businessId, productId } },
            update: { qtyOnHand: { decrement: qty } },
            create: { businessId, productId, qtyOnHand: -qty },
          });
          // Checked after the atomic decrement, so two cashiers can't both oversell.
          if (!allowNegativeStock && Number(level.qtyOnHand) < 0) {
            throw new PosError(
              `Not enough stock for "${byId.get(productId)!.name}" (available ${
                Number(level.qtyOnHand) + qty
              })`,
              409,
            );
          }
        }

        await tx.auditLog.create({
          data: {
            businessId,
            userId,
            action: "pos.checkout",
            entityType: "document",
            entityId: document.id,
            newValues: {
              docNumber,
              grandTotal: calc.grandTotal,
              paid,
              paymentStatus,
              lines: cart.length,
            },
          },
        });

        const inv = await loadInvoice(tx, businessId, document.id);
        if (!inv) throw new PosError("Could not load the saved bill", 500);
        return inv;
      },
      { timeout: 20000, maxWait: 5000 },
    );

    return NextResponse.json({ success: true, invoice });
  } catch (error) {
    return errorResponse(error);
  }
}
