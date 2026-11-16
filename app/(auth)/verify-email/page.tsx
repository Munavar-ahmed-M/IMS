"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";

function VerifyEmailContent() {
  const params = useSearchParams();
  const router = useRouter();
  const token = params.get("token");
  const deliveryFailed = params.get("delivery") === "failed";
  const [email, setEmail] = useState(params.get("email") || "");
  const [status, setStatus] = useState(token ? "Verifying your email..." : deliveryFailed ? "Your account was created, but the verification email could not be delivered. Correct the email settings, then resend." : "Check your inbox for a verification link.");
  const [loading, setLoading] = useState(Boolean(token));

  useEffect(() => {
    if (!token) return;
    async function confirm() {
      try {
        const response = await fetch("/api/auth/email/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
        const data = await response.json().catch(() => ({}));
        setStatus(response.ok ? "Email verified. You can now sign in." : data.error || "Verification failed.");
      } catch { setStatus("Unable to verify email right now."); }
      finally { setLoading(false); }
    }
    void confirm();
  }, [token]);

  async function resend(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setStatus("Requesting a new verification email...");
    try {
      const response = await fetch("/api/auth/email/resend", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
      const data = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(data.error || "Unable to resend verification right now.");
      setStatus(data.message || "Verification link requested. Check your inbox and spam folder.");
      if (data.developmentVerificationUrl) router.replace(data.developmentVerificationUrl);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Unable to resend verification right now.");
    } finally {
      setLoading(false);
    }
  }

  return <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-xl shadow-lg border border-slate-200 dark:border-slate-800 p-8">
    <h1 className="text-2xl font-bold text-slate-900 dark:text-white">Verify your email</h1><p className="mt-2 text-sm text-slate-500">{status}</p>
    <form onSubmit={resend} className="mt-6 space-y-3"><input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent" /><button disabled={loading} className="w-full py-2.5 rounded-lg bg-orange-500 text-white font-medium disabled:opacity-50">{loading ? "Please wait..." : "Resend verification"}</button></form>
    <Link href="/login" className="mt-5 block text-center text-sm text-orange-600 hover:underline">Back to sign in</Link>
  </div>;
}

export default function VerifyEmailPage() {
  return <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4"><Suspense fallback={<div className="text-sm text-slate-500">Loading...</div>}><VerifyEmailContent /></Suspense></div>;
}
