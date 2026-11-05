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

// GET: Fetch customers or suppliers
export async function GET(req: Request) {
  try {
    const auth = await getAuthBusiness();

    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const businessId = BigInt(auth.businessId);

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

    return NextResponse.json({
      success: true,
      parties: serializeBigInt(parties),
    });
  } catch (error: any) {
    console.error("Fetch parties error:", error);

    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}

// POST: Create customer or supplier
export async function POST(req: Request) {
  try {
    const auth = await getAuthBusiness();

    if (!auth) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const businessId = BigInt(auth.businessId);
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

    const party = await prisma.party.create({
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

    return NextResponse.json({
      success: true,
      party: serializeBigInt(party),
    });
  } catch (error: any) {
    console.error("Create party error:", error);

    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}
