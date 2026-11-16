import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { AuthRateLimitError, clientIp, consumeActionLimit, retryAfterResponse } from "@/app/lib/auth-security";
import { issueEmailToken } from "@/app/lib/auth-tokens";
import { emailConfigurationIssue, mailFailureMessage, sendVerificationEmail, verificationUrl } from "@/app/lib/email";
import { emitSecurityEvent } from "@/app/lib/security-events";

export async function POST(request: Request) {
  try {
    const parsed = z.object({ email: z.string().trim().toLowerCase().email().max(254) }).safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Enter a valid email address" }, { status: 400 });
    const configurationIssue = emailConfigurationIssue();
    if (configurationIssue && process.env.NODE_ENV === "production") {
      return NextResponse.json({ error: mailFailureMessage(configurationIssue), code: "email_configuration_invalid" }, { status: 503 });
    }
    const ip = clientIp(request);
    await consumeActionLimit("verify-resend-ip", ip, 5, 60 * 60_000, 60 * 60_000);
    const user = await prisma.user.findFirst({ where: { email: { equals: parsed.data.email, mode: "insensitive" }, emailVerifiedAt: null, isActive: true }, select: { id: true, businessId: true, name: true, email: true } });
    let developmentVerificationUrl: string | undefined;
    if (user) {
      const token = await issueEmailToken(user.id, "verify_email", 24 * 60 * 60_000);
      const mail = await sendVerificationEmail(user, token);
      if (!mail.delivered && process.env.NODE_ENV !== "production") developmentVerificationUrl = verificationUrl(token);
      await emitSecurityEvent({ businessId: user.businessId, userId: user.id, category: "identity", action: "verification_resent", ip, metadata: { delivered: mail.delivered } });
      if (!mail.delivered && process.env.NODE_ENV === "production") {
        return NextResponse.json({ error: mailFailureMessage(mail), code: "email_delivery_failed" }, { status: 502 });
      }
    }
    return NextResponse.json({ message: "If the account needs verification, a new link has been sent.", ...(developmentVerificationUrl ? { developmentVerificationUrl } : {}) });
  } catch (error) {
    if (error instanceof AuthRateLimitError) { const limited = retryAfterResponse(error); return NextResponse.json(limited.body, { status: limited.status, headers: limited.headers }); }
    console.error("Verification resend failed:", error instanceof Error ? error.message : "unknown error");
    return NextResponse.json({ error: "Unable to resend verification right now" }, { status: 500 });
  }
}
