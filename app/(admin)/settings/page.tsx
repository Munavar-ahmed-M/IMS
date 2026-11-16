"use client";

import { useCallback, useEffect, useState } from "react";
import { startRegistration } from "webauthn-browser";
import { signOut } from "next-auth/react";
import { useRouter } from "next/navigation";
import Image from "next/image";
import { KeyRound, RefreshCw, ShieldCheck, Smartphone, Trash2 } from "lucide-react";

type Passkey = { id: string; name: string; deviceType: string; backedUp: boolean; createdAt: string; lastUsedAt: string | null };
type Account = { email: string; emailVerified: boolean; mfaEnabled: boolean; recoveryCodesRemaining: number; passkeys: Passkey[] };
type SecurityEvent = { id: string; severity: string; category: string; action: string; createdAt: string; deliveredAt: string | null; user: { name: string; email: string } | null };

export default function SettingsPage() {
  const router = useRouter();
  const [account, setAccount] = useState<Account | null>(null);
  const [events, setEvents] = useState<SecurityEvent[]>([]);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [setup, setSetup] = useState<{ secret: string; qrCode: string } | null>(null);
  const [code, setCode] = useState("");
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);

  const load = useCallback(async () => {
    const [accountResponse, eventsResponse] = await Promise.all([fetch("/api/security/account"), fetch("/api/security/events")]);
    if (accountResponse.ok) setAccount(await accountResponse.json());
    if (eventsResponse.ok) setEvents((await eventsResponse.json()).events);
  }, []);
  useEffect(() => { const timer = window.setTimeout(() => void load(), 0); return () => window.clearTimeout(timer); }, [load]);

  async function startMfa() {
    setBusy(true); setMessage("");
    const response = await fetch("/api/security/mfa/setup", { method: "POST" }); const data = await response.json();
    if (response.ok) setSetup(data); else setMessage(data.error || "Unable to start MFA setup"); setBusy(false);
  }
  async function confirmMfa() {
    setBusy(true); const response = await fetch("/api/security/mfa/confirm", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) }); const data = await response.json();
    if (response.ok) { setRecoveryCodes(data.recoveryCodes); setSetup(null); setCode(""); setMessage("MFA is enabled. Save the recovery codes now; they are shown only once."); await load(); } else setMessage(data.error || "Unable to enable MFA"); setBusy(false);
  }
  async function disableMfa() {
    if (!code) { setMessage("Enter an authenticator or recovery code first."); return; }
    setBusy(true); const response = await fetch("/api/security/mfa/disable", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ code }) }); const data = await response.json();
    if (response.ok) { await signOut({ redirect: false }); router.replace("/login"); router.refresh(); return; } setMessage(data.error || "Unable to disable MFA"); setBusy(false);
  }
  async function addPasskey() {
    setBusy(true); setMessage("");
    try {
      const optionsResponse = await fetch("/api/security/passkeys/register/options", { method: "POST" }); const optionsData = await optionsResponse.json();
      if (!optionsResponse.ok) throw new Error(optionsData.error || "Unable to start passkey setup");
      const response = await startRegistration({ optionsJSON: optionsData.options });
      const name = window.prompt("Give this passkey a name", "My device") || "Passkey";
      const verifyResponse = await fetch("/api/security/passkeys/register/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ challengeId: optionsData.challengeId, response, name }) }); const verifyData = await verifyResponse.json();
      if (!verifyResponse.ok) throw new Error(verifyData.error || "Passkey setup failed"); setMessage("Passkey added successfully."); await load();
    } catch (error) { setMessage(error instanceof Error ? error.message : "Passkey setup failed"); } finally { setBusy(false); }
  }
  async function removePasskey(id: string) {
    if (!window.confirm("Remove this passkey?")) return;
    const response = await fetch(`/api/security/passkeys/${encodeURIComponent(id)}`, { method: "DELETE" }); const data = await response.json(); setMessage(response.ok ? "Passkey removed." : data.error || "Unable to remove passkey"); if (response.ok) await load();
  }

  return <div className="mx-auto max-w-6xl space-y-6 text-zinc-900 dark:text-white">
    <div><h1 className="text-2xl font-bold">Security Center</h1><p className="mt-1 text-sm text-zinc-500 dark:text-zinc-400">Protect sign-in, manage passwordless access, and review account security activity.</p></div>
    {message && <div className="rounded-xl border border-orange-300/40 bg-orange-500/10 p-3 text-sm text-orange-700 dark:text-orange-300">{message}</div>}
    <div className="grid gap-5 lg:grid-cols-2">
      <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111319]"><div className="flex items-center gap-3"><ShieldCheck className="text-orange-500" /><div><h2 className="font-bold">Verified identity</h2><p className="text-xs text-zinc-500">{account?.email}</p></div></div><div className="mt-4 rounded-xl bg-zinc-100 p-3 text-sm dark:bg-zinc-900">Email status: <span className="font-semibold text-emerald-500">{account?.emailVerified ? "Verified" : "Not verified"}</span></div></section>
      <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111319]"><div className="flex items-center gap-3"><Smartphone className="text-orange-500" /><div><h2 className="font-bold">Authenticator MFA</h2><p className="text-xs text-zinc-500">Require a code after your password.</p></div></div>
        {!account?.mfaEnabled && !setup && <button disabled={busy} onClick={startMfa} className="mt-5 rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Set up MFA</button>}
        {setup && <div className="mt-4 space-y-3"><Image unoptimized src={setup.qrCode} alt="MFA QR code" width={192} height={192} className="h-48 w-48 rounded-lg bg-white p-2" /><p className="break-all text-xs text-zinc-500">Manual key: {setup.secret}</p><input value={code} onChange={(event) => setCode(event.target.value)} placeholder="6-digit code" className="w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700" /><button disabled={busy} onClick={confirmMfa} className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white">Confirm and enable</button></div>}
        {account?.mfaEnabled && <div className="mt-4 space-y-3"><p className="text-sm text-emerald-500">Enabled · {account.recoveryCodesRemaining} recovery codes remaining</p><input value={code} onChange={(event) => setCode(event.target.value)} placeholder="Code required to disable" className="w-full rounded-lg border border-zinc-300 bg-transparent px-3 py-2 dark:border-zinc-700" /><button disabled={busy} onClick={disableMfa} className="rounded-lg border border-rose-400 px-4 py-2 text-sm font-semibold text-rose-500">Disable MFA and sign out</button></div>}
      </section>
    </div>
    {recoveryCodes.length > 0 && <section className="rounded-2xl border border-amber-400/50 bg-amber-500/10 p-5"><h2 className="font-bold">Save your recovery codes</h2><p className="mt-1 text-sm text-zinc-500">Each code works once. Store them offline.</p><div className="mt-4 grid gap-2 font-mono text-sm sm:grid-cols-2">{recoveryCodes.map((item) => <code key={item} className="rounded bg-white/60 p-2 dark:bg-black/20">{item}</code>)}</div></section>}
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111319]"><div className="flex items-center justify-between"><div className="flex items-center gap-3"><KeyRound className="text-orange-500" /><div><h2 className="font-bold">Passkeys</h2><p className="text-xs text-zinc-500">Sign in with your device lock, fingerprint, or security key.</p></div></div><button disabled={busy} onClick={addPasskey} className="rounded-lg bg-orange-500 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50">Add passkey</button></div><div className="mt-4 space-y-2">{account?.passkeys.length ? account.passkeys.map((item) => <div key={item.id} className="flex items-center justify-between rounded-xl bg-zinc-100 p-3 dark:bg-zinc-900"><div><p className="text-sm font-semibold">{item.name}</p><p className="text-xs text-zinc-500">{item.deviceType} · added {new Date(item.createdAt).toLocaleDateString()}</p></div><button aria-label="Remove passkey" onClick={() => removePasskey(item.id)} className="rounded-lg p-2 text-rose-500 hover:bg-rose-500/10"><Trash2 className="h-4 w-4" /></button></div>) : <p className="text-sm text-zinc-500">No passkeys added yet.</p>}</div></section>
    <section className="rounded-2xl border border-zinc-200 bg-white p-5 dark:border-zinc-800 dark:bg-[#111319]"><div className="flex items-center justify-between"><div><h2 className="font-bold">Security activity</h2><p className="text-xs text-zinc-500">The latest monitored events for your business.</p></div><button onClick={load} className="rounded-lg p-2 hover:bg-zinc-100 dark:hover:bg-zinc-800" aria-label="Refresh events"><RefreshCw className="h-4 w-4" /></button></div><div className="mt-4 overflow-x-auto"><table className="w-full min-w-[620px] text-left text-sm"><thead className="text-xs uppercase text-zinc-500"><tr><th className="pb-3">Severity</th><th className="pb-3">Event</th><th className="pb-3">User</th><th className="pb-3">Time</th><th className="pb-3">External</th></tr></thead><tbody>{events.map((event) => <tr key={event.id} className="border-t border-zinc-200 dark:border-zinc-800"><td className="py-3"><span className={`rounded-full px-2 py-1 text-xs ${event.severity === "critical" ? "bg-rose-500/15 text-rose-500" : event.severity === "warning" ? "bg-amber-500/15 text-amber-500" : "bg-emerald-500/15 text-emerald-500"}`}>{event.severity}</span></td><td className="py-3">{event.action.replaceAll("_", " ")}</td><td className="py-3 text-zinc-500">{event.user?.name || "System"}</td><td className="py-3 text-zinc-500">{new Date(event.createdAt).toLocaleString()}</td><td className="py-3 text-zinc-500">{event.deliveredAt ? "Delivered" : "Local"}</td></tr>)}</tbody></table></div></section>
  </div>;
}
