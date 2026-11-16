"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { signIn } from "next-auth/react";
import { startAuthentication } from "webauthn-browser";
import { ArrowLeft, Boxes, Eye, EyeOff, Fingerprint, LockKeyhole, ShieldCheck } from "lucide-react";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [otp, setOtp] = useState("");
  const [needsMfa, setNeedsMfa] = useState(false);
  const [unverified, setUnverified] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLogin(event: React.FormEvent) {
    event.preventDefault();
    setLoading(true);
    setError("");
    try {
      const result = await signIn("credentials", { email: email.trim().toLowerCase(), password, otp, redirect: false });
      if (result?.error) {
        if (result.code === "mfa_required") {
          setNeedsMfa(true);
          setError("Enter the code from your authenticator app or a recovery code.");
          return;
        }
        if (result.code === "email_unverified") {
          setUnverified(true);
          setError("Verify your email before signing in.");
          return;
        }
        setError(result.code === "rate_limited" ? "Too many attempts. Please wait before trying again." : "Email or password is incorrect. New here? Create an account first.");
        return;
      }
      const requested = new URLSearchParams(window.location.search).get("callbackUrl");
      const destination = requested?.startsWith("/") && !requested.startsWith("//") ? requested : "/dashboard";
      router.replace(destination);
      router.refresh();
    } catch {
      setError("We couldn't sign you in right now. Please wait a moment and try again.");
    } finally {
      setLoading(false);
    }
  }

  async function handlePasskey() {
    setLoading(true);
    setError("");
    try {
      const optionsResponse = await fetch("/api/auth/passkeys/options", { method: "POST" });
      const optionsData = await optionsResponse.json();
      if (!optionsResponse.ok) throw new Error(optionsData.error || "Unable to start passkey sign-in");
      const response = await startAuthentication({ optionsJSON: optionsData.options });
      const verifyResponse = await fetch("/api/auth/passkeys/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ challengeId: optionsData.challengeId, response }),
      });
      const verifyData = await verifyResponse.json();
      if (!verifyResponse.ok) throw new Error(verifyData.error || "Passkey sign-in failed");
      const result = await signIn("passkey", { grantToken: verifyData.grantToken, redirect: false });
      if (result?.error) throw new Error("Passkey sign-in failed");
      router.replace("/dashboard");
      router.refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Passkey sign-in failed");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#08090d] text-white lg:grid lg:grid-cols-[1.05fr_0.95fr]">
      <section className="relative hidden overflow-hidden border-r border-white/10 bg-[#0e1016] p-12 lg:flex lg:flex-col lg:justify-between xl:p-16">
        <div className="absolute -left-24 top-1/3 h-80 w-80 rounded-full bg-orange-500/15 blur-[110px]" />
        <div className="absolute -right-20 bottom-10 h-64 w-64 rounded-full bg-amber-300/10 blur-[100px]" />
        <Link href="/" className="relative flex w-fit items-center gap-3" aria-label="Apex IMS home">
          <span className="grid h-10 w-10 place-items-center rounded-xl bg-orange-500 text-black"><Boxes className="h-5 w-5" /></span>
          <span className="font-[family-name:var(--font-space-grotesk)] text-lg font-semibold tracking-tight">Apex IMS</span>
        </Link>
        <div className="relative max-w-xl">
          <span className="mb-6 inline-flex items-center gap-2 rounded-full border border-orange-400/20 bg-orange-400/10 px-3 py-1.5 text-xs font-semibold uppercase tracking-[0.18em] text-orange-300">
            <ShieldCheck className="h-3.5 w-3.5" /> Secure workspace
          </span>
          <h1 className="font-[family-name:var(--font-space-grotesk)] text-5xl font-semibold leading-[1.04] tracking-[-0.04em] xl:text-6xl">Your entire operation, one clear view.</h1>
          <p className="mt-6 max-w-lg text-lg leading-8 text-zinc-400">Manage inventory, purchases, GST invoices, payments, and business performance without switching between disconnected tools.</p>
          <div className="mt-10 grid grid-cols-3 gap-3">
            {["Role-based access", "MFA ready", "Passkey sign-in"].map((item) => (
              <div key={item} className="rounded-2xl border border-white/10 bg-white/[0.035] p-4 text-sm text-zinc-300"><ShieldCheck className="mb-3 h-4 w-4 text-orange-400" />{item}</div>
            ))}
          </div>
        </div>
        <p className="relative text-xs text-zinc-600">Apex Inventory Management System</p>
      </section>

      <section className="flex min-h-screen items-center justify-center px-5 py-10 sm:px-10 lg:px-14">
        <div className="w-full max-w-md">
          <div className="mb-10 flex items-center justify-between lg:hidden">
            <Link href="/" className="flex items-center gap-2 font-semibold"><span className="grid h-9 w-9 place-items-center rounded-xl bg-orange-500 text-black"><Boxes className="h-4 w-4" /></span>Apex IMS</Link>
          </div>
          <Link href="/" className="mb-8 inline-flex items-center gap-2 text-sm text-zinc-500 transition hover:text-white"><ArrowLeft className="h-4 w-4" /> Back to home</Link>
          <div className="mb-8">
            <p className="mb-3 text-xs font-semibold uppercase tracking-[0.2em] text-orange-400">Welcome back</p>
            <h2 className="font-[family-name:var(--font-space-grotesk)] text-4xl font-semibold tracking-[-0.035em]">Sign in to your workspace</h2>
            <p className="mt-3 text-sm leading-6 text-zinc-500">Use your registered business account to continue.</p>
          </div>

          {error && <div role="alert" className="mb-5 rounded-xl border border-red-500/20 bg-red-500/10 px-4 py-3 text-sm leading-6 text-red-300">{error}</div>}

          <form onSubmit={handleLogin} className="space-y-5">
            <div>
              <label htmlFor="email" className="mb-2 block text-sm font-medium text-zinc-300">Email address</label>
              <input id="email" type="email" required autoComplete="email" value={email} onChange={(event) => setEmail(event.target.value)} className="h-12 w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 text-sm text-white outline-none transition placeholder:text-zinc-700 focus:border-orange-400/70 focus:ring-4 focus:ring-orange-500/10" placeholder="owner@company.com" />
            </div>
            <div>
              <div className="mb-2 flex items-center justify-between">
                <label htmlFor="password" className="text-sm font-medium text-zinc-300">Password</label>
                <Link href="/forgot-password" className="text-xs font-medium text-orange-400 transition hover:text-orange-300">Forgot password?</Link>
              </div>
              <div className="relative">
                <input id="password" type={showPassword ? "text" : "password"} required autoComplete="current-password" maxLength={128} value={password} onChange={(event) => setPassword(event.target.value)} className="h-12 w-full rounded-xl border border-white/10 bg-white/[0.04] px-4 pr-12 text-sm text-white outline-none transition placeholder:text-zinc-700 focus:border-orange-400/70 focus:ring-4 focus:ring-orange-500/10" placeholder="Enter your password" />
                <button type="button" onClick={() => setShowPassword((visible) => !visible)} className="absolute inset-y-0 right-0 grid w-12 place-items-center text-zinc-500 transition hover:text-orange-400" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword}>
                  {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </button>
              </div>
            </div>
            {needsMfa && (
              <div>
                <label htmlFor="otp" className="mb-2 block text-sm font-medium text-zinc-300">Authentication or recovery code</label>
                <input id="otp" type="text" required autoFocus autoComplete="one-time-code" inputMode="numeric" value={otp} onChange={(event) => setOtp(event.target.value)} className="h-12 w-full rounded-xl border border-orange-400/40 bg-orange-500/[0.06] px-4 text-sm tracking-[0.2em] text-white outline-none focus:border-orange-400 focus:ring-4 focus:ring-orange-500/10" placeholder="123456" />
              </div>
            )}
            <button type="submit" disabled={loading} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-orange-500 text-sm font-semibold text-black transition hover:bg-orange-400 disabled:cursor-not-allowed disabled:opacity-50"><LockKeyhole className="h-4 w-4" /> {loading ? "Signing in…" : "Sign in securely"}</button>
          </form>

          <div className="my-6 flex items-center gap-3 text-[11px] font-semibold uppercase tracking-[0.16em] text-zinc-700"><span className="h-px flex-1 bg-white/10" /> or continue with <span className="h-px flex-1 bg-white/10" /></div>
          <button type="button" onClick={handlePasskey} disabled={loading} className="flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-white/10 bg-white/[0.03] text-sm font-medium text-zinc-200 transition hover:border-orange-400/40 hover:bg-orange-500/[0.06] disabled:opacity-50"><Fingerprint className="h-5 w-5 text-orange-400" /> Sign in with a passkey</button>
          {unverified && <Link href={`/verify-email?email=${encodeURIComponent(email)}`} className="mt-5 block text-center text-sm font-medium text-orange-400 hover:text-orange-300">Verify your email address</Link>}
          <p className="mt-8 text-center text-sm text-zinc-500">New to Apex IMS? <Link href="/signup" className="font-semibold text-white transition hover:text-orange-400">Create your workspace</Link></p>
        </div>
      </section>
    </main>
  );
}
