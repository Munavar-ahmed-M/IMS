import {
  amountInWords,
  stateLabel,
  taxSummary,
  type InvoiceData,
} from "@/app/lib/gst";

export type InvoiceFormat = "a4" | "receipt";

const esc = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );

const money = (n: number) =>
  n.toLocaleString("en-IN", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });

const qtyFmt = (n: number) =>
  Number.isInteger(n)
    ? String(n)
    : n.toFixed(3).replace(/0+$/, "").replace(/\.$/, "");

const modeLabel = (m: string) =>
  ({
    cash: "Cash",
    upi: "UPI",
    card: "Card",
    bank_transfer: "Bank Transfer",
    cheque: "Cheque",
    other: "Other",
  })[m] ?? m;

function when(d: InvoiceData) {
  const documentDate = new Date(d.docDate);
  const createdAt = new Date(d.createdAt);
  const opts = { timeZone: d.business.timezone } as const;
  return {
    date: documentDate.toLocaleDateString("en-IN", {
      ...opts,
      day: "2-digit",
      month: "short",
      year: "numeric",
    }),
    time: createdAt.toLocaleTimeString("en-IN", {
      ...opts,
      hour: "2-digit",
      minute: "2-digit",
      hour12: true,
    }),
  };
}

/** Net payments per mode (refunds subtracted). */
function paymentLines(d: InvoiceData) {
  const m = new Map<string, number>();
  for (const p of d.payments) {
    m.set(
      p.mode,
      (m.get(p.mode) ?? 0) + (p.direction === "out" ? -p.amount : p.amount),
    );
  }
  return [...m.entries()].filter(([, v]) => Math.abs(v) > 0.001);
}

export function buildInvoiceHtml(
  d: InvoiceData,
  format: InvoiceFormat = "a4",
): string {
  return format === "receipt" ? receipt(d) : a4(d);
}

// ============================================================ A4 invoice

function a4(d: InvoiceData): string {
  const b = d.business;
  const showTax = b.gstEnabled;
  const isTaxInvoice = showTax && !!b.gstin;
  const title =
    d.docType === "quotation"
      ? "QUOTATION"
      : d.docType === "sale_return"
        ? "CREDIT NOTE"
        : isTaxInvoice
          ? "TAX INVOICE"
          : "INVOICE";
  const t = when(d);
  const sum = taxSummary(d.items, d.isInterstate);
  const cgst = sum.reduce((a, r) => a + r.cgst, 0);
  const sgst = sum.reduce((a, r) => a + r.sgst, 0);
  const igst = sum.reduce((a, r) => a + r.igst, 0);
  const pays = paymentLines(d);
  const cancelled = d.status === "cancelled";
  const supplyState = d.party?.state || b.state;
  const documentStatus =
    d.docType === "quotation"
      ? d.status === "converted"
        ? "CONVERTED"
        : "QUOTATION"
      : d.docType === "sale_return"
        ? "ISSUED"
        : d.paymentStatus;

  const itemRows = d.items
    .map(
      (i) => `<tr>
  <td class="c">${i.lineNo}</td>
  <td>${esc(i.itemName)}</td>
  ${showTax ? `<td class="c">${esc(i.hsnCode || "-")}</td>` : ""}
  <td class="r">${qtyFmt(i.qty)}${i.unitSymbol ? " " + esc(i.unitSymbol) : ""}</td>
  <td class="r">${money(i.unitPrice)}</td>
  <td class="r">${i.discountAmount > 0 ? money(i.discountAmount) : "-"}</td>
  ${showTax ? `<td class="r">${money(i.taxable)}</td><td class="c">${i.taxRatePct ? i.taxRatePct + "%" : "-"}</td>` : ""}
  <td class="r b">${money(i.lineTotal)}</td>
</tr>`,
    )
    .join("");

  const summaryRows = sum
    .map(
      (r) => `<tr>
  <td>${esc(r.hsn)}</td><td class="r">${money(r.taxable)}</td>
  ${
    d.isInterstate
      ? `<td class="c">${r.rate}%</td><td class="r">${money(r.igst)}</td>`
      : `<td class="c">${r.rate / 2}%</td><td class="r">${money(r.cgst)}</td><td class="c">${r.rate / 2}%</td><td class="r">${money(r.sgst)}</td>`
  }
  <td class="r b">${money(r.tax)}</td></tr>`,
    )
    .join("");

  const taxableSum = sum.reduce((a, r) => a + r.taxable, 0);

  return `<!doctype html><html><head><meta charset="utf-8">
<title>${esc(d.docNumber)}</title>
<style>
@page{size:A4;margin:10mm}
*{box-sizing:border-box}
body{margin:0;font-family:'Segoe UI',Arial,Helvetica,sans-serif;font-size:11px;color:#111;-webkit-print-color-adjust:exact;print-color-adjust:exact}
@media screen{body{padding:14px}}
.inv{border:1.5px solid #222;position:relative}
.hdr{display:flex;justify-content:space-between;gap:16px;padding:12px 14px;border-bottom:1.5px solid #222}
.biz{display:flex;gap:12px;align-items:flex-start}
.biz img{height:56px;max-width:110px;object-fit:contain}
.biz h1{margin:0 0 3px;font-size:20px;letter-spacing:.2px}
.biz p{margin:1px 0;color:#333;white-space:pre-line}
.ttl{text-align:right}
.ttl h2{margin:0 0 6px;font-size:18px;letter-spacing:2px;color:#c2410c}
.meta td{padding:1px 0 1px 10px;text-align:left}
.meta td:first-child{color:#555}
.two{display:flex;border-bottom:1.5px solid #222}
.two>div{flex:1;padding:8px 14px}
.two>div+div{border-left:1px solid #999}
.lbl{font-size:9.5px;text-transform:uppercase;letter-spacing:1px;color:#666;margin-bottom:3px}
.two p{margin:1px 0}
table{border-collapse:collapse;width:100%}
.items th{background:#f3f4f6;border-top:0;border-bottom:1.5px solid #222;padding:6px 6px;font-size:10px;text-transform:uppercase;letter-spacing:.4px}
.items td{padding:5px 6px;border-bottom:1px solid #ddd;vertical-align:top}
thead{display:table-header-group}
tr{page-break-inside:avoid}
.c{text-align:center}.r{text-align:right}.b{font-weight:600}
.sumwrap{padding:8px 14px;border-top:1.5px solid #222}
.sum th{background:#f3f4f6;border:1px solid #bbb;padding:4px 6px;font-size:9.5px;text-transform:uppercase}
.sum td{border:1px solid #ddd;padding:3px 6px}
.sum tfoot td{font-weight:700;background:#fafafa}
.bottom{display:flex;border-top:1.5px solid #222}
.bottom .l{flex:1.3;padding:10px 14px}
.bottom .rr{flex:1;border-left:1px solid #999}
.tot td{padding:4px 14px}
.tot tr.g td{border-top:1.5px solid #222;border-bottom:1.5px solid #222;font-size:14px;font-weight:700;background:#fff7ed;padding:8px 14px}
.words{font-weight:600;margin:2px 0 8px}
.stamp{display:inline-block;border:2px solid;padding:1px 10px;font-weight:700;letter-spacing:2px;border-radius:3px;transform:rotate(-4deg);margin-top:4px}
.PAID{color:#15803d}.PARTIAL{color:#b45309}.UNPAID{color:#b91c1c}
.terms{font-size:10px;color:#444;white-space:pre-line}
.sign{display:flex;justify-content:space-between;align-items:flex-end;padding:10px 14px;border-top:1.5px solid #222;min-height:70px}
.sign .box{text-align:center;font-size:10px}
.sign .line{border-top:1px solid #333;margin-top:34px;padding-top:3px;min-width:160px}
.foot{text-align:center;font-size:9.5px;color:#666;margin-top:6px}
.wm{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:96px;font-weight:800;color:rgba(185,28,28,.12);transform:rotate(-25deg);pointer-events:none}
</style></head><body>
<div class="inv">
${cancelled ? '<div class="wm">CANCELLED</div>' : ""}
<div class="hdr">
  <div class="biz">
    ${b.logoUrl ? `<img src="${esc(b.logoUrl)}" alt="">` : ""}
    <div>
      <h1>${esc(b.name)}</h1>
      ${b.address ? `<p>${esc(b.address)}</p>` : ""}
      ${b.state ? `<p>${esc(stateLabel(b.state))}</p>` : ""}
      ${b.phone || b.email ? `<p>${[b.phone && "Ph: " + esc(b.phone), b.email && esc(b.email)].filter(Boolean).join(" &nbsp;|&nbsp; ")}</p>` : ""}
      ${b.gstin ? `<p><b>GSTIN: ${esc(b.gstin)}</b></p>` : ""}
    </div>
  </div>
  <div class="ttl">
    <h2>${title}</h2>
    <table class="meta">
      <tr><td>Document No</td><td><b>${esc(d.docNumber)}</b></td></tr>
      <tr><td>Date</td><td>${t.date}</td></tr>
      ${d.dueDate ? `<tr><td>Due date</td><td>${new Date(d.dueDate).toLocaleDateString("en-IN", { day: "2-digit", month: "short", year: "numeric" })}</td></tr>` : ""}
      <tr><td>Time</td><td>${t.time}</td></tr>
      ${d.cashier ? `<tr><td>Billed by</td><td>${esc(d.cashier)}</td></tr>` : ""}
    </table>
  </div>
</div>

<div class="two">
  <div>
    <div class="lbl">Bill To</div>
    <p><b>${esc(d.party?.name ?? "Walk-in Customer")}</b></p>
    ${d.party?.billingAddress ? `<p>${esc(d.party.billingAddress)}</p>` : ""}
    ${d.party?.phone ? `<p>Ph: ${esc(d.party.phone)}</p>` : ""}
    ${d.party?.gstin ? `<p><b>GSTIN: ${esc(d.party.gstin)}</b></p>` : ""}
  </div>
  <div>
    ${
      showTax
        ? `<div class="lbl">Place of Supply</div><p><b>${esc(stateLabel(supplyState) || "-")}</b></p>
           <p>${d.isInterstate ? "Inter-state supply (IGST)" : "Intra-state supply (CGST + SGST)"}</p>`
        : `<div class="lbl">Payment</div>`
    }
    <p><span class="stamp ${d.paymentStatus}">${cancelled ? "CANCELLED" : documentStatus}</span></p>
    ${cancelled && d.cancelReason ? `<p>Reason: ${esc(d.cancelReason)}</p>` : ""}
  </div>
</div>

<table class="items">
<thead><tr>
  <th style="width:28px">#</th><th style="text-align:left">Item</th>
  ${showTax ? '<th style="width:64px">HSN/SAC</th>' : ""}
  <th style="width:62px">Qty</th><th style="width:66px">Rate</th><th style="width:60px">Disc.</th>
  ${showTax ? '<th style="width:74px">Taxable</th><th style="width:44px">GST</th>' : ""}
  <th style="width:82px">Amount</th>
</tr></thead>
<tbody>${itemRows}</tbody>
</table>

${
  showTax && d.taxTotal > 0
    ? `<div class="sumwrap"><table class="sum">
<thead><tr><th rowspan="2" style="text-align:left">HSN/SAC</th><th rowspan="2">Taxable Value</th>
${
  d.isInterstate
    ? '<th colspan="2">IGST</th>'
    : '<th colspan="2">CGST</th><th colspan="2">SGST</th>'
}
<th rowspan="2">Total Tax</th></tr>
<tr>${d.isInterstate ? "<th>Rate</th><th>Amount</th>" : "<th>Rate</th><th>Amount</th><th>Rate</th><th>Amount</th>"}</tr></thead>
<tbody>${summaryRows}</tbody>
<tfoot><tr><td>Total</td><td class="r">${money(taxableSum)}</td>
${
  d.isInterstate
    ? `<td></td><td class="r">${money(igst)}</td>`
    : `<td></td><td class="r">${money(cgst)}</td><td></td><td class="r">${money(sgst)}</td>`
}
<td class="r">${money(d.taxTotal)}</td></tr></tfoot></table></div>`
    : ""
}

<div class="bottom">
  <div class="l">
    <div class="lbl">Amount in words</div>
    <div class="words">${esc(amountInWords(d.grandTotal))}</div>
    ${
      pays.length
        ? `<div class="lbl">Payment received</div>${pays
            .map(([m, v]) => `<div>${modeLabel(m)}: <b>₹${money(v)}</b></div>`)
            .join("")}`
        : ""
    }
    ${d.balanceDue > 0 ? `<div style="margin-top:4px;color:#b91c1c"><b>Balance due: ₹${money(d.balanceDue)}</b></div>` : ""}
    ${d.notes ? `<div class="lbl" style="margin-top:8px">Notes</div><div class="terms">${esc(d.notes)}</div>` : ""}
  </div>
  <div class="rr">
    <table class="tot">
      <tr><td>${showTax ? "Taxable Value" : "Sub Total"}</td><td class="r">₹${money(showTax ? d.subtotal : d.subtotal)}</td></tr>
      ${showTax && !d.isInterstate && d.taxTotal > 0 ? `<tr><td>CGST</td><td class="r">₹${money(cgst)}</td></tr><tr><td>SGST</td><td class="r">₹${money(sgst)}</td></tr>` : ""}
      ${showTax && d.isInterstate && d.taxTotal > 0 ? `<tr><td>IGST</td><td class="r">₹${money(igst)}</td></tr>` : ""}
      ${d.roundOff !== 0 ? `<tr><td>Round off</td><td class="r">${d.roundOff > 0 ? "+" : "-"}₹${money(Math.abs(d.roundOff))}</td></tr>` : ""}
      <tr class="g"><td>Grand Total</td><td class="r">₹${money(d.grandTotal)}</td></tr>
      ${d.discountTotal > 0 ? `<tr><td colspan="2" class="c" style="color:#15803d;padding-top:6px">You saved ₹${money(d.discountTotal)}</td></tr>` : ""}
    </table>
  </div>
</div>

<div class="sign">
  <div class="terms" style="max-width:55%">
    ${d.terms ? `<div class="lbl">Terms &amp; Conditions</div>${esc(d.terms)}` : ""}
  </div>
  <div class="box"><div class="line">For ${esc(b.name)}<br>Authorised Signatory</div></div>
</div>
</div>
<div class="foot">This is a computer-generated invoice. Thank you for your business!</div>
</body></html>`;
}

// ============================================================ 80mm thermal receipt

function receipt(d: InvoiceData): string {
  const b = d.business;
  const showTax = b.gstEnabled;
  const t = when(d);
  const sum = taxSummary(d.items, d.isInterstate);
  const cgst = sum.reduce((a, r) => a + r.cgst, 0);
  const sgst = sum.reduce((a, r) => a + r.sgst, 0);
  const igst = sum.reduce((a, r) => a + r.igst, 0);
  const pays = paymentLines(d);

  const rows = d.items
    .map(
      (i) => `<div class="it"><div>${i.lineNo}. ${esc(i.itemName)}</div>
<div class="ln"><span>${qtyFmt(i.qty)}${i.unitSymbol ? " " + esc(i.unitSymbol) : ""} x ${money(i.unitPrice)}${showTax && i.hsnCode ? " &nbsp;HSN " + esc(i.hsnCode) : ""}${i.taxRatePct ? " &nbsp;GST " + i.taxRatePct + "%" : ""}</span><b>${money(i.lineTotal)}</b></div>
${i.discountAmount > 0 ? `<div class="ln sm"><span>Discount</span><span>-${money(i.discountAmount)}</span></div>` : ""}</div>`,
    )
    .join("");

  return `<!doctype html><html><head><meta charset="utf-8"><title>${esc(d.docNumber)}</title>
<style>
@page{size:80mm auto;margin:3mm}
*{box-sizing:border-box}
body{margin:0 auto;width:72mm;font-family:'Courier New',monospace;font-size:11px;color:#000;line-height:1.35}
@media screen{body{padding:8px 0}}
.c{text-align:center}.sm{font-size:10px;white-space:pre-line}
h1{font-size:15px;margin:2px 0;text-align:center}
hr{border:0;border-top:1px dashed #000;margin:5px 0}
.ln{display:flex;justify-content:space-between;gap:6px}
.it{margin-bottom:3px}
.big{font-size:14px;font-weight:700}
</style></head><body>
${b.logoUrl ? `<div class="c"><img src="${esc(b.logoUrl)}" style="max-height:44px;max-width:60mm" alt=""></div>` : ""}
<h1>${esc(b.name)}</h1>
<div class="c sm">${esc(b.address ?? "")}${b.state ? "<br>" + esc(stateLabel(b.state)) : ""}${b.phone ? "<br>Ph: " + esc(b.phone) : ""}${b.gstin ? "<br><b>GSTIN: " + esc(b.gstin) + "</b>" : ""}</div>
<hr>
<div class="c"><b>${d.docType === "quotation" ? "QUOTATION" : d.docType === "sale_return" ? "CREDIT NOTE" : showTax && b.gstin ? "TAX INVOICE" : "INVOICE"}</b>${d.status === "cancelled" ? "<br><b>*** CANCELLED ***</b>" : ""}</div>
<div class="ln"><span>No: <b>${esc(d.docNumber)}</b></span><span>${t.date}</span></div>
<div class="ln"><span>${d.cashier ? "By: " + esc(d.cashier) : ""}</span><span>${t.time}</span></div>
${d.party ? `<div>Cust: ${esc(d.party.name)}${d.party.phone ? " (" + esc(d.party.phone) + ")" : ""}</div>${d.party.gstin ? `<div>GSTIN: ${esc(d.party.gstin)}</div>` : ""}` : ""}
<hr>
${rows}
<hr>
<div class="ln"><span>${showTax ? "Taxable" : "Sub total"}</span><span>${money(d.subtotal)}</span></div>
${showTax && d.taxTotal > 0 ? (d.isInterstate ? `<div class="ln"><span>IGST</span><span>${money(igst)}</span></div>` : `<div class="ln"><span>CGST</span><span>${money(cgst)}</span></div><div class="ln"><span>SGST</span><span>${money(sgst)}</span></div>`) : ""}
${d.roundOff !== 0 ? `<div class="ln"><span>Round off</span><span>${d.roundOff > 0 ? "+" : "-"}${money(Math.abs(d.roundOff))}</span></div>` : ""}
<hr>
<div class="ln big"><span>TOTAL</span><span>₹${money(d.grandTotal)}</span></div>
<div class="sm">${esc(amountInWords(d.grandTotal))}</div>
<hr>
${pays.map(([m, v]) => `<div class="ln"><span>${modeLabel(m)}</span><span>${money(v)}</span></div>`).join("")}
${d.balanceDue > 0 ? `<div class="ln"><b>BALANCE DUE</b><b>${money(d.balanceDue)}</b></div>` : ""}
${d.discountTotal > 0 ? `<div class="c sm">You saved ₹${money(d.discountTotal)}</div>` : ""}
${d.terms ? `<hr><div class="sm">${esc(d.terms)}</div>` : ""}
<hr>
<div class="c sm">Thank you! Visit again.</div>
</body></html>`;
}

// ============================================================ print helper

/**
 * Prints the given HTML in a hidden iframe, so only the invoice is printed
 * (never the dashboard around it) and no pop-up blocker gets involved.
 */
export function printHtml(html: string) {
  const iframe = document.createElement("iframe");
  iframe.style.cssText =
    "position:fixed;right:0;bottom:0;width:0;height:0;border:0;visibility:hidden";
  document.body.appendChild(iframe);

  const win = iframe.contentWindow!;
  let printed = false;
  const go = () => {
    if (printed) return;
    printed = true;
    win.focus();
    win.print();
    setTimeout(() => iframe.remove(), 60_000);
  };

  iframe.onload = () => setTimeout(go, 150); // let a logo image finish loading
  win.document.open();
  win.document.write(html);
  win.document.close();
  setTimeout(go, 1200); // fallback if onload never fires
}
