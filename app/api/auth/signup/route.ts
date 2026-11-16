import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/app/lib/prisma";
import { AuthRateLimitError, clientIp, consumeSignupLimit, retryAfterResponse } from "@/app/lib/auth-security";
import { passwordSchema } from "@/app/lib/password-policy";
import { issueEmailToken } from "@/app/lib/auth-tokens";
import { mailFailureMessage, sendVerificationEmail, verificationUrl } from "@/app/lib/email";
import { emitSecurityEvent } from "@/app/lib/security-events";

const signupSchema = z.object({
  shopName: z.string().trim().min(2).max(120),
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().toLowerCase().email().max(254),
  password: passwordSchema,
  phone: z.string().trim().regex(/^[+\d][\d\s()-]{6,19}$/).optional().or(z.literal("")),
});

export async function POST(request: Request) {
  try {
    const parsed = signupSchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: parsed.error.issues[0]?.message ?? "Invalid signup details" }, { status: 400 });
    const { shopName, name, email, password, phone } = parsed.data;
    await consumeSignupLimit(clientIp(request));
    const existingUser = await prisma.user.findFirst({ where: { email: { equals: email, mode: "insensitive" } }, select: { id: true } });
    if (existingUser) return NextResponse.json({ error: "An account already exists for this email. Sign in or verify your email." }, { status: 409 });

    const passwordHash = await bcrypt.hash(password, 12);
    const result = await prisma.$transaction(async (tx) => {
      const business = await tx.business.create({ data: { name: shopName, email } });
      await tx.businessSetting.create({ data: { businessId: business.id } });
      const prefixes = {
        pos_bill: "POS-", sale_invoice: "INV-", quotation: "QT-", sale_return: "CN-",
        purchase_order: "PO-", goods_receipt: "GRN-", purchase_bill: "PB-", purchase_return: "DN-",
      };
      await tx.documentSequence.createMany({ data: Object.entries(prefixes).map(([docType, prefix]) => ({ businessId: business.id, docType, prefix, nextNumber: 1 })) });
      await tx.unit.create({ data: { businessId: business.id, name: "Pieces", symbol: "pcs", allowDecimal: false } });
      await tx.category.create({ data: { businessId: business.id, name: "General" } });
      const user = await tx.user.create({
        data: { businessId: business.id, name, email, phone: phone || null, passwordHash, role: "owner", passwordChangedAt: new Date() },
        select: { id: true, name: true, email: true, role: true, businessId: true },
      });
      await tx.auditLog.create({ data: { businessId: business.id, userId: user.id, action: "auth.account.created", entityType: "user", entityId: user.id, newValues: { role: user.role } } });
      return user;
    });

    const token = await issueEmailToken(result.id, "verify_email", 24 * 60 * 60_000);
    const mail = await sendVerificationEmail(result, token);
    await emitSecurityEvent({ businessId: result.businessId, userId: result.id, category: "identity", action: "verification_sent", ip: clientIp(request), metadata: { delivered: mail.delivered } });
    return NextResponse.json({
      success: true,
      verificationRequired: true,
      email: result.email,
      ...(!mail.delivered ? { emailDeliveryFailed: true, deliveryMessage: mailFailureMessage(mail) } : {}),
      ...(!mail.delivered && process.env.NODE_ENV !== "production" ? { developmentVerificationUrl: verificationUrl(token) } : {}),
    }, { status: 201 });
  } catch (error) {
    if (error instanceof AuthRateLimitError) {
      const limited = retryAfterResponse(error);
      return NextResponse.json(limited.body, { status: limited.status, headers: limited.headers });
    }
    console.error("Signup error:", error instanceof Error ? error.message : "Unknown signup error");
    return NextResponse.json({ error: "Unable to create account" }, { status: 500 });
  }
}
