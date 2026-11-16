"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  ShoppingCart,
  Trash2,
  Plus,
  Minus,
  CreditCard,
  Banknote,
  QrCode,
  CheckCircle2,
  Printer,
  User,
  UserPlus,
  X,
  Pause,
  Play,
  History,
  MessageCircle,
  Ban,
  Loader2,
  RefreshCw,
  Wallet,
  AlertTriangle,
} from "lucide-react";
import {
  calcBill,
  isInterstateSupply,
  splitGst,
  round2,
  type BillDiscount,
  type InvoiceData,
} from "@/app/lib/gst";
import {
  buildInvoiceHtml,
  printHtml,
  type InvoiceFormat,
} from "@/app/lib/invoice-html";

// ------------------------------------------------------------------ types

interface Product {
  id: string;
  name: string;
  sku: string;
  barcode: string | null;
  categoryId: string | null;
  categoryName: string | null;
  unitSymbol: string | null;
  allowDecimal: boolean;
  hsnCode: string | null;
  taxRatePct: number;
  salePrice: number;
  mrp: number | null;
  priceIncludesTax: boolean;
  trackStock: boolean;
  itemType: string;
  qtyOnHand: number;
  reorderLevel: number;
}

interface Catalog {
  business: { name: string; state: string | null; gstin: string | null };
  settings: {
    gstEnabled: boolean;
    allowNegativeStock: boolean;
    roundOffTotal: boolean;
    lowStockAlerts: boolean;
  };
  categories: { id: string; name: string }[];
  products: Product[];
}

interface CartLine {
  product: Product;
  qty: number;
  discountPct: number;
}

interface Customer {
  id: string;
  name: string;
  phone: string | null;
  gstin: string | null;
  state: string | null;
  billingAddress: string | null;
}

type Mode = "cash" | "upi" | "card";
interface PayRow {
  key: number;
  mode: Mode;
  amount: string; // "" = whatever is still unpaid
  ref: string;
}

interface Held {
  id: number;
  at: string;
  label: string;
  lines: { productId: string; qty: number; discountPct: number }[];
  customer: Customer | null;
  billDiscount: { type: "amount" | "percent"; value: string };
  notes: string;
}

interface BillRow {
  id: string;
  docNumber: string;
  createdAt: string;
  grandTotal: number;
  status: string;
  paymentStatus: string;
  customer: string | null;
}

const HELD_KEY = "apex_pos_held_bills";
const inr = (n: number) =>
  "₹" +
  n.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const MODE_META: Record<Mode, { label: string; icon: any }> = {
  cash: { label: "Cash", icon: Banknote },
  upi: { label: "UPI", icon: QrCode },
  card: { label: "Card", icon: CreditCard },
};

// ------------------------------------------------------------------ page

export default function POSPage() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [loadError, setLoadError] = useState("");
  const [loadingCatalog, setLoadingCatalog] = useState(true);

  const [cart, setCart] = useState<CartLine[]>([]);
  const [customer, setCustomer] = useState<Customer | null>(null);
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryId, setCategoryId] = useState<string>("all");
  const [discType, setDiscType] = useState<"amount" | "percent">("amount");
  const [discValue, setDiscValue] = useState("");
  const [notes, setNotes] = useState("");
  const [payRows, setPayRows] = useState<PayRow[]>([
    { key: 1, mode: "cash", amount: "", ref: "" },
  ]);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [toast, setToast] = useState<{
    msg: string;
    kind: "ok" | "err";
  } | null>(null);

  const [invoice, setInvoice] = useState<InvoiceData | null>(null);
  const [changeGiven, setChangeGiven] = useState(0);

  const [showCustomer, setShowCustomer] = useState(false);
  const [showHeld, setShowHeld] = useState(false);
  const [showBills, setShowBills] = useState(false);
  const [held, setHeld] = useState<Held[]>([]);

  const searchRef = useRef<HTMLInputElement>(null);
  const keyCounter = useRef(2);

  // ---------------------------------------------------------- data loading

  async function loadCatalog(silent = false) {
    if (!silent) setLoadingCatalog(true);
    try {
      const res = await fetch("/api/pos/catalog", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not load products");
      setCatalog(data);
      setLoadError("");
    } catch (e: any) {
      if (!silent) setLoadError(e.message || "Could not load products");
    } finally {
      setLoadingCatalog(false);
    }
  }

  useEffect(() => {
    loadCatalog();
    try {
      const raw = localStorage.getItem(HELD_KEY);
      if (raw) setHeld(JSON.parse(raw));
    } catch {}
    searchRef.current?.focus();
  }, []);

  function persistHeld(next: Held[]) {
    setHeld(next);
    try {
      localStorage.setItem(HELD_KEY, JSON.stringify(next));
    } catch {}
  }

  function notify(msg: string, kind: "ok" | "err" = "ok") {
    setToast({ msg, kind });
    setTimeout(() => setToast(null), 2600);
  }

  const settings = catalog?.settings;
  const products = catalog?.products ?? [];

  // ---------------------------------------------------------- cart actions

  function stockLimitHit(p: Product, nextQty: number) {
    return (
      !!settings &&
      p.trackStock &&
      !settings.allowNegativeStock &&
      nextQty > p.qtyOnHand
    );
  }

  function addToCart(p: Product, qty = 1) {
    const existing = cart.find((l) => l.product.id === p.id);
    const next = (existing?.qty ?? 0) + qty;
    if (stockLimitHit(p, next)) {
      notify(
        p.qtyOnHand <= 0
          ? `${p.name} is out of stock`
          : `Only ${p.qtyOnHand} ${p.unitSymbol ?? ""} in stock`,
        "err",
      );
      return;
    }
    setCart(
      existing
        ? cart.map((l) => (l.product.id === p.id ? { ...l, qty: next } : l))
        : [...cart, { product: p, qty, discountPct: 0 }],
    );
  }

  function setLineQty(id: string, qty: number) {
    const line = cart.find((l) => l.product.id === id);
    if (!line) return;
    if (qty <= 0) return setCart(cart.filter((l) => l.product.id !== id));
    if (stockLimitHit(line.product, qty)) {
      notify(
        `Only ${line.product.qtyOnHand} ${line.product.unitSymbol ?? ""} in stock`,
        "err",
      );
      return;
    }
    setCart(cart.map((l) => (l.product.id === id ? { ...l, qty } : l)));
  }

  function setLineDiscount(id: string, pct: number) {
    const v = Math.min(100, Math.max(0, Number.isFinite(pct) ? pct : 0));
    setCart(
      cart.map((l) => (l.product.id === id ? { ...l, discountPct: v } : l)),
    );
  }

  function resetSale() {
    setCart([]);
    setCustomer(null);
    setDiscValue("");
    setNotes("");
    setError("");
    setPayRows([
      { key: keyCounter.current++, mode: "cash", amount: "", ref: "" },
    ]);
    searchRef.current?.focus();
  }

  // ---------------------------------------------------------- search / barcode

  const filteredProducts = useMemo(() => {
    const q = searchTerm.trim().toLowerCase();
    return products.filter((p) => {
      if (categoryId !== "all" && p.categoryId !== categoryId) return false;
      if (!q) return true;
      return (
        p.name.toLowerCase().includes(q) ||
        p.sku.toLowerCase().includes(q) ||
        (p.barcode ?? "").toLowerCase().includes(q)
      );
    });
  }, [products, searchTerm, categoryId]);

  function handleSearchKeyDown(e: React.KeyboardEvent) {
    if (e.key !== "Enter" || !searchTerm.trim()) return;
    const q = searchTerm.trim().toLowerCase();
    const exact = products.find(
      (p) => (p.barcode ?? "").toLowerCase() === q || p.sku.toLowerCase() === q,
    );
    const match =
      exact ?? (filteredProducts.length === 1 ? filteredProducts[0] : null);
    if (match) {
      addToCart(match);
      setSearchTerm("");
    } else {
      notify(
        filteredProducts.length
          ? "Several matches. Tap the product to add it"
          : "No product found",
        "err",
      );
    }
  }

  // ---------------------------------------------------------- totals

  const billDiscount: BillDiscount | null =
    Number(discValue) > 0 ? { type: discType, value: Number(discValue) } : null;

  const gstOn = settings?.gstEnabled ?? false;
  const interstate =
    gstOn && isInterstateSupply(catalog?.business.state, customer?.state);

  const calc = useMemo(
    () =>
      calcBill(
        cart.map((l) => ({
          qty: l.qty,
          unitPrice: l.product.salePrice,
          discountPct: l.discountPct,
          taxRatePct: gstOn ? l.product.taxRatePct : 0,
          priceIncludesTax: l.product.priceIncludesTax,
        })),
        { billDiscount, roundOff: settings?.roundOffTotal ?? true },
      ),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [cart, discType, discValue, gstOn, settings?.roundOffTotal],
  );
  const gst = splitGst(calc.taxTotal, interstate);
  const grand = calc.grandTotal;

  // ---------------------------------------------------------- payments

  const pay = useMemo(() => {
    const explicit = payRows.reduce(
      (a, r) => (r.amount.trim() === "" ? a : a + (Number(r.amount) || 0)),
      0,
    );
    let blankLeft = Math.max(0, round2(grand - explicit));
    const eff = payRows.map((r) => {
      if (r.amount.trim() !== "") return Math.max(0, Number(r.amount) || 0);
      const v = blankLeft;
      blankLeft = 0;
      return v;
    });
    const received = round2(eff.reduce((a, b) => a + b, 0));
    return {
      eff,
      received,
      change: round2(Math.max(0, received - grand)),
      due: round2(Math.max(0, grand - received)),
    };
  }, [payRows, grand]);

  function chooseMode(mode: Mode) {
    setPayRows([{ key: keyCounter.current++, mode, amount: "", ref: "" }]);
  }
  function chooseCredit() {
    if (!customer) {
      notify("Select a customer first to bill on credit", "err");
      setShowCustomer(true);
      return;
    }
    setPayRows([]);
  }
  function updateRow(key: number, patch: Partial<PayRow>) {
    setPayRows((rows) =>
      rows.map((r) => (r.key === key ? { ...r, ...patch } : r)),
    );
  }
  function addSplit() {
    const used = new Set(payRows.map((r) => r.mode));
    const next =
      (["cash", "upi", "card"] as Mode[]).find((m) => !used.has(m)) ?? "cash";
    // freeze the first blank row so the split has something to subtract from
    setPayRows((rows) => [
      ...rows,
      { key: keyCounter.current++, mode: next, amount: "", ref: "" },
    ]);
  }

  // ---------------------------------------------------------- checkout

  async function handleCheckout() {
    if (cart.length === 0 || submitting) return;
    setError("");

    if (pay.due > 0.005 && !customer) {
      setError("Select a customer to bill on credit or accept part payment");
      setShowCustomer(true);
      return;
    }

    // Change can only come out of cash.
    let payments = payRows
      .map((r, i) => ({
        mode: r.mode,
        amount: pay.eff[i],
        referenceNo: r.ref.trim() || null,
      }))
      .filter((p) => p.amount > 0);
    if (pay.change > 0) {
      const cashTotal = payments
        .filter((p) => p.mode === "cash")
        .reduce((a, p) => a + p.amount, 0);
      if (cashTotal + 0.005 < pay.change) {
        setError(
          "Amount received is more than the bill. Only cash can be returned as change",
        );
        return;
      }
      let toTake = pay.change;
      payments = payments.map((p) => {
        if (p.mode !== "cash" || toTake <= 0) return p;
        const cut = Math.min(p.amount, toTake);
        toTake -= cut;
        return { ...p, amount: round2(p.amount - cut) };
      });
      payments = payments.filter((p) => p.amount > 0);
    }

    setSubmitting(true);
    try {
      const res = await fetch("/api/pos/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart.map((l) => ({
            productId: l.product.id,
            quantity: l.qty,
            discountPct: l.discountPct,
          })),
          partyId: customer?.id ?? null,
          payments,
          billDiscount,
          notes: notes.trim() || null,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Checkout failed");

      setChangeGiven(pay.change);
      setInvoice(data.invoice);
      resetSale();
      loadCatalog(true); // refresh stock counts
    } catch (e: any) {
      setError(e.message || "Checkout failed");
    } finally {
      setSubmitting(false);
    }
  }

  // ---------------------------------------------------------- hold / resume

  function holdSale() {
    if (cart.length === 0) return;
    const entry: Held = {
      id: Date.now(),
      at: new Date().toISOString(),
      label:
        customer?.name ??
        `${cart.reduce((a, l) => a + l.qty, 0)} items · ${inr(grand)}`,
      lines: cart.map((l) => ({
        productId: l.product.id,
        qty: l.qty,
        discountPct: l.discountPct,
      })),
      customer,
      billDiscount: { type: discType, value: discValue },
      notes,
    };
    persistHeld([entry, ...held]);
    resetSale();
    notify("Bill put on hold");
  }

  function resumeHeld(h: Held) {
    if (cart.length > 0) {
      notify("Finish or hold the current bill first", "err");
      return;
    }
    const byId = new Map(products.map((p) => [p.id, p]));
    const lines: CartLine[] = [];
    let dropped = 0;
    for (const l of h.lines) {
      const p = byId.get(l.productId);
      if (p) lines.push({ product: p, qty: l.qty, discountPct: l.discountPct });
      else dropped++;
    }
    setCart(lines);
    setCustomer(h.customer);
    setDiscType(h.billDiscount.type);
    setDiscValue(h.billDiscount.value);
    setNotes(h.notes);
    persistHeld(held.filter((x) => x.id !== h.id));
    setShowHeld(false);
    if (dropped)
      notify(
        `${dropped} item(s) are no longer available and were removed`,
        "err",
      );
  }

  // ---------------------------------------------------------- keyboard shortcuts

  const actions = useRef({ checkout: handleCheckout, hold: holdSale });
  actions.current = { checkout: handleCheckout, hold: holdSale };

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "F2") {
        e.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      } else if (e.key === "F4") {
        e.preventDefault();
        setShowCustomer(true);
      } else if (e.key === "F8") {
        e.preventDefault();
        actions.current.hold();
      } else if (e.key === "F9") {
        e.preventDefault();
        actions.current.checkout();
      } else if (e.key === "Escape") {
        setShowCustomer(false);
        setShowHeld(false);
        setShowBills(false);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  // ---------------------------------------------------------- render

  const itemCount = cart.reduce((a, l) => a + l.qty, 0);

  if (loadingCatalog && !catalog) {
    return (
      <div className="h-[60vh] flex items-center justify-center text-zinc-400 text-sm gap-2">
        <Loader2 className="h-4 w-4 animate-spin" /> Loading products...
      </div>
    );
  }
  if (loadError && !catalog) {
    return (
      <div className="h-[60vh] flex flex-col items-center justify-center gap-3 text-sm text-rose-400">
        <AlertTriangle className="h-6 w-6" />
        {loadError}
        <button
          onClick={() => loadCatalog()}
          className="px-4 py-2 rounded-xl bg-orange-500 text-white text-xs font-bold hover:bg-orange-600"
        >
          Try again
        </button>
      </div>
    );
  }

  return (
    <div className="h-[calc(100vh-100px)] flex flex-col lg:flex-row gap-6 relative">
      {toast && (
        <div
          className={`fixed top-4 left-1/2 -translate-x-1/2 z-[70] px-4 py-2 rounded-xl text-xs font-bold shadow-2xl ${
            toast.kind === "ok"
              ? "bg-emerald-500 text-white"
              : "bg-rose-500 text-white"
          }`}
        >
          {toast.msg}
        </div>
      )}

      {/* ============ Catalog (left) ============ */}
      <div className="flex-1 flex flex-col space-y-3 overflow-hidden min-w-0">
        <div className="flex gap-2">
          <div className="relative flex-1">
            <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-zinc-500" />
            <input
              ref={searchRef}
              type="text"
              placeholder="Scan barcode or search name / SKU...  (F2)"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              onKeyDown={handleSearchKeyDown}
              className="w-full pl-10 pr-4 py-3 rounded-2xl border border-zinc-800 bg-[#12141c] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-orange-500 shadow-xl"
            />
          </div>
          <button
            onClick={() => setShowHeld(true)}
            title="Held bills"
            className="relative px-3 rounded-2xl border border-zinc-800 bg-[#12141c] text-zinc-300 hover:text-white hover:border-orange-500/50"
          >
            <Pause className="h-4 w-4" />
            {held.length > 0 && (
              <span className="absolute -top-1.5 -right-1.5 bg-orange-500 text-white text-[10px] font-bold rounded-full h-4 min-w-4 px-1 flex items-center justify-center">
                {held.length}
              </span>
            )}
          </button>
          <button
            onClick={() => setShowBills(true)}
            title="Recent bills"
            className="px-3 rounded-2xl border border-zinc-800 bg-[#12141c] text-zinc-300 hover:text-white hover:border-orange-500/50"
          >
            <History className="h-4 w-4" />
          </button>
          <button
            onClick={() =>
              loadCatalog(true).then(() => notify("Products refreshed"))
            }
            title="Refresh products and stock"
            className="px-3 rounded-2xl border border-zinc-800 bg-[#12141c] text-zinc-300 hover:text-white hover:border-orange-500/50"
          >
            <RefreshCw className="h-4 w-4" />
          </button>
        </div>

        {(catalog?.categories.length ?? 0) > 0 && (
          <div className="flex gap-2 overflow-x-auto pb-1">
            {[{ id: "all", name: "All" }, ...(catalog?.categories ?? [])].map(
              (c) => (
                <button
                  key={c.id}
                  onClick={() => setCategoryId(c.id)}
                  className={`shrink-0 px-3 py-1.5 rounded-full text-[11px] font-bold border transition ${
                    categoryId === c.id
                      ? "border-orange-500 bg-orange-500/20 text-orange-400"
                      : "border-zinc-800 bg-[#12141c] text-zinc-400 hover:text-white"
                  }`}
                >
                  {c.name}
                </button>
              ),
            )}
          </div>
        )}

        <div className="flex-1 overflow-y-auto pr-1 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4 content-start">
          {filteredProducts.length === 0 && (
            <div className="col-span-full text-center text-xs text-zinc-500 py-16">
              No products match.
            </div>
          )}
          {filteredProducts.map((p) => {
            const out = p.trackStock && p.qtyOnHand <= 0;
            const low = p.trackStock && !out && p.qtyOnHand <= p.reorderLevel;
            const blocked = out && !settings?.allowNegativeStock;
            return (
              <div
                key={p.id}
                onClick={() => addToCart(p)}
                className={`cursor-pointer rounded-2xl border bg-[#12141c] p-4 flex flex-col justify-between transition group shadow-lg ${
                  blocked
                    ? "border-zinc-800/60 opacity-50"
                    : "border-zinc-800/80 hover:border-orange-500/50 hover:bg-zinc-900/60"
                }`}
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[10px] font-mono font-bold text-orange-400 uppercase tracking-wider truncate">
                      {p.sku}
                    </span>
                    {gstOn && p.taxRatePct > 0 && (
                      <span className="text-[9px] text-zinc-400 bg-zinc-800 px-1.5 py-0.5 rounded">
                        GST {p.taxRatePct}%
                      </span>
                    )}
                  </div>
                  <h3 className="text-xs font-bold text-white group-hover:text-orange-400 transition line-clamp-2 mt-1">
                    {p.name}
                  </h3>
                </div>
                <div className="mt-4 flex items-center justify-between border-t border-zinc-800/60 pt-2">
                  <span className="text-xs font-bold text-white">
                    {inr(p.salePrice)}
                  </span>
                  {p.trackStock ? (
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full ${
                        out
                          ? "bg-rose-500/20 text-rose-400"
                          : low
                            ? "bg-amber-500/20 text-amber-400"
                            : "bg-zinc-800 text-zinc-400"
                      }`}
                    >
                      {out ? "Out of stock" : `Qty: ${p.qtyOnHand}`}
                    </span>
                  ) : (
                    <span className="text-[10px] text-zinc-500">
                      No stock tracking
                    </span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ============ Cart + payment (right) ============ */}
      <div className="w-full lg:w-[26rem] rounded-2xl border border-zinc-800 bg-[#12141c] flex flex-col overflow-hidden shadow-2xl">
        <div className="p-3 border-b border-zinc-800 flex items-center justify-between bg-zinc-900/40 gap-2">
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-5 w-5 text-orange-500" />
            <h2 className="text-sm font-bold text-white">Current Order</h2>
            <span className="text-xs font-bold text-orange-400 bg-orange-500/10 px-2.5 py-0.5 rounded-full">
              {itemCount} {itemCount === 1 ? "Item" : "Items"}
            </span>
          </div>
          <div className="flex items-center gap-1">
            <button
              onClick={holdSale}
              disabled={cart.length === 0}
              title="Hold bill (F8)"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-white hover:bg-zinc-800 disabled:opacity-30"
            >
              <Pause className="h-4 w-4" />
            </button>
            <button
              onClick={() =>
                cart.length && window.confirm("Clear this bill?") && resetSale()
              }
              disabled={cart.length === 0}
              title="Clear bill"
              className="p-1.5 rounded-lg text-zinc-400 hover:text-rose-400 hover:bg-zinc-800 disabled:opacity-30"
            >
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        </div>

        {/* customer */}
        <button
          onClick={() => setShowCustomer(true)}
          className="mx-3 mt-3 flex items-center gap-2 px-3 py-2 rounded-xl border border-zinc-800 bg-zinc-900/60 text-left hover:border-orange-500/50 transition"
        >
          <User className="h-4 w-4 text-orange-400 shrink-0" />
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold text-white truncate">
              {customer?.name ?? "Walk-in customer"}
            </p>
            <p className="text-[10px] text-zinc-500 truncate">
              {customer
                ? [
                    customer.phone,
                    customer.gstin && `GSTIN ${customer.gstin}`,
                    customer.state,
                  ]
                    .filter(Boolean)
                    .join(" · ") || "No details"
                : "Tap to choose or add a customer (F4)"}
            </p>
          </div>
          {customer && (
            <span
              onClick={(e) => {
                e.stopPropagation();
                setCustomer(null);
              }}
              className="p-1 text-zinc-500 hover:text-rose-400"
            >
              <X className="h-3.5 w-3.5" />
            </span>
          )}
        </button>

        {/* lines */}
        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-zinc-500 text-xs">
              <ShoppingCart className="h-10 w-10 stroke-1 mb-2 text-zinc-600" />
              Scan or tap items to build the bill
            </div>
          ) : (
            cart.map((l, i) => {
              const cl = calc.lines[i];
              const over = l.product.trackStock && l.qty > l.product.qtyOnHand;
              return (
                <div
                  key={l.product.id}
                  className="p-3 rounded-xl bg-zinc-900/60 border border-zinc-800/80 text-xs text-white space-y-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="font-bold truncate">{l.product.name}</p>
                      <p className="text-[10px] text-zinc-400">
                        {inr(l.product.salePrice)}
                        {l.product.unitSymbol
                          ? ` / ${l.product.unitSymbol}`
                          : ""}
                        {gstOn && l.product.taxRatePct > 0
                          ? ` · GST ${l.product.taxRatePct}%${l.product.priceIncludesTax ? " incl." : ""}`
                          : ""}
                      </p>
                    </div>
                    <button
                      onClick={() => setLineQty(l.product.id, 0)}
                      className="p-1 text-rose-400 hover:text-rose-300"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-1.5">
                      <button
                        onClick={() =>
                          setLineQty(l.product.id, round2(l.qty - 1))
                        }
                        className="p-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                      >
                        <Minus className="h-3 w-3" />
                      </button>
                      <QtyInput
                        value={l.qty}
                        allowDecimal={l.product.allowDecimal}
                        onCommit={(n) => setLineQty(l.product.id, n)}
                      />
                      <button
                        onClick={() =>
                          setLineQty(l.product.id, round2(l.qty + 1))
                        }
                        className="p-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                      >
                        <Plus className="h-3 w-3" />
                      </button>
                    </div>
                    <label className="flex items-center gap-1 text-[10px] text-zinc-400">
                      Disc %
                      <input
                        type="number"
                        min={0}
                        max={100}
                        value={l.discountPct || ""}
                        placeholder="0"
                        onChange={(e) =>
                          setLineDiscount(l.product.id, Number(e.target.value))
                        }
                        className="w-12 px-1.5 py-1 rounded-md bg-zinc-800 border border-zinc-700 text-white text-[11px] text-right focus:outline-none focus:border-orange-500"
                      />
                    </label>
                    <span className="font-bold text-sm tabular-nums">
                      {inr(cl.lineTotal)}
                    </span>
                  </div>
                  {over && (
                    <p className="text-[10px] text-amber-400 flex items-center gap-1">
                      <AlertTriangle className="h-3 w-3" /> More than stock on
                      hand ({l.product.qtyOnHand})
                    </p>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* totals + payment */}
        <div className="p-3 border-t border-zinc-800 bg-zinc-900/40 space-y-3 text-xs">
          {error && (
            <div className="p-2 rounded-lg bg-rose-500/20 text-rose-400 text-[11px]">
              {error}
            </div>
          )}

          <div className="flex gap-2">
            <div className="flex flex-1 rounded-lg border border-zinc-800 overflow-hidden">
              <select
                value={discType}
                onChange={(e) => setDiscType(e.target.value as any)}
                className="bg-zinc-900 text-zinc-300 text-[11px] px-2 focus:outline-none"
              >
                <option value="amount">₹ off</option>
                <option value="percent">% off</option>
              </select>
              <input
                type="number"
                min={0}
                value={discValue}
                onChange={(e) => setDiscValue(e.target.value)}
                placeholder="Bill discount"
                className="flex-1 min-w-0 px-2 py-1.5 bg-zinc-900 text-white text-[11px] placeholder-zinc-600 focus:outline-none"
              />
            </div>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              placeholder="Note (optional)"
              maxLength={200}
              className="flex-1 min-w-0 px-2 py-1.5 rounded-lg border border-zinc-800 bg-zinc-900 text-white text-[11px] placeholder-zinc-600 focus:outline-none focus:border-orange-500"
            />
          </div>

          <div className="space-y-1 text-zinc-400">
            <Row
              label={gstOn ? "Taxable value" : "Subtotal"}
              value={inr(calc.subtotal)}
            />
            {calc.discountTotal > 0 && (
              <Row
                label="Discount given"
                value={`-${inr(calc.discountTotal)}`}
                tone="text-emerald-400"
              />
            )}
            {gstOn &&
              calc.taxTotal > 0 &&
              (interstate ? (
                <Row label="IGST" value={inr(gst.igst)} />
              ) : (
                <>
                  <Row label="CGST" value={inr(gst.cgst)} />
                  <Row label="SGST" value={inr(gst.sgst)} />
                </>
              ))}
            {calc.roundOff !== 0 && (
              <Row
                label="Round off"
                value={`${calc.roundOff > 0 ? "+" : "-"}${inr(Math.abs(calc.roundOff))}`}
              />
            )}
            <div className="flex justify-between text-sm font-extrabold text-white pt-2 border-t border-zinc-800">
              <span>Grand Total</span>
              <span className="text-orange-400 tabular-nums">{inr(grand)}</span>
            </div>
          </div>

          {/* payment mode */}
          <div className="grid grid-cols-4 gap-2">
            {(Object.keys(MODE_META) as Mode[]).map((m) => {
              const Icon = MODE_META[m].icon;
              const active = payRows.length === 1 && payRows[0].mode === m;
              return (
                <button
                  key={m}
                  type="button"
                  onClick={() => chooseMode(m)}
                  className={`flex flex-col items-center gap-1 py-2 rounded-xl border text-[11px] font-bold transition ${
                    active
                      ? "border-orange-500 bg-orange-500/20 text-orange-400"
                      : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  {MODE_META[m].label}
                </button>
              );
            })}
            <button
              type="button"
              onClick={chooseCredit}
              className={`flex flex-col items-center gap-1 py-2 rounded-xl border text-[11px] font-bold transition ${
                payRows.length === 0
                  ? "border-orange-500 bg-orange-500/20 text-orange-400"
                  : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white"
              }`}
            >
              <Wallet className="h-4 w-4" />
              Credit
            </button>
          </div>

          {payRows.length > 0 && (
            <div className="space-y-2">
              {payRows.map((r, idx) => (
                <div key={r.key} className="flex items-center gap-2">
                  <select
                    value={r.mode}
                    onChange={(e) =>
                      updateRow(r.key, { mode: e.target.value as Mode })
                    }
                    className="bg-zinc-900 border border-zinc-800 text-zinc-200 text-[11px] rounded-lg px-2 py-1.5 focus:outline-none"
                  >
                    {(Object.keys(MODE_META) as Mode[]).map((m) => (
                      <option key={m} value={m}>
                        {MODE_META[m].label}
                      </option>
                    ))}
                  </select>
                  <input
                    type="number"
                    min={0}
                    value={r.amount}
                    placeholder={String(pay.eff[idx] ?? "")}
                    onChange={(e) =>
                      updateRow(r.key, { amount: e.target.value })
                    }
                    className="w-24 px-2 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-[11px] text-right focus:outline-none focus:border-orange-500"
                  />
                  {r.mode !== "cash" && (
                    <input
                      value={r.ref}
                      onChange={(e) =>
                        updateRow(r.key, { ref: e.target.value })
                      }
                      placeholder="Ref / UTR"
                      className="flex-1 min-w-0 px-2 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-white text-[11px] placeholder-zinc-600 focus:outline-none focus:border-orange-500"
                    />
                  )}
                  {r.mode === "cash" && (
                    <div className="flex-1 flex gap-1 justify-end">
                      {[100, 500, 2000].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() =>
                            updateRow(r.key, { amount: String(n) })
                          }
                          className="px-1.5 py-1 rounded-md bg-zinc-800 text-[10px] text-zinc-300 hover:bg-zinc-700"
                        >
                          {n}
                        </button>
                      ))}
                    </div>
                  )}
                  {payRows.length > 1 && (
                    <button
                      onClick={() =>
                        setPayRows((rows) =>
                          rows.filter((x) => x.key !== r.key),
                        )
                      }
                      className="p-1 text-zinc-500 hover:text-rose-400"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </div>
              ))}
              {payRows.length < 3 && (
                <button
                  onClick={addSplit}
                  className="text-[11px] text-orange-400 hover:text-orange-300 font-bold"
                >
                  + Split payment
                </button>
              )}
            </div>
          )}

          {cart.length > 0 && (pay.change > 0 || pay.due > 0) && (
            <div
              className={`flex justify-between font-bold text-[12px] px-3 py-2 rounded-lg ${
                pay.change > 0
                  ? "bg-emerald-500/10 text-emerald-400"
                  : "bg-amber-500/10 text-amber-400"
              }`}
            >
              <span>
                {pay.change > 0 ? "Change to return" : "Balance on credit"}
              </span>
              <span className="tabular-nums">
                {inr(pay.change > 0 ? pay.change : pay.due)}
              </span>
            </div>
          )}

          <button
            disabled={cart.length === 0 || submitting}
            onClick={handleCheckout}
            className="w-full py-3 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white font-extrabold text-xs shadow-lg shadow-orange-500/20 transition flex items-center justify-center gap-2"
          >
            {submitting ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin" /> Processing bill...
              </>
            ) : (
              `Charge ${inr(grand)}  (F9)`
            )}
          </button>
        </div>
      </div>

      {/* ============ Modals ============ */}
      {showCustomer && (
        <CustomerModal
          onClose={() => setShowCustomer(false)}
          onPick={(c) => {
            setCustomer(c);
            setShowCustomer(false);
            searchRef.current?.focus();
          }}
          notify={notify}
        />
      )}

      {showHeld && (
        <Modal title="Held bills" onClose={() => setShowHeld(false)}>
          {held.length === 0 ? (
            <p className="text-xs text-zinc-500 py-6 text-center">
              No bills on hold.
            </p>
          ) : (
            <div className="space-y-2">
              {held.map((h) => (
                <div
                  key={h.id}
                  className="flex items-center gap-3 p-3 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-white"
                >
                  <div className="flex-1 min-w-0">
                    <p className="font-bold truncate">{h.label}</p>
                    <p className="text-[10px] text-zinc-500">
                      {h.lines.length} lines ·{" "}
                      {new Date(h.at).toLocaleTimeString("en-IN")}
                    </p>
                  </div>
                  <button
                    onClick={() => resumeHeld(h)}
                    className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-orange-500 text-white font-bold hover:bg-orange-600"
                  >
                    <Play className="h-3 w-3" /> Resume
                  </button>
                  <button
                    onClick={() =>
                      persistHeld(held.filter((x) => x.id !== h.id))
                    }
                    className="p-1.5 text-rose-400 hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </Modal>
      )}

      {showBills && (
        <BillsModal
          onClose={() => setShowBills(false)}
          onOpen={(inv) => {
            setChangeGiven(0);
            setInvoice(inv);
            setShowBills(false);
          }}
          notify={notify}
        />
      )}

      {invoice && (
        <InvoiceModal
          invoice={invoice}
          change={changeGiven}
          onClose={() => {
            setInvoice(null);
            searchRef.current?.focus();
          }}
          onChanged={(inv) => {
            setInvoice(inv);
            loadCatalog(true);
          }}
          notify={notify}
        />
      )}
    </div>
  );
}

// ------------------------------------------------------------------ small pieces

function Row({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: string;
}) {
  return (
    <div className="flex justify-between">
      <span>{label}</span>
      <span className={`tabular-nums ${tone ?? "text-white"}`}>{value}</span>
    </div>
  );
}

function QtyInput({
  value,
  allowDecimal,
  onCommit,
}: {
  value: number;
  allowDecimal: boolean;
  onCommit: (n: number) => void;
}) {
  const [draft, setDraft] = useState<string | null>(null);
  function commit() {
    if (draft === null) return;
    let n = Number(draft);
    if (!Number.isFinite(n)) n = value;
    if (!allowDecimal) n = Math.round(n);
    setDraft(null);
    if (n !== value) onCommit(Math.round(n * 1000) / 1000);
  }
  return (
    <input
      value={draft ?? String(value)}
      inputMode={allowDecimal ? "decimal" : "numeric"}
      onFocus={(e) => e.target.select()}
      onChange={(e) => setDraft(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) =>
        e.key === "Enter" && (e.target as HTMLInputElement).blur()
      }
      className="w-12 text-center px-1 py-1 rounded-md bg-zinc-800 border border-zinc-700 text-white font-bold text-xs focus:outline-none focus:border-orange-500"
    />
  );
}

function Modal({
  title,
  onClose,
  children,
  wide,
}: {
  title: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`w-full ${wide ? "max-w-4xl" : "max-w-md"} max-h-[90vh] flex flex-col rounded-2xl border border-zinc-800 bg-[#12141c] text-white shadow-2xl`}
      >
        <div className="flex items-center justify-between px-5 py-3 border-b border-zinc-800">
          <h2 className="text-sm font-bold">{title}</h2>
          <button
            onClick={onClose}
            className="p-1 text-zinc-400 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------------ customer picker

function CustomerModal({
  onClose,
  onPick,
  notify,
}: {
  onClose: () => void;
  onPick: (c: Customer) => void;
  notify: (m: string, k?: "ok" | "err") => void;
}) {
  const [q, setQ] = useState("");
  const [list, setList] = useState<Customer[]>([]);
  const [adding, setAdding] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: "",
    phone: "",
    gstin: "",
    state: "",
    billingAddress: "",
  });

  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/pos/customers?q=${encodeURIComponent(q)}`,
        );
        const data = await res.json();
        if (res.ok) setList(data.customers);
      } catch {}
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  async function save() {
    if (!form.name.trim()) return notify("Customer name is required", "err");
    setSaving(true);
    try {
      const res = await fetch("/api/pos/customers", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(form),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not save customer");
      if (data.existing)
        notify("Customer with this phone already exists. Selected.");
      onPick(data.customer);
    } catch (e: any) {
      notify(e.message, "err");
    } finally {
      setSaving(false);
    }
  }

  const input =
    "w-full px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-orange-500";

  return (
    <Modal
      title={adding ? "New customer" : "Select customer"}
      onClose={onClose}
    >
      {adding ? (
        <div className="space-y-3">
          <input
            autoFocus
            className={input}
            placeholder="Name *"
            value={form.name}
            onChange={(e) => setForm({ ...form, name: e.target.value })}
          />
          <input
            className={input}
            placeholder="Phone"
            value={form.phone}
            onChange={(e) => setForm({ ...form, phone: e.target.value })}
          />
          <input
            className={input}
            placeholder="GSTIN (for B2B invoices)"
            value={form.gstin}
            onChange={(e) =>
              setForm({ ...form, gstin: e.target.value.toUpperCase() })
            }
            maxLength={15}
          />
          <input
            className={input}
            placeholder="State (e.g. Tamil Nadu) — decides CGST/SGST vs IGST"
            value={form.state}
            onChange={(e) => setForm({ ...form, state: e.target.value })}
          />
          <textarea
            className={input}
            rows={2}
            placeholder="Billing address"
            value={form.billingAddress}
            onChange={(e) =>
              setForm({ ...form, billingAddress: e.target.value })
            }
          />
          <div className="flex gap-2">
            <button
              onClick={() => setAdding(false)}
              className="flex-1 py-2 rounded-xl border border-zinc-700 bg-zinc-800 text-xs font-bold hover:bg-zinc-700"
            >
              Back
            </button>
            <button
              onClick={save}
              disabled={saving}
              className="flex-1 py-2 rounded-xl bg-orange-500 text-xs font-bold hover:bg-orange-600 disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save & select"}
            </button>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex gap-2">
            <input
              autoFocus
              className={input}
              placeholder="Search by name or phone"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
            <button
              onClick={() => {
                setForm({
                  ...form,
                  name: /\d/.test(q) ? "" : q,
                  phone: /\d/.test(q) ? q : "",
                });
                setAdding(true);
              }}
              className="shrink-0 flex items-center gap-1 px-3 rounded-lg bg-orange-500 text-white text-xs font-bold hover:bg-orange-600"
            >
              <UserPlus className="h-3.5 w-3.5" /> New
            </button>
          </div>
          <div className="space-y-1.5 max-h-72 overflow-y-auto">
            {list.length === 0 && (
              <p className="text-xs text-zinc-500 text-center py-6">
                No customers found.
              </p>
            )}
            {list.map((c) => (
              <button
                key={c.id}
                onClick={() => onPick(c)}
                className="w-full text-left p-3 rounded-xl bg-zinc-900 border border-zinc-800 hover:border-orange-500/50 transition"
              >
                <p className="text-xs font-bold text-white">{c.name}</p>
                <p className="text-[10px] text-zinc-500">
                  {[c.phone, c.gstin && `GSTIN ${c.gstin}`, c.state]
                    .filter(Boolean)
                    .join(" · ") || "No details"}
                </p>
              </button>
            ))}
          </div>
        </div>
      )}
    </Modal>
  );
}

// ------------------------------------------------------------------ recent bills

function BillsModal({
  onClose,
  onOpen,
  notify,
}: {
  onClose: () => void;
  onOpen: (inv: InvoiceData) => void;
  notify: (m: string, k?: "ok" | "err") => void;
}) {
  const [q, setQ] = useState("");
  const [bills, setBills] = useState<BillRow[] | null>(null);
  const [opening, setOpening] = useState<string | null>(null);

  useEffect(() => {
    const t = setTimeout(async () => {
      try {
        const res = await fetch(`/api/pos/bills?q=${encodeURIComponent(q)}`);
        const data = await res.json();
        if (res.ok) setBills(data.bills);
      } catch {}
    }, 250);
    return () => clearTimeout(t);
  }, [q]);

  async function open(id: string) {
    setOpening(id);
    try {
      const res = await fetch(`/api/pos/bills/${id}`);
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not open bill");
      onOpen(data.invoice);
    } catch (e: any) {
      notify(e.message, "err");
    } finally {
      setOpening(null);
    }
  }

  return (
    <Modal title="Recent bills" onClose={onClose}>
      <input
        autoFocus
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder="Search bill no, customer or phone"
        className="w-full mb-3 px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-white placeholder-zinc-600 focus:outline-none focus:border-orange-500"
      />
      <div className="space-y-1.5">
        {bills === null && (
          <p className="text-xs text-zinc-500 text-center py-6">Loading...</p>
        )}
        {bills?.length === 0 && (
          <p className="text-xs text-zinc-500 text-center py-6">
            No bills found.
          </p>
        )}
        {bills?.map((b) => (
          <button
            key={b.id}
            onClick={() => open(b.id)}
            disabled={opening === b.id}
            className="w-full flex items-center gap-3 text-left p-3 rounded-xl bg-zinc-900 border border-zinc-800 hover:border-orange-500/50 transition text-white"
          >
            <div className="flex-1 min-w-0">
              <p className="text-xs font-bold font-mono">{b.docNumber}</p>
              <p className="text-[10px] text-zinc-500 truncate">
                {new Date(b.createdAt).toLocaleString("en-IN")} ·{" "}
                {b.customer ?? "Walk-in"}
              </p>
            </div>
            <div className="text-right">
              <p className="text-xs font-bold tabular-nums">
                {inr(b.grandTotal)}
              </p>
              <p
                className={`text-[10px] font-bold uppercase ${
                  b.status === "cancelled"
                    ? "text-rose-400"
                    : b.paymentStatus === "PAID"
                      ? "text-emerald-400"
                      : "text-amber-400"
                }`}
              >
                {b.status === "cancelled" ? "Cancelled" : b.paymentStatus}
              </p>
            </div>
          </button>
        ))}
      </div>
    </Modal>
  );
}

// ------------------------------------------------------------------ invoice preview / print

function InvoiceModal({
  invoice,
  change,
  onClose,
  onChanged,
  notify,
}: {
  invoice: InvoiceData;
  change: number;
  onClose: () => void;
  onChanged: (inv: InvoiceData) => void;
  notify: (m: string, k?: "ok" | "err") => void;
}) {
  const [format, setFormat] = useState<InvoiceFormat>("a4");
  const [cancelling, setCancelling] = useState(false);
  const html = useMemo(
    () => buildInvoiceHtml(invoice, format),
    [invoice, format],
  );
  const cancelled = invoice.status === "cancelled";

  async function cancelBill() {
    const reason = window.prompt(`Reason for cancelling ${invoice.docNumber}?`);
    if (reason === null) return;
    if (!reason.trim()) return notify("A reason is required", "err");
    setCancelling(true);
    try {
      const res = await fetch(`/api/pos/bills/${invoice.id}/cancel`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ reason }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Could not cancel");
      notify("Bill cancelled and stock restored");
      onChanged(data.invoice);
    } catch (e: any) {
      notify(e.message, "err");
    } finally {
      setCancelling(false);
    }
  }

  function whatsapp() {
    const digits = (invoice.party?.phone ?? "").replace(/\D/g, "");
    const to = digits.length === 10 ? "91" + digits : digits;
    const text =
      `Thank you for shopping at ${invoice.business.name}!\n` +
      `Bill ${invoice.docNumber}\nTotal: ${inr(invoice.grandTotal)}\n` +
      (invoice.balanceDue > 0
        ? `Balance due: ${inr(invoice.balanceDue)}\n`
        : "Paid in full.\n");
    window.open(
      `https://wa.me/${to}?text=${encodeURIComponent(text)}`,
      "_blank",
      "noopener",
    );
  }

  return (
    <Modal
      title={cancelled ? "Cancelled bill" : "Bill completed"}
      onClose={onClose}
      wide
    >
      <div className="grid md:grid-cols-[16rem_1fr] gap-5">
        <div className="space-y-4">
          <div className="text-center space-y-1">
            {cancelled ? (
              <Ban className="h-10 w-10 text-rose-400 mx-auto" />
            ) : (
              <CheckCircle2 className="h-10 w-10 text-emerald-400 mx-auto" />
            )}
            <p className="text-xs text-orange-400 font-mono">
              {invoice.docNumber}
            </p>
          </div>

          <div className="p-3 rounded-xl bg-zinc-900 text-xs space-y-1.5 text-zinc-300">
            <Row label="Total" value={inr(invoice.grandTotal)} />
            <Row label="Received" value={inr(invoice.amountPaid)} />
            {invoice.balanceDue > 0 && (
              <Row
                label="Balance due"
                value={inr(invoice.balanceDue)}
                tone="text-amber-400"
              />
            )}
            {change > 0 && (
              <Row
                label="Change returned"
                value={inr(change)}
                tone="text-emerald-400"
              />
            )}
            <div className="flex justify-between">
              <span>Status</span>
              <span
                className={`uppercase font-bold ${
                  cancelled
                    ? "text-rose-400"
                    : invoice.paymentStatus === "PAID"
                      ? "text-emerald-400"
                      : "text-amber-400"
                }`}
              >
                {cancelled ? "Cancelled" : invoice.paymentStatus}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2">
            {(["a4", "receipt"] as InvoiceFormat[]).map((f) => (
              <button
                key={f}
                onClick={() => setFormat(f)}
                className={`py-1.5 rounded-lg border text-[11px] font-bold ${
                  format === f
                    ? "border-orange-500 bg-orange-500/20 text-orange-400"
                    : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white"
                }`}
              >
                {f === "a4" ? "A4 Invoice" : "80mm Receipt"}
              </button>
            ))}
          </div>

          <div className="space-y-2">
            <button
              onClick={() => printHtml(html)}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl bg-orange-500 text-xs font-bold text-white hover:bg-orange-600"
            >
              <Printer className="h-4 w-4" /> Print{" "}
              {format === "a4" ? "invoice" : "receipt"}
            </button>
            <button
              onClick={whatsapp}
              className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border border-zinc-700 bg-zinc-800 text-xs font-bold text-white hover:bg-zinc-700"
            >
              <MessageCircle className="h-4 w-4" /> Share on WhatsApp
            </button>
            {!cancelled && (
              <button
                onClick={cancelBill}
                disabled={cancelling}
                className="w-full flex items-center justify-center gap-2 py-2 rounded-xl text-[11px] font-bold text-rose-400 hover:bg-rose-500/10 disabled:opacity-50"
              >
                <Ban className="h-3.5 w-3.5" />{" "}
                {cancelling ? "Cancelling..." : "Cancel this bill"}
              </button>
            )}
            <button
              onClick={onClose}
              className="w-full py-2.5 rounded-xl border border-zinc-700 text-xs font-bold text-white hover:bg-zinc-800"
            >
              New sale
            </button>
          </div>
        </div>

        <div className="rounded-xl overflow-hidden bg-white h-[65vh] min-h-[320px]">
          <iframe
            title="Invoice preview"
            srcDoc={html}
            className="w-full h-full border-0"
          />
        </div>
      </div>
    </Modal>
  );
}
