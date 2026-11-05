"use client";

import { useState, useEffect } from "react";
import {
  Plus,
  Users,
  Truck,
  Search,
  RefreshCw,
  Phone,
  Mail,
  FileText,
} from "lucide-react";
import { useAppSelector } from "@/app/lib/redux/hooks";

export default function PartiesPage() {
  const isDark = useAppSelector((state) => state.theme.isDark);
  const [activeTab, setActiveTab] = useState<"customer" | "supplier">(
    "customer",
  );
  const [parties, setParties] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState("");

  const [showModal, setShowModal] = useState(false);
  const [formData, setFormData] = useState({
    name: "",
    type: "customer",
    phone: "",
    email: "",
    gstin: "",
    address: "",
    creditLimit: "0",
    creditDays: "30",
  });

  const [error, setError] = useState("");
  const [successMsg, setSuccessMsg] = useState("");

  async function loadParties() {
    try {
      setLoading(true);
      const res = await fetch(`/api/parties?type=${activeTab}`);
      const data = await res.json();
      if (data.parties) setParties(data.parties);
    } catch (err) {
      console.error("Failed to load parties", err);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadParties();
  }, [activeTab]);

  async function handleCreateParty(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    try {
      const res = await fetch("/api/parties", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...formData, type: activeTab }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Failed to create party");

      setShowModal(false);
      setSuccessMsg(
        `${activeTab === "customer" ? "Customer" : "Supplier"} created successfully!`,
      );
      loadParties();
      setFormData({
        name: "",
        type: activeTab,
        phone: "",
        email: "",
        gstin: "",
        address: "",
        creditLimit: "0",
        creditDays: "30",
      });
      setTimeout(() => setSuccessMsg(""), 3000);
    } catch (err: any) {
      setError(err.message);
    }
  }

  const filteredParties = parties.filter(
    (p) =>
      p.name.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (p.phone && p.phone.includes(searchTerm)) ||
      (p.gstin && p.gstin.toLowerCase().includes(searchTerm.toLowerCase())),
  );

  return (
    <div className="space-y-6">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            Parties Management
          </h1>
          <p className="text-xs text-zinc-400 mt-1">
            Maintain customer & supplier records, credit terms, and GSTIN
            details.
          </p>
        </div>
        <div className="flex items-center gap-3">
          <button
            onClick={loadParties}
            className="flex items-center gap-2 px-3 py-2 rounded-xl border border-zinc-800 bg-[#12141c] text-zinc-300 text-xs font-bold hover:bg-zinc-800 transition"
          >
            <RefreshCw
              className={`h-4 w-4 ${loading ? "animate-spin text-orange-500" : ""}`}
            />
            Refresh
          </button>
          <button
            onClick={() => {
              setFormData({ ...formData, type: activeTab });
              setShowModal(true);
            }}
            className="flex items-center gap-2 px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-white text-xs font-bold shadow-lg shadow-orange-500/20 transition"
          >
            <Plus className="h-4 w-4" />
            Add {activeTab === "customer" ? "Customer" : "Supplier"}
          </button>
        </div>
      </div>

      {successMsg && (
        <div className="p-3 rounded-xl bg-emerald-500/10 border border-emerald-500/30 text-emerald-400 text-xs font-bold">
          {successMsg}
        </div>
      )}

      {/* Type Toggle Tabs & Search */}
      <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
        <div className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-[#12141c] p-1 w-full sm:w-auto">
          <button
            onClick={() => setActiveTab("customer")}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition w-1/2 sm:w-auto justify-center ${
              activeTab === "customer"
                ? "bg-orange-500 text-white shadow-md"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            <Users className="h-4 w-4" />
            Customers
          </button>
          <button
            onClick={() => setActiveTab("supplier")}
            className={`flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-bold transition w-1/2 sm:w-auto justify-center ${
              activeTab === "supplier"
                ? "bg-orange-500 text-white shadow-md"
                : "text-zinc-400 hover:text-white"
            }`}
          >
            <Truck className="h-4 w-4" />
            Suppliers
          </button>
        </div>

        <div className="relative w-full sm:w-72">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
          <input
            type="text"
            placeholder={`Search ${activeTab}s...`}
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            className="w-full pl-10 pr-4 py-2.5 rounded-xl border border-zinc-800 bg-[#12141c] text-xs text-white placeholder-zinc-500 focus:outline-none focus:border-orange-500"
          />
        </div>
      </div>

      {/* Parties Table */}
      <div className="rounded-2xl border border-zinc-800 bg-[#12141c] overflow-hidden shadow-2xl">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-zinc-800 text-[11px] font-bold uppercase tracking-wider text-zinc-400 bg-zinc-900/50">
                <th className="py-3.5 px-4">Party Name</th>
                <th className="py-3.5 px-4">Contact Info</th>
                <th className="py-3.5 px-4">GSTIN</th>
                <th className="py-3.5 px-4 text-right">Credit Limit</th>
                <th className="py-3.5 px-4 text-right">Current Balance</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/60 text-xs text-zinc-300">
              {loading ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-zinc-500">
                    Loading records...
                  </td>
                </tr>
              ) : filteredParties.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-zinc-500">
                    No {activeTab}s found. Click "Add{" "}
                    {activeTab === "customer" ? "Customer" : "Supplier"}" to
                    create one.
                  </td>
                </tr>
              ) : (
                filteredParties.map((p) => (
                  <tr key={p.id} className="hover:bg-zinc-900/40 transition">
                    <td className="py-3 px-4 font-bold text-white">
                      <div>{p.name}</div>
                      <div className="text-[10px] text-zinc-500 font-normal">
                        {p.address || "No address listed"}
                      </div>
                    </td>
                    <td className="py-3 px-4 space-y-0.5">
                      {p.phone && (
                        <div className="flex items-center gap-1.5 text-zinc-400">
                          <Phone className="h-3 w-3 text-orange-400" />
                          <span>{p.phone}</span>
                        </div>
                      )}
                      {p.email && (
                        <div className="flex items-center gap-1.5 text-zinc-500 text-[11px]">
                          <Mail className="h-3 w-3" />
                          <span>{p.email}</span>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-zinc-400">
                      {p.gstin || (
                        <span className="text-zinc-600 font-sans">
                          Unregistered
                        </span>
                      )}
                    </td>
                    <td className="py-3 px-10 text-right font-medium text-white">
                      ₹
                      {p.creditLimit !== null
                        ? Number(p.creditLimit).toFixed(0)
                        : "0.00"}
                      <div className="text-[10px] text-zinc-500">
                        {p.creditDays} days term
                      </div>
                    </td>
                    <td className="py-3 px-12 text-right font-bold">
                      <span
                        className={
                          Number(p.currentBalance) > 0
                            ? "text-rose-400"
                            : "text-emerald-400"
                        }
                      >
                        ₹
                        {p.currentBalance
                          ? Number(p.currentBalance).toFixed(2)
                          : "0"}
                      </span>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Modal */}
      {showModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="w-full max-w-lg rounded-2xl border border-zinc-800 bg-[#12141c] p-6 text-white shadow-2xl my-8">
            <h2 className="text-lg font-bold mb-4">
              Add New {activeTab === "customer" ? "Customer" : "Supplier"}
            </h2>
            {error && (
              <div className="mb-4 p-3 rounded-lg bg-rose-500/20 text-rose-400 text-xs">
                {error}
              </div>
            )}

            <form onSubmit={handleCreateParty} className="space-y-4 text-xs">
              <div>
                <label className="block text-zinc-400 mb-1 font-bold uppercase">
                  Name *
                </label>
                <input
                  type="text"
                  required
                  value={formData.name}
                  onChange={(e) =>
                    setFormData({ ...formData, name: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-zinc-800 bg-[#0b0c10] text-white focus:outline-none focus:border-orange-500"
                  placeholder={
                    activeTab === "customer"
                      ? "e.g. Acme Corp / Rahul Sharma"
                      : "e.g. Apex Wholesalers Ltd"
                  }
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-zinc-400 mb-1 font-bold uppercase">
                    Phone Number
                  </label>
                  <input
                    type="text"
                    value={formData.phone}
                    onChange={(e) =>
                      setFormData({ ...formData, phone: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-zinc-800 bg-[#0b0c10] text-white focus:outline-none focus:border-orange-500"
                    placeholder="+91 9876543210"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1 font-bold uppercase">
                    Email Address
                  </label>
                  <input
                    type="email"
                    value={formData.email}
                    onChange={(e) =>
                      setFormData({ ...formData, email: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-zinc-800 bg-[#0b0c10] text-white focus:outline-none focus:border-orange-500"
                    placeholder="contact@party.com"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-zinc-400 mb-1 font-bold uppercase">
                    GSTIN / Tax ID
                  </label>
                  <input
                    type="text"
                    value={formData.gstin}
                    onChange={(e) =>
                      setFormData({ ...formData, gstin: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-zinc-800 bg-[#0b0c10] text-white focus:outline-none focus:border-orange-500 uppercase font-mono"
                    placeholder="27AAAAA0000A1Z5"
                  />
                </div>
                <div>
                  <label className="block text-zinc-400 mb-1 font-bold uppercase">
                    Credit Limit (₹)
                  </label>
                  <input
                    type="number"
                    value={formData.creditLimit}
                    onChange={(e) =>
                      setFormData({ ...formData, creditLimit: e.target.value })
                    }
                    className="w-full px-3 py-2 rounded-xl border border-zinc-800 bg-[#0b0c10] text-white focus:outline-none focus:border-orange-500"
                    placeholder="0"
                  />
                </div>
              </div>

              <div>
                <label className="block text-zinc-400 mb-1 font-bold uppercase">
                  Billing / Shipping Address
                </label>
                <textarea
                  rows={2}
                  value={formData.address}
                  onChange={(e) =>
                    setFormData({ ...formData, address: e.target.value })
                  }
                  className="w-full px-3 py-2 rounded-xl border border-zinc-800 bg-[#0b0c10] text-white focus:outline-none focus:border-orange-500 resize-none"
                  placeholder="Street, City, Pincode..."
                />
              </div>

              <div className="flex justify-end gap-3 pt-4 border-t border-zinc-800">
                <button
                  type="button"
                  onClick={() => setShowModal(false)}
                  className="px-4 py-2 rounded-xl border border-zinc-700 bg-zinc-800 text-zinc-300 font-bold hover:bg-zinc-700 transition"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-orange-500 text-white font-bold hover:bg-orange-600 transition shadow-lg shadow-orange-500/20"
                >
                  Save Party
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
