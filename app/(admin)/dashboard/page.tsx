"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  AlertTriangle, ArrowDownRight, ArrowRight, ArrowUpRight, Banknote,
  Boxes, ChevronRight, CircleDollarSign, Clock3, FilePlus2, IndianRupee,
  PackageOpen, Plus, ReceiptText, RefreshCw, ShoppingCart, Sparkles,
  TrendingUp, UsersRound, WalletCards, X,
} from "lucide-react";

type Period = "daily" | "weekly" | "monthly";
type TrendPoint = { key: string; label: string; revenue: number; profit: number; transactions: number };
type DashboardData = {
  generatedAt: string;
  kpis: { todayRevenue: number; yesterdayRevenue: number; revenueChange: number; todayProfit: number; profitMargin: number; todayTransactions: number; activeOrders: number; lowStockAlerts: number; stockouts: number; outstandingCredit: number; overdueCredit: number; openInvoices: number };
  trends: Record<Period, TrendPoint[]>;
  stock: { todayIn: number; todayOut: number; series: { key: string; label: string; stockIn: number; stockOut: number }[] };
  lowStock: { id: string; name: string; sku: string; unit: string; category: string; quantity: number; reorderLevel: number; severity: string; suggestedOrder: number }[];
  creditCustomers: { id: string; name: string; balance: number; overdue: number; creditLimit: number | null }[];
  activeOrders: { id: string; docNumber: string; docDate: string; status: string; grandTotal: number; party: { name: string } | null }[];
  activity: { id: string; type: string; occurredAt: string; title: string; detail: string; amount: number; direction: string; unit?: string }[];
};

const money = (value: number) => new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", maximumFractionDigits: 0 }).format(value || 0);
const number = (value: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(value || 0);
const displayDate = (value: string) => new Intl.DateTimeFormat("en-IN", { day: "2-digit", month: "short", year: "numeric" }).format(new Date(value));
const relativeTime = (value: string) => {
  const minutes = Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 60_000));
  if (minutes < 1) return "Just now";
  if (minutes < 60) return `${minutes}m ago`;
  if (minutes < 1_440) return `${Math.floor(minutes / 60)}h ago`;
  return `${Math.floor(minutes / 1_440)}d ago`;
};

export default function Dashboard() {
  const [data, setData] = useState<DashboardData | null>(null);
  const [period, setPeriod] = useState<Period>("daily");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [showStock, setShowStock] = useState(false);

  const loadDashboard = useCallback(async () => {
    setLoading(true); setError("");
    try {
      const response = await fetch("/api/dashboard", { cache: "no-store" });
      const body = await response.json();
      if (!response.ok) throw new Error(body.error || "Could not load dashboard");
      setData(body);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load dashboard");
    } finally { setLoading(false); }
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadDashboard(), 0);
    return () => window.clearTimeout(timer);
  }, [loadDashboard]);
  if (loading && !data) return <DashboardSkeleton />;
  if (!data) return <ErrorState message={error} retry={loadDashboard} />;

  const trend = data.trends[period];
  const bestDay = [...trend].sort((a, b) => b.revenue - a.revenue)[0];
  const periodRevenue = trend.reduce((sum, item) => sum + item.revenue, 0);
  const periodProfit = trend.reduce((sum, item) => sum + item.profit, 0);

  return (
    <div className="mx-auto max-w-[1600px] space-y-6 pb-10 text-slate-900 dark:text-slate-100">
      <header className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <div className="mb-2 inline-flex items-center gap-2 rounded-full border border-orange-200 bg-orange-50 px-3 py-1 text-xs font-bold uppercase tracking-[0.16em] text-orange-700 dark:border-orange-500/20 dark:bg-orange-500/10 dark:text-orange-300"><Sparkles className="h-3.5 w-3.5" /> Live business overview</div>
          <h1 className="text-2xl font-black tracking-tight sm:text-3xl">Good day. Here’s your business pulse.</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">Sales, cash exposure, orders, and inventory—all in one operational view.</p>
        </div>
        <div className="flex items-center gap-2"><span className="hidden text-xs text-slate-400 sm:inline">Updated {relativeTime(data.generatedAt)}</span><button onClick={() => void loadDashboard()} disabled={loading} className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2.5 text-sm font-bold shadow-sm transition hover:border-orange-300 hover:text-orange-600 disabled:opacity-60 dark:border-white/10 dark:bg-white/[0.04]"><RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} /> Refresh</button></div>
      </header>

      {error && <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-800 dark:border-amber-500/30 dark:bg-amber-500/10 dark:text-amber-200">Showing the last update. Refresh failed: {error}</div>}

      <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <KpiCard label="Today's revenue" value={money(data.kpis.todayRevenue)} icon={IndianRupee} accent="orange" footer={<span className={data.kpis.revenueChange >= 0 ? "text-emerald-600 dark:text-emerald-400" : "text-rose-600 dark:text-rose-400"}>{data.kpis.revenueChange >= 0 ? <ArrowUpRight className="h-3.5 w-3.5" /> : <ArrowDownRight className="h-3.5 w-3.5" />}{Math.abs(data.kpis.revenueChange)}% vs yesterday</span>} />
        <KpiCard label="Active purchase orders" value={number(data.kpis.activeOrders)} icon={ShoppingCart} accent="blue" footer={<span><Clock3 className="h-3.5 w-3.5" /> Draft, sent & partly received</span>} href="/purchase-orders" />
        <KpiCard label="Low-stock alerts" value={number(data.kpis.lowStockAlerts)} icon={AlertTriangle} accent="amber" footer={<span className={data.kpis.stockouts ? "text-rose-600 dark:text-rose-400" : ""}><PackageOpen className="h-3.5 w-3.5" /> {data.kpis.stockouts} stockout{data.kpis.stockouts === 1 ? "" : "s"}</span>} onClick={() => setShowStock(true)} />
        <KpiCard label="Customer credit" value={money(data.kpis.outstandingCredit)} icon={WalletCards} accent="violet" footer={<span><ReceiptText className="h-3.5 w-3.5" /> {data.kpis.openInvoices} open invoice{data.kpis.openInvoices === 1 ? "" : "s"}</span>} href="/finance" />
      </section>

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.75fr)_minmax(310px,0.75fr)]">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-white/10 dark:bg-[#12141b] sm:p-6">
          <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
            <div><p className="text-xs font-bold uppercase tracking-[0.16em] text-slate-400">Revenue performance</p><div className="mt-2 flex flex-wrap items-end gap-x-5 gap-y-2"><p className="text-3xl font-black">{money(periodRevenue)}</p><p className="pb-1 text-sm text-slate-500 dark:text-slate-400"><span className="font-bold text-emerald-600 dark:text-emerald-400">{money(periodProfit)}</span> gross profit</p></div></div>
            <div className="inline-flex self-start rounded-xl bg-slate-100 p-1 dark:bg-white/[0.06]">{(["daily", "weekly", "monthly"] as Period[]).map((item) => <button key={item} onClick={() => setPeriod(item)} className={`rounded-lg px-3 py-2 text-xs font-bold capitalize transition ${period === item ? "bg-white text-orange-600 shadow-sm dark:bg-white/10 dark:text-orange-300" : "text-slate-500 dark:text-slate-400"}`}>{item}</button>)}</div>
          </div>
          <RevenueChart data={trend} />
          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-4 text-xs text-slate-500 dark:border-white/[0.07] dark:text-slate-400"><span>Best period: <strong className="text-slate-700 dark:text-slate-200">{bestDay?.label ?? "—"}</strong></span><span className="flex items-center gap-4"><i className="flex items-center gap-1.5 not-italic"><b className="h-2 w-2 rounded-full bg-orange-500" /> Revenue</i><i className="flex items-center gap-1.5 not-italic"><b className="h-2 w-2 rounded-full bg-emerald-500" /> Profit</i></span></div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-gradient-to-br from-slate-950 to-slate-800 p-5 text-white shadow-sm dark:border-white/10 dark:from-orange-500/15 dark:to-[#12141b] sm:p-6">
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-orange-300">Quick actions</p><h2 className="mt-2 text-xl font-black">Keep operations moving</h2><p className="mt-1 text-sm text-slate-300">Start your most common workflows without hunting through menus.</p>
          <div className="mt-5 grid gap-3"><QuickAction href="/pos" icon={ShoppingCart} title="Start POS billing" detail="Create a walk-in sale" primary /><QuickAction href="/products?create=1" icon={Plus} title="Add a product" detail="Create stock or service item" /><QuickAction href="/finance?payment=customer" icon={Banknote} title="Record payment" detail="Receive customer money" /><QuickAction href="/sales?create=invoice" icon={FilePlus2} title="Create sales invoice" detail="Issue a GST invoice" /></div>
        </div>
      </section>

      <section className="grid gap-6 xl:grid-cols-[minmax(0,1.2fr)_minmax(340px,0.8fr)]">
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#12141b]">
          <SectionHeader eyebrow="Live activity" title="Recent transactions" icon={Clock3} action={<Link href="/analytics" className="text-xs font-bold text-orange-600 dark:text-orange-300">Open reports <ArrowRight className="inline h-3.5 w-3.5" /></Link>} />
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">{data.activity.length ? data.activity.slice(0, 9).map((item) => <ActivityRow key={item.id} item={item} />) : <EmptyState icon={ReceiptText} label="Transactions will appear here as your team works." />}</div>
        </div>

        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#12141b]">
            <SectionHeader eyebrow="Inventory flow" title="Stock movement" icon={Boxes} action={<Link href="/analytics" className="text-xs font-bold text-orange-600 dark:text-orange-300">Details</Link>} />
            <div className="px-5 pb-5"><div className="grid grid-cols-2 gap-3"><MiniMetric label="Stock in today" value={`${number(data.stock.todayIn)} units`} positive /><MiniMetric label="Stock out today" value={`${number(data.stock.todayOut)} units`} /></div><StockChart data={data.stock.series} /></div>
          </div>
          <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#12141b]">
            <SectionHeader eyebrow="Cash exposure" title="Collection priorities" icon={UsersRound} action={<Link href="/finance" className="text-xs font-bold text-orange-600 dark:text-orange-300">Receivables</Link>} />
            <div className="space-y-1 px-3 pb-3">{data.creditCustomers.length ? data.creditCustomers.map((customer) => <div key={customer.id} className="flex items-center justify-between gap-3 rounded-xl px-3 py-3 hover:bg-slate-50 dark:hover:bg-white/[0.04]"><div className="min-w-0"><p className="truncate text-sm font-bold">{customer.name}</p><p className={`text-xs ${customer.overdue > 0 ? "text-rose-600 dark:text-rose-400" : "text-slate-400"}`}>{customer.overdue > 0 ? `${money(customer.overdue)} overdue` : "Within due date"}</p></div><p className="shrink-0 text-sm font-black">{money(customer.balance)}</p></div>) : <EmptyState icon={CircleDollarSign} label="No customer credit is outstanding." compact />}</div>
          </div>
        </div>
      </section>

      <section className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-white/10 dark:bg-[#12141b]">
          <SectionHeader eyebrow="Procurement" title="Active purchase orders" icon={ShoppingCart} action={<Link href="/purchase-orders" className="text-xs font-bold text-orange-600 dark:text-orange-300">View all</Link>} />
          <div className="divide-y divide-slate-100 dark:divide-white/[0.06]">{data.activeOrders.length ? data.activeOrders.map((order) => <Link href="/purchase-orders" key={order.id} className="flex items-center justify-between gap-3 px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-white/[0.03]"><div><p className="text-sm font-bold">{order.docNumber}</p><p className="text-xs text-slate-400">{order.party?.name ?? "Supplier"} · {displayDate(order.docDate)}</p></div><div className="text-right"><p className="text-sm font-black">{money(order.grandTotal)}</p><Status value={order.status} /></div></Link>) : <EmptyState icon={ShoppingCart} label="No purchase orders require attention." />}</div>
        </div>
        <button onClick={() => setShowStock(true)} className="group rounded-2xl border border-amber-200 bg-gradient-to-br from-amber-50 to-orange-50 p-6 text-left shadow-sm transition hover:-translate-y-0.5 hover:shadow-md dark:border-amber-500/20 dark:from-amber-500/10 dark:to-orange-500/5"><div className="flex items-start justify-between gap-4"><span className="rounded-xl bg-amber-500 p-3 text-white shadow-lg shadow-amber-500/20"><AlertTriangle className="h-5 w-5" /></span><ChevronRight className="h-5 w-5 text-amber-500 transition group-hover:translate-x-1" /></div><p className="mt-6 text-xs font-bold uppercase tracking-[0.16em] text-amber-700 dark:text-amber-300">Reorder assistant</p><h2 className="mt-2 text-2xl font-black">{data.kpis.lowStockAlerts ? `${data.kpis.lowStockAlerts} items need attention` : "Stock levels look healthy"}</h2><p className="mt-2 max-w-xl text-sm leading-6 text-slate-600 dark:text-slate-300">Open the warning drawer to see severity, on-hand stock, reorder points, and suggested order quantities.</p></button>
      </section>
      {showStock && <LowStockDrawer items={data.lowStock} close={() => setShowStock(false)} />}
    </div>
  );
}

function KpiCard({ label, value, icon: Icon, accent, footer, href, onClick }: { label: string; value: string; icon: typeof TrendingUp; accent: string; footer: React.ReactNode; href?: string; onClick?: () => void }) {
  const colors: Record<string, string> = { orange: "bg-orange-50 text-orange-600 dark:bg-orange-500/10 dark:text-orange-300", blue: "bg-blue-50 text-blue-600 dark:bg-blue-500/10 dark:text-blue-300", amber: "bg-amber-50 text-amber-600 dark:bg-amber-500/10 dark:text-amber-300", violet: "bg-violet-50 text-violet-600 dark:bg-violet-500/10 dark:text-violet-300" };
  const content = <><div className="flex items-start justify-between"><div><p className="text-xs font-bold uppercase tracking-[0.12em] text-slate-400">{label}</p><p className="mt-3 text-2xl font-black tracking-tight">{value}</p></div><span className={`rounded-xl p-2.5 ${colors[accent]}`}><Icon className="h-5 w-5" /></span></div><div className="mt-4 flex items-center gap-1 text-xs font-semibold text-slate-500 dark:text-slate-400">{footer}</div></>;
  const className = "block w-full rounded-2xl border border-slate-200 bg-white p-5 text-left shadow-sm transition hover:-translate-y-0.5 hover:border-orange-200 hover:shadow-md dark:border-white/10 dark:bg-[#12141b] dark:hover:border-orange-500/30";
  return href ? <Link href={href} className={className}>{content}</Link> : <button onClick={onClick} className={className}>{content}</button>;
}

function RevenueChart({ data }: { data: TrendPoint[] }) {
  const width = 800; const height = 260; const pad = 24; const max = Math.max(1, ...data.map((item) => Math.max(item.revenue, item.profit)));
  const points = data.map((item, index) => ({ x: pad + index * ((width - pad * 2) / Math.max(1, data.length - 1)), y: height - pad - (item.revenue / max) * (height - pad * 2), py: height - pad - (Math.max(0, item.profit) / max) * (height - pad * 2), ...item }));
  const revenueLine = points.map((point) => `${point.x},${point.y}`).join(" "); const profitLine = points.map((point) => `${point.x},${point.py}`).join(" "); const area = points.length ? `${pad},${height - pad} ${revenueLine} ${points.at(-1)?.x},${height - pad}` : "";
  return <div className="mt-7 overflow-hidden"><svg viewBox={`0 0 ${width} ${height}`} className="h-[245px] w-full" role="img" aria-label="Revenue and profit trend"><defs><linearGradient id="revenueFill" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#f97316" stopOpacity=".3"/><stop offset="1" stopColor="#f97316" stopOpacity="0"/></linearGradient></defs>{[0.25, 0.5, 0.75, 1].map((line) => <line key={line} x1={pad} x2={width - pad} y1={height - pad - line * (height - pad * 2)} y2={height - pad - line * (height - pad * 2)} stroke="currentColor" className="text-slate-100 dark:text-white/[0.06]" strokeDasharray="4 6" />)}<polygon points={area} fill="url(#revenueFill)" /><polyline points={revenueLine} fill="none" stroke="#f97316" strokeWidth="4" strokeLinecap="round" strokeLinejoin="round" /><polyline points={profitLine} fill="none" stroke="#10b981" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" strokeDasharray="6 6" />{points.map((point, index) => <g key={point.key}><circle cx={point.x} cy={point.y} r="4" fill="#f97316" stroke="white" strokeWidth="2"><title>{point.label}: {money(point.revenue)}</title></circle>{(data.length <= 14 || index % 2 === 0) && <text x={point.x} y={height - 4} textAnchor="middle" className="fill-slate-400 text-[10px]">{point.label}</text>}</g>)}</svg></div>;
}

function StockChart({ data }: { data: DashboardData["stock"]["series"] }) {
  const max = Math.max(1, ...data.flatMap((item) => [item.stockIn, item.stockOut]));
  return <div className="mt-5 flex h-24 items-end gap-1.5" aria-label="Fourteen-day stock movement chart">{data.map((item) => <div key={item.key} className="group flex h-full min-w-0 flex-1 items-end justify-center gap-px" title={`${item.label}: ${item.stockIn} in, ${item.stockOut} out`}><span className="w-1/2 rounded-t bg-emerald-400/80" style={{ height: `${Math.max(item.stockIn ? 5 : 1, item.stockIn / max * 100)}%` }} /><span className="w-1/2 rounded-t bg-orange-400/80" style={{ height: `${Math.max(item.stockOut ? 5 : 1, item.stockOut / max * 100)}%` }} /></div>)}</div>;
}

function QuickAction({ href, icon: Icon, title, detail, primary = false }: { href: string; icon: typeof Plus; title: string; detail: string; primary?: boolean }) {
  return <Link href={href} className={`group flex items-center gap-3 rounded-xl border p-3 transition ${primary ? "border-orange-400/40 bg-orange-500 text-white hover:bg-orange-400" : "border-white/10 bg-white/[0.06] hover:bg-white/[0.1]"}`}><span className={`rounded-lg p-2 ${primary ? "bg-white/15" : "bg-white/10"}`}><Icon className="h-4 w-4" /></span><span className="min-w-0 flex-1"><b className="block text-sm">{title}</b><small className={primary ? "text-orange-100" : "text-slate-400"}>{detail}</small></span><ChevronRight className="h-4 w-4 transition group-hover:translate-x-1" /></Link>;
}

function SectionHeader({ eyebrow, title, icon: Icon, action }: { eyebrow: string; title: string; icon: typeof Clock3; action?: React.ReactNode }) {
  return <div className="flex items-center justify-between gap-4 border-b border-slate-100 px-5 py-4 dark:border-white/[0.07]"><div className="flex items-center gap-3"><span className="rounded-lg bg-slate-100 p-2 text-slate-600 dark:bg-white/[0.06] dark:text-slate-300"><Icon className="h-4 w-4" /></span><div><p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">{eyebrow}</p><h2 className="text-base font-black">{title}</h2></div></div>{action}</div>;
}

function ActivityRow({ item }: { item: DashboardData["activity"][number] }) {
  const style = item.direction === "in" ? "bg-emerald-50 text-emerald-600 dark:bg-emerald-500/10 dark:text-emerald-300" : item.direction === "out" ? "bg-rose-50 text-rose-600 dark:bg-rose-500/10 dark:text-rose-300" : "bg-slate-100 text-slate-500 dark:bg-white/[0.06] dark:text-slate-300";
  const Icon = item.type === "stock" ? Boxes : item.type === "payment" ? Banknote : item.type === "expense" ? ReceiptText : FilePlus2;
  return <div className="flex items-center gap-3 px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-white/[0.03]"><span className={`rounded-lg p-2 ${style}`}><Icon className="h-4 w-4" /></span><div className="min-w-0 flex-1"><p className="truncate text-sm font-bold">{item.title}</p><p className="truncate text-xs text-slate-400">{item.detail} · {relativeTime(item.occurredAt)}</p></div><p className={`shrink-0 text-sm font-black ${item.direction === "in" ? "text-emerald-600 dark:text-emerald-400" : ""}`}>{item.direction === "in" ? "+" : item.direction === "out" ? "−" : ""}{item.unit === "units" ? `${number(item.amount)} units` : money(item.amount)}</p></div>;
}

function MiniMetric({ label, value, positive = false }: { label: string; value: string; positive?: boolean }) { return <div className="rounded-xl bg-slate-50 p-3 dark:bg-white/[0.04]"><p className="text-[10px] font-bold uppercase tracking-wide text-slate-400">{label}</p><p className={`mt-1 text-sm font-black ${positive ? "text-emerald-600 dark:text-emerald-400" : "text-orange-600 dark:text-orange-300"}`}>{value}</p></div>; }
function Status({ value }: { value: string }) { return <span className="mt-1 inline-block rounded-full bg-blue-50 px-2 py-0.5 text-[10px] font-bold capitalize text-blue-700 dark:bg-blue-500/10 dark:text-blue-300">{value.replaceAll("_", " ")}</span>; }
function EmptyState({ icon: Icon, label, compact = false }: { icon: typeof ReceiptText; label: string; compact?: boolean }) { return <div className={`flex flex-col items-center justify-center px-5 text-center text-slate-400 ${compact ? "py-6" : "py-10"}`}><Icon className="mb-2 h-6 w-6"/><p className="text-sm">{label}</p></div>; }

function LowStockDrawer({ items, close }: { items: DashboardData["lowStock"]; close: () => void }) {
  useEffect(() => { const escape = (event: KeyboardEvent) => { if (event.key === "Escape") close(); }; document.addEventListener("keydown", escape); document.body.style.overflow = "hidden"; return () => { document.removeEventListener("keydown", escape); document.body.style.overflow = ""; }; }, [close]);
  return <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50 backdrop-blur-sm" onMouseDown={(event) => { if (event.currentTarget === event.target) close(); }}><aside className="flex h-full w-full max-w-lg flex-col bg-white shadow-2xl dark:bg-[#11131a]"><div className="flex items-start justify-between border-b border-slate-200 p-5 dark:border-white/10"><div><p className="text-xs font-bold uppercase tracking-[0.14em] text-amber-600 dark:text-amber-300">Reorder assistant</p><h2 className="mt-1 text-xl font-black">Low-stock warnings</h2><p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{items.length} item{items.length === 1 ? "" : "s"} at or below reorder level</p></div><button onClick={close} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 dark:hover:bg-white/10" aria-label="Close drawer"><X className="h-5 w-5" /></button></div><div className="flex-1 space-y-3 overflow-y-auto p-5">{items.length ? items.map((item) => <div key={item.id} className="rounded-xl border border-slate-200 p-4 dark:border-white/10"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><p className="truncate text-sm font-black">{item.name}</p><p className="text-xs text-slate-400">{item.sku} · {item.category}</p></div><span className={`rounded-full px-2.5 py-1 text-[10px] font-black uppercase ${item.severity === "stockout" ? "bg-rose-100 text-rose-700 dark:bg-rose-500/10 dark:text-rose-300" : item.severity === "critical" ? "bg-orange-100 text-orange-700 dark:bg-orange-500/10 dark:text-orange-300" : "bg-amber-100 text-amber-700 dark:bg-amber-500/10 dark:text-amber-300"}`}>{item.severity}</span></div><div className="mt-4 grid grid-cols-3 gap-2 text-center"><SmallStat label="On hand" value={`${number(item.quantity)} ${item.unit}`} /><SmallStat label="Reorder at" value={`${number(item.reorderLevel)} ${item.unit}`} /><SmallStat label="Order" value={`${number(item.suggestedOrder)} ${item.unit}`} emphasis /></div></div>) : <EmptyState icon={PackageOpen} label="All tracked products are above their reorder levels." />}</div><div className="border-t border-slate-200 p-5 dark:border-white/10"><Link href="/purchase-orders?create=order" onClick={close} className="flex w-full items-center justify-center gap-2 rounded-xl bg-orange-500 px-4 py-3 text-sm font-black text-white"><ShoppingCart className="h-4 w-4" /> Create purchase order</Link></div></aside></div>;
}

function SmallStat({ label, value, emphasis = false }: { label: string; value: string; emphasis?: boolean }) { return <div className={`rounded-lg p-2 ${emphasis ? "bg-orange-50 dark:bg-orange-500/10" : "bg-slate-50 dark:bg-white/[0.04]"}`}><p className="text-[9px] font-bold uppercase text-slate-400">{label}</p><p className={`mt-1 truncate text-xs font-black ${emphasis ? "text-orange-600 dark:text-orange-300" : ""}`}>{value}</p></div>; }
function DashboardSkeleton() { return <div className="mx-auto max-w-[1600px] animate-pulse space-y-6"><div className="h-20 rounded-2xl bg-slate-100 dark:bg-white/[0.05]"/><div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">{[1,2,3,4].map((item) => <div key={item} className="h-36 rounded-2xl bg-slate-100 dark:bg-white/[0.05]" />)}</div><div className="grid gap-6 xl:grid-cols-[1.75fr_.75fr]"><div className="h-[430px] rounded-2xl bg-slate-100 dark:bg-white/[0.05]"/><div className="h-[430px] rounded-2xl bg-slate-100 dark:bg-white/[0.05]"/></div></div>; }
function ErrorState({ message, retry }: { message: string; retry: () => void }) { return <div className="flex min-h-[60vh] items-center justify-center"><div className="max-w-md rounded-2xl border border-rose-200 bg-white p-8 text-center shadow-sm dark:border-rose-500/20 dark:bg-[#12141b]"><AlertTriangle className="mx-auto h-9 w-9 text-rose-500"/><h1 className="mt-4 text-xl font-black">Dashboard could not load</h1><p className="mt-2 text-sm text-slate-500 dark:text-slate-400">{message}</p><button onClick={retry} className="mt-5 inline-flex items-center gap-2 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-bold text-white"><RefreshCw className="h-4 w-4"/> Try again</button></div></div>; }
