"use client";

import { useState, useEffect, useRef } from "react";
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
} from "lucide-react";
import { useAppSelector } from "@/app/lib/redux/hooks";

export default function POSPage() {
  const isDark = useAppSelector((state) => state.theme.isDark);
  const [products, setProducts] = useState<any[]>([]);
  const [cart, setCart] = useState<any[]>([]);
  const [searchTerm, setSearchTerm] = useState("");
  const [paymentMode, setPaymentMode] = useState<"cash" | "card" | "upi">(
    "cash",
  );
  const [loading, setLoading] = useState(false);
  const [lastBill, setLastBill] = useState<any>(null);
  const [error, setError] = useState("");
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    fetch("/api/products")
      .then((res) => res.json())
      .then((data) => {
        if (data.products) setProducts(data.products);
      });
  }, []);

  function addToCart(product: any) {
    setCart((prevCart) => {
      const existing = prevCart.find((item) => item.id === product.id);
      if (existing) {
        return prevCart.map((item) =>
          item.id === product.id
            ? { ...item, quantity: item.quantity + 1 }
            : item,
        );
      }
      return [...prevCart, { ...product, quantity: 1 }];
    });
  }

  function updateQty(id: string, delta: number) {
    setCart((prevCart) =>
      prevCart
        .map((item) => {
          if (item.id === id) {
            const newQty = item.quantity + delta;
            return newQty > 0 ? { ...item, quantity: newQty } : null;
          }
          return item;
        })
        .filter(Boolean),
    );
  }

  function removeFromCart(id: string) {
    setCart((prevCart) => prevCart.filter((item) => item.id !== id));
  }

  // Handle instant Barcode lookup on Enter key
  function handleSearchKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Enter" && searchTerm.trim()) {
      const match = products.find(
        (p) =>
          p.barcode === searchTerm.trim() ||
          p.sku.toLowerCase() === searchTerm.trim().toLowerCase(),
      );
      if (match) {
        addToCart(match);
        setSearchTerm("");
      }
    }
  }

  const subtotal = cart.reduce(
    (acc, item) => acc + Number(item.salePrice) * item.quantity,
    0,
  );
  const taxTotal = cart.reduce((acc, item) => {
    const rate = Number(item.taxRate?.ratePercent || 0);
    return acc + (Number(item.salePrice) * item.quantity * rate) / 100;
  }, 0);
  const grandTotal = subtotal + taxTotal;

  async function handleCheckout() {
    if (cart.length === 0) return;
    setLoading(true);
    setError("");

    try {
      const res = await fetch("/api/pos/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          items: cart,
          paymentMode,
          amountPaid: grandTotal,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Checkout failed");

      setLastBill(data.document);
      setCart([]);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  const filteredProducts = products.filter(
    (p) =>
      p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.sku.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.barcode && p.barcode.includes(searchTerm)),
  );

  return (
    <div className="h-[calc(100vh-100px)] flex flex-col lg:flex-row gap-6">
      {/* Product Catalog Grid (Left Side) */}
      <div className="flex-1 flex flex-col space-y-4 overflow-hidden">
        <div className="relative">
          <Search className="absolute left-3.5 top-3.5 h-4 w-4 text-zinc-500" />
          <input
            ref={searchInputRef}
            type="text"
            placeholder="Scan barcode or search products by name/SKU... (Press Enter)"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            onKeyDown={handleSearchKeyDown}
            className="w-full pl-10 pr-4 py-3 rounded-2xl border border-zinc-800 bg-[#12141c] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-orange-500 shadow-xl"
          />
        </div>

        <div className="flex-1 overflow-y-auto pr-1 grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-4">
          {filteredProducts.map((p) => (
            <div
              key={p.id}
              onClick={() => addToCart(p)}
              className="cursor-pointer rounded-2xl border border-zinc-800/80 bg-[#12141c] p-4 flex flex-col justify-between hover:border-orange-500/50 hover:bg-zinc-900/60 transition group shadow-lg"
            >
              <div>
                <span className="text-[10px] font-mono font-bold text-orange-400 uppercase tracking-wider">
                  {p.sku}
                </span>
                <h3 className="text-xs font-bold text-white group-hover:text-orange-400 transition line-clamp-2 mt-1">
                  {p.name}
                </h3>
              </div>
              <div className="mt-4 flex items-center justify-between border-t border-zinc-800/60 pt-2">
                <span className="text-xs font-bold text-white">
                  ₹{Number(p.salePrice).toFixed(2)}
                </span>
                <span className="text-[10px] text-zinc-400 bg-zinc-800 px-2 py-0.5 rounded-full">
                  Qty: {p.qtyOnHand}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Cart Summary & Payment Panel (Right Side) */}
      <div className="w-full lg:w-96 rounded-2xl border border-zinc-800 bg-[#12141c] flex flex-col overflow-hidden shadow-2xl">
        <div className="p-4 border-b border-zinc-800 flex items-center justify-between bg-zinc-900/40">
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-5 w-5 text-orange-500" />
            <h2 className="text-sm font-bold text-white">Current Order</h2>
          </div>
          <span className="text-xs font-bold text-orange-400 bg-orange-500/10 px-2.5 py-0.5 rounded-full">
            {cart.reduce((a, b) => a + b.quantity, 0)} Items
          </span>
        </div>

        {/* Cart Itemized List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {cart.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center text-zinc-500 text-xs">
              <ShoppingCart className="h-10 w-10 stroke-1 mb-2 text-zinc-600" />
              Scan or tap items to build cart
            </div>
          ) : (
            cart.map((item) => (
              <div
                key={item.id}
                className="flex items-center justify-between p-3 rounded-xl bg-zinc-900/60 border border-zinc-800/80 text-xs text-white"
              >
                <div className="flex-1 pr-2">
                  <p className="font-bold truncate">{item.name}</p>
                  <p className="text-[10px] text-zinc-400">
                    ₹{Number(item.salePrice).toFixed(2)} each
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    onClick={() => updateQty(item.id, -1)}
                    className="p-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                  >
                    <Minus className="h-3 w-3" />
                  </button>
                  <span className="font-bold w-4 text-center text-xs">
                    {item.quantity}
                  </span>
                  <button
                    onClick={() => updateQty(item.id, 1)}
                    className="p-1 rounded-md bg-zinc-800 hover:bg-zinc-700 text-zinc-300"
                  >
                    <Plus className="h-3 w-3" />
                  </button>
                  <button
                    onClick={() => removeFromCart(item.id)}
                    className="p-1 ml-1 text-rose-400 hover:text-rose-300"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Totals & Payment Execution */}
        <div className="p-4 border-t border-zinc-800 bg-zinc-900/40 space-y-3 text-xs">
          {error && (
            <div className="p-2 rounded-lg bg-rose-500/20 text-rose-400 text-[11px]">
              {error}
            </div>
          )}

          <div className="space-y-1.5 text-zinc-400">
            <div className="flex justify-between">
              <span>Subtotal:</span>
              <span className="text-white">₹{subtotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between">
              <span>Estimated Tax:</span>
              <span className="text-white">₹{taxTotal.toFixed(2)}</span>
            </div>
            <div className="flex justify-between text-sm font-extrabold text-white pt-2 border-t border-zinc-800">
              <span>Grand Total:</span>
              <span className="text-orange-400">₹{grandTotal.toFixed(2)}</span>
            </div>
          </div>

          {/* Payment Method Selector */}
          <div className="grid grid-cols-3 gap-2 pt-2">
            <button
              type="button"
              onClick={() => setPaymentMode("cash")}
              className={`flex flex-col items-center gap-1 py-2 rounded-xl border text-[11px] font-bold transition ${
                paymentMode === "cash"
                  ? "border-orange-500 bg-orange-500/20 text-orange-400"
                  : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white"
              }`}
            >
              <Banknote className="h-4 w-4" />
              Cash
            </button>
            <button
              type="button"
              onClick={() => setPaymentMode("upi")}
              className={`flex flex-col items-center gap-1 py-2 rounded-xl border text-[11px] font-bold transition ${
                paymentMode === "upi"
                  ? "border-orange-500 bg-orange-500/20 text-orange-400"
                  : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white"
              }`}
            >
              <QrCode className="h-4 w-4" />
              UPI
            </button>
            <button
              type="button"
              onClick={() => setPaymentMode("card")}
              className={`flex flex-col items-center gap-1 py-2 rounded-xl border text-[11px] font-bold transition ${
                paymentMode === "card"
                  ? "border-orange-500 bg-orange-500/20 text-orange-400"
                  : "border-zinc-800 bg-zinc-900 text-zinc-400 hover:text-white"
              }`}
            >
              <CreditCard className="h-4 w-4" />
              Card
            </button>
          </div>

          <button
            disabled={cart.length === 0 || loading}
            onClick={handleCheckout}
            className="w-full py-3 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-50 text-white font-extrabold text-xs shadow-lg shadow-orange-500/20 transition"
          >
            {loading ? "Processing Bill..." : `Pay ₹${grandTotal.toFixed(2)}`}
          </button>
        </div>
      </div>

      {/* Bill Receipt Preview Modal */}
      {lastBill && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-sm rounded-2xl border border-zinc-800 bg-[#12141c] p-6 text-white shadow-2xl text-center space-y-4">
            <CheckCircle2 className="h-12 w-12 text-emerald-400 mx-auto" />
            <div>
              <h2 className="text-lg font-bold">Transaction Complete!</h2>
              <p className="text-xs text-orange-400 font-mono mt-1">
                Bill No: {lastBill.docNo}
              </p>
            </div>
            <div className="p-4 rounded-xl bg-zinc-900 text-xs space-y-1 text-zinc-300">
              <div className="flex justify-between">
                <span>Total Amount:</span>
                <span className="font-bold text-white">
                  ₹{Number(lastBill.grandTotal).toFixed(2)}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Payment Status:</span>
                <span className="uppercase text-emerald-400 font-bold">
                  {lastBill.paymentStatus}
                </span>
              </div>
            </div>
            <div className="flex gap-3">
              <button
                onClick={() => window.print()}
                className="flex-1 flex items-center justify-center gap-2 py-2.5 rounded-xl border border-zinc-700 bg-zinc-800 text-xs font-bold text-white hover:bg-zinc-700 transition"
              >
                <Printer className="h-4 w-4" />
                Print Bill
              </button>
              <button
                onClick={() => setLastBill(null)}
                className="flex-1 py-2.5 rounded-xl bg-orange-500 text-xs font-bold text-white hover:bg-orange-600 transition"
              >
                Next Order
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
