"use client";

import { useState, useEffect } from "react";
import {
  Plus,
  Package,
  AlertTriangle,
  ArrowUpDown,
  Tag,
  Barcode,
  Search,
  RefreshCw,
} from "lucide-react";
import { useAppSelector } from "@/app/lib/redux/hooks";

export default function ProductsPage() {
  const isDark = useAppSelector((state) => state.theme.isDark);
  const [products, setProducts] = useState<any[]>([]);
  const [meta, setMeta] = useState<{
    units: any[];
    categories: any[];
    taxRates: any[];
  }>({
    units: [],
    categories: [],
    taxRates: [],
  });
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");

  // Modals state
  const [showAddModal, setShowAddModal] = useState(false);
  const [showAdjustModal, setShowAdjustModal] = useState(false);
  const [selectedProduct, setSelectedProduct] = useState<any>(null);

  // Form states
  const [formData, setFormData] = useState({
    name: "",
    sku: "",
    barcode: "",
    categoryId: "",
    unitId: "",
    hsnCode: "",
    taxRateId: "",
    salePrice: "",
    mrp: "",
    costPrice: "",
    reorderLevel: "5",
    openingQty: "0",
    trackStock: true,
  });

  const [adjustData, setAdjustData] = useState({
    qtyChange: "",
    movementType: "adjustment",
    reason: "",
  });

  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  // Fetch products and metadata
  async function loadData() {
    try {
      setLoading(true);
      const [prodRes, metaRes] = await Promise.all([
        fetch("/api/products"),
        fetch("/api/products/meta"),
      ]);
      const prodData = await prodRes.json();
      const metaData = await metaRes.json();

      if (prodData.products) setProducts(prodData.products);
      if (metaData.meta) setMeta(metaData.meta);
    } catch (err) {
      console.error("Failed to load products", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    const timer = window.setTimeout(() => void loadData(), 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (new URLSearchParams(window.location.search).get("create") === "1") setShowAddModal(true);
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  async function handleCreateProduct(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const res = await fetch("/api/products", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(formData),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create product");

      setShowAddModal(false);
      setSuccessMsg("Product created successfully!");
      loadData();
      // Reset form
      setFormData({
        name: "",
        sku: "",
        barcode: "",
        categoryId: "",
        unitId: "",
        hsnCode: "",
        taxRateId: "",
        salePrice: "",
        mrp: "",
        costPrice: "",
        reorderLevel: "5",
        openingQty: "0",
        trackStock: true,
      });
      setTimeout(() => setSuccessMsg(""), 3000);
    } catch (err: any) {
      setError(err.message);
    }
  }

  async function handleStockAdjust(e: React.FormEvent) {
    e.preventDefault();
    if (!selectedProduct) return;
    setError("");

    try {
      const res = await fetch("/api/stock/adjust", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          productId: selectedProduct.id,
          qtyChange: Number(adjustData.qtyChange),
          movementType: adjustData.movementType,
          reason: adjustData.reason,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Adjustment failed");

      setShowAdjustModal(false);
      setSelectedProduct(null);
      setSuccessMsg("Stock adjusted & ledger updated!");
      loadData();
      setAdjustData({ qtyChange: "", movementType: "adjustment", reason: "" });
      setTimeout(() => setSuccessMsg(""), 3000);
    } catch (err: any) {
      setError(err.message);
    }
  }

  const filteredProducts = products.filter(
    (p) =>
      p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      p.sku.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.barcode && p.barcode.includes(searchTerm)),
  );

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            Products & Inventory
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            Manage catalog items, barcodes, pricing, and live ledger stock
            levels.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={loadData}
            className="flex items-center gap-2 px-3 py-2 rounded-xl border border-zinc-800 bg-[#12141c] text-zinc-300 text-xs font-bold hover:bg-zinc-800 transition"
          >
            <RefreshCw
              className={`h-4 w-4 ${loading ? "animate-spin text-orange-500" : ""}`}
            />
            Refresh
          </button>
          <button
            onClick={() => setShowAddModal(true)}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold shadow-lg shadow-orange-500/20 transition"
          >
            <Plus className="h-4 w-4" />
            Add Product
          </button>
        </div>
      </div>

      {successMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold">
          {successMsg}
        </div>
      )}

      {/* Search & Stats Bar */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="md:col-span-2 relative">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
          <input
            type="text"
            placeholder="Search by name, SKU, or barcode..."
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-zinc-800 bg-[#12141c] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-orange-500"
          />
        </div>
        <div className="flex items-center justify-between px-4 py-2.5 rounded-xl border border-zinc-800 bg-[#12141c] text-xs">
          <span className="text-zinc-400">Total Catalog Items:</span>
          <span className="font-bold text-orange-400">{products.length}</span>
        </div>
      </div>

      {/* Products Table */}
      <div className="rounded-2xl border border-zinc-800 bg-[#12141c] overflow-hidden shadow-2xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-800 text-[11px] font-bold uppercase tracking-wider text-zinc-400 bg-zinc-900/50">
                <th className="py-3.5 px-4">Product Name</th>
                <th className="py-3.5 px-4">SKU / Barcode</th>
                <th className="py-3.5 px-4">Category</th>
                <th className="py-3.5 px-4 text-right">Price</th>
                <th className="py-3.5 px-4 text-center">Stock On Hand</th>
                <th className="py-3.5 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60 text-xs text-zinc-300">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-zinc-500">
                    Loading inventory catalog...
                  </td>
                </tr>
              ) : filteredProducts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-zinc-500">
                    No products found. Click "Add Product" to create one.
                  </td>
                </tr>
              ) : (
                filteredProducts.map((p) => {
                  const isLowStock =
                    p.trackStock && p.qtyOnHand <= p.reorderLevel;
                  return (
                    <tr key={p.id} className="hover:bg-zinc-900/40 transition">
                      <td className="py-3 px-4 font-bold text-white">
                        <div>{p.name}</div>
                        <div className="text-[10px] font-normal text-zinc-500">
                          Unit: {p.unit?.symbol || "pcs"}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono text-orange-400">{p.sku}</div>
                        <div className="text-[10px] text-zinc-500 font-mono">
                          {p.barcode || "No barcode"}
                        </div>
                      </td>
                      <td className="py-3 px-4">
                        <span className="px-2 py-0.5 rounded-md bg-zinc-800 text-zinc-300 text-[11px]">
                          {p.category?.name || "General"}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-medium text-white">
                        ₹{Number(p.salePrice).toFixed(2)}
                        <div className="text-[10px] text-zinc-500">
                          Cost: ₹{Number(p.costPrice).toFixed(2)}
                        </div>
                      </td>
                      <td className="py-3 px-4 text-center">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-xs font-bold ${
                            isLowStock
                              ? "bg-rose-500/20 text-rose-400 border border-rose-500/30"
                              : "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                          }`}
                        >
                          {isLowStock && <AlertTriangle className="h-3 w-3" />}
                          {p.qtyOnHand} {p.unit?.symbol || ""}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right">
                        <button
                          onClick={() => {
                            setSelectedProduct(p);
                            setShowAdjustModal(true);
                          }}
                          className="px-3 py-1.5 rounded-lg border border-zinc-700 bg-zinc-800 text-xs font-bold text-white hover:border-orange-500 transition"
                        >
                          Adjust Stock
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Add Product Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-xl rounded-2xl border border-zinc-800 bg-[#12141c] p-6 text-white shadow-2xl my-8">
            <h2 className="text-lg font-bold mb-4">Add New Product</h2>
            {error && (
              <div className="mb-4 p-3 rounded-lg bg-rose-500/20 text-rose-400 text-xs">
                {error}
              </div>
            )}

            <form onSubmit={handleCreateProduct} className="space-y-4 text-xs">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-zinc-400 mb-1 font-bold uppercase">
                    Product Name *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.name}
                    onChange={(e) =>
                      setFormData({ ...formData, name: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-zinc-800 bg-[#0b0c10] text-white focus:outline-none focus:border-orange-500"
                    placeholder="e.g. Espresso Beans 1kg"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1 font-bold uppercase">
                    SKU Code *
                  </label>
                  <input
                    type="text"
                    required
                    value={formData.sku}
                    onChange={(e) =>
                      setFormData({ ...formData, sku: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-zinc-800 bg-[#0b0c10] text-white focus:outline-none focus:border-orange-500"
                    placeholder="e.g. ESP-1KG"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-zinc-400 mb-1 font-bold uppercase">
                    Barcode
                  </label>
                  <input
                    type="text"
                    value={formData.barcode}
                    onChange={(e) =>
                      setFormData({ ...formData, barcode: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-zinc-800 bg-[#0b0c10] text-white focus:outline-none focus:border-orange-500"
                    placeholder="Scan or type barcode"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1 font-bold uppercase">
                    Category
                  </label>
                  <select
                    value={formData.categoryId}
                    onChange={(e) =>
                      setFormData({ ...formData, categoryId: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-zinc-800 bg-[#0b0c10] text-white focus:outline-none focus:border-orange-500"
                  >
                    <option value="">Select Category</option>
                    {meta.categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div>
                  <label className="block text-zinc-400 mb-1 font-bold uppercase">
                    Unit *
                  </label>
                  <select
                    required
                    value={formData.unitId}
                    onChange={(e) =>
                      setFormData({ ...formData, unitId: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-zinc-800 bg-[#0b0c10] text-white focus:outline-none focus:border-orange-500"
                  >
                    <option value="">Select Unit</option>
                    {meta.units.map((u) => (
                      <option key={u.id} value={u.id}>
                        {u.name} ({u.symbol})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1 font-bold uppercase">
                    Sale Price (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={formData.salePrice}
                    onChange={(e) =>
                      setFormData({ ...formData, salePrice: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-zinc-800 bg-[#0b0c10] text-white focus:outline-none focus:border-orange-500"
                    placeholder="0.00"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1 font-bold uppercase">
                    Cost Price (₹)
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    value={formData.costPrice}
                    onChange={(e) =>
                      setFormData({ ...formData, costPrice: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-zinc-800 bg-[#0b0c10] text-white focus:outline-none focus:border-orange-500"
                    placeholder="0.00"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-zinc-400 mb-1 font-bold uppercase">
                    Opening Stock Qty
                  </label>
                  <input
                    type="number"
                    value={formData.openingQty}
                    onChange={(e) =>
                      setFormData({ ...formData, openingQty: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-zinc-800 bg-[#0b0c10] text-white focus:outline-none focus:border-orange-500"
                    placeholder="0"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1 font-bold uppercase">
                    Reorder Alert Level
                  </label>
                  <input
                    type="number"
                    value={formData.reorderLevel}
                    onChange={(e) =>
                      setFormData({ ...formData, reorderLevel: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-zinc-800 bg-[#0b0c10] text-white focus:outline-none focus:border-orange-500"
                    placeholder="5"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setShowAddModal(false)}
                  className="px-4 py-2 rounded-xl border border-zinc-700 bg-zinc-800 text-zinc-300 font-bold hover:bg-zinc-700 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-orange-500 text-white font-bold hover:bg-orange-600 transition shadow-lg shadow-orange-500/20"
                >
                  Save Product
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Stock Adjustment Modal */}
      {showAdjustModal && selectedProduct && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-800 bg-[#12141c] p-6 text-white shadow-2xl">
            <h2 className="text-lg font-bold mb-1">Adjust Stock Ledger</h2>
            <p className="text-xs text-orange-400 mb-4">
              {selectedProduct.name} (SKU: {selectedProduct.sku})
            </p>

            {error && (
              <div className="mb-4 p-3 rounded-lg bg-rose-500/20 text-rose-400 text-xs">
                {error}
              </div>
            )}

            <form onSubmit={handleStockAdjust} className="space-y-4 text-xs">
              <div>
                <label className="block text-zinc-400 mb-1 font-bold uppercase">
                  Movement Type
                </label>
                <select
                  value={adjustData.movementType}
                  onChange={(e) =>
                    setAdjustData({
                      ...adjustData,
                      movementType: e.target.value,
                    })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-zinc-800 bg-[#0b0c10] text-white focus:outline-none focus:border-orange-500"
                >
                  <option value="adjustment">
                    Manual Count Adjustment (+/-)
                  </option>
                  <option value="damage">Damaged Goods (-)</option>
                  <option value="expiry">Expired Stock (-)</option>
                  <option value="theft">Shrinkage / Theft (-)</option>
                  <option value="count_correction">
                    Audit Count Correction (+/-)
                  </option>
                </select>
              </div>

              <div>
                <label className="block text-zinc-400 mb-1 font-bold uppercase">
                  Quantity Change (+ or -) *
                </label>
                <input
                  type="number"
                  required
                  value={adjustData.qtyChange}
                  onChange={(e) =>
                    setAdjustData({ ...adjustData, qtyChange: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-zinc-800 bg-[#0b0c10] text-white focus:outline-none focus:border-orange-500"
                  placeholder="e.g. +50 or -5"
                />
                <p className="text-[10px] text-zinc-500 mt-1">
                  Use positive numbers to add, negative numbers to deduct.
                </p>
              </div>

              <div>
                <label className="block text-zinc-400 mb-1 font-bold uppercase">
                  Reason / Notes *
                </label>
                <textarea
                  required
                  rows={3}
                  value={adjustData.reason}
                  onChange={(e) =>
                    setAdjustData({ ...adjustData, reason: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-zinc-800 bg-[#0b0c10] text-white focus:outline-none focus:border-orange-500 resize-none"
                  placeholder="Mandatory audit trail reason..."
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => {
                    setShowAdjustModal(false);
                    setSelectedProduct(null);
                  }}
                  className="px-4 py-2 rounded-xl border border-zinc-700 bg-zinc-800 text-zinc-300 font-bold hover:bg-zinc-700 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-orange-500 text-white font-bold hover:bg-orange-600 transition shadow-lg shadow-orange-500/20"
                >
                  Commit Ledger Entry
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
