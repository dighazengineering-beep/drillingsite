import { buildLines, roundDiv, type BuiltLine, type QuoteTemplate } from "./quoteLines";

export interface QField { key: string; label: string; type: "text" | "number" | "select" | "textarea" | "date"; options?: string[]; hint?: string; unit?: string; required?: boolean }
export interface QItem { description: string; unit: string; qty: number; rate: number; qtyField?: string }
export interface QuoteSpec { title: string; fields: QField[]; items: QItem[]; scope: string[]; terms: string[]; payment: string[]; warranty: string; validDays: number; depositPct: number; vat: boolean }

const t = (x: unknown, n: number) => String(x ?? "").replace(/\s+/g, " ").trim().slice(0, n);
const n0 = (x: unknown) => { const v = Number(String(x ?? "").replace(/[^\d.\-]/g, "")); return Number.isFinite(v) ? v : 0; };
const list = (x: unknown, max: number, len: number) => (Array.isArray(x) ? x.map((v) => t(v, len)).filter(Boolean).slice(0, max) : []);

/** Whatever the AI sends is cleaned here: only known shapes, trimmed, limited. */
export function cleanSpec(raw: unknown, title: string): QuoteSpec {
  const r = (raw && typeof raw === "object" ? raw : {}) as Record<string, any>;
  const seen = new Set<string>();
  const fields: QField[] = (Array.isArray(r.fields) ? r.fields : []).slice(0, 16).map((f: any, i: number) => {
    let key = t(f?.key, 30).toLowerCase().replace(/[^a-z0-9_]/g, "_") || `field_${i + 1}`; while (seen.has(key)) key += "_";
    seen.add(key);
    const type = ["text", "number", "select", "textarea", "date"].includes(f?.type) ? f.type : "text";
    const options = type === "select" ? list(f?.options, 12, 60) : undefined;
    return { key, label: t(f?.label, 70) || key, type: type === "select" && !options?.length ? "text" : type, ...(options?.length ? { options } : {}), ...(t(f?.hint, 120) ? { hint: t(f?.hint, 120) } : {}), ...(t(f?.unit, 12) ? { unit: t(f?.unit, 12) } : {}), required: !!f?.required } as QField;
  }).filter((f: QField) => f.label);
  const items: QItem[] = (Array.isArray(r.items) ? r.items : []).slice(0, 30).map((x: any) => {
    const qf = t(x?.qtyField, 30).toLowerCase().replace(/[^a-z0-9_]/g, "_");
    return { description: t(x?.description, 220), unit: t(x?.unit, 12) || "No.", qty: Math.max(0, n0(x?.qty)) || 1, rate: Math.max(0, Math.round(n0(x?.rate))), ...(qf && seen.has(qf) ? { qtyField: qf } : {}) };
  }).filter((x: QItem) => x.description);
  return {
    title: t(r.title, 90) || title, fields, items,
    scope: list(r.scope, 8, 500), terms: list(r.terms, 14, 300), payment: list(r.payment, 8, 300), warranty: t(r.warranty, 400),
    validDays: Math.min(90, Math.max(1, Math.round(n0(r.validDays)) || 30)), depositPct: Math.min(100, Math.max(0, Math.round(n0(r.depositPct)) || 50)), vat: r.vat !== false,
  };
}

/** A plain starting point, used only when the AI could not be reached: the admin edits it on the screen. */
export function genericSpec(title: string): QuoteSpec {
  return cleanSpec({
    title, fields: [{ key: "site", label: "Site / location of the works", type: "text", required: true }, { key: "description", label: "Short description of the works", type: "textarea", required: true }, { key: "size", label: "Size or extent of the works", type: "text" }, { key: "start", label: "Expected start date", type: "date" }],
    items: [{ description: "Materials and supplies as described", unit: "Ls", qty: 1, rate: 100000 }, { description: "Labour and installation", unit: "Ls", qty: 1, rate: 50000 }, { description: "Transport and delivery to site", unit: "Ls", qty: 1, rate: 15000 }],
    scope: ["The works will be carried out as described in this quotation."], terms: ["This quotation is valid for the period stated.", "Prices are in Kenya Shillings (KSh).", "Any variation to the scope will be priced separately and agreed in writing before it is done."],
    payment: ["A deposit is payable to start the works.", "The balance is payable on completion."], warranty: "Workmanship is guaranteed for 12 months from completion.", validDays: 30, depositPct: 50, vat: true,
  }, title);
}

const ONES = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen", "sixteen", "seventeen", "eighteen", "nineteen"];
const TENS = ["", "", "twenty", "thirty", "forty", "fifty", "sixty", "seventy", "eighty", "ninety"];
function below1000(n: number): string { const h = Math.floor(n / 100), r = n % 100; const rest = r < 20 ? ONES[r]! : TENS[Math.floor(r / 10)]! + (r % 10 ? "-" + ONES[r % 10] : ""); return [h ? ONES[h] + " hundred" : "", h && rest ? "and" : "", rest].filter(Boolean).join(" "); }
export function shillingsInWords(n: number): string {
  if (n === 0) return "Zero Kenya shillings only";
  const parts: string[] = []; let rem = n;
  for (const [v, name] of [[1_000_000_000, "billion"], [1_000_000, "million"], [1000, "thousand"]] as const) { const q = Math.floor(rem / v); if (q) { parts.push(`${below1000(q)} ${name}`); rem -= q * v; } }
  if (rem) parts.push((parts.length && rem < 100 ? "and " : "") + below1000(rem));
  const s = parts.join(" ").replace(/\s+/g, " ").trim();
  return `${s.charAt(0).toUpperCase()}${s.slice(1)} Kenya ${n === 1 ? "shilling" : "shillings"} only`;
}

export interface MadeQuote { lines: BuiltLine[]; subtotal: number; vat: number; total: number }
/** The lines of the quote, built so that they add up to the total typed in, exactly, in whole shillings. With VAT, the total includes 16% VAT and the lines add up to the amount before VAT. */
export function buildCustom(items: QItem[], total: number, withVat: boolean): MadeQuote {
  if (!Number.isInteger(total) || total < 1) throw new Error("Enter the total cost in whole shillings.");
  const lines: QuoteTemplate["lines"] = [];
  for (const it of items) {
    const d = it.description.trim(); if (!d) continue;
    let qty = it.qty, unit = it.unit || "No.", desc = d;
    if (!(qty > 0)) continue;
    if (!Number.isInteger(qty)) { desc = `${d} (${qty} ${unit})`; qty = 1; unit = "Ls"; }      // whole quantities only, so Qty x Rate = Amount is exact on every line
    lines.push({ kind: "line", description: desc, unit, qty: { mode: "fixed", n: qty }, rate: Math.max(1, Math.round(it.rate) || 1000) });
  }
  if (!lines.length) throw new Error("Add at least one item.");
  if (!lines.some((l) => l.kind === "line" && l.qty.mode === "fixed" && l.qty.n === 1)) {
    const base = lines.reduce((a, l) => a + (l.qty.mode === "fixed" ? l.qty.n : 0) * l.rate, 0);
    lines.push({ kind: "line", description: "Transport, labour and site supervision", unit: "Ls", qty: { mode: "fixed", n: 1 }, rate: Math.max(1, roundDiv(base, 10)) });
  }
  const subtotal = withVat ? roundDiv(total * 25, 29) : total, vat = total - subtotal;
  const built = buildLines({ id: "custom", name: "custom", needsDepth: false, lines, footer: "" }, 0, "", subtotal);
  if (!built) throw new Error("The total is too small for these items. Raise the total or remove some items.");
  if (withVat && Math.abs(vat - 0.16 * subtotal) > 1) throw new Error("VAT could not be split exactly.");
  const out: BuiltLine[] = [...built.lines];
  if (withVat) out.push({ kind: "sum", sn: null, description: "SUBTOTAL (excluding VAT)", unit: "", qty: null, rate: null, amount: subtotal, rateOnly: false }, { kind: "sum", sn: null, description: "VAT (16%)", unit: "", qty: null, rate: null, amount: vat, rateOnly: false }, { kind: "sum", sn: null, description: "TOTAL (including VAT)", unit: "", qty: null, rate: null, amount: total, rateOnly: false });
  const check = built.lines.reduce((a, l) => a + (l.amount ?? 0), 0);
  if (check !== subtotal) throw new Error("The lines do not add up to the total.");
  return { lines: out, subtotal, vat, total };
}

export function termsText(spec: QuoteSpec, total: number, validDays: number, depositPct: number): string {
  const dep = roundDiv(total * depositPct, 100);
  const k = (n: number) => `KSh ${String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",")}`;
  const out: string[] = [`Amount in words: ${shillingsInWords(total)}.`, ""];
  if (spec.scope.length) out.push("SCOPE OF WORK", ...spec.scope.map((s, i) => `${i + 1}. ${s}`), "");
  out.push("PAYMENT TERMS", ...(depositPct > 0 && depositPct < 100 ? [`Deposit of ${depositPct}% (${k(dep)}) is payable to confirm the order; the balance of ${k(total - dep)} as agreed below.`] : []), ...spec.payment.map((s, i) => `${i + 1}. ${s}`), "");
  if (spec.warranty) out.push("WARRANTY", spec.warranty, "");
  out.push("TERMS AND CONDITIONS", ...spec.terms.map((s, i) => `${i + 1}. ${s}`), `${spec.terms.length + 1}. This quotation is valid for ${validDays} days from its date.`);
  return out.join("\n");
}
