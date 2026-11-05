import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { verifyToken } from "@/app/lib/auth";
import { prisma } from "@/app/lib/prisma";

export async function GET() {
  try {
    const cookieStore = await cookies(); // <-- Added await here
    const token = cookieStore.get("apex_token")?.value;

    if (!token) {
      return NextResponse.json({ user: null }, { status: 401 });
    }

    const payload = verifyToken(token);
    if (!payload) {
      return NextResponse.json({ user: null }, { status: 401 });
    }

    const user = await prisma.user.findUnique({
      where: { id: BigInt(payload.userId) },
      include: { business: true },
    });

    if (!user || !user.isActive) {
      return NextResponse.json({ user: null }, { status: 401 });
    }

    return NextResponse.json({
      user: {
        id: user.id.toString(),
        name: user.name,
        email: user.email,
        role: user.role,
        businessId: user.businessId.toString(),
        businessName: user.business.name,
      },
    });
  } catch (error) {
    console.error("Auth /me error:", error); // Helpful for debugging if any other issue arises
    return NextResponse.json({ user: null }, { status: 500 });
  }
}
