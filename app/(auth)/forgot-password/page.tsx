"use client";

import Link from "next/link";
import { useState } from "react";
import { useRouter } from "next/navigation";

export default function ForgotPasswordPage() {
  const router = useRouter();
  const [email, setEmail] = useState(""); const [message, setMessage] = useState(""); const [loading, setLoading] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); setLoading(true); setMessage("");
    const response = await fetch("/api/auth/password/forgot", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email }) });
    const data = await response.json(); setMessage(data.error || data.message || "Request completed.");
    if (data.developmentResetUrl) router.replace(data.developmentResetUrl);
    setLoading(false);
  }
  return <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4"><div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-xl shadow-lg border border-slate-200 dark:border-slate-800 p-8"><h1 className="text-2xl font-bold">Reset your password</h1><p className="mt-2 text-sm text-slate-500">We’ll send a one-time reset link if the account exists.</p>{message && <p className="mt-4 rounded-lg bg-slate-100 dark:bg-slate-800 p-3 text-sm">{message}</p>}<form onSubmit={submit} className="mt-6 space-y-3"><input type="email" required value={email} onChange={(event) => setEmail(event.target.value)} placeholder="you@example.com" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent" /><button disabled={loading} className="w-full py-2.5 rounded-lg bg-orange-500 text-white font-medium disabled:opacity-50">{loading ? "Sending..." : "Send reset link"}</button></form><Link href="/login" className="mt-5 block text-center text-sm text-orange-600 hover:underline">Back to sign in</Link></div></div>;
}
