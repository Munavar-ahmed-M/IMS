export type MailFailureReason =
  | "api_key_missing"
  | "sender_missing"
  | "sender_placeholder"
  | "provider_unauthorized"
  | "sender_rejected"
  | "provider_rejected"
  | "provider_unavailable";

export type MailResult = { delivered: boolean; reason?: MailFailureReason };

export function emailConfigurationIssue(): MailResult | null {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey) return { delivered: false, reason: "api_key_missing" };
  if (!from) return { delivered: false, reason: "sender_missing" };
  if (/yourdomain\.com|example\.com/i.test(from)) return { delivered: false, reason: "sender_placeholder" };
  return null;
}

function escapeHtml(value: string) {
  return value.replace(/[&<>'"]/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "'": "&#39;", '"': "&quot;" })[char]!);
}

function appUrl() {
  const vercelUrl = process.env.VERCEL_PROJECT_PRODUCTION_URL || process.env.VERCEL_URL;
  const raw = process.env.APP_URL || process.env.AUTH_URL || (vercelUrl ? `https://${vercelUrl}` : "http://localhost:3000");
  return raw.trim().replace(/^https\\:/i, "https:").replace(/^http\\:/i, "http:").replace(/\/$/, "");
}

async function sendEmail(to: string, subject: string, html: string): Promise<MailResult> {
  const configurationIssue = emailConfigurationIssue();
  if (configurationIssue) return configurationIssue;
  const apiKey = process.env.RESEND_API_KEY!;
  const from = process.env.EMAIL_FROM!;
  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({ from, to: [to], subject, html }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      const providerError = await response.json().catch(() => null) as { message?: string; name?: string } | null;
      console.error("Email provider rejected request:", response.status, providerError?.name || providerError?.message || "unknown");
      if (response.status === 401 || response.status === 403) return { delivered: false, reason: "provider_unauthorized" };
      if (response.status === 422) return { delivered: false, reason: "sender_rejected" };
      return { delivered: false, reason: "provider_rejected" };
    }
    return { delivered: true };
  } catch {
    return { delivered: false, reason: "provider_unavailable" };
  }
}

export function mailFailureMessage(result: MailResult) {
  switch (result.reason) {
    case "api_key_missing": return "Email delivery is not configured. Add RESEND_API_KEY in Vercel and redeploy.";
    case "sender_missing": return "The sender address is missing. Add EMAIL_FROM in Vercel and redeploy.";
    case "sender_placeholder": return "EMAIL_FROM still uses the example domain. Replace it with an address on your verified Resend domain.";
    case "provider_unauthorized": return "Resend rejected the API key or sender permissions. Check RESEND_API_KEY and its sending access.";
    case "sender_rejected": return "Resend rejected the sender address. Verify its domain in Resend and update EMAIL_FROM.";
    case "provider_rejected": return "Resend could not accept this email. Check the Resend email logs and sender configuration.";
    default: return "The email provider is temporarily unavailable. Please try again shortly.";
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
