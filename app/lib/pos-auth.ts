import { NextResponse } from "next/server";
import { unstable_rethrow } from "next/navigation";
import { auth } from "@/auth";
import { prisma } from "@/app/lib/prisma";
import { emitSecurityEvent } from "@/app/lib/security-events";

export const APP_ROLES = ["owner", "manager", "cashier", "stock_keeper"] as const;
export type AppRole = (typeof APP_ROLES)[number];

export async function getAuth() {
  const session = await auth();
  const sessionUser = session?.user;
  if (!sessionUser?.id || !sessionUser.businessId) return null;
  const user = await prisma.user.findFirst({
    where: { id: BigInt(sessionUser.id), businessId: BigInt(sessionUser.businessId), isActive: true },
    select: { id: true, businessId: true, role: true, email: true, name: true, sessionVersion: true },
  });
  if (!user || user.sessionVersion !== sessionUser.sessionVersion) return null;
  return { businessId: user.businessId, userId: user.id, role: user.role as AppRole, email: user.email, name: user.name };
}

export async function requireAuth(allowedRoles?: readonly AppRole[]) {
  const current = await getAuth();
  if (!current) throw new PosError("Unauthorized", 401);
  if (allowedRoles && !allowedRoles.includes(current.role)) {
    await prisma.auditLog.create({
      data: {
        businessId: current.businessId, userId: current.userId, action: "auth.access.denied",
        entityType: "authorization", newValues: { requiredRoles: [...allowedRoles], actualRole: current.role },
      },
    });
    await emitSecurityEvent({ businessId: current.businessId, userId: current.userId, severity: "warning", category: "authorization", action: "access_denied", metadata: { requiredRoles: [...allowedRoles], actualRole: current.role } });
    throw new PosError("You do not have permission to perform this action", 403);
  }
  return current;
}

/** Throw from anywhere in a route to return a clean 4xx instead of a 500. */
export class PosError extends Error {
  constructor(
    message: string,
    public status = 400,
  ) {
    super(message);
  }
}

export function parseId(value: unknown, label = "id"): bigint {
  try {
    if (value === null || value === undefined || value === "")
      throw new Error();
    if (!["string", "number", "bigint"].includes(typeof value)) throw new Error();
    return BigInt(value as string | number | bigint);
  } catch {
    throw new PosError(`Invalid ${label}`, 400);
  }
}

export function errorResponse(error: unknown) {
  unstable_rethrow(error);
  if (error instanceof PosError) {
    return NextResponse.json(
      { error: error.message },
      { status: error.status },
    );
  }
  console.error("POS API error:", error);
  return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
}
