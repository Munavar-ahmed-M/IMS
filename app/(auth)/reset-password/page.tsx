"use client";

import Link from "next/link";
import { useState } from "react";

export default function ResetPasswordPage() {
  const [password, setPassword] = useState(""); const [confirm, setConfirm] = useState(""); const [message, setMessage] = useState(""); const [done, setDone] = useState(false); const [loading, setLoading] = useState(false);
  async function submit(event: React.FormEvent) {
    event.preventDefault(); if (password !== confirm) { setMessage("Passwords do not match."); return; }
    setLoading(true); const token = new URLSearchParams(window.location.search).get("token");
    const response = await fetch("/api/auth/password/reset", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token, password }) });
    const data = await response.json(); setDone(response.ok); setMessage(response.ok ? "Password changed. All existing sessions have been signed out." : data.error || "Reset failed."); setLoading(false);
  }
  return <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4"><div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-xl shadow-lg border border-slate-200 dark:border-slate-800 p-8"><h1 className="text-2xl font-bold">Choose a new password</h1>{message && <p className="mt-4 rounded-lg bg-slate-100 dark:bg-slate-800 p-3 text-sm">{message}</p>}{!done && <form onSubmit={submit} className="mt-6 space-y-3"><input type="password" required minLength={12} maxLength={72} autoComplete="new-password" value={password} onChange={(event) => setPassword(event.target.value)} placeholder="New password" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent" /><input type="password" required autoComplete="new-password" value={confirm} onChange={(event) => setConfirm(event.target.value)} placeholder="Confirm password" className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent" /><p className="text-xs text-slate-500">Use 12+ characters with uppercase, lowercase, number, and symbol.</p><button disabled={loading} className="w-full py-2.5 rounded-lg bg-orange-500 text-white font-medium disabled:opacity-50">{loading ? "Updating..." : "Update password"}</button></form>}<Link href="/login" className="mt-5 block text-center text-sm text-orange-600 hover:underline">Go to sign in</Link></div></div>;
}
