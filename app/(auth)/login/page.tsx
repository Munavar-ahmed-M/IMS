"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { signIn } from "next-auth/react";
import { startAuthentication } from "webauthn-browser";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [needsMfa, setNeedsMfa] = useState(false);
  const [unverified, setUnverified] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError("");

    try {
      const result = await signIn("credentials", { email: email.trim().toLowerCase(), password, otp, redirect: false });
      if (result?.error) {
        if (result.code === "mfa_required") { setNeedsMfa(true); throw new Error("Enter the code from your authenticator app or a recovery code."); }
        if (result.code === "email_unverified") { setUnverified(true); throw new Error("Verify your email before signing in."); }
        throw new Error(result.code === "rate_limited" ? "Too many attempts. Please wait before trying again." : "Invalid email, password, or authentication code");
      }
      const requested = new URLSearchParams(window.location.search).get("callbackUrl");
      const destination = requested?.startsWith("/") && !requested.startsWith("//") ? requested : "/dashboard";
      router.replace(destination);
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : "Login failed");
    } finally {
      setLoading(false);
    }
  }

  async function handlePasskey() {
    setLoading(true); setError("");
    try {
      const optionsResponse = await fetch("/api/auth/passkeys/options", { method: "POST" });
      const optionsData = await optionsResponse.json();
      if (!optionsResponse.ok) throw new Error(optionsData.error || "Unable to start passkey sign-in");
      const response = await startAuthentication({ optionsJSON: optionsData.options });
      const verifyResponse = await fetch("/api/auth/passkeys/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ challengeId: optionsData.challengeId, response }) });
      const verifyData = await verifyResponse.json();
      if (!verifyResponse.ok) throw new Error(verifyData.error || "Passkey sign-in failed");
      const result = await signIn("passkey", { grantToken: verifyData.grantToken, redirect: false });
      if (result?.error) throw new Error("Passkey sign-in failed");
      router.replace("/dashboard"); router.refresh();
    } catch (err) { setError(err instanceof Error ? err.message : "Passkey sign-in failed"); }
    finally { setLoading(false); }
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-slate-950 px-4">
      <div className="max-w-md w-full bg-white dark:bg-slate-900 rounded-xl shadow-lg border border-slate-200 dark:border-slate-800 p-8">
        <div className="text-center mb-8">
          <h1 className="text-2xl font-bold text-slate-900 dark:text-white">
            Apex Inventory
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Sign in to your retail shop
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 text-sm text-red-600 dark:text-red-400">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold uppercase text-slate-500 mb-1">
              Email
            </label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm focus:outline-none focus:border-orange-500"
              placeholder="owner@shop.com"
            />
          </div>
          {needsMfa && <div>
            <label className="block text-xs font-semibold uppercase text-slate-500 mb-1">Authentication or recovery code</label>
            <input type="text" required autoFocus autoComplete="one-time-code" value={otp} onChange={(e) => setOtp(e.target.value)} className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm focus:outline-none focus:border-orange-500" placeholder="123456" />
          </div>}
          <div>
            <label className="block text-xs font-semibold uppercase text-slate-500 mb-1">
              Password
            </label>
            <input
              type="password"
              required
              autoComplete="current-password"
              maxLength={128}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 dark:border-slate-700 bg-transparent text-sm focus:outline-none focus:border-orange-500"
              placeholder="••••••••"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="w-full py-2.5 rounded-lg bg-orange-500 hover:bg-orange-600 text-white font-medium text-sm transition shadow-lg shadow-orange-500/20 disabled:opacity-50"
          >
            {loading ? "Signing in..." : "Sign In"}
          </button>
        </form>

        <div className="my-5 flex items-center gap-3 text-xs text-slate-400"><span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" />or<span className="h-px flex-1 bg-slate-200 dark:bg-slate-700" /></div>
        <button type="button" onClick={handlePasskey} disabled={loading} className="w-full py-2.5 rounded-lg border border-slate-300 dark:border-slate-700 font-medium text-sm hover:border-orange-500 disabled:opacity-50">Sign in with a passkey</button>
        <div className="mt-4 flex justify-between text-sm">
          <Link href="/forgot-password" className="text-orange-600 dark:text-orange-500 hover:underline">Forgot password?</Link>
          {unverified && <Link href={`/verify-email?email=${encodeURIComponent(email)}`} className="text-orange-600 dark:text-orange-500 hover:underline">Verify email</Link>}
        </div>

        <p className="text-center text-sm text-slate-500 mt-6">
          Don&apos;t have a shop yet?{" "}
          <Link
            href="/signup"
            className="text-orange-600 dark:text-orange-500 font-medium hover:underline"
          >
            Sign up
          </Link>
        </p>
      </div>
    </div>
  );
}
