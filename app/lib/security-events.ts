import { createHash, createHmac } from "node:crypto";
import type { Prisma } from "@/app/generated/prisma/client";
import { prisma } from "@/app/lib/prisma";

type SecurityEventInput = {
  businessId?: bigint | null;
  userId?: bigint | null;
  severity?: "info" | "warning" | "critical";
  category: string;
  action: string;
  ip?: string | null;
  metadata?: Prisma.InputJsonValue;
};

function hashIp(ip?: string | null) {
  if (!ip || ip === "unknown") return null;
  return createHash("sha256").update(`ip:${process.env.AUTH_SECRET ?? "local"}:${ip}`).digest("hex");
}

export async function emitSecurityEvent(input: SecurityEventInput) {
  const event = await prisma.securityEvent.create({
    data: {
      businessId: input.businessId ?? null,
      userId: input.userId ?? null,
      severity: input.severity ?? "info",
      category: input.category,
      action: input.action,
      ipHash: hashIp(input.ip),
      metadata: input.metadata,
    },
  });
  const webhook = process.env.SECURITY_WEBHOOK_URL;
  if (!webhook) return event;
  try {
    const payload = JSON.stringify({ id: String(event.id), severity: event.severity, category: event.category, action: event.action, metadata: event.metadata, createdAt: event.createdAt.toISOString() });
    const secret = process.env.SECURITY_WEBHOOK_SECRET ?? "";
    const signature = createHmac("sha256", secret).update(payload).digest("hex");
    const response = await fetch(webhook, { method: "POST", headers: { "Content-Type": "application/json", "X-Apex-Signature": `sha256=${signature}` }, body: payload, signal: AbortSignal.timeout(5_000) });
    if (response.ok) await prisma.securityEvent.update({ where: { id: event.id }, data: { deliveredAt: new Date() } });
  } catch (error) {
    console.error("Security event delivery failed:", error instanceof Error ? error.message : "unknown error");
  }
  return event;
}
