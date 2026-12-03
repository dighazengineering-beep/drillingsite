import { Router, type Request } from "express";
import crypto from "node:crypto";
import { pool } from "@workspace/db";
import { isAdminKey } from "../lib/adminAuth";
import { claude, parseJson, claudeReady } from "../lib/claude";
import { ensureTable, nextStepText } from "./quotes";
import { cleanSpec, genericSpec, buildCustom, termsText, type QuoteSpec, type QItem } from "../lib/customQuote";

const router = Router();
const admin = (req: Request) => isAdminKey(req.header("x-admin-key"));
const keyOf = (type: string) => type.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().slice(0, 80);

let ready: Promise<void> | null = null;
const table = () => (ready ??= pool.query("CREATE TABLE IF NOT EXISTS custom_quote_specs (type_key TEXT PRIMARY KEY, title TEXT NOT NULL, spec JSONB NOT NULL, sources JSONB NOT NULL DEFAULT '[]', updated_at TIMESTAMPTZ NOT NULL DEFAULT now())").then(() => undefined));

const SYSTEM = `You are a quantity surveyor and estimator in Kenya who writes professional quotations for a Kenyan engineering and construction company. You design the full layout of a quotation for the type of work you are given, the way Kenyan contractors really write it: Kenya Shillings (KSh), VAT 16% where it applies, Kenyan trade terms, units and materials (for example bags of cement, tonnes of ballast, litres, metres, square metres, "No." for pieces, "Ls" for lump sum), and local regulations where relevant (for example NCA, NEMA, WRA, KEBS, Kenya Power, EPRA). Return JSON only, no commentary.`;

/** Asks the free AI (Gemini with Google search, then without) for a complete sample quotation structure for this type of work. */
async function sampleFor(type: string): Promise<{ spec: QuoteSpec; sources: { url: string; title: string }[]; fallback: boolean }> {
  const ask = `Type of quotation: "${type}".
Look up how real Kenyan quotations for this work are written, then design a complete sample. Return exactly this JSON:
{"title":"quotation title","fields":[{"key":"snake_case","label":"question to ask the client or site","type":"text|number|select|textarea|date","options":["only for select"],"unit":"for number fields","hint":"short help","required":true}],
"items":[{"description":"full line item wording","unit":"No.|m|m2|Ls|bags|tonnes|kg|litres|trips|days","qty":1,"rate":0,"qtyField":"key of a number field that sets this quantity, or omit"}],
"scope":["paragraphs describing the scope of work"],"terms":["terms and conditions, Kenyan practice"],"payment":["payment terms"],"warranty":"warranty wording","validDays":30,"depositPct":50,"vat":true}
Rules: 8 to 14 fields: only the details a contractor truly needs from the client to price this work (site, size or area, materials or specification, access, power or water availability, timing and so on). 8 to 20 items covering everything such a quotation lists (materials, labour, transport, equipment, testing, permits, supervision, as relevant), each with a typical current Kenyan unit rate in whole KSh in "rate" (an estimate; the company will set its own total). Put a lump-sum "Ls" item with qty 1 for labour. Use "qtyField" when an item's quantity follows a number field. Do not invent company names, registration numbers or prices of other companies.`;
  try {
    const out = await claude({ free: true, search: 3, maxTokens: 6000, system: SYSTEM, messages: [{ role: "user", content: ask }] });
    const spec = cleanSpec(parseJson<unknown>(out.text), type);
    if (spec.items.length >= 3 && spec.fields.length >= 2) return { spec, sources: out.sources.slice(0, 6), fallback: false };
  } catch (e) { console.warn("[quote-sample]", String((e as Error).message).slice(0, 160)); }
  return { spec: genericSpec(type), sources: [], fallback: true };
}

router.get("/admin/custom-quotes/specs", async (req, res) => {
  if (!admin(req)) return void res.status(403).json({ error: "Admin only" });
  await table(); res.json((await pool.query("SELECT type_key AS \"typeKey\", title FROM custom_quote_specs ORDER BY title")).rows);
});

router.post("/admin/custom-quotes/sample", async (req, res) => {
  if (!admin(req)) return void res.status(403).json({ error: "Admin only" });
  const type = String(req.body?.type ?? "").replace(/\s+/g, " ").trim().slice(0, 90);
  if (type.length < 3) return void res.status(400).json({ error: "Type the kind of quotation, for example “Fencing quotation”." });
  await table();
  const k = keyOf(type);
  if (!req.body?.fresh) { const r = (await pool.query("SELECT spec, sources FROM custom_quote_specs WHERE type_key=$1", [k])).rows[0]; if (r) return void res.json({ spec: r.spec, sources: r.sources, saved: true }); }
  if (!claudeReady()) return void res.status(503).json({ error: "No free AI key is set on the server yet." });
  const s = await sampleFor(type);
  // kept at once, so the same type opens instantly next time
  if (!s.fallback) await pool.query("INSERT INTO custom_quote_specs (type_key, title, spec, sources) VALUES ($1,$2,$3,$4) ON CONFLICT (type_key) DO UPDATE SET title=$2, spec=$3, sources=$4, updated_at=now()", [k, s.spec.title, JSON.stringify(s.spec), JSON.stringify(s.sources)]);
  res.json({ spec: s.spec, sources: s.sources, fallback: s.fallback, saved: !s.fallback });
});

router.put("/admin/custom-quotes/spec", async (req, res) => {
  if (!admin(req)) return void res.status(403).json({ error: "Admin only" });
  const type = String(req.body?.type ?? "").trim().slice(0, 90); if (!type) return void res.status(400).json({ error: "No type" });
  await table(); const spec = cleanSpec(req.body?.spec, type);
  await pool.query("INSERT INTO custom_quote_specs (type_key, title, spec, sources) VALUES ($1,$2,$3,$4) ON CONFLICT (type_key) DO UPDATE SET title=$2, spec=$3, sources=$4, updated_at=now()", [keyOf(type), spec.title, JSON.stringify(spec), JSON.stringify(req.body?.sources ?? [])]);
  res.json({ ok: true, spec });
});

router.delete("/admin/custom-quotes/spec", async (req, res) => {
  if (!admin(req)) return void res.status(403).json({ error: "Admin only" });
  await table(); await pool.query("DELETE FROM custom_quote_specs WHERE type_key=$1", [keyOf(String(req.query.type ?? ""))]); res.json({ ok: true });
});

/** Makes the quotation: the total is the one typed in; the lines are split so they add up to it exactly. It is saved with the other quotes, so its PDF link and page work like theirs. */
router.post("/admin/custom-quotes/make", async (req, res) => {
  if (!admin(req)) return void res.status(403).json({ error: "Admin only" });
  try {
    await ensureTable();
    const b = req.body ?? {};
    const type = String(b.type ?? "").trim().slice(0, 90);
    const spec = cleanSpec(b.spec, type);
    const name = String(b.name ?? "").trim().slice(0, 100), phone = String(b.phone ?? "").replace(/[^\d]/g, "").slice(0, 15);
    if (!name) return void res.status(400).json({ error: "Enter the client's name." });
    const total = Math.round(Number(String(b.total ?? "").replace(/[^\d.]/g, "")));
    const missing = spec.fields.filter((f) => f.required && !String(b.values?.[f.key] ?? "").trim()).map((f) => f.label);
    if (missing.length) return void res.status(400).json({ error: `Fill in: ${missing.slice(0, 4).join(", ")}` });
    const items: QItem[] = (Array.isArray(b.items) ? b.items : []).map((x: any) => ({ description: String(x?.description ?? ""), unit: String(x?.unit ?? "No."), qty: Number(x?.qty) || 0, rate: Math.round(Number(x?.rate) || 0) }));
    const made = buildCustom(items, total, !!b.vat);
    const valid = Math.min(90, Math.max(1, Math.round(Number(b.validDays) || spec.validDays)));
    const dep = Math.min(100, Math.max(0, Math.round(Number(b.depositPct ?? spec.depositPct))));
    const details = spec.fields.map((f) => [f.label, String(b.values?.[f.key] ?? "").trim()] as const).filter(([, v]) => v).map(([l, v]) => `${l}: ${v}`).join("\n");
    const footer = termsText(spec, total, valid, dep);
    const r = await pool.query(
      `INSERT INTO quotes (token,name,phone,kind,item,casing,depth,rate,total,deposit_pct,note,valid_days,lines,footer,custom_price,next_step,size,source) VALUES ($1,$2,$3,'service',$4,'',0,0,$5,$6,$7,$8,$9,$10,true,$11,'','custom') RETURNING id, token`,
      [crypto.randomBytes(12).toString("hex"), name, phone, spec.title.slice(0, 160), total, Math.max(1, dep), details.slice(0, 1500), valid, JSON.stringify(made.lines), footer, await nextStepText()]);
    res.json({ ...r.rows[0], subtotal: made.subtotal, vat: made.vat, total: made.total, lines: made.lines });
  } catch (e) { res.status(400).json({ error: (e as Error).message || "Could not make the quotation." }); }
});

/** "Write for me": a short piece of text for one box on a form, from the free AI. Uses only the facts it is given. */
router.post("/admin/ai-assist", async (req, res) => {
  if (!admin(req)) return void res.status(403).json({ error: "Admin only" });
  const b = req.body ?? {};
  const label = String(b.label ?? "").slice(0, 120), hint = String(b.hint ?? "").slice(0, 200), ctx = String(b.context ?? "").slice(0, 1800), draft = String(b.draft ?? "").slice(0, 1500);
  if (!label) return void res.status(400).json({ error: "No field" });
  if (!claudeReady()) return void res.status(503).json({ error: "No free AI key is set on the server yet." });
  try {
    const out = await claude({ free: true, maxTokens: 500, system: "You help a Kenyan engineering company (Dighaz Engineering Limited) fill in forms for quotations and reports. Write only the text for the one box you are asked about: plain, professional English, 1 to 4 short sentences, ready to paste. Use only the facts given; never invent names, numbers, prices, dates or measurements. If a draft is given, improve it and keep its facts. Return the text only, with no quotes or labels.", messages: [{ role: "user", content: `Box: "${label}"${hint ? ` (${hint})` : ""}\nWhat the form already says:\n${ctx || "nothing yet"}\n${draft ? `Draft to improve:\n${draft}` : "Write a suitable text for this box."}` }] });
    res.json({ text: out.text.replace(/^["'\s]+|["'\s]+$/g, "").slice(0, 1200) });
  } catch (e) { res.status(502).json({ error: "The AI could not answer just now. Try again." }); }
});

export default router;
