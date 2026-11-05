import { NextResponse } from "next/server";
import { prisma } from "@/app/lib/prisma";
import bcrypt from "bcryptjs";
import { signToken, serializeBigInt } from "@/app/lib/auth";

export async function POST(req: Request) {
  try {
    const { shopName, name, email, password, phone } = await req.json();

    if (!shopName || !name || !email || !password) {
      return NextResponse.json(
        { error: "Missing required fields" },
        { status: 400 },
      );
    }

    const existingUser = await prisma.user.findUnique({ where: { email } });
    if (existingUser) {
      return NextResponse.json(
        { error: "Email already registered" },
        { status: 400 },
      );
    }

    const passwordHash = await bcrypt.hash(password, 10);

    // Transaction to create Business, Settings, Default Sequences, and Owner user
    const result = await prisma.$transaction(async (tx) => {
      const business = await tx.business.create({
        data: { name: shopName, email },
      });

      await tx.businessSetting.create({
        data: { businessId: business.id },
      });

      // Default Document Sequences
      const prefixes = {
        pos_bill: "POS-",
        sale_invoice: "INV-",
        quotation: "QT-",
        sale_return: "CN-",
        purchase_order: "PO-",
        purchase_bill: "PB-",
        purchase_return: "DN-",
      };
      type DocType = keyof typeof prefixes;
      const docTypes: DocType[] = [
        "pos_bill",
        "sale_invoice",
        "quotation",
        "sale_return",
        "purchase_order",
        "purchase_bill",
        "purchase_return",
      ];

      for (const dt of docTypes) {
        await tx.documentSequence.create({
          data: {
            businessId: business.id,
            docType: dt,
            prefix: prefixes[dt] || "",
            nextNumber: 1,
          },
        });
      }

      // Default Units & Category
      const defaultUnit = await tx.unit.create({
        data: {
          businessId: business.id,
          name: "Pieces",
          symbol: "pcs",
          allowDecimal: false,
        },
      });
      await tx.category.create({
        data: { businessId: business.id, name: "General" },
      });

      const user = await tx.user.create({
        data: {
          businessId: business.id,
          name,
          email,
          phone,
          passwordHash,
          role: "owner",
        },
      });

      return { business, user };
    });

    const tokenPayload = {
      userId: result.user.id.toString(),
      businessId: result.business.id.toString(),
      role: result.user.role,
      email: result.user.email,
      name: result.user.name,
    };
    console.log(tokenPayload);
    const token = signToken(tokenPayload);
    console.log("token = ", token);

    const response = NextResponse.json({
      success: true,
      user: serializeBigInt(result.user),
    });
    response.cookies.set({
      name: "apex_token",
      value: token,
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      maxAge: 60 * 60 * 24 * 7, // 7 days
    });

    return response;
  } catch (error: any) {
    console.error("Signup error:", error);
    return NextResponse.json(
      { error: error.message || "Internal Server Error" },
      { status: 500 },
    );
  }
}
