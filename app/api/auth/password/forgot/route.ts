import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { AuthRateLimitError, clientIp, consumeActionLimit, retryAfterResponse } from "@/app/lib/auth-security";
import { issueEmailToken } from "@/app/lib/auth-tokens";
import { resetUrl, sendPasswordResetEmail } from "@/app/lib/email";
import { emitSecurityEvent } from "@/app/lib/security-events";

export async function POST(request: Request) {
  try {
    const parsed = z.object({ email: z.string().trim().toLowerCase().email().max(254) }).safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
    const ip = clientIp(request);
    await consumeActionLimit("password-reset-ip", ip, 5, 60 * 60_000, 60 * 60_000);
    const user = await prisma.user.findFirst({ where: { email: { equals: parsed.data.email, mode: "insensitive" }, isActive: true }, select: { id: true, businessId: true, name: true, email: true } });
    let developmentResetUrl: string | undefined;
    if (user) {
      const token = await issueEmailToken(user.id, "password_reset", 30 * 60_000);
      const mail = await sendPasswordResetEmail(user, token);
      if (!mail.delivered && process.env.NODE_ENV !== "production") developmentResetUrl = resetUrl(token);
      await emitSecurityEvent({ businessId: user.businessId, userId: user.id, category: "password", action: "reset_requested", ip, metadata: { delivered: mail.delivered } });
    }
    return NextResponse.json({ message: "If an active account matches that email, a reset link has been sent.", ...(developmentResetUrl ? { developmentResetUrl } : {}) });
  } catch (error) {
    if (error instanceof AuthRateLimitError) { const limited = retryAfterResponse(error); return NextResponse.json(limited.body, { status: limited.status, headers: limited.headers }); }
    console.error("Password reset request failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Unable to request a reset right now" }, { status: 500 });
  }
}
