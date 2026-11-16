"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  Clock3,
  Eye,
  FileCheck,
  FileText,
  IndianRupee,
  Loader2,
  PackagePlus,
  Plus,
  Printer,
  RefreshCw,
  RotateCcw,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { calcBill, type InvoiceData } from "@/app/lib/gst";
import {
  buildInvoiceHtml,
  printHtml,
  type InvoiceFormat,
} from "@/app/lib/invoice-html";

type DocumentType = "sale_invoice" | "quotation" | "sale_return";

interface DocumentSummary {
  id: string;
  docNumber: string;
  docDate: string;
  dueDate: string | null;
  status: string;
  paymentStatus: "PAID" | "PARTIAL" | "UNPAID";
  grandTotal: number;
  amountPaid: number;
  balanceDue: number;
  party: { id: string; name: string; phone: string | null } | null;
}

interface Party {
  id: string;
  name: string;
  phone: string | null;
  currentBalance?: number;
}

interface Product {
  id: string;
  name: string;
  sku: string;
  hsnCode: string | null;
  salePrice: number;
  qtyOnHand: number;
  priceIncludesTax: boolean;
  trackStock: boolean;
  itemType: string;
  unit: { symbol: string };
  taxRate: { ratePct: number } | null;
}

interface LineItem {
  productId: string;
  name: string;
  sku: string;
  unitSymbol: string;
  quantity: string;
  salePrice: string;
  discountPct: string;
  taxRatePct: number;
  priceIncludesTax: boolean;
  qtyOnHand: number;
  trackStock: boolean;
}

interface SalesConfig {
  gstEnabled: boolean;
  roundOffTotal: boolean;
}

const labels: Record<DocumentType, { singular: string; plural: string }> = {
  sale_invoice: { singular: "Tax Invoice", plural: "Tax Invoices" },
  quotation: { singular: "Quotation", plural: "Quotations" },
  sale_return: { singular: "Credit Note", plural: "Credit Notes" },
};

const money = (value: number) =>
  new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
  }).format(Number(value) || 0);

const today = () => {
  const date = new Date();
  date.setMinutes(date.getMinutes() - date.getTimezoneOffset());
  return date.toISOString().slice(0, 10);
};

const numberValue = (value: string) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

export default function SalesPage() {
  const [activeTab, setActiveTab] = useState<DocumentType>("sale_invoice");
  const [documents, setDocuments] = useState<DocumentSummary[]>([]);
  const [parties, setParties] = useState<Party[]>([]);
  const [products, setProducts] = useState<Product[]>([]);
  const [config, setConfig] = useState<SalesConfig>({
    gstEnabled: false,
    roundOffTotal: true,
  });
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [searchTerm, setSearchTerm] = useState("");

  const [showComposer, setShowComposer] = useState(false);
  const [selectedPartyId, setSelectedPartyId] = useState("");
  const [docDate, setDocDate] = useState(today);
  const [dueDate, setDueDate] = useState("");
  const [lineItems, setLineItems] = useState<LineItem[]>([]);
  const [productSearch, setProductSearch] = useState("");
  const [discountTotal, setDiscountTotal] = useState("");
  const [amountPaid, setAmountPaid] = useState("");
  const [paymentMode, setPaymentMode] = useState("cash");
  const [notes, setNotes] = useState("");
  const [terms, setTerms] = useState("");
  const [formError, setFormError] = useState("");
  const [saving, setSaving] = useState(false);
  const [successMsg, setSuccessMsg] = useState("");
  const [convertingId, setConvertingId] = useState<string | null>(null);

  const [preview, setPreview] = useState<InvoiceData | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [printFormat, setPrintFormat] = useState<InvoiceFormat>("a4");

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const requested = new URLSearchParams(window.location.search).get("create");
      if (requested === "invoice") { setActiveTab("sale_invoice"); setShowComposer(true); }
      if (requested === "quotation") { setActiveTab("quotation"); setShowComposer(true); }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  const loadData = useCallback(async () => {
    setLoading(true);
    setLoadError("");
    try {
      const [documentResponse, partyResponse, productResponse] = await Promise.all([
        fetch(`/api/invoices?type=${activeTab}`),
        fetch("/api/parties?type=customer"),
        fetch("/api/products"),
      ]);
      const [documentData, partyData, productData] = await Promise.all([
        documentResponse.json(),
        partyResponse.json(),
        productResponse.json(),
      ]);
      if (!documentResponse.ok) throw new Error(documentData.error || "Could not load documents");
      if (!partyResponse.ok) throw new Error(partyData.error || "Could not load customers");
      if (!productResponse.ok) throw new Error(productData.error || "Could not load products");
      setDocuments(documentData.documents ?? []);
      setConfig(documentData.config ?? { gstEnabled: false, roundOffTotal: true });
      setParties(partyData.parties ?? []);
      setProducts(productData.products ?? []);
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load sales data");
    } finally {
      setLoading(false);
    }
  }, [activeTab]);

  useEffect(() => {
    const timer = window.setTimeout(() => void loadData(), 0);
    return () => window.clearTimeout(timer);
  }, [loadData]);

  const calculation = useMemo(
    () =>
      calcBill(
        lineItems.map((item) => ({
          qty: numberValue(item.quantity),
          unitPrice: numberValue(item.salePrice),
          discountPct: numberValue(item.discountPct),
          taxRatePct: config.gstEnabled ? item.taxRatePct : 0,
          priceIncludesTax: item.priceIncludesTax,
        })),
        {
          billDiscount: { type: "amount", value: numberValue(discountTotal) },
          roundOff: config.roundOffTotal,
        },
      ),
    [config, discountTotal, lineItems],
  );

  const filteredDocuments = useMemo(() => {
    const query = searchTerm.trim().toLowerCase();
    if (!query) return documents;
    return documents.filter(
      (document) =>
        document.docNumber.toLowerCase().includes(query) ||
        document.party?.name.toLowerCase().includes(query),
    );
  }, [documents, searchTerm]);

  const filteredProducts = useMemo(() => {
    const query = productSearch.trim().toLowerCase();
    if (!query) return products.slice(0, 8);
    return products
      .filter(
        (product) =>
          product.name.toLowerCase().includes(query) ||
          product.sku.toLowerCase().includes(query),
      )
      .slice(0, 8);
  }, [productSearch, products]);

  const totalValue = documents.reduce(
    (total, document) => total + Number(document.grandTotal),
    0,
  );
  const outstanding = documents.reduce(
    (total, document) => total + Number(document.balanceDue),
    0,
  );

  function resetComposer() {
    setSelectedPartyId("");
    setDocDate(today());
    setDueDate("");
    setLineItems([]);
    setProductSearch("");
    setDiscountTotal("");
    setAmountPaid("");
    setPaymentMode("cash");
    setNotes("");
    setTerms("");
    setFormError("");
  }

  function openComposer() {
    resetComposer();
    setShowComposer(true);
  }

  function addProduct(product: Product) {
    setLineItems((items) => {
      const existingIndex = items.findIndex((item) => item.productId === product.id);
      if (existingIndex >= 0) {
        return items.map((item, index) =>
          index === existingIndex
            ? { ...item, quantity: String(numberValue(item.quantity) + 1) }
            : item,
        );
      }
      return [
        ...items,
        {
          productId: product.id,
          name: product.name,
          sku: product.sku,
          unitSymbol: product.unit?.symbol ?? "pcs",
          quantity: "1",
          salePrice: String(Number(product.salePrice)),
          discountPct: "",
          taxRatePct: Number(product.taxRate?.ratePct ?? 0),
          priceIncludesTax: product.priceIncludesTax,
          qtyOnHand: Number(product.qtyOnHand),
          trackStock: product.trackStock && product.itemType !== "service",
        },
      ];
    });
    setProductSearch("");
  }

  function updateLine(index: number, field: keyof LineItem, value: string) {
    setLineItems((items) =>
      items.map((item, itemIndex) =>
        itemIndex === index ? { ...item, [field]: value } : item,
      ),
    );
  }

  async function saveDocument(event: React.FormEvent) {
    event.preventDefault();
    setFormError("");
    if (!selectedPartyId) return setFormError("Select a customer");
    if (lineItems.length === 0) return setFormError("Add at least one product");
    setSaving(true);
    try {
      const response = await fetch("/api/invoices", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          docType: activeTab,
          partyId: selectedPartyId,
          docDate,
          dueDate: dueDate || null,
          items: lineItems,
          discountTotal: numberValue(discountTotal),
          amountPaid: activeTab === "sale_invoice" ? numberValue(amountPaid) : 0,
          paymentMode,
          notes,
          terms,
        }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not save document");
      setShowComposer(false);
      setPreview(data.document);
      setPrintFormat("a4");
      setSuccessMsg(`${labels[activeTab].singular} ${data.document.docNumber} created`);
      await loadData();
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Could not save document");
    } finally {
      setSaving(false);
    }
  }

  async function openPreview(documentId: string) {
    setPreviewLoading(true);
    setLoadError("");
    try {
      const response = await fetch(`/api/invoices/${documentId}`);
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not load document");
      setPreview(data.document);
      setPrintFormat("a4");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not load document");
    } finally {
      setPreviewLoading(false);
    }
  }

  async function convertQuotation(documentId: string) {
    setConvertingId(documentId);
    setLoadError("");
    try {
      const response = await fetch("/api/invoices/convert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ quotationId: documentId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || "Could not convert quotation");
      setSuccessMsg(`Invoice ${data.document.docNumber} created from quotation`);
      setPreview(data.document);
      setActiveTab("sale_invoice");
    } catch (error) {
      setLoadError(error instanceof Error ? error.message : "Could not convert quotation");
    } finally {
      setConvertingId(null);
    }
  }

  const previewHtml = useMemo(
    () => (preview ? buildInvoiceHtml(preview, printFormat) : ""),
    [preview, printFormat],
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="mb-1 text-[11px] font-bold uppercase tracking-[0.2em] text-orange-400">
            Revenue desk
          </p>
          <h1 className="text-2xl font-extrabold tracking-tight text-white">
            Sales &amp; Invoicing
          </h1>
          <p className="mt-1 text-xs text-zinc-400">
            Prepare, collect, preview, and print customer documents from one place.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            onClick={() => void loadData()}
            disabled={loading}
            className="flex items-center gap-2 rounded-xl border border-zinc-800 bg-[#12141c] px-3 py-2.5 text-xs font-bold text-zinc-300 hover:border-zinc-700 disabled:opacity-50"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            Refresh
          </button>
          <button
            onClick={openComposer}
            className="flex items-center gap-2 rounded-xl bg-orange-500 px-4 py-2.5 text-xs font-bold text-white shadow-lg shadow-orange-500/20 hover:bg-orange-600"
          >
            <Plus className="h-4 w-4" /> Create {labels[activeTab].singular}
          </button>
        </div>
      </div>

      {(successMsg || loadError) && (
        <div
          role="status"
          className={`flex items-center justify-between rounded-xl border px-4 py-3 text-xs font-semibold ${
            loadError
              ? "border-rose-500/30 bg-rose-500/10 text-rose-300"
              : "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
          }`}
        >
          <span>{loadError || successMsg}</span>
          <button onClick={() => (loadError ? setLoadError("") : setSuccessMsg(""))}>
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid gap-3 sm:grid-cols-3">
        <Metric icon={FileText} label={labels[activeTab].plural} value={String(documents.length)} />
        <Metric icon={IndianRupee} label="Document value" value={money(totalValue)} />
        <Metric icon={Clock3} label="Outstanding" value={money(outstanding)} tone="amber" />
      </div>

      <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div className="grid grid-cols-3 rounded-xl border border-zinc-800 bg-[#12141c] p-1">
          {(
            [
              ["sale_invoice", "Invoices", FileText],
              ["quotation", "Quotations", FileCheck],
              ["sale_return", "Credit notes", RotateCcw],
            ] as const
          ).map(([type, label, Icon]) => (
            <button
              key={type}
              onClick={() => setActiveTab(type)}
              className={`flex items-center justify-center gap-2 rounded-lg px-3 py-2 text-xs font-bold transition ${
                activeTab === type
                  ? "bg-orange-500 text-white"
                  : "text-zinc-400 hover:text-white"
              }`}
            >
              <Icon className="h-4 w-4" /> <span className="hidden sm:inline">{label}</span>
            </button>
          ))}
        </div>
        <div className="relative w-full lg:w-80">
          <Search className="absolute left-3.5 top-3 h-4 w-4 text-zinc-500" />
          <input
            value={searchTerm}
            onChange={(event) => setSearchTerm(event.target.value)}
            placeholder="Search number or customer"
            className="w-full rounded-xl border border-zinc-800 bg-[#12141c] py-2.5 pl-10 pr-4 text-xs text-white outline-none focus:border-orange-500"
          />
        </div>
      </div>

      <div className="overflow-hidden rounded-2xl border border-zinc-800 bg-[#12141c] shadow-2xl">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[820px] text-left text-xs">
            <thead className="border-b border-zinc-800 bg-zinc-900/60 text-[10px] uppercase tracking-wider text-zinc-500">
              <tr>
                <th className="px-4 py-3.5">Document</th>
                <th className="px-4 py-3.5">Customer</th>
                <th className="px-4 py-3.5">Date</th>
                <th className="px-4 py-3.5 text-right">Total</th>
                <th className="px-4 py-3.5 text-right">Balance</th>
                <th className="px-4 py-3.5 text-center">Status</th>
                <th className="px-4 py-3.5 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-zinc-800/70 text-zinc-300">
              {loading ? (
                <tr><td colSpan={7} className="py-14 text-center text-zinc-500"><Loader2 className="mx-auto mb-2 h-5 w-5 animate-spin" />Loading documents</td></tr>
              ) : filteredDocuments.length === 0 ? (
                <tr><td colSpan={7} className="py-14 text-center text-zinc-500">No {labels[activeTab].plural.toLowerCase()} found.</td></tr>
              ) : (
                filteredDocuments.map((document) => (
                  <tr key={document.id} className="hover:bg-zinc-900/40">
                    <td className="px-4 py-3.5 font-mono font-bold text-orange-400">{document.docNumber}</td>
                    <td className="px-4 py-3.5 font-semibold text-white">{document.party?.name ?? "Walk-in customer"}</td>
                    <td className="px-4 py-3.5 text-zinc-400">{new Date(document.docDate).toLocaleDateString("en-IN")}</td>
                    <td className="px-4 py-3.5 text-right font-bold text-white">{money(document.grandTotal)}</td>
                    <td className="px-4 py-3.5 text-right font-semibold text-amber-300">{activeTab === "sale_invoice" ? money(document.balanceDue) : "—"}</td>
                    <td className="px-4 py-3.5 text-center"><Status document={document} type={activeTab} /></td>
                    <td className="px-4 py-3.5 text-right">
                      <div className="flex justify-end gap-2">
                        <button onClick={() => void openPreview(document.id)} className="flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-800 px-2.5 py-1.5 font-bold text-white hover:border-orange-500"><Eye className="h-3.5 w-3.5" /> Preview</button>
                        {activeTab === "quotation" && document.status !== "converted" && (
                          <button onClick={() => void convertQuotation(document.id)} disabled={convertingId === document.id} className="flex items-center gap-1.5 rounded-lg bg-orange-500 px-2.5 py-1.5 font-bold text-white hover:bg-orange-600 disabled:opacity-50">
                            {convertingId === document.id ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ArrowRight className="h-3.5 w-3.5" />} Convert
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {showComposer && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/80 p-3 backdrop-blur-sm sm:p-6">
          <form
            onSubmit={saveDocument}
            onKeyDown={(event) => {
              if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
                event.preventDefault();
                event.currentTarget.requestSubmit();
              }
            }}
            className="mx-auto my-3 max-w-6xl overflow-hidden rounded-2xl border border-zinc-800 bg-[#101218] text-white shadow-2xl"
          >
            <div className="flex items-start justify-between border-b border-zinc-800 px-5 py-4 sm:px-6">
              <div><p className="text-[10px] font-bold uppercase tracking-[0.2em] text-orange-400">New document</p><h2 className="mt-1 text-lg font-bold">Create {labels[activeTab].singular}</h2></div>
              <button type="button" onClick={() => setShowComposer(false)} className="rounded-lg p-2 text-zinc-400 hover:bg-zinc-800 hover:text-white"><X className="h-5 w-5" /></button>
            </div>

            <div className="grid gap-5 p-5 sm:p-6 lg:grid-cols-[1fr_19rem]">
              <div className="space-y-5">
                {formError && <div role="alert" className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-semibold text-rose-300">{formError}</div>}
                <section className="grid gap-3 rounded-xl border border-zinc-800 bg-[#0b0c10] p-4 sm:grid-cols-3">
                  <Field label="Customer" required>
                    <select required value={selectedPartyId} onChange={(event) => setSelectedPartyId(event.target.value)} className="field"><option value="">Select customer</option>{parties.map((party) => <option key={party.id} value={party.id}>{party.name}{party.phone ? ` · ${party.phone}` : ""}</option>)}</select>
                  </Field>
                  <Field label="Document date"><input required type="date" value={docDate} onChange={(event) => setDocDate(event.target.value)} className="field" /></Field>
                  <Field label={activeTab === "quotation" ? "Valid until" : "Due date"}><input type="date" min={docDate} value={dueDate} onChange={(event) => setDueDate(event.target.value)} className="field" /></Field>
                </section>

                <section className="rounded-xl border border-zinc-800 bg-[#0b0c10] p-4">
                  <div className="mb-3 flex items-center justify-between"><div><h3 className="text-sm font-bold">Items</h3><p className="text-[11px] text-zinc-500">Search by name or SKU. Selecting the same item increases its quantity.</p></div><span className="rounded-lg bg-zinc-900 px-2 py-1 text-[10px] font-bold text-zinc-400">{lineItems.length} lines</span></div>
                  <div className="relative mb-3"><Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-zinc-500" /><input value={productSearch} onChange={(event) => setProductSearch(event.target.value)} placeholder="Search catalog to add a product" className="field" style={{ paddingLeft: "2.25rem" }} /></div>
                  {productSearch && <div className="mb-4 grid gap-2 sm:grid-cols-2">{filteredProducts.map((product) => <button key={product.id} type="button" onClick={() => addProduct(product)} className="flex items-center justify-between rounded-xl border border-zinc-800 bg-zinc-900/70 p-3 text-left hover:border-orange-500"><span><span className="block text-xs font-bold text-white">{product.name}</span><span className="text-[10px] text-zinc-500">{product.sku} · Stock {product.qtyOnHand}</span></span><span className="text-xs font-bold text-orange-400">{money(product.salePrice)}</span></button>)}</div>}

                  <div className="overflow-x-auto rounded-xl border border-zinc-800">
                    <table className="w-full min-w-[700px] text-xs">
                      <thead className="bg-zinc-900/80 text-[10px] uppercase text-zinc-500"><tr><th className="px-3 py-2 text-left">Item</th><th className="w-24 px-2 py-2">Qty</th><th className="w-28 px-2 py-2">Rate</th><th className="w-24 px-2 py-2">Disc %</th><th className="w-20 px-2 py-2">GST</th><th className="w-28 px-3 py-2 text-right">Amount</th><th className="w-10"></th></tr></thead>
                      <tbody className="divide-y divide-zinc-800">
                        {lineItems.length === 0 ? <tr><td colSpan={7} className="py-10 text-center text-zinc-600"><PackagePlus className="mx-auto mb-2 h-6 w-6" />Search above to add an item</td></tr> : lineItems.map((item, index) => {
                          const line = calculation.lines[index];
                          const lowStock = activeTab === "sale_invoice" && item.trackStock && numberValue(item.quantity) > item.qtyOnHand;
                          return <tr key={item.productId} className="bg-[#101218]"><td className="px-3 py-2"><span className="block font-bold text-white">{item.name}</span><span className={`text-[10px] ${lowStock ? "text-rose-400" : "text-zinc-500"}`}>{item.sku} · {lowStock ? `Only ${item.qtyOnHand} in stock` : `${item.qtyOnHand} available`}</span></td><td className="px-2 py-2"><NumberInput value={item.quantity} onChange={(value) => updateLine(index, "quantity", value)} min="0.001" step="0.001" /></td><td className="px-2 py-2"><NumberInput value={item.salePrice} onChange={(value) => updateLine(index, "salePrice", value)} min="0" /></td><td className="px-2 py-2"><NumberInput value={item.discountPct} onChange={(value) => updateLine(index, "discountPct", value)} min="0" max="100" placeholder="0" /></td><td className="px-2 py-2 text-center text-zinc-400">{config.gstEnabled ? `${item.taxRatePct}%` : "—"}</td><td className="px-3 py-2 text-right font-bold text-orange-400">{money(line?.lineTotal ?? 0)}</td><td className="pr-2 text-right"><button type="button" onClick={() => setLineItems((items) => items.filter((_, itemIndex) => itemIndex !== index))} className="rounded-lg p-1.5 text-zinc-500 hover:bg-rose-500/10 hover:text-rose-400" aria-label={`Remove ${item.name}`}><Trash2 className="h-4 w-4" /></button></td></tr>;
                        })}
                      </tbody>
                    </table>
                  </div>
                </section>

                <section className="grid gap-3 sm:grid-cols-2">
                  <Field label="Customer notes"><textarea rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} className="field resize-none" placeholder="Visible context or delivery notes" /></Field>
                  <Field label="Terms & conditions"><textarea rows={3} value={terms} onChange={(event) => setTerms(event.target.value)} className="field resize-none" placeholder="Uses business defaults when left blank" /></Field>
                </section>
              </div>

              <div role="complementary" aria-label="Invoice summary" className="space-y-4 lg:sticky lg:top-5 lg:self-start">
                <div className="rounded-xl border border-zinc-800 bg-[#0b0c10] p-4">
                  <h3 className="mb-3 text-sm font-bold">Summary</h3>
                  <div className="space-y-2">
                    <SummaryRow label="Gross value" value={calculation.grossTotal} />
                    <SummaryRow label="Line discounts" value={Math.max(0, calculation.discountTotal - Math.min(numberValue(discountTotal), calculation.discountTotal))} />
                  </div>
                  <div className="my-3 border-t border-zinc-800" />
                  <Field label="Additional discount"><NumberInput value={discountTotal} onChange={setDiscountTotal} min="0" placeholder="0.00" prefix="₹" /></Field>
                  <div className="mt-3 space-y-2"><SummaryRow label="Taxable value" value={calculation.subtotal} /><SummaryRow label="GST" value={calculation.taxTotal} />{calculation.roundOff !== 0 && <SummaryRow label="Round off" value={calculation.roundOff} />}</div>
                  <div className="mt-3 flex items-end justify-between border-t border-zinc-800 pt-3"><span className="text-xs font-bold text-white">Grand total</span><span className="text-xl font-black text-orange-400">{money(calculation.grandTotal)}</span></div>
                </div>

                {activeTab === "sale_invoice" && <div className="rounded-xl border border-zinc-800 bg-[#0b0c10] p-4"><div className="mb-3 flex items-center justify-between"><h3 className="text-sm font-bold">Payment</h3><button type="button" onClick={() => setAmountPaid(calculation.grandTotal ? String(calculation.grandTotal) : "")} className="text-[10px] font-bold text-orange-400 hover:text-orange-300">Pay in full</button></div><Field label="Received now"><NumberInput value={amountPaid} onChange={setAmountPaid} min="0" max={String(calculation.grandTotal)} placeholder="0.00" prefix="₹" /></Field><Field label="Payment mode"><select value={paymentMode} onChange={(event) => setPaymentMode(event.target.value)} className="field"><option value="cash">Cash</option><option value="upi">UPI</option><option value="card">Card</option><option value="bank_transfer">Bank transfer</option><option value="cheque">Cheque</option><option value="other">Other</option></select></Field><div className="mt-3 flex justify-between rounded-lg bg-zinc-900 px-3 py-2 text-xs"><span className="text-zinc-400">Balance due</span><span className="font-bold text-amber-300">{money(Math.max(0, calculation.grandTotal - numberValue(amountPaid)))}</span></div></div>}
              </div>
            </div>

            <div className="sticky bottom-0 flex flex-col gap-3 border-t border-zinc-800 bg-[#101218]/95 px-5 py-4 backdrop-blur sm:flex-row sm:items-center sm:justify-between sm:px-6">
              <p className="text-[10px] text-zinc-500">Press Ctrl + Enter to save</p>
              <div className="flex gap-2"><button type="button" onClick={() => setShowComposer(false)} className="rounded-xl border border-zinc-700 px-4 py-2.5 text-xs font-bold text-zinc-300 hover:bg-zinc-800">Cancel</button><button type="submit" disabled={saving || lineItems.length === 0} className="flex min-w-36 items-center justify-center gap-2 rounded-xl bg-orange-500 px-5 py-2.5 text-xs font-bold text-white hover:bg-orange-600 disabled:opacity-50">{saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}{saving ? "Saving…" : `Save ${labels[activeTab].singular}`}</button></div>
            </div>
          </form>
        </div>
      )}

      {previewLoading && <div className="fixed inset-0 z-50 grid place-items-center bg-black/70"><div className="rounded-xl bg-zinc-900 px-5 py-4 text-xs font-bold text-white"><Loader2 className="mr-2 inline h-4 w-4 animate-spin" />Preparing preview</div></div>}

      {preview && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-black/85 p-3 backdrop-blur-sm sm:p-6">
          <div className="mx-auto flex min-h-[calc(100vh-3rem)] max-w-7xl flex-col overflow-hidden rounded-2xl border border-zinc-800 bg-[#101218] text-white shadow-2xl">
            <div className="flex flex-col gap-3 border-b border-zinc-800 px-5 py-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="font-mono text-xs font-bold text-orange-400">{preview.docNumber}</p><h2 className="mt-1 text-lg font-bold">Print preview</h2></div><div className="flex flex-wrap gap-2"><div className="flex rounded-lg border border-zinc-700 p-1">{(["a4", "receipt"] as InvoiceFormat[]).map((format) => <button key={format} onClick={() => setPrintFormat(format)} className={`rounded-md px-3 py-1.5 text-[11px] font-bold ${printFormat === format ? "bg-orange-500 text-white" : "text-zinc-400"}`}>{format === "a4" ? "A4 invoice" : "80mm receipt"}</button>)}</div><button onClick={() => printHtml(previewHtml)} className="flex items-center gap-2 rounded-lg bg-orange-500 px-4 py-2 text-xs font-bold hover:bg-orange-600"><Printer className="h-4 w-4" />Print</button><button onClick={() => setPreview(null)} className="rounded-lg border border-zinc-700 p-2 text-zinc-400 hover:text-white"><X className="h-4 w-4" /></button></div></div>
            <div className="grid flex-1 gap-4 overflow-hidden p-4 lg:grid-cols-[15rem_1fr]"><div role="complementary" aria-label="Print summary" className="space-y-3 rounded-xl border border-zinc-800 bg-[#0b0c10] p-4 text-xs"><SummaryRow label="Total" value={preview.grandTotal} /><SummaryRow label="Received" value={preview.amountPaid} /><SummaryRow label="Balance due" value={preview.balanceDue} /><div className="border-t border-zinc-800 pt-3"><p className="text-[10px] uppercase text-zinc-500">Customer</p><p className="mt-1 font-bold text-white">{preview.party?.name ?? "Walk-in customer"}</p></div><p className="text-[11px] leading-relaxed text-zinc-500">This preview uses the exact document sent to the printer.</p></div><div className="min-h-[65vh] overflow-hidden rounded-xl bg-zinc-200 p-3"><iframe title={`${preview.docNumber} preview`} srcDoc={previewHtml} className="h-full min-h-[65vh] w-full rounded bg-white" /></div></div>
          </div>
        </div>
      )}

      <style jsx global>{`.field{width:100%;border-radius:.65rem;border:1px solid rgb(39 39 42);background:#101218;padding:.6rem .75rem;color:white;font-size:.75rem;outline:none}.field:focus{border-color:rgb(249 115 22)}.field::placeholder{color:rgb(82 82 91)}`}</style>
    </div>
  );
}

function Metric({ icon: Icon, label, value, tone = "orange" }: { icon: typeof FileText; label: string; value: string; tone?: "orange" | "amber" }) {
  return <div className="rounded-2xl border border-zinc-800 bg-[#12141c] p-4"><div className="flex items-center gap-3"><span className={`rounded-xl p-2 ${tone === "amber" ? "bg-amber-500/10 text-amber-400" : "bg-orange-500/10 text-orange-400"}`}><Icon className="h-4 w-4" /></span><div><p className="text-[10px] font-bold uppercase tracking-wider text-zinc-500">{label}</p><p className="mt-0.5 text-lg font-extrabold text-white">{value}</p></div></div></div>;
}

function Field({ label, required, children }: { label: string; required?: boolean; children: React.ReactNode }) {
  return <label className="block space-y-1.5 text-[10px] font-bold uppercase tracking-wider text-zinc-500"><span>{label}{required && <span className="text-orange-400"> *</span>}</span>{children}</label>;
}

function NumberInput({ value, onChange, prefix, ...props }: { value: string; onChange: (value: string) => void; prefix?: string } & Omit<React.InputHTMLAttributes<HTMLInputElement>, "value" | "onChange" | "type">) {
  return <div className="relative">{prefix && <span className="absolute left-3 top-2.5 text-xs text-zinc-500">{prefix}</span>}<input {...props} type="number" inputMode="decimal" value={value} onChange={(event) => onChange(event.target.value)} onFocus={(event) => event.currentTarget.select()} onWheel={(event) => event.currentTarget.blur()} className={`field text-right ${prefix ? "pl-7" : ""}`} /></div>;
}

function SummaryRow({ label, value }: { label: string; value: number }) {
  return <div className="flex justify-between text-xs"><span className="text-zinc-500">{label}</span><span className="font-semibold text-zinc-200">{money(value)}</span></div>;
}

function Status({ document, type }: { document: DocumentSummary; type: DocumentType }) {
  const label = document.status === "converted" ? "Converted" : type === "quotation" ? "Open" : type === "sale_return" ? "Issued" : document.paymentStatus;
  const color = label === "PAID" || label === "Converted" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-400" : label === "PARTIAL" ? "border-amber-500/30 bg-amber-500/10 text-amber-400" : label === "UNPAID" ? "border-rose-500/30 bg-rose-500/10 text-rose-400" : "border-sky-500/30 bg-sky-500/10 text-sky-400";
  return <span className={`rounded-full border px-2.5 py-1 text-[9px] font-bold uppercase ${color}`}>{label}</span>;
}
