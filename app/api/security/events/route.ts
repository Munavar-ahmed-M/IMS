import { NextResponse } from "next/server";
import { requireAuth, errorResponse } from "@/app/lib/pos-auth";
import { prisma } from "@/app/lib/prisma";

export async function GET(request: Request) {
  try {
    const auth = await requireAuth(["owner", "manager"]);
    const url = new URL(request.url);
    const severity = url.searchParams.get("severity");
    const events = await prisma.securityEvent.findMany({
      where: { businessId: auth.businessId, ...(severity && ["info", "warning", "critical"].includes(severity) ? { severity } : {}) },
      orderBy: { createdAt: "desc" },
      take: 100,
      select: { id: true, severity: true, category: true, action: true, metadata: true, createdAt: true, deliveredAt: true, user: { select: { name: true, email: true } } },
    });
    return NextResponse.json({ events: events.map((event) => ({ ...event, id: String(event.id) })) });
  } catch (error) { return errorResponse(error); }
}
