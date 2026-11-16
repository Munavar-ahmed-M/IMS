import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import { getAuth, errorResponse } from "@/app/lib/pos-auth";

/**
 * GET /api/pos/catalog
 * Everything the POS screen needs in one call. Cost price is deliberately not
 * sent to the browser.
 */
export async function GET() {
  try {
    const auth = await getAuth();
    if (!auth) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    const { businessId } = auth;

    const [business, products, categories] = await Promise.all([
      prisma.business.findUnique({ where: { id: businessId }, include: { settings: true } }),
      prisma.product.findMany({
        where: { businessId, isActive: true },
        include: {
          category: { select: { name: true } },
          unit: true,
          taxRate: true,
          stockLevels: { where: { businessId } },
        },
        orderBy: { name: "asc" },
        take: 5000,
      }),
      prisma.category.findMany({ where: { businessId }, orderBy: { name: "asc" } }),
    ]);
    if (!business) return NextResponse.json({ error: "Business not found" }, { status: 404 });

    const s = business.settings;

    return NextResponse.json(
      {
        business: {
          name: business.name,
          state: business.state,
          gstin: business.gstin,
        },
        settings: {
          gstEnabled: s?.gstEnabled ?? false,
          allowNegativeStock: s?.allowNegativeStock ?? true,
          roundOffTotal: s?.roundOffTotal ?? true,
          lowStockAlerts: s?.lowStockAlerts ?? true,
        },
        categories: categories.map((c) => ({ id: String(c.id), name: c.name })),
        products: products.map((p) => ({
          id: String(p.id),
          name: p.name,
          sku: p.sku,
          barcode: p.barcode,
          categoryId: p.categoryId ? String(p.categoryId) : null,
          categoryName: p.category?.name ?? null,
          unitSymbol: p.unit.symbol,
          allowDecimal: p.unit.allowDecimal,
          hsnCode: p.hsnCode,
          taxRatePct: Number(p.taxRate?.ratePct ?? 0),
          salePrice: Number(p.salePrice),
          mrp: p.mrp ? Number(p.mrp) : null,
          priceIncludesTax: p.priceIncludesTax,
          trackStock: p.trackStock && p.itemType !== "service",
          itemType: p.itemType,
          qtyOnHand: Number(p.stockLevels[0]?.qtyOnHand ?? 0),
          reorderLevel: Number(p.reorderLevel),
        })),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return errorResponse(error);
  }
}
