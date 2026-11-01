"use client";

import { useState } from "react";
import {
  Activity,
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  Bell,
  ChevronDown,
  Filter,
  Menu,
  Moon,
  Package,
  PieChart,
  Plus,
  RefreshCw,
  Search,
  ShoppingCart,
  Sun,
  TrendingUp,
  X,
  Zap,
} from "lucide-react";
import { categories, lowStockItems, movements, navItems, stats } from "./data";

const panel = "rounded-3xl border border-zinc-800/80 bg-[#12131c] shadow-md";

function Sidebar({
  open,
  onClose,
  active,
  setActive,
}: {
  open: boolean;
  onClose: () => void;
  active: string;
  setActive: (name: string) => void;
}) {
  return (
    <>
      {open && (
        <button
          aria-label="Close navigation"
          onClick={onClose}
          className="fixed inset-0 z-40 bg-slate-950/70 backdrop-blur-sm lg:hidden"
        />
      )}
      <aside
        className={`fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-zinc-800/80 bg-[#111319] text-zinc-300 shadow-2xl transition-transform duration-300 lg:translate-x-0 ${open ? "translate-x-0" : "-translate-x-full"}`}
      >
        <div className="flex h-20 items-center justify-between border-b border-zinc-800/80 px-6">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-apex to-orange-400 text-white shadow-lg shadow-apex/30">
              <Package className="h-6 w-6" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg font-extrabold tracking-tight text-white">
                  APEX
                </h1>
                <span className="rounded border border-apex/30 bg-apex/20 px-1.5 py-0.5 text-[10px] font-bold text-apex">
                  IMS
                </span>
              </div>
              <p className="text-[11px] font-medium tracking-wide text-zinc-400">
                Enterprise Stock Engine
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="rounded-lg p-1 text-zinc-400 hover:bg-zinc-800 lg:hidden"
          >
            <X className="h-6 w-6" />
          </button>
        </div>
        <nav className="flex-1 space-y-1.5 overflow-y-auto px-4 py-6">
          <p className="mb-3 px-3 text-[11px] font-bold uppercase tracking-wider text-zinc-500">
            Control Center
          </p>
          {navItems.map((item) => {
            const Icon = item.icon;
            const selected = active === item.name;
            return (
              <button
                key={item.name}
                onClick={() => {
                  setActive(item.name);
                  onClose();
                }}
                className={`flex w-full items-center justify-between rounded-xl px-3.5 py-3 text-sm font-medium transition ${selected ? "bg-gradient-to-r from-apex to-orange-400 font-semibold text-white shadow-lg shadow-apex/25" : "text-zinc-400 hover:bg-zinc-800/60 hover:text-white"}`}
              >
                <span className="flex items-center gap-3">
                  <Icon className="h-5 w-5" />
                  <span>{item.name}</span>
                </span>
                {item.badge && (
                  <span
                    className={`rounded-full px-2 py-0.5 text-xs font-bold ${selected ? "bg-black/20" : "border border-zinc-700/60 bg-zinc-800"}`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>
        <div className="relative m-4 overflow-hidden rounded-2xl border border-apex/20 bg-gradient-to-br from-[#12141d] to-[#1a1d29] p-4">
          <div className="mb-2 flex items-center gap-2.5">
            <Zap className="h-4 w-4 text-apex" />
            <span className="text-xs font-bold tracking-wide text-white">
              Real-Time Core Active
            </span>
          </div>
          <p className="text-[11px] leading-relaxed text-zinc-400">
            Multi-location inventory synced across 5 hubs & Shopify POS API.
          </p>
        </div>
      </aside>
    </>
  );
}

function Topbar({
  onMenu,
  dark,
  setDark,
}: {
  onMenu: () => void;
  dark: boolean;
  setDark: (value: boolean) => void;
}) {
  const [profileOpen, setProfileOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  return (
    <header className="sticky top-0 z-30 flex h-[76px] items-center justify-between border-b border-zinc-800/80 bg-[#0b0c10]/80 px-4 backdrop-blur-xl sm:px-8">
      <div className="flex items-center gap-4">
        <button
          onClick={onMenu}
          className="rounded-xl p-2 text-zinc-300 transition hover:bg-zinc-800 lg:hidden"
        >
          <Menu className="h-6 w-6" />
        </button>
        <div className="relative hidden w-72 sm:block md:w-[420px]">
          <Search className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-400" />
          <input
            aria-label="Search inventory"
            placeholder="Search SKU, product, warehouse..."
            className="w-full rounded-xl border border-zinc-800 bg-[#12141c] py-2.5 pl-10 pr-4 text-sm text-white outline-none transition placeholder:text-zinc-500 focus:border-apex focus:ring-2 focus:ring-apex/30"
          />
        </div>
        <span className="hidden text-xs font-medium text-zinc-500 xl:block">
          Last synced 2 min ago
        </span>
      </div>
      <div className="flex items-center gap-2 sm:gap-4">
        <button className="hidden items-center gap-2 rounded-xl bg-gradient-to-r from-apex to-orange-400 px-4 py-2.5 text-sm font-bold text-white shadow-lg shadow-apex/20 transition hover:brightness-110 sm:flex">
          <Plus className="h-4 w-4" />
          Add Stock
        </button>
        <div className="relative">
          <button
            aria-label="Notifications"
            onClick={() => {
              setNotificationsOpen(!notificationsOpen);
              setProfileOpen(false);
            }}
            className="relative rounded-xl border border-zinc-800 bg-[#12141c] p-2.5 text-zinc-300 transition hover:border-zinc-700 hover:bg-zinc-800"
          >
            <Bell className="h-5 w-5" />
            <span className="absolute right-2 top-2 h-2 w-2 rounded-full bg-apex ring-2 ring-[#0b0c10]" />
          </button>
          {notificationsOpen && (
            <div className="absolute right-0 mt-3 w-80 rounded-2xl border border-zinc-800 bg-[#12141c] p-3 shadow-2xl">
              <h3 className="border-b border-zinc-800 pb-3 text-sm font-bold text-white">
                System Alerts{" "}
                <span className="float-right rounded-full bg-apex/20 px-2 py-0.5 text-[11px] text-apex">
                  4 New
                </span>
              </h3>
              <div className="space-y-3 pt-3 text-xs">
                <div>
                  <p className="font-bold text-apex">Low Stock Warning</p>
                  <p className="text-zinc-400">
                    Espresso Master reached threshold.
                  </p>
                </div>
                <div>
                  <p className="font-bold text-emerald-400">
                    PO-9021 Fulfilled
                  </p>
                  <p className="text-zinc-400">
                    150 units logged at Hub Alpha.
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>
        <div className="relative">
          <button
            onClick={() => {
              setProfileOpen(!profileOpen);
              setNotificationsOpen(false);
            }}
            className="flex items-center gap-3 rounded-xl border border-zinc-800 bg-[#12141c] p-1.5 transition hover:border-zinc-700"
          >
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-tr from-apex to-orange-400 text-xs font-extrabold text-white">
              JD
            </div>
            <div className="hidden pr-1 text-left md:block">
              <p className="text-xs font-bold text-white">John Doe</p>
              <p className="mt-1 text-[10px] font-semibold text-apex">
                Lead Inventory Spec.
              </p>
            </div>
            <ChevronDown className="hidden h-3.5 w-3.5 text-zinc-400 md:block" />
          </button>
          {profileOpen && (
            <div className="absolute right-0 mt-3 w-64 rounded-2xl border border-zinc-800 bg-[#12141c] py-2 text-white shadow-2xl">
              <div className="border-b border-zinc-800 px-4 py-3">
                <p className="text-sm font-bold">John Doe</p>
                <p className="truncate text-xs text-zinc-400">
                  j.doe@apexlogistics.com
                </p>
              </div>
              <button
                onClick={() => setDark(!dark)}
                className="flex w-full items-center justify-between border-b border-zinc-800 px-4 py-3 text-xs font-bold hover:bg-apex/10"
              >
                <span className="flex items-center gap-2">
                  {dark ? (
                    <Moon className="h-4 w-4 text-apex" />
                  ) : (
                    <Sun className="h-4 w-4 text-apex" />
                  )}
                  {dark ? "Dark Mode" : "Light Mode"}
                </span>
                <span
                  className={`h-5 w-10 rounded-full p-0.5 ${dark ? "bg-apex" : "bg-zinc-600"}`}
                >
                  <span
                    className={`block h-4 w-4 rounded-full bg-white transition ${dark ? "translate-x-5" : ""}`}
                  />
                </span>
              </button>
              <button className="w-full px-4 py-3 text-left text-xs hover:bg-apex/10">
                Account Settings
              </button>
              <button className="w-full px-4 py-3 text-left text-xs text-rose-400 hover:bg-rose-500/10">
                Sign Out System
              </button>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

function StatsGrid() {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
      {stats.map((stat) => {
        const Icon = stat.icon;
        return (
          <article
            key={stat.title}
            className={`${panel} group relative overflow-hidden p-6 transition hover:border-apex/40`}
          >
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase tracking-wider text-zinc-400">
                {stat.title}
              </span>
              <div className="rounded-xl border border-apex/20 bg-apex/10 p-3 text-apex transition group-hover:scale-110">
                <Icon className="h-5 w-5" />
              </div>
            </div>
            <div className="mt-4 flex items-baseline justify-between">
              <span className="text-2xl font-black tracking-tight sm:text-3xl">
                {stat.value}
              </span>
              <span
                className={`flex items-center text-xs font-bold ${stat.positive ? "text-emerald-500" : "text-rose-500"}`}
              >
                {stat.positive ? (
                  <ArrowUpRight className="h-4 w-4" />
                ) : (
                  <ArrowDownRight className="h-4 w-4" />
                )}
                {stat.change}
              </span>
            </div>
            <div className="mt-3 flex justify-between border-t border-zinc-800/60 pt-3 text-[11px] text-zinc-400">
              <span>{stat.note}</span>
              <span className="font-semibold text-apex">Live Sync</span>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function ActivityTable() {
  return (
    <section className={`${panel} overflow-hidden p-6 lg:col-span-2`}>
      <div className="flex items-center justify-between border-b border-zinc-800/60 pb-4">
        <div>
          <h2 className="text-lg font-extrabold tracking-tight">
            Real-Time Stock Activity
          </h2>
          <p className="mt-0.5 text-xs text-zinc-400">
            Inbound deliveries, dispatch orders & hub transfers
          </p>
        </div>
        <button className="flex items-center gap-1.5 rounded-xl border border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs font-bold">
          <Filter className="h-3.5 w-3.5 text-apex" />
          Filter Logs
        </button>
      </div>
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[680px] text-left text-sm">
          <thead>
            <tr className="border-b border-zinc-800/50 text-[11px] uppercase tracking-wider text-zinc-400">
              <th className="py-3">Product & SKU</th>
              <th>Operation</th>
              <th>Quantity</th>
              <th>Hub Location</th>
              <th className="text-right">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-zinc-800/40">
            {movements.map((row) => (
              <tr key={row.id} className="hover:bg-apex/5">
                <td className="py-4">
                  <p className="text-xs font-bold sm:text-sm">{row.item}</p>
                  <p className="mt-0.5 font-mono text-[11px] text-zinc-500">
                    {row.id}
                  </p>
                </td>
                <td>
                  <span
                    className={`rounded-md border px-2.5 py-1 text-[10px] font-bold uppercase ${row.type === "Stock In" ? "border-emerald-500/20 bg-emerald-500/10 text-emerald-400" : row.type === "Stock Out" ? "border-blue-500/20 bg-blue-500/10 text-blue-400" : row.type === "Reorder Triggered" ? "border-apex/30 bg-apex/15 text-apex" : "border-purple-500/20 bg-purple-500/10 text-purple-400"}`}
                  >
                    {row.type}
                  </span>
                </td>
                <td className="font-black">{row.qty}</td>
                <td className="text-xs text-zinc-400">{row.warehouse}</td>
                <td className="text-right">
                  <span className="block text-[11px] font-bold text-zinc-300">
                    {row.status}
                  </span>
                  <span className="text-[10px] text-zinc-500">{row.time}</span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

function Distribution() {
  return (
    <section className={`${panel} flex flex-col justify-between p-6`}>
      <div>
        <div className="flex items-center justify-between border-b border-zinc-800/60 pb-4">
          <div className="flex items-center gap-2">
            <PieChart className="h-5 w-5 text-apex" />
            <h2 className="text-lg font-extrabold tracking-tight">
              Stock Distribution
            </h2>
          </div>
          <span className="rounded-full border border-apex/20 bg-apex/10 px-2.5 py-0.5 text-[11px] font-bold text-apex">
            4 Categories
          </span>
        </div>
        <div className="mt-5 space-y-4">
          {categories.map((cat) => (
            <div key={cat.name} className="space-y-1.5">
              <div className="flex justify-between text-xs font-bold">
                <span>{cat.name}</span>
                <span className="text-apex">{cat.percentage}%</span>
              </div>
              <div className="h-2 overflow-hidden rounded-full border border-zinc-700/30 bg-zinc-800/60">
                <div
                  className={`h-full rounded-full ${cat.color}`}
                  style={{ width: `${cat.percentage}%` }}
                />
              </div>
              <p className="text-right text-[10px] text-zinc-500">
                {cat.count}
              </p>
            </div>
          ))}
        </div>
      </div>
      <div className="mt-6 space-y-2 rounded-2xl border border-apex/30 bg-gradient-to-r from-apex/20 to-orange-600/10 p-4">
        <div className="flex items-center gap-2 text-xs font-bold text-apex">
          <TrendingUp className="h-4 w-4" />
          Inventory Velocity Insight
        </div>
        <p className="text-[11px] leading-relaxed text-zinc-300">
          Consumer Electronics turnover is up 18% this month. Recommended safety
          stock increase for Q4.
        </p>
      </div>
    </section>
  );
}

function LowStockAlerts() {
  return (
    <section className={`${panel} p-6`}>
      <div className="flex flex-col justify-between gap-4 border-b border-zinc-800/60 pb-4 sm:flex-row sm:items-center">
        <div className="flex items-center gap-3">
          <div className="rounded-xl border border-rose-500/20 bg-rose-500/10 p-2.5 text-rose-500">
            <span className="text-lg">!</span>
          </div>
          <div>
            <h2 className="text-lg font-extrabold tracking-tight">
              Critical Reorder Alerts
            </h2>
            <p className="text-xs text-zinc-400">
              SKUs below safety stock thresholds demanding immediate vendor PO
            </p>
          </div>
        </div>
        <button className="flex items-center gap-2 self-start rounded-xl bg-apex px-4 py-2 text-xs font-bold text-white shadow-lg shadow-apex/20 sm:self-auto">
          <ShoppingCart className="h-4 w-4" />
          Auto-Draft All POs
        </button>
      </div>
      <div className="mt-6 grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-4">
        {lowStockItems.map((item) => (
          <article
            key={item.sku}
            className="space-y-3 rounded-2xl border border-zinc-800/80 bg-[#171924] p-4 hover:border-rose-500/40"
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <h3 className="text-xs font-extrabold">{item.name}</h3>
                <p className="mt-0.5 font-mono text-[10px] text-zinc-500">
                  SKU: {item.sku}
                </p>
              </div>
              <span className="rounded-md border border-rose-500/20 bg-rose-500/10 px-2 py-0.5 text-[10px] font-black text-rose-500">
                {item.current} left
              </span>
            </div>
            <div className="space-y-1">
              <div className="h-1.5 overflow-hidden rounded-full bg-zinc-800">
                <div
                  className="h-full rounded-full bg-rose-500"
                  style={{ width: `${item.percent}%` }}
                />
              </div>
              <div className="flex justify-between text-[10px] font-semibold text-zinc-500">
                <span>Current: {item.current}</span>
                <span>Min: {item.reorderPoint}</span>
              </div>
            </div>
            <div className="flex items-center justify-between border-t border-zinc-800/40 pt-2 text-[10px] text-zinc-400">
              <span className="truncate">{item.vendor}</span>
              <button className="flex items-center gap-0.5 font-bold text-apex">
                Order <ArrowRight className="h-3 w-3" />
              </button>
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}

export default function DashboardShell() {
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [active, setActive] = useState("Dashboard");
  const [dark, setDark] = useState(true);
  return (
    <div
      className={`apex-reference min-h-screen font-sans ${dark ? "bg-[#0b0c10] text-zinc-100" : "theme-light bg-zinc-50 text-slate-900"}`}
    >
      <Sidebar
        open={sidebarOpen}
        onClose={() => setSidebarOpen(false)}
        active={active}
        setActive={setActive}
      />
      <div className="min-w-0 lg:pl-64">
        <Topbar
          onMenu={() => setSidebarOpen(true)}
          dark={dark}
          setDark={setDark}
        />
        <main className="mx-auto flex w-full max-w-[1480px] flex-col gap-6 p-4 sm:gap-8 sm:p-8">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-apex">
                Overview
              </p>
              <p className="mt-1 text-sm text-zinc-500">
                Tuesday, October 27, 2026 · Operations center
              </p>
            </div>
            <div className="hidden items-center gap-2 text-xs text-zinc-500 sm:flex">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              All systems operational
            </div>
          </div>
          <section className="relative overflow-hidden rounded-[28px] border border-zinc-800 bg-gradient-to-r from-[#0f1017] via-[#161824] to-[#0f1017] p-6 shadow-glow sm:p-8">
            <div className="absolute right-1/4 top-0 h-72 w-72 rounded-full bg-apex/15 blur-3xl" />
            <div className="relative z-10 flex flex-col justify-between gap-6 md:flex-row md:items-center">
              <div className="space-y-2">
                <div className="inline-flex items-center gap-2 rounded-full border border-apex/30 bg-apex/10 px-3 py-1 text-xs font-bold text-apex">
                  <Activity className="h-3.5 w-3.5 animate-pulse" />
                  Apex Stock Engine v4.2 Active
                </div>
                <h1 className="text-2xl font-black tracking-tight text-white sm:text-4xl">
                  Inventory Control Dashboard
                </h1>
                <p className="max-w-xl text-xs leading-relaxed text-zinc-400 sm:text-sm">
                  Monitor live inventory metrics, batch traceabilities,
                  threshold triggers, and real-time multi-hub movements.
                </p>
              </div>
              <div className="flex flex-wrap gap-3">
                <button className="flex items-center gap-2 rounded-xl border border-zinc-700/80 bg-zinc-900/80 px-4 py-2.5 text-xs font-bold text-zinc-200 transition hover:border-zinc-600">
                  <RefreshCw className="h-4 w-4 text-apex" />
                  Sync Warehouse API
                </button>
                <button className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-apex to-orange-400 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-apex/20 transition hover:brightness-110">
                  <Plus className="h-4 w-4" />
                  Create Purchase Order
                </button>
              </div>
            </div>
          </section>
          <StatsGrid />
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <ActivityTable />
            <Distribution />
          </div>
          <LowStockAlerts />
        </main>
      </div>
    </div>
  );
}
