"use client";

import { FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowDownLeft, ArrowUpRight, Banknote, CalendarClock, ChevronRight,
  CircleDollarSign, Download, FileSpreadsheet, IndianRupee,
  Loader2, Plus, ReceiptText, RefreshCw, Search, TrendingDown, TrendingUp, WalletCards, X,
} from "lucide-react";

type Tab = "overview" | "receivables" | "payables" | "transactions" | "expenses";
type PartyType = "customer" | "supplier";

interface PartyBalance {
  id: string;
  name: string;
  phone: string | null;
  partyType: string;
  creditLimit: number | null;
  balance: number;
}
interface OpenDocument {
  id: string;
  partyId: string;
  partyType: string;
  docNumber: string;
  docDate: string;
  dueDate: string | null;
  outstanding: number;
  overdueDays: number;
}
interface Payment {
  id: string;
  direction: "in" | "out";
  amount: number;
  paymentMode: string;
  referenceNo: string | null;
  paidAt: string;
  note: string | null;
  party: { id: string; name: string; partyType: string } | null;
  document: { id: string; docNumber: string } | null;
}
interface Expense {
  id: string;
  category: string;
  description: string;
  amount: number;
  paymentMode: string;
  referenceNo: string | null;
  vendorName: string | null;
  incurredAt: string;
  notes: string | null;
}
interface FinanceData {
  summary: { totalReceivable: number; totalPayable: number; cashIn: number; cashOut: number; expenses: number; netCash: number };
  ageing: { current: number; days1to30: number; days31to60: number; days61plus: number };
  customers: PartyBalance[];
  suppliers: PartyBalance[];
  openDocuments: OpenDocument[];
  payments: Payment[];
  expenses: Expense[];
}

const emptyData: FinanceData = {
  summary: { totalReceivable: 0, totalPayable: 0, cashIn: 0, cashOut: 0, expenses: 0, netCash: 0 },
  ageing: { current: 0, days1to30: 0, days31to60: 0, days61plus: 0 },
  customers: [], suppliers: [], openDocuments: [], payments: [], expenses: [],
};
const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2 }).format(value || 0);
const prettyMode = (value: string) => value.replaceAll("_", " ").replace(/\b\w/g, (letter) => letter.toUpperCase());
const localDate = () => {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
};
const displayDate = (value: string) => new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value));
const tabs: { id: Tab; label: string }[] = [
  { id: "overview", label: "Overview" }, { id: "receivables", label: "Receivables" },
  { id: "payables", label: "Payables" }, { id: "transactions", label: "Transactions" },
  { id: "expenses", label: "Expenses" },
];
const modes = ["cash", "upi", "card", "bank_transfer", "cheque", "other"];
const categories = ["Rent", "Utilities", "Salaries", "Transport", "Maintenance", "Marketing", "Taxes & Fees", "Office Supplies", "Other"];

export default function FinancePage() {
  const [data, setData] = useState<FinanceData>(emptyData);
  const [activeTab, setActiveTab] = useState<Tab>("overview");
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [success, setSuccess] = useState("");
  const [search, setSearch] = useState("");
  const [paymentKind, setPaymentKind] = useState<PartyType | null>(null);
  const [showExpense, setShowExpense] = useState(false);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const response = await fetch("/api/finance", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not load finance data");
      setData(body);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load finance data");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { const timer = window.setTimeout(() => void loadData(), 0); return () => window.clearTimeout(timer); }, [loadData]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      const requested = new URLSearchParams(window.location.search).get("payment");
      if (requested === "customer" || requested === "supplier") setPaymentKind(requested);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const activity = useMemo(() => [
    ...data.payments.map((item) => ({
      id: `p-${item.id}`, date: item.paidAt,
      title: item.direction === "in" ? `Receipt from ${item.party?.name ?? "Walk-in customer"}` : `Payout to ${item.party?.name ?? "Supplier"}`,
      detail: `${prettyMode(item.paymentMode)}${item.document ? ` · ${item.document.docNumber}` : " · On account"}`,
      amount: item.amount, direction: item.direction,
    })),
    ...data.expenses.map((item) => ({
      id: `e-${item.id}`, date: item.incurredAt, title: item.description,
      detail: `${item.category}${item.vendorName ? ` · ${item.vendorName}` : ""}`,
      amount: item.amount, direction: "out" as const,
    })),
  ].sort((a, b) => new Date(b.date).getTime() - new Date(a.date).getTime()).slice(0, 8), [data]);

  const filteredCustomers = useMemo(() => filterParties(data.customers, search), [data.customers, search]);
  const filteredSuppliers = useMemo(() => filterParties(data.suppliers, search), [data.suppliers, search]);

  function flash(message: string) {
    setSuccess(message);
    window.setTimeout(() => setSuccess(""), 3500);
  }

  function exportCsv() {
    const rows: string[][] = [["Type", "Date", "Party / Vendor", "Reference", "Mode", "Amount"]];
    data.payments.forEach((item) => rows.push([
      item.direction === "in" ? "Customer receipt" : "Supplier payout", item.paidAt.slice(0, 10),
      item.party?.name ?? "", item.referenceNo ?? item.document?.docNumber ?? "", prettyMode(item.paymentMode), item.amount.toFixed(2),
    ]));
    data.expenses.forEach((item) => rows.push(["Expense", item.incurredAt.slice(0, 10), item.vendorName ?? item.description, item.referenceNo ?? "", prettyMode(item.paymentMode), item.amount.toFixed(2)]));
    const csv = rows.map((row) => row.map((cell) => `"${cell.replaceAll('"', '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
    const anchor = document.createElement("a"); anchor.href = url; anchor.download = `finance-ledger-${localDate()}.csv`; anchor.click(); URL.revokeObjectURL(url);
  }

  return (
    <div className="mx-auto max-w-[1500px] space-y-5">
      <header className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
        <div>
          <p className="mb-2 text-xs font-bold uppercase tracking-[.24em] text-orange-500">Finance command centre</p>
          <h1 className="text-3xl font-semibold tracking-tight text-white">Ledgers & Payments</h1>
          <p className="mt-1 text-sm text-zinc-400">Track every rupee due, received, paid, and spent—with document-level accountability.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button onClick={() => void loadData()} className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-[#111319] px-4 py-2.5 text-sm font-semibold text-zinc-200 hover:border-zinc-600"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh</button>
          <button onClick={exportCsv} className="inline-flex items-center gap-2 rounded-xl border border-zinc-800 bg-[#111319] px-4 py-2.5 text-sm font-semibold text-zinc-200 hover:border-zinc-600"><Download className="h-4 w-4" /> Export CSV</button>
          <button onClick={() => setShowExpense(true)} className="inline-flex items-center gap-2 rounded-xl border border-orange-500/30 bg-orange-500/10 px-4 py-2.5 text-sm font-semibold text-orange-400 hover:bg-orange-500/15"><ReceiptText className="h-4 w-4" /> Log expense</button>
          <button onClick={() => setPaymentKind("customer")} className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-orange-500/20 hover:bg-orange-400"><Plus className="h-4 w-4" /> Record payment</button>
        </div>
      </header>

      {loadError && <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-300">{loadError}</div>}
      {success && <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-sm text-emerald-300">{success}</div>}

      <section className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
        <Kpi icon={ArrowDownLeft} label="Accounts receivable" value={money(data.summary.totalReceivable)} note={`${data.customers.filter((p) => p.balance > 0).length} customers owe`} tone="orange" />
        <Kpi icon={ArrowUpRight} label="Accounts payable" value={money(data.summary.totalPayable)} note={`${data.suppliers.filter((p) => p.balance > 0).length} supplier balances`} tone="violet" />
        <Kpi icon={TrendingUp} label="Cash in · this month" value={money(data.summary.cashIn)} note="Receipts collected" tone="green" />
        <Kpi icon={TrendingDown} label="Cash out · this month" value={money(data.summary.cashOut)} note={`${money(data.summary.expenses)} expenses`} tone="red" />
        <Kpi icon={WalletCards} label="Net cash movement" value={money(data.summary.netCash)} note="Inflow minus outflow" tone={data.summary.netCash >= 0 ? "green" : "red"} />
      </section>

      <nav className="flex gap-1 overflow-x-auto rounded-2xl border border-zinc-800 bg-[#111319] p-1.5">
        {tabs.map((tab) => <button key={tab.id} onClick={() => setActiveTab(tab.id)} className={`whitespace-nowrap rounded-xl px-4 py-2.5 text-sm font-semibold transition ${activeTab === tab.id ? "bg-orange-500 text-white shadow-lg shadow-orange-500/20" : "text-zinc-400 hover:bg-zinc-800/70 hover:text-white"}`}>{tab.label}</button>)}
      </nav>

      {loading ? <div className="flex min-h-72 items-center justify-center rounded-2xl border border-zinc-800 bg-[#111319]"><Loader2 className="h-7 w-7 animate-spin text-orange-500" /></div> : (
        <>
          {activeTab === "overview" && <Overview data={data} activity={activity} openPayment={setPaymentKind} openExpense={() => setShowExpense(true)} />}
          {activeTab === "receivables" && <PartyLedger title="Customer receivables" description="Current customer credit exposure and collection priority." parties={filteredCustomers} documents={data.openDocuments.filter((doc) => doc.partyType !== "supplier")} search={search} setSearch={setSearch} actionLabel="Receive payment" onAction={() => setPaymentKind("customer")} />}
          {activeTab === "payables" && <PartyLedger title="Supplier payables" description="Supplier obligations and bills ready for settlement." parties={filteredSuppliers} documents={data.openDocuments.filter((doc) => doc.partyType === "supplier")} search={search} setSearch={setSearch} actionLabel="Record payout" onAction={() => setPaymentKind("supplier")} />}
          {activeTab === "transactions" && <Transactions payments={data.payments} />}
          {activeTab === "expenses" && <Expenses expenses={data.expenses} onAdd={() => setShowExpense(true)} />}
        </>
      )}

      {paymentKind && <PaymentModal kind={paymentKind} parties={paymentKind === "supplier" ? data.suppliers : data.customers} documents={data.openDocuments} onClose={() => setPaymentKind(null)} onSaved={async (label) => { setPaymentKind(null); flash(label); await loadData(); }} />}
      {showExpense && <ExpenseModal onClose={() => setShowExpense(false)} onSaved={async () => { setShowExpense(false); flash("Expense recorded successfully"); await loadData(); }} />}
    </div>
  );
}

function filterParties(parties: PartyBalance[], search: string) {
  const query = search.trim().toLowerCase();
  return !query ? parties : parties.filter((party) => `${party.name} ${party.phone ?? ""}`.toLowerCase().includes(query));
}

function Kpi({ icon: Icon, label, value, note, tone }: { icon: typeof Banknote; label: string; value: string; note: string; tone: string }) {
  const colors: Record<string, string> = { orange: "bg-orange-500/12 text-orange-400", violet: "bg-violet-500/12 text-violet-400", green: "bg-emerald-500/12 text-emerald-400", red: "bg-rose-500/12 text-rose-400" };
  return <article className="rounded-2xl border border-zinc-800 bg-[#111319] p-5"><div className={`mb-4 flex h-10 w-10 items-center justify-center rounded-xl ${colors[tone] ?? colors.orange}`}><Icon className="h-5 w-5" /></div><p className="text-[11px] font-bold uppercase tracking-wider text-zinc-500">{label}</p><p className="mt-1 text-xl font-bold text-white">{value}</p><p className="mt-2 text-xs text-zinc-500">{note}</p></article>;
}

function Overview({ data, activity, openPayment, openExpense }: { data: FinanceData; activity: Array<{ id: string; date: string; title: string; detail: string; amount: number; direction: "in" | "out" }>; openPayment: (type: PartyType) => void; openExpense: () => void }) {
  const ageing = [
    ["Not overdue", data.ageing.current, "bg-emerald-500"], ["1–30 days", data.ageing.days1to30, "bg-amber-400"],
    ["31–60 days", data.ageing.days31to60, "bg-orange-500"], ["61+ days", data.ageing.days61plus, "bg-rose-500"],
  ] as const;
  const max = Math.max(...ageing.map((row) => row[1]), 1);
  return <div className="grid gap-5 xl:grid-cols-[1.15fr_.85fr]">
    <div className="space-y-5">
      <section className="rounded-2xl border border-zinc-800 bg-[#111319] p-5 sm:p-6">
        <div className="mb-6 flex items-center justify-between"><div><h2 className="text-lg font-semibold text-white">Receivables ageing</h2><p className="text-sm text-zinc-500">Know which customer balances need attention first.</p></div><CalendarClock className="h-5 w-5 text-orange-400" /></div>
        <div className="space-y-5">{ageing.map(([label, value, color]) => <div key={label}><div className="mb-2 flex items-center justify-between text-sm"><span className="font-medium text-zinc-300">{label}</span><span className="font-semibold text-white">{money(value)}</span></div><div className="h-2.5 overflow-hidden rounded-full bg-zinc-800"><div className={`h-full rounded-full ${color}`} style={{ width: `${Math.max(value ? 4 : 0, (value / max) * 100)}%` }} /></div></div>)}</div>
      </section>
      <section className="rounded-2xl border border-zinc-800 bg-[#111319] p-5 sm:p-6">
        <h2 className="text-lg font-semibold text-white">Fast actions</h2><p className="mb-4 text-sm text-zinc-500">Common finance work without leaving the ledger.</p>
        <div className="grid gap-3 sm:grid-cols-3"><Action icon={ArrowDownLeft} label="Customer receipt" note="Collect full or partial dues" onClick={() => openPayment("customer")} /><Action icon={ArrowUpRight} label="Supplier payout" note="Settle a bill or on account" onClick={() => openPayment("supplier")} /><Action icon={ReceiptText} label="Business expense" note="Rent, utilities, salary & more" onClick={openExpense} /></div>
      </section>
    </div>
    <section className="rounded-2xl border border-zinc-800 bg-[#111319] p-5 sm:p-6">
      <div className="mb-5 flex items-center justify-between"><div><h2 className="text-lg font-semibold text-white">Recent money movement</h2><p className="text-sm text-zinc-500">Combined receipts, payouts, and expenses.</p></div><CircleDollarSign className="h-5 w-5 text-orange-400" /></div>
      <div className="space-y-1">{activity.length ? activity.map((item) => <div key={item.id} className="flex items-center gap-3 rounded-xl px-2 py-3 hover:bg-zinc-800/50"><div className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-xl ${item.direction === "in" ? "bg-emerald-500/10 text-emerald-400" : "bg-rose-500/10 text-rose-400"}`}>{item.direction === "in" ? <ArrowDownLeft className="h-4 w-4" /> : <ArrowUpRight className="h-4 w-4" />}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold text-zinc-200">{item.title}</p><p className="truncate text-xs text-zinc-500">{item.detail} · {displayDate(item.date)}</p></div><span className={`text-sm font-bold ${item.direction === "in" ? "text-emerald-400" : "text-rose-400"}`}>{item.direction === "in" ? "+" : "−"}{money(item.amount)}</span></div>) : <Empty text="No money movement recorded yet." />}</div>
    </section>
  </div>;
}

function Action({ icon: Icon, label, note, onClick }: { icon: typeof Banknote; label: string; note: string; onClick: () => void }) {
  return <button onClick={onClick} className="group flex items-center gap-3 rounded-xl border border-zinc-800 bg-[#0b0c10] p-4 text-left hover:border-orange-500/40"><span className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-500/10 text-orange-400"><Icon className="h-5 w-5" /></span><span className="min-w-0 flex-1"><span className="block text-sm font-semibold text-zinc-200">{label}</span><span className="block truncate text-xs text-zinc-500">{note}</span></span><ChevronRight className="h-4 w-4 text-zinc-600 group-hover:text-orange-400" /></button>;
}

function PartyLedger({ title, description, parties, documents, search, setSearch, actionLabel, onAction }: { title: string; description: string; parties: PartyBalance[]; documents: OpenDocument[]; search: string; setSearch: (value: string) => void; actionLabel: string; onAction: () => void }) {
  return <section className="overflow-hidden rounded-2xl border border-zinc-800 bg-[#111319]">
    <div className="flex flex-col gap-4 border-b border-zinc-800 p-5 sm:flex-row sm:items-center sm:justify-between"><div><h2 className="text-lg font-semibold text-white">{title}</h2><p className="text-sm text-zinc-500">{description}</p></div><div className="flex gap-2"><div className="relative"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" /><input value={search} onChange={(event) => setSearch(event.target.value)} placeholder="Search party" className="w-full rounded-xl border border-zinc-800 bg-[#0b0c10] py-2.5 pl-10 pr-3 text-sm text-white outline-none focus:border-orange-500 sm:w-64" /></div><button onClick={onAction} className="whitespace-nowrap rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-bold text-white">{actionLabel}</button></div></div>
    <div className="overflow-x-auto"><table className="w-full min-w-[760px] text-left"><thead className="bg-[#0b0c10] text-[11px] uppercase tracking-wider text-zinc-500"><tr><th className="px-5 py-3">Party</th><th className="px-5 py-3">Open documents</th><th className="px-5 py-3">Oldest due</th><th className="px-5 py-3">Credit position</th><th className="px-5 py-3 text-right">Balance</th></tr></thead><tbody className="divide-y divide-zinc-800">{parties.length ? parties.map((party) => {
      const partyDocs = documents.filter((doc) => doc.partyId === party.id); const oldest = [...partyDocs].sort((a, b) => b.overdueDays - a.overdueDays)[0]; const overLimit = party.creditLimit !== null && party.balance > party.creditLimit;
      return <tr key={party.id} className="hover:bg-zinc-800/30"><td className="px-5 py-4"><p className="font-semibold text-zinc-200">{party.name}</p><p className="text-xs text-zinc-500">{party.phone ?? "No phone"}</p></td><td className="px-5 py-4 text-sm text-zinc-300">{partyDocs.length}</td><td className="px-5 py-4 text-sm text-zinc-300">{oldest ? oldest.overdueDays ? `${oldest.overdueDays} days overdue` : "Due today / later" : "—"}</td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${overLimit ? "bg-rose-500/10 text-rose-400" : "bg-emerald-500/10 text-emerald-400"}`}>{overLimit ? "Over credit limit" : party.creditLimit ? `${Math.round((party.balance / party.creditLimit) * 100)}% used` : "No limit set"}</span></td><td className="px-5 py-4 text-right font-bold text-white">{money(party.balance)}</td></tr>;
    }) : <tr><td colSpan={5}><Empty text="No matching balances found." /></td></tr>}</tbody></table></div>
  </section>;
}

function Transactions({ payments }: { payments: Payment[] }) {
  return <TableShell title="Receipts & payouts" description="A chronological cash and bank movement register." action={null}><table className="w-full min-w-[850px] text-left"><thead className="bg-[#0b0c10] text-[11px] uppercase tracking-wider text-zinc-500"><tr><th className="px-5 py-3">Date</th><th className="px-5 py-3">Type</th><th className="px-5 py-3">Party</th><th className="px-5 py-3">Allocated to</th><th className="px-5 py-3">Mode / reference</th><th className="px-5 py-3 text-right">Amount</th></tr></thead><tbody className="divide-y divide-zinc-800">{payments.length ? payments.map((item) => <tr key={item.id} className="hover:bg-zinc-800/30"><td className="px-5 py-4 text-sm text-zinc-400">{displayDate(item.paidAt)}</td><td className="px-5 py-4"><span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${item.direction === "in" ? "bg-emerald-500/10 text-emerald-400" : "bg-violet-500/10 text-violet-400"}`}>{item.direction === "in" ? "Customer receipt" : "Supplier payout"}</span></td><td className="px-5 py-4 font-semibold text-zinc-200">{item.party?.name ?? "—"}</td><td className="px-5 py-4 text-sm text-zinc-400">{item.document?.docNumber ?? "On account"}</td><td className="px-5 py-4"><p className="text-sm text-zinc-300">{prettyMode(item.paymentMode)}</p><p className="text-xs text-zinc-500">{item.referenceNo ?? "No reference"}</p></td><td className={`px-5 py-4 text-right font-bold ${item.direction === "in" ? "text-emerald-400" : "text-violet-400"}`}>{item.direction === "in" ? "+" : "−"}{money(item.amount)}</td></tr>) : <tr><td colSpan={6}><Empty text="No payments recorded yet." /></td></tr>}</tbody></table></TableShell>;
}

function Expenses({ expenses, onAdd }: { expenses: Expense[]; onAdd: () => void }) {
  return <TableShell title="Operating expenses" description="Store costs that flow directly into monthly cash out." action={<button onClick={onAdd} className="rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-bold text-white">Log expense</button>}><table className="w-full min-w-[800px] text-left"><thead className="bg-[#0b0c10] text-[11px] uppercase tracking-wider text-zinc-500"><tr><th className="px-5 py-3">Date</th><th className="px-5 py-3">Category</th><th className="px-5 py-3">Description</th><th className="px-5 py-3">Vendor</th><th className="px-5 py-3">Mode / reference</th><th className="px-5 py-3 text-right">Amount</th></tr></thead><tbody className="divide-y divide-zinc-800">{expenses.length ? expenses.map((item) => <tr key={item.id} className="hover:bg-zinc-800/30"><td className="px-5 py-4 text-sm text-zinc-400">{displayDate(item.incurredAt)}</td><td className="px-5 py-4"><span className="rounded-full bg-orange-500/10 px-2.5 py-1 text-xs font-semibold text-orange-400">{item.category}</span></td><td className="px-5 py-4 font-semibold text-zinc-200">{item.description}</td><td className="px-5 py-4 text-sm text-zinc-400">{item.vendorName ?? "—"}</td><td className="px-5 py-4"><p className="text-sm text-zinc-300">{prettyMode(item.paymentMode)}</p><p className="text-xs text-zinc-500">{item.referenceNo ?? "No reference"}</p></td><td className="px-5 py-4 text-right font-bold text-rose-400">−{money(item.amount)}</td></tr>) : <tr><td colSpan={6}><Empty text="No operating expenses recorded yet." /></td></tr>}</tbody></table></TableShell>;
}

function TableShell({ title, description, action, children }: { title: string; description: string; action: React.ReactNode; children: React.ReactNode }) {
  return <section className="overflow-hidden rounded-2xl border border-zinc-800 bg-[#111319]"><div className="flex items-center justify-between border-b border-zinc-800 p-5"><div><h2 className="text-lg font-semibold text-white">{title}</h2><p className="text-sm text-zinc-500">{description}</p></div>{action}</div><div className="overflow-x-auto">{children}</div></section>;
}

function Empty({ text }: { text: string }) { return <div className="flex min-h-36 flex-col items-center justify-center p-6 text-center"><FileSpreadsheet className="mb-3 h-8 w-8 text-zinc-700" /><p className="text-sm text-zinc-500">{text}</p></div>; }

function PaymentModal({ kind, parties, documents, onClose, onSaved }: { kind: PartyType; parties: PartyBalance[]; documents: OpenDocument[]; onClose: () => void; onSaved: (label: string) => Promise<void> }) {
  const [partyId, setPartyId] = useState(""); const [documentId, setDocumentId] = useState(""); const [amount, setAmount] = useState("");
  const [paidAt, setPaidAt] = useState(localDate); const [paymentMode, setPaymentMode] = useState("bank_transfer"); const [referenceNo, setReferenceNo] = useState(""); const [note, setNote] = useState(""); const [saving, setSaving] = useState(false); const [error, setError] = useState("");
  const partyDocs = documents.filter((doc) => doc.partyId === partyId && (kind === "supplier" ? doc.partyType === "supplier" : doc.partyType !== "supplier"));
  function selectDocument(id: string) { setDocumentId(id); const doc = partyDocs.find((item) => item.id === id); setAmount(doc ? doc.outstanding.toFixed(2) : ""); }
  async function submit(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError("");
    try { const response = await fetch("/api/finance/payments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ partyId, documentId: documentId || null, amount, paidAt, paymentMode, referenceNo, note }) }); const body = await response.json(); if (!response.ok) throw new Error(body.error || "Could not record payment"); await onSaved(kind === "supplier" ? "Supplier payout recorded" : "Customer receipt recorded"); }
    catch (problem) { setError(problem instanceof Error ? problem.message : "Could not record payment"); } finally { setSaving(false); }
  }
  return <Modal title={kind === "supplier" ? "Record supplier payout" : "Record customer receipt"} eyebrow={kind === "supplier" ? "Accounts payable" : "Accounts receivable"} onClose={onClose}><form onSubmit={submit} className="space-y-4"><div className="rounded-xl border border-orange-500/20 bg-orange-500/5 p-3 text-sm text-zinc-400">{kind === "supplier" ? "Record money paid to a supplier. Allocate it to a bill or leave it on account." : "Record money received from a customer. Partial and on-account receipts are supported."}</div>{error && <p className="rounded-xl bg-rose-500/10 p-3 text-sm text-rose-300">{error}</p>}<Field label={kind === "supplier" ? "Supplier" : "Customer"}><select required value={partyId} onChange={(event) => { setPartyId(event.target.value); setDocumentId(""); setAmount(""); }} className="field"><option value="">Select party</option>{parties.map((party) => <option key={party.id} value={party.id}>{party.name} · Balance {money(party.balance)}</option>)}</select></Field><Field label="Allocate to document" optional><select value={documentId} onChange={(event) => selectDocument(event.target.value)} disabled={!partyId} className="field"><option value="">On account (not linked to a document)</option>{partyDocs.map((doc) => <option key={doc.id} value={doc.id}>{doc.docNumber} · {money(doc.outstanding)} due</option>)}</select></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="Amount"><div className="relative"><IndianRupee className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" /><input required min="0.01" step="0.01" type="number" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" className="field pl-9" /></div></Field><Field label="Payment date"><input required type="date" value={paidAt} onChange={(event) => setPaidAt(event.target.value)} className="field" /></Field><Field label="Payment mode"><select value={paymentMode} onChange={(event) => setPaymentMode(event.target.value)} className="field">{modes.map((mode) => <option key={mode} value={mode}>{prettyMode(mode)}</option>)}</select></Field><Field label="Reference number" optional><input value={referenceNo} onChange={(event) => setReferenceNo(event.target.value)} placeholder="UTR, cheque or receipt no." className="field" /></Field></div><Field label="Internal note" optional><textarea value={note} onChange={(event) => setNote(event.target.value)} rows={2} placeholder="Add context for reconciliation" className="field resize-none" /></Field><ModalActions onClose={onClose} saving={saving} label={kind === "supplier" ? "Save payout" : "Save receipt"} /></form></Modal>;
}

function ExpenseModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => Promise<void> }) {
  const [category, setCategory] = useState("Utilities"); const [description, setDescription] = useState(""); const [amount, setAmount] = useState(""); const [incurredAt, setIncurredAt] = useState(localDate); const [paymentMode, setPaymentMode] = useState("cash"); const [vendorName, setVendorName] = useState(""); const [referenceNo, setReferenceNo] = useState(""); const [notes, setNotes] = useState(""); const [saving, setSaving] = useState(false); const [error, setError] = useState("");
  async function submit(event: FormEvent) { event.preventDefault(); setSaving(true); setError(""); try { const response = await fetch("/api/finance/expenses", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ category, description, amount, incurredAt, paymentMode, vendorName, referenceNo, notes }) }); const body = await response.json(); if (!response.ok) throw new Error(body.error || "Could not record expense"); await onSaved(); } catch (problem) { setError(problem instanceof Error ? problem.message : "Could not record expense"); } finally { setSaving(false); } }
  return <Modal title="Log business expense" eyebrow="Operating cash out" onClose={onClose}><form onSubmit={submit} className="space-y-4">{error && <p className="rounded-xl bg-rose-500/10 p-3 text-sm text-rose-300">{error}</p>}<div className="grid gap-4 sm:grid-cols-2"><Field label="Category"><select value={category} onChange={(event) => setCategory(event.target.value)} className="field">{categories.map((item) => <option key={item}>{item}</option>)}</select></Field><Field label="Expense date"><input required type="date" value={incurredAt} onChange={(event) => setIncurredAt(event.target.value)} className="field" /></Field></div><Field label="Description"><input required value={description} onChange={(event) => setDescription(event.target.value)} placeholder="e.g. November electricity bill" className="field" /></Field><div className="grid gap-4 sm:grid-cols-2"><Field label="Amount"><div className="relative"><IndianRupee className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" /><input required min="0.01" step="0.01" type="number" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0.00" className="field pl-9" /></div></Field><Field label="Payment mode"><select value={paymentMode} onChange={(event) => setPaymentMode(event.target.value)} className="field">{modes.map((mode) => <option key={mode} value={mode}>{prettyMode(mode)}</option>)}</select></Field><Field label="Vendor / payee" optional><input value={vendorName} onChange={(event) => setVendorName(event.target.value)} placeholder="Who was paid?" className="field" /></Field><Field label="Reference number" optional><input value={referenceNo} onChange={(event) => setReferenceNo(event.target.value)} placeholder="Receipt, UTR or voucher no." className="field" /></Field></div><Field label="Notes" optional><textarea value={notes} onChange={(event) => setNotes(event.target.value)} rows={2} className="field resize-none" /></Field><ModalActions onClose={onClose} saving={saving} label="Save expense" /></form></Modal>;
}

function Modal({ title, eyebrow, onClose, children }: { title: string; eyebrow: string; onClose: () => void; children: React.ReactNode }) { return <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"><div className="max-h-[92vh] w-full max-w-2xl overflow-y-auto rounded-2xl border border-zinc-700 bg-[#111319] shadow-2xl"><header className="sticky top-0 z-10 flex items-start justify-between border-b border-zinc-800 bg-[#111319] p-5"><div><p className="text-[11px] font-bold uppercase tracking-[.2em] text-orange-500">{eyebrow}</p><h2 className="mt-1 text-xl font-semibold text-white">{title}</h2></div><button type="button" onClick={onClose} className="rounded-xl bg-zinc-800 p-2 text-zinc-400 hover:text-white"><X className="h-5 w-5" /></button></header><div className="p-5">{children}</div></div></div>; }
function Field({ label, optional, children }: { label: string; optional?: boolean; children: React.ReactNode }) { return <label className="block"><span className="mb-1.5 block text-[11px] font-bold uppercase tracking-wider text-zinc-500">{label}{optional && <span className="ml-1 font-normal normal-case tracking-normal text-zinc-600">optional</span>}</span>{children}</label>; }
function ModalActions({ onClose, saving, label }: { onClose: () => void; saving: boolean; label: string }) { return <div className="flex justify-end gap-2 border-t border-zinc-800 pt-4"><button type="button" onClick={onClose} className="rounded-xl border border-zinc-700 px-4 py-2.5 text-sm font-semibold text-zinc-300">Cancel</button><button disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-5 py-2.5 text-sm font-bold text-white disabled:opacity-50">{saving && <Loader2 className="h-4 w-4 animate-spin" />}{label}</button></div>; }
