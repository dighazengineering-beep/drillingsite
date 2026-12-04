import { useEffect, useRef, useState } from "react";
import { Loader2, Plus, Trash2, Download, Copy } from "lucide-react";
import { API, docUrl } from "@/lib/member";
import { copyText } from "@/lib/copy";
import { PhoneField } from "@/components/PhoneField";
import AiWrite from "./AiWrite";

const inp = "w-full rounded-xl border border-input bg-background px-3 py-2.5 text-sm outline-none focus:ring-2 focus:ring-primary/30";
const lab = "mb-1 block text-[11px] font-bold uppercase tracking-wide text-muted-foreground";
interface Field { key: string; label: string; type: "text" | "number" | "select" | "textarea" | "date"; options?: string[]; hint?: string; unit?: string; required?: boolean }
interface Item { description: string; unit: string; qty: number; rate: number; qtyField?: string }
interface Spec { title: string; fields: Field[]; items: Item[]; scope: string[]; terms: string[]; payment: string[]; warranty: string; validDays: number; depositPct: number; vat: boolean }
const ksh = (n: number) => `KSh ${Math.round(n).toLocaleString("en-KE")}`;

export default function CustomQuoteAdmin({ adminKey, onBadAdmin }: { adminKey: string; onBadAdmin: () => void }) {
  const h = { "x-admin-key": adminKey, "content-type": "application/json" };
  const [type, setType] = useState(""); const [saved, setSaved] = useState<{ typeKey: string; title: string }[]>([]);
  const [spec, setSpec] = useState<Spec | null>(null); const [sources, setSources] = useState<{ url: string; title: string }[]>([]);
  const [note, setNote] = useState(""); const [busy, setBusy] = useState(""); const [err, setErr] = useState("");
  const [vals, setVals] = useState<Record<string, string>>({}); const [name, setName] = useState(""); const [phone, setPhone] = useState(""); const [total, setTotal] = useState(""); const [vat, setVat] = useState(true); const [days, setDays] = useState("30");
  const [done, setDone] = useState<{ id: number; token: string; subtotal: number; vat: number; total: number } | null>(null);

  const loadSaved = () => fetch(`${API}/api/admin/custom-quotes/specs`, { headers: h }).then((r) => { if (r.status === 403) { onBadAdmin(); throw new Error("x"); } return r.json(); }).then(setSaved).catch(() => {});
  useEffect(() => { void loadSaved(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const lastType = useRef("");
  const sample = async (t = type, fresh = false) => {
    if (t.trim().length < 3) { setErr("Type the kind of quotation first."); return; }
    setErr(""); setNote(""); setDone(null); setBusy("sample"); lastType.current = t.trim();
    try {
      const r = await fetch(`${API}/api/admin/custom-quotes/sample`, { method: "POST", headers: h, body: JSON.stringify({ type: t, fresh }) }); const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Could not get the quote form");
      setSpec(j.spec); setSources(j.sources ?? []); setVals({}); setDays(String(j.spec.validDays)); setVat(j.spec.vat !== false); setType(t);
      setNote(j.fallback ? "This is a basic form. Open “Items” below to adjust it." : "");
    } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  };
  const setItem = (i: number, p: Partial<Item>) => setSpec((s) => s && { ...s, items: s.items.map((x, k) => (k === i ? { ...x, ...p } : x)) });
  const setField = (i: number, p: Partial<Field>) => setSpec((s) => s && { ...s, fields: s.fields.map((x, k) => (k === i ? { ...x, ...p } : x)) });
  // a quantity that follows a number question changes as the answer is typed
  const setVal = (f: Field, v: string) => {
    setVals((x) => ({ ...x, [f.key]: v }));
    const n = Number(v.replace(/[^\d.]/g, ""));
    if (f.type === "number" && n > 0) setSpec((s) => s && { ...s, items: s.items.map((it) => (it.qtyField === f.key ? { ...it, qty: n } : it)) });
  };
  const saveSpec = async () => { if (!spec) return; const r = await fetch(`${API}/api/admin/custom-quotes/spec`, { method: "PUT", headers: h, body: JSON.stringify({ type, spec, sources }) }); setNote(r.ok ? "Saved. Next time this type opens instantly." : "Could not save."); void loadSaved(); };
  const make = async () => {
    if (!spec) return; setErr(""); setDone(null); setBusy("make");
    try {
      const r = await fetch(`${API}/api/admin/custom-quotes/make`, { method: "POST", headers: h, body: JSON.stringify({ type, spec, values: vals, items: spec.items, name, phone, total, vat, validDays: days }) }); const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Could not make the quotation");
      setDone(j);
    } catch (e) { setErr((e as Error).message); } finally { setBusy(""); }
  };
  const pdfUrl = done ? docUrl(`/api/quotes/${done.token}/pdf`) : "";
  const itemsSum = spec ? spec.items.reduce((a, x) => a + x.qty * x.rate, 0) : 0;

  return (
    <div className="space-y-3">
      <div className="rounded-2xl border border-border bg-muted/30 p-3.5">
        <label className={lab}>Type of quotation</label>
        <div className="flex gap-2"><input className={inp} value={type} placeholder="e.g. Fencing quotation, Roofing, Swimming pool, Supply of materials" onChange={(e) => setType(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { lastType.current = type.trim(); void sample(); } }} />
          <button disabled={busy !== ""} onClick={() => { lastType.current = type.trim(); void sample(); }} className="flex shrink-0 items-center gap-1.5 rounded-xl bg-primary px-4 text-sm font-bold text-primary-foreground disabled:opacity-50">{busy === "sample" && <Loader2 className="h-4 w-4 animate-spin" />} Get quote form</button></div>
        {saved.length > 0 && <div className="mt-2 flex flex-wrap gap-1.5"><span className="text-[11px] text-muted-foreground">Saved:</span>{saved.map((s) => <button key={s.typeKey} onClick={() => void sample(s.title)} className="rounded-full border border-border px-2.5 py-0.5 text-[11px] font-semibold text-foreground hover:border-primary">{s.title}</button>)}</div>}
        {busy === "sample" && <p className="mt-2 text-xs text-muted-foreground">Getting the quote form… (up to a minute the first time)</p>}
      </div>
      {err && <p className="rounded-xl bg-red-500/10 p-3 text-sm text-red-700 dark:text-red-300">{err}</p>}
      {note && <p className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-xs text-foreground">{note}</p>}

      {spec && (<>
        <div className="rounded-2xl border border-border bg-card p-3.5">
          <h3 className="mb-2 text-sm font-bold text-foreground">{spec.title}</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div><label className={lab}>Client name *</label><input className={inp} value={name} onChange={(e) => setName(e.target.value)} /></div>
            <div><label className={lab}>Client phone</label><PhoneField value={phone} onChange={setPhone} className={inp} /></div>
            {spec.fields.map((f, i) => (
              <div key={f.key} className={f.type === "textarea" ? "sm:col-span-2" : ""}>
                <label className={lab}>{f.label}{f.unit ? ` (${f.unit})` : ""}{f.required ? " *" : ""}</label>
                {f.type === "select" ? <select className={inp} value={vals[f.key] ?? ""} onChange={(e) => setVal(f, e.target.value)}><option value="">Choose…</option>{f.options?.map((o) => <option key={o}>{o}</option>)}</select>
                  : f.type === "textarea" ? <><textarea className={inp} rows={3} value={vals[f.key] ?? ""} onChange={(e) => setVal(f, e.target.value)} /><AiWrite adminKey={adminKey} label={f.label} hint={f.hint} value={vals[f.key] ?? ""} onText={(t) => setVal(f, t)} context={`Quotation: ${spec.title}\nClient: ${name}\n` + spec.fields.filter((x) => x.key !== f.key && vals[x.key]).map((x) => `${x.label}: ${vals[x.key]}`).join("\n")} /></>
                    : <><input className={inp} type={f.type === "date" ? "date" : "text"} inputMode={f.type === "number" ? "decimal" : undefined} value={vals[f.key] ?? ""} onChange={(e) => setVal(f, e.target.value)} />{f.type === "text" && <AiWrite adminKey={adminKey} label={f.label} hint={f.hint} value={vals[f.key] ?? ""} onText={(t) => setVal(f, t)} context={`Quotation: ${spec.title}\nClient: ${name}\n` + spec.fields.filter((x) => x.key !== f.key && vals[x.key]).map((x) => `${x.label}: ${vals[x.key]}`).join("\n")} />}</>}
                {f.hint && <p className="mt-0.5 text-[11px] text-muted-foreground">{f.hint}</p>}
                <button type="button" className="hidden" onClick={() => setField(i, {})} />
              </div>))}
          </div>
        </div>

        <details className="rounded-2xl border border-border bg-card p-3.5" open={note.startsWith("This is a basic form")}>
          <summary className="cursor-pointer text-sm font-bold text-foreground">Items on the quotation (made for you; open only to change)</summary>
          <div className="mt-2">
          <p className="mb-2 text-xs text-muted-foreground">Change the wording and quantities as needed. The rate here is only a guide for how your total is shared between the lines; the quotation always adds up to your total.</p>
          <div className="space-y-2">
            {spec.items.map((it, i) => (
              <div key={i} className="grid grid-cols-12 gap-1.5 rounded-xl border border-border p-2">
                <input className={`${inp} col-span-12`} value={it.description} onChange={(e) => setItem(i, { description: e.target.value })} />
                <input className={`${inp} col-span-3`} value={it.unit} onChange={(e) => setItem(i, { unit: e.target.value })} aria-label="Unit" />
                <input className={`${inp} col-span-3`} inputMode="decimal" value={it.qty} onChange={(e) => setItem(i, { qty: Number(e.target.value.replace(/[^\d.]/g, "")) || 0 })} aria-label="Quantity" />
                <input className={`${inp} col-span-5`} inputMode="numeric" value={it.rate} onChange={(e) => setItem(i, { rate: Number(e.target.value.replace(/\D/g, "")) || 0 })} aria-label="Guide rate" />
                <button onClick={() => setSpec((s) => s && { ...s, items: s.items.filter((_, k) => k !== i) })} className="col-span-1 flex items-center justify-center text-red-600" aria-label="Remove"><Trash2 className="h-4 w-4" /></button>
              </div>))}
          </div>
          <button onClick={() => setSpec((s) => s && { ...s, items: [...s.items, { description: "", unit: "No.", qty: 1, rate: 1000 }] })} className="mt-2 flex items-center gap-1 text-xs font-bold text-primary"><Plus className="h-3.5 w-3.5" /> Add an item</button>
          <p className="mt-2 text-[11px] text-muted-foreground">Guide total of the items: {ksh(itemsSum)} (not the price).</p>
          <div className="mt-2 flex flex-wrap gap-2"><button onClick={saveSpec} className="rounded-xl border border-border px-3 py-2 text-xs font-bold text-foreground">Save my changes for next time</button><button onClick={() => sample(type, true)} className="rounded-xl border border-border px-3 py-2 text-xs font-bold text-foreground">Rebuild the form</button></div>
          </div>
        </details>

        <div className="rounded-2xl border border-primary/40 bg-card p-3.5">
          <h3 className="mb-2 text-sm font-bold text-foreground">Your total cost</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="sm:col-span-2"><label className={lab}>Total cost in KSh (what the client pays) *</label><input className={inp} inputMode="numeric" value={total} onChange={(e) => setTotal(e.target.value.replace(/[^\d]/g, ""))} placeholder="e.g. 1250000" /></div>
            <div><label className={lab}>Valid for (days)</label><input className={inp} inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} /></div>
          </div>
          <label className="mt-2 flex items-center gap-2 text-sm text-foreground"><input type="checkbox" checked={vat} onChange={(e) => setVat(e.target.checked)} /> The total includes 16% VAT (show the VAT breakdown)</label>
          <div className="mt-3 flex flex-wrap gap-2">
            <button disabled={busy !== ""} onClick={make} className="flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-50">{busy === "make" && <Loader2 className="h-4 w-4 animate-spin" />} Make the quotation</button>
          </div>
          {done && (
            <div className="mt-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-sm text-foreground">
              Quotation QT-{String(done.id).padStart(5, "0")} is ready. Total {ksh(done.total)}{done.vat ? ` (before VAT ${ksh(done.subtotal)}, VAT ${ksh(done.vat)})` : ""}.
              <div className="mt-2 flex flex-wrap gap-2">
                <a href={pdfUrl} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-bold text-white"><Download className="h-4 w-4" /> Open the PDF</a>
                <button onClick={() => void copyText(pdfUrl)} className="flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-xs font-bold"><Copy className="h-4 w-4" /> Copy PDF link</button>
              </div>
            </div>)}
          
        </div>
      </>)}
    </div>
  );
}
