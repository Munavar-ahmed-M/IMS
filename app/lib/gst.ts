/**
 * Pure billing helpers shared by the POS screen (live preview), the checkout
 * API (source of truth) and the invoice printer. No server-only imports here,
 * so it is safe to use in client components.
 *
 * Money maths is done in integer paise to avoid floating point drift.
 *
 * Column meaning (matches Document / DocumentItem in schema.prisma):
 *   DocumentItem.discountAmount = line discount + share of bill discount
 *   DocumentItem.taxAmount      = GST on the line
 *   DocumentItem.lineTotal      = taxable value + GST   (what the customer pays for the line)
 *   Document.subtotal           = sum of taxable values (after discounts, before GST)
 *   Document.grandTotal         = subtotal + taxTotal + roundOff
 */

export const round2 = (n: number) =>
  Math.round((n + Number.EPSILON) * 100) / 100;
const toP = (n: number) => Math.round((n + Number.EPSILON) * 100);
const clamp = (n: number, lo: number, hi: number) =>
  Math.min(hi, Math.max(lo, Number.isFinite(n) ? n : 0));

// ---------------------------------------------------------------- types

export interface CalcLineInput {
  qty: number;
  unitPrice: number;
  discountPct?: number;
  taxRatePct?: number;
  priceIncludesTax?: boolean;
}

export interface BillDiscount {
  type: "amount" | "percent";
  value: number;
}

export interface CalcLine {
  gross: number;
  discountAmount: number;
  taxable: number;
  taxAmount: number;
  lineTotal: number;
}

export interface CalcResult {
  lines: CalcLine[];
  grossTotal: number;
  discountTotal: number;
  subtotal: number; // taxable value
  taxTotal: number;
  roundOff: number;
  grandTotal: number;
}

export interface InvoiceItem {
  lineNo: number;
  itemName: string;
  hsnCode: string | null;
  qty: number;
  unitSymbol: string | null;
  unitPrice: number;
  discountPct: number;
  discountAmount: number;
  taxRatePct: number;
  taxAmount: number;
  lineTotal: number;
  taxable: number;
}

export interface InvoiceData {
  id: string;
  docType: string;
  docNumber: string;
  docDate: string;
  dueDate: string | null;
  createdAt: string;
  status: string;
  paymentStatus: "PAID" | "PARTIAL" | "UNPAID";
  isInterstate: boolean;
  notes: string | null;
  terms: string | null;
  cancelReason: string | null;
  subtotal: number;
  discountTotal: number;
  taxTotal: number;
  roundOff: number;
  grandTotal: number;
  amountPaid: number;
  balanceDue: number;
  cashier: string | null;
  business: {
    name: string;
    phone: string | null;
    email: string | null;
    gstin: string | null;
    address: string | null;
    state: string | null;
    logoUrl: string | null;
    gstEnabled: boolean;
    timezone: string;
  };
  party: {
    id: string;
    name: string;
    phone: string | null;
    gstin: string | null;
    billingAddress: string | null;
    state: string | null;
  } | null;
  items: InvoiceItem[];
  payments: {
    mode: string;
    amount: number;
    direction: string;
    referenceNo: string | null;
    paidAt: string;
  }[];
}

// ---------------------------------------------------------------- calculator

export function calcBill(
  lines: CalcLineInput[],
  opts: { billDiscount?: BillDiscount | null; roundOff?: boolean } = {},
): CalcResult {
  const base = lines.map((l) => {
    const grossP = Math.round(l.qty * toP(l.unitPrice));
    const discP = Math.min(
      grossP,
      Math.round((grossP * clamp(l.discountPct ?? 0, 0, 100)) / 100),
    );
    return { grossP, discP, afterP: grossP - discP };
  });

  const sumAfter = base.reduce((a, b) => a + b.afterP, 0);
  const bd = opts.billDiscount;
  let billDiscP = 0;
  if (bd && bd.value > 0 && sumAfter > 0) {
    billDiscP =
      bd.type === "percent"
        ? Math.round((sumAfter * clamp(bd.value, 0, 100)) / 100)
        : Math.min(toP(bd.value), sumAfter);
  }

  let remaining = billDiscP;
  let grossT = 0,
    discT = 0,
    taxableT = 0,
    taxT = 0;

  const out: CalcLine[] = base.map((b, i) => {
    let share =
      i === base.length - 1
        ? remaining
        : sumAfter > 0
          ? Math.round((billDiscP * b.afterP) / sumAfter)
          : 0;
    share = Math.max(0, Math.min(share, b.afterP, remaining));
    remaining -= share;

    const netP = b.afterP - share;
    const rate = clamp(lines[i].taxRatePct ?? 0, 0, 100);
    let taxableP: number, taxP: number;
    if (lines[i].priceIncludesTax && rate > 0) {
      taxableP = Math.round((netP * 100) / (100 + rate));
      taxP = netP - taxableP;
    } else {
      taxableP = netP;
      taxP = Math.round((netP * rate) / 100);
    }

    grossT += b.grossP;
    discT += b.discP + share;
    taxableT += taxableP;
    taxT += taxP;

    return {
      gross: b.grossP / 100,
      discountAmount: (b.discP + share) / 100,
      taxable: taxableP / 100,
      taxAmount: taxP / 100,
      lineTotal: (taxableP + taxP) / 100,
    };
  });

  const totalP = taxableT + taxT;
  const grandP = opts.roundOff ? Math.round(totalP / 100) * 100 : totalP;

  return {
    lines: out,
    grossTotal: grossT / 100,
    discountTotal: discT / 100,
    subtotal: taxableT / 100,
    taxTotal: taxT / 100,
    roundOff: (grandP - totalP) / 100,
    grandTotal: grandP / 100,
  };
}

// ---------------------------------------------------------------- GST helpers

export function splitGst(tax: number, interstate: boolean) {
  if (interstate) return { cgst: 0, sgst: 0, igst: round2(tax) };
  const cgst = round2(tax / 2);
  return { cgst, sgst: round2(tax - cgst), igst: 0 };
}

export interface TaxSummaryRow {
  hsn: string;
  rate: number;
  taxable: number;
  tax: number;
  cgst: number;
  sgst: number;
  igst: number;
}

export function taxSummary(
  items: {
    hsnCode: string | null;
    taxRatePct: number;
    taxAmount: number;
    lineTotal: number;
  }[],
  interstate: boolean,
): TaxSummaryRow[] {
  const map = new Map<string, TaxSummaryRow>();
  for (const it of items) {
    const hsn = it.hsnCode || "-";
    const key = `${hsn}|${it.taxRatePct}`;
    const row = map.get(key) ?? {
      hsn,
      rate: it.taxRatePct,
      taxable: 0,
      tax: 0,
      cgst: 0,
      sgst: 0,
      igst: 0,
    };
    row.taxable = round2(row.taxable + (it.lineTotal - it.taxAmount));
    row.tax = round2(row.tax + it.taxAmount);
    map.set(key, row);
  }
  const rows = [...map.values()];
  for (const r of rows) Object.assign(r, splitGst(r.tax, interstate));
  return rows.sort((a, b) => a.hsn.localeCompare(b.hsn) || a.rate - b.rate);
}

const STATE_CODES: Record<string, string> = {
  "Jammu and Kashmir": "01",
  "Himachal Pradesh": "02",
  Punjab: "03",
  Chandigarh: "04",
  Uttarakhand: "05",
  Haryana: "06",
  Delhi: "07",
  Rajasthan: "08",
  "Uttar Pradesh": "09",
  Bihar: "10",
  Sikkim: "11",
  "Arunachal Pradesh": "12",
  Nagaland: "13",
  Manipur: "14",
  Mizoram: "15",
  Tripura: "16",
  Meghalaya: "17",
  Assam: "18",
  "West Bengal": "19",
  Jharkhand: "20",
  Odisha: "21",
  Chhattisgarh: "22",
  "Madhya Pradesh": "23",
  Gujarat: "24",
  "Dadra and Nagar Haveli and Daman and Diu": "26",
  Maharashtra: "27",
  Karnataka: "29",
  Goa: "30",
  Lakshadweep: "31",
  Kerala: "32",
  "Tamil Nadu": "33",
  Puducherry: "34",
  "Andaman and Nicobar Islands": "35",
  Telangana: "36",
  "Andhra Pradesh": "37",
  Ladakh: "38",
};

const normKey = (s?: string | null) =>
  (s ?? "").toLowerCase().replace(/[^a-z]/g, "");
const STATE_BY_KEY = new Map(
  Object.entries(STATE_CODES).map(([name, code]) => [
    normKey(name),
    { name, code },
  ]),
);
STATE_BY_KEY.set("orissa", { name: "Odisha", code: "21" });
STATE_BY_KEY.set("pondicherry", { name: "Puducherry", code: "34" });

export function stateLabel(state?: string | null): string {
  if (!state) return "";
  const hit = STATE_BY_KEY.get(normKey(state));
  return hit ? `${hit.name} (${hit.code})` : state;
}

/** Interstate only when both states are known and differ. */
export function isInterstateSupply(
  businessState?: string | null,
  partyState?: string | null,
) {
  const a =
    STATE_BY_KEY.get(normKey(businessState))?.code ?? normKey(businessState);
  const b = STATE_BY_KEY.get(normKey(partyState))?.code ?? normKey(partyState);
  return !!a && !!b && a !== b;
}

// ---------------------------------------------------------------- amount in words (Indian system)

const ONES = [
  "",
  "One",
  "Two",
  "Three",
  "Four",
  "Five",
  "Six",
  "Seven",
  "Eight",
  "Nine",
  "Ten",
  "Eleven",
  "Twelve",
  "Thirteen",
  "Fourteen",
  "Fifteen",
  "Sixteen",
  "Seventeen",
  "Eighteen",
  "Nineteen",
];
const TENS = [
  "",
  "",
  "Twenty",
  "Thirty",
  "Forty",
  "Fifty",
  "Sixty",
  "Seventy",
  "Eighty",
  "Ninety",
];

const below100 = (n: number) =>
  n < 20
    ? ONES[n]
    : TENS[Math.floor(n / 10)] + (n % 10 ? " " + ONES[n % 10] : "");
const below1000 = (n: number) =>
  [
    n >= 100 ? ONES[Math.floor(n / 100)] + " Hundred" : "",
    n % 100 ? below100(n % 100) : "",
  ]
    .filter(Boolean)
    .join(" ");

function intWords(n: number): string {
  if (n === 0) return "Zero";
  const parts: string[] = [];
  const cr = Math.floor(n / 1e7);
  n %= 1e7;
  const lk = Math.floor(n / 1e5);
  n %= 1e5;
  const th = Math.floor(n / 1e3);
  n %= 1e3;
  if (cr) parts.push(intWords(cr) + " Crore");
  if (lk) parts.push(below100(lk) + " Lakh");
  if (th) parts.push(below100(th) + " Thousand");
  if (n) parts.push(below1000(n));
  return parts.join(" ");
}

export function amountInWords(amount: number): string {
  const a = Math.abs(round2(amount));
  const rupees = Math.floor(a);
  const paise = Math.round((a - rupees) * 100);
  let s = `Rupees ${intWords(rupees)}`;
  if (paise) s += ` and ${below100(paise)} Paise`;
  return s + " Only";
}
