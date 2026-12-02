import { useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Download, Loader2, Sparkles, Trash2, Upload } from "lucide-react";
import { API } from "@/lib/member";
import WordView from "../WordView";

const inp = "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-foreground outline-none focus:border-primary";
const lab = "mb-1 block text-xs font-semibold text-muted-foreground";
const box = "rounded-2xl border border-border bg-card p-4 shadow-sm";
type D = Record<string, string>;
interface F { id: number; kind: string; name: string }

export default function PumpAdmin({ id, adminKey, back }: { id: number; adminKey: string; back: () => void }) {
  const h = { "x-admin-key": adminKey };
  const [d, setD] = useState<D>({});
  const [files, setFiles] = useState<F[]>([]);
  const [st, setSt] = useState({ status: "draft", progress: "", error: "", has: false });
  const [msg, setMsg] = useState(""); const [view, setView] = useState(false); const [busy, setBusy] = useState(false);
  const dirty = useRef(false);
  const set = (k: string, v: string) => { dirty.current = true; setD((x) => ({ ...x, [k]: v })); };
  const load = useCallback(async (keep = false) => {
    const j = await (await fetch(`${API}/api/reports/${id}`, { headers: h })).json(); if (!j.report) return;
    if (!keep) setD(j.report.data ?? {}); setFiles(j.files ?? []);
    setSt({ status: j.report.status, progress: j.report.progress, error: j.report.error, has: j.report.has_doc });
  }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [load]);
  useEffect(() => { if (st.status !== "working") return; const t = setInterval(() => void load(true), 4000); return () => clearInterval(t); }, [st.status, load]);
  const save = async () => { await fetch(`${API}/api/reports/${id}`, { method: "PUT", headers: { ...h, "content-type": "application/json" }, body: JSON.stringify({ data: d }) }); dirty.current = false; };
  const generate = async () => {
    setMsg(""); setBusy(true);
    try { await save(); const r = await fetch(`${API}/api/reports/${id}/generate`, { method: "POST", headers: { ...h, "content-type": "application/json" }, body: "{}" }); const j = await r.json(); if (!r.ok) throw new Error(j.error || "Could not start"); setSt((s) => ({ ...s, status: "working", progress: "Starting…" })); } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  };
  const getFile = async (path: string, name: string) => { const r = await fetch(`${API}/api/reports/${id}/${path}`, { headers: h }); if (!r.ok) { setMsg("Not ready yet."); return; } const a = document.createElement("a"); a.href = URL.createObjectURL(await r.blob()); a.download = name; a.click(); };
  const upload = async (f: File, kind: string) => { const r = await fetch(`${API}/api/reports/${id}/files?kind=${kind}&name=${encodeURIComponent(f.name.replace(/\.\w+$/, ""))}`, { method: "POST", headers: { ...h, "content-type": f.type || "image/png" }, body: f }); if (!r.ok) setMsg((await r.json()).error || "Upload failed"); await load(true); };
  const remove = async () => { if (!confirm("Delete this report?")) return; await fetch(`${API}/api/reports/${id}`, { method: "DELETE", headers: h }); back(); };
  const T = (k: string, label: string, ph = "") => <div><label className={lab}>{label}</label><input className={inp} value={d[k] ?? ""} placeholder={ph} onChange={(e) => set(k, e.target.value)} /></div>;
  const A = (k: string, label: string, ph: string, rows = 6) => <div><label className={lab}>{label}</label><textarea className={`${inp} font-mono`} rows={rows} value={d[k] ?? ""} placeholder={ph} onChange={(e) => set(k, e.target.value)} /></div>;
  const g2 = "grid gap-3 sm:grid-cols-2", g3 = "grid gap-3 sm:grid-cols-3";
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <button onClick={async () => { if (dirty.current) await save(); back(); }} className="flex items-center gap-1.5 text-sm font-semibold text-primary"><ArrowLeft className="h-4 w-4" /> All reports</button>
        <div className="flex gap-2"><button onClick={async () => { await save(); setMsg("Saved."); }} className="rounded-lg border border-border px-3 py-1.5 text-xs font-bold text-foreground">Save</button>
          <button onClick={remove} className="rounded-lg border border-red-500/40 p-1.5 text-red-600" aria-label="Delete"><Trash2 className="h-4 w-4" /></button></div>
      </div>
      <h2 className="text-lg font-bold text-foreground">Test pumping report</h2>
      {msg && <p className="rounded-xl border border-primary/30 bg-primary/5 p-3 text-sm text-foreground">{msg}</p>}
      <section className={box}><h3 className="mb-3 font-bold text-foreground">1. Client and site</h3>
        <div className={g2}>{T("clientName", "Client")}{T("clientPobox", "Client P.O. Box")}{T("village", "Village / area")}{T("locationName", "Location / ward")}{T("subcounty", "Sub-county")}{T("county", "County")}{T("lat", "Latitude (decimal, e.g. -3.36041)")}{T("lng", "Longitude (decimal)")}{T("elevation", "Elevation (m asl)")}{T("projectId", "Report reference (optional)")}</div></section>
      <section className={box}><h3 className="mb-3 font-bold text-foreground">2. Borehole</h3>
        <div className={g3}>{T("boreholeRef", "Borehole reference", "HMC-NZV-BH-01")}{T("boreholeDepth", "Depth (m)")}{T("boreholeDiameterMm", "Diameter (mm)", "152")}{T("casing", "Casing", "6-inch steel")}{T("screen", "Screen interval", "130 – 175 m bgl")}{T("screenLength", "Screen length (m)")}{T("gravel", "Gravel pack")}{T("seal", "Sanitary seal")}{T("wellhead", "Wellhead")}{T("drillingDate", "Drilling date")}{T("testDate", "Test pumping date")}{T("drillingCompany", "Drilled by")}</div>
        <div className="mt-3">{A("geology", "Geology notes (optional): what the driller found", "e.g. weathered gneiss to 20 m, fractured zone 130–175 m", 3)}</div></section>
      <section className={box}><h3 className="mb-3 font-bold text-foreground">3. Equipment</h3>
        <div className={g3}>{T("pumpModel", "Test pump model")}{T("pumpCapacity", "Rated capacity")}{T("motor", "Motor")}{T("pumpDepth", "Pump intake depth (m)")}{T("power", "Power supply")}{T("pipe", "Rising main", "1¼-inch uPVC Class C")}{T("flowMeter", "Flow meter", "an inline impeller flow meter")}{T("levelProbe", "Water level probe", "a Solinst dip meter")}</div></section>
      <section className={box}><h3 className="mb-1 font-bold text-foreground">4. Test readings</h3>
        <p className="mb-3 text-xs text-muted-foreground">One reading per line. Comma, space or tab between the numbers. Levels are metres below ground (not drawdown); the program works out the drawdown.</p>
        <div className={g2}>{T("swl", "Static water level before the test (m)")}{T("constRate", "Constant-rate discharge (m³/h)")}</div>
        <div className="mt-3 space-y-3">
          {A("stepText", "Step test (optional): rate m³/h, minutes, water level at the END of the step", "4, 60, 15.2\n6, 60, 20.6\n7.5, 60, 25.4\n8.5, 60, 29.5")}
          {A("constText", "Constant-rate test: minutes, water level", "1, 14.7\n2, 16.9\n5, 19.9\n10, 22.2", 10)}
          {A("recText", "Recovery: minutes since the pump stopped, water level", "1, 24.8\n2, 23.2\n5, 21.2", 8)}
        </div></section>
      <section className={box}><h3 className="mb-1 font-bold text-foreground">5. Water quality (optional)</h3>
        <p className="mb-2 text-xs text-muted-foreground">One per line: parameter, unit, result, WHO limit, Kenya limit (use - when none).</p>
        {A("wqText", "On-site readings", "pH, -, 7.2, 6.5-8.5, 6.5-8.5\nEC, µS/cm, 1850, -, ≤ 1500\nTurbidity, NTU, 2.1, ≤5, ≤5", 6)}
        <div className="mt-3">{A("labNote", "Laboratory results note (optional)", "Type the lab summary, or leave empty for the standard sampling advice", 3)}</div>
        <div className="mt-3">{A("preTest", "Pre-test water level notes (optional)", "", 2)}</div></section>
      <section className={box}><h3 className="mb-3 font-bold text-foreground">6. Signature and photographs</h3>
        <div className={g3}>{T("geologistName", "Engineer / hydrogeologist name")}{T("geologistTitle", "Title")}{T("reportDate", "Report date (optional)")}</div>
        <div className="mt-3 flex flex-wrap gap-2">
          {[["stamp", "Stamp"], ["signature", "Signature"], ["photo", "Site photo / lab certificate"]].map(([k, t]) => (
            <label key={k} className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-primary/40 bg-primary/5 px-3 py-2 text-xs font-bold text-primary"><Upload className="h-4 w-4" /> {t}<input type="file" accept="image/*" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) void upload(f, k!); e.target.value = ""; }} /></label>))}
        </div>
        <p className="mt-2 text-xs text-muted-foreground">Uploaded: {files.length ? files.map((f) => `${f.kind}${f.name ? ` (${f.name})` : ""}`).join(", ") : "none"}</p></section>
      <section className={`${box} border-primary/40`}>
        <h3 className="mb-2 font-bold text-foreground">Make the report</h3>
        {st.status === "working" && <p className="mb-2 flex items-center gap-2 text-sm text-foreground"><Loader2 className="h-4 w-4 animate-spin" /> {st.progress || "Working…"} <button onClick={async () => { await fetch(`${API}/api/reports/${id}/stop`, { method: "POST", headers: h }); void load(true); }} className="ml-auto rounded-lg border border-red-500/60 px-3 py-1 text-xs font-bold text-red-600">Stop</button></p>}
        {st.status === "failed" && <p className="mb-2 rounded-lg bg-red-500/10 p-2 text-sm text-red-700">Failed: {st.error}</p>}
        {st.status === "done" && <p className="mb-2 text-sm text-foreground">{st.progress}</p>}
        <div className="flex flex-wrap gap-2">
          <button disabled={busy || st.status === "working"} onClick={generate} className="flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-primary-foreground disabled:opacity-50"><Sparkles className="h-4 w-4" /> {st.has ? "Make it again" : "Make the report"}</button>
          {st.has && <button onClick={() => setView((v) => !v)} className="rounded-xl border border-border px-4 py-2.5 text-sm font-bold text-foreground">{view ? "Hide the report" : "View the full report"}</button>}
          {st.has && <button onClick={() => getFile("pdf", `Test Pumping Report - ${d.boreholeRef || id}.pdf`)} className="flex items-center gap-1.5 rounded-xl border border-primary px-4 py-2.5 text-sm font-bold text-primary"><Download className="h-4 w-4" /> Download PDF</button>}
          {st.has && <button onClick={() => getFile("download", `Test Pumping Report - ${d.boreholeRef || id}.docx`)} className="flex items-center gap-1.5 rounded-xl border border-primary px-4 py-2.5 text-sm font-bold text-primary"><Download className="h-4 w-4" /> Download Word file</button>}
        </div>
        {view && st.has && <WordView url={`${API}/api/reports/${id}/download`} headers={h} onClose={() => setView(false)} />}
      </section>
    </div>
  );
}
