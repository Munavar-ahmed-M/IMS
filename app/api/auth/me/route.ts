import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { getAuth } from "@/app/lib/pos-auth";
import { prisma } from "@/app/lib/prisma";

export async function GET() {
  try {
    const current = await getAuth();
    if (!current) return NextResponse.json({ user: null }, { status: 401 });

    const user = await prisma.user.findUnique({
      where: { id: current.userId },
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
    unstable_rethrow(error);
    console.error("Auth /me error:", error);
    return NextResponse.json({ user: null }, { status: 500 });
  }
}
