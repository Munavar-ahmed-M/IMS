type MailResult = { delivered: boolean; reason?: string };

function escapeHtml(value: string) {
  return value.replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]!);
}

function appUrl() {
  return (process.env.APP_URL || process.env.AUTH_URL || "http://localhost:3000").replace(/\/$/, "");
}

async function sendEmail(to: string, subject: string, html: string): Promise<MailResult> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) return { delivered: false, reason: "email_not_configured" };
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, html }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) return { delivered: false, reason: `provider_${response.status}` };
    return { delivered: true };
  } catch {
    return { delivered: false, reason: "provider_unavailable" };
  }
}

function message(name: string, heading: string, text: string, label: string, url: string) {
  return `<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;color:#172033"><h2>${escapeHtml(heading)}</h2><p>Hello ${escapeHtml(name)},</p><p>${escapeHtml(text)}</p><p><a href="${escapeHtml(url)}" style="display:inline-block;padding:12px 18px;background:#f97316;color:#fff;text-decoration:none;border-radius:8px">${escapeHtml(label)}</a></p><p style="font-size:12px;color:#64748b">If you did not request this, you can safely ignore this email.</p></div>`;
}

export function verificationUrl(token: string) { return `${appUrl()}/verify-email?token=${encodeURIComponent(token)}`; }
export function resetUrl(token: string) { return `${appUrl()}/reset-password?token=${encodeURIComponent(token)}`; }

export function sendVerificationEmail(user: { email: string; name: string }, token: string) {
  const url = verificationUrl(token);
  return sendEmail(user.email, "Verify your Apex Inventory email", message(user.name, "Verify your email", "Confirm your email address to activate sign-in. This link expires in 24 hours.", "Verify email", url));
}

export function sendPasswordResetEmail(user: { email: string; name: string }, token: string) {
  const url = resetUrl(token);
  return sendEmail(user.email, "Reset your Apex Inventory password", message(user.name, "Reset your password", "Use this secure link to choose a new password. This link expires in 30 minutes and can only be used once.", "Reset password", url));
}
