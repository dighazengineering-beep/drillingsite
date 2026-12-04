import { lazy, Suspense, useCallback, useEffect, useRef, useState } from "react";
import { ArrowLeft, Download, Loader2, Sparkles, Trash2, Upload } from "lucide-react";
import { API } from "@/lib/member";
import WordView from "../WordView";
import AiWrite from "./AiWrite";
import PlaceInput from "@/components/PlaceInput";
import { PhoneField } from "@/components/PhoneField";
import { DateSelect, todayLong } from "@/components/DateSelect";
import { GoogleFill } from "@/components/GoogleFill";
import { MapBoundary } from "@/components/MapBoundary";
import { COUNTY_LIST, countySuggestions, subCountySuggestions, wardSuggestions, villageSuggestions, loadAreas, reverseGeocode, whereAmI } from "@/lib/places";
const MapShot = lazy(() => import("./MapShot"));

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
  const [mapOpen, setMapOpen] = useState(false); const [locMsg, setLocMsg] = useState("");
  useEffect(() => { void loadAreas(); }, []);
  const fillEmpty = (data: Record<string, string>) => { dirty.current = true; setD((x) => { const n = { ...x }; for (const [k, v] of Object.entries(data)) if (v && !String(n[k] ?? "").trim()) n[k] = v; return n; }); };
  const fromEmail = async (email: string) => { if (!/.+@.+\..+/.test(email)) return; try { const r = await fetch(`${API}/api/reports/prefill?email=${encodeURIComponent(email)}`, { headers: h }); if (r.ok) fillEmpty((await r.json()).data ?? {}); } catch { /* optional */ } };
  const place = (g: { county: string; sub: string; ward: string; village: string }) => { dirty.current = true; setD((x) => ({ ...x, county: g.county || x.county || "", subcounty: g.sub || x.subcounty || "", locationName: g.ward || x.locationName || "", village: g.village || x.village || "" })); };
  const elevation = async (la: number, ln: number) => { try { const j = await (await fetch(`https://api.open-meteo.com/v1/elevation?latitude=${la}&longitude=${ln}`)).json(); const e = Number(j?.elevation?.[0]); if (Number.isFinite(e)) { dirty.current = true; setD((x) => ({ ...x, elevation: String(Math.round(e)) })); } } catch { /* optional */ } };
  const useMyLocation = async () => {
    setLocMsg("Finding your location…");
    try { const w = await whereAmI(); set("lat", String(w.lat)); set("lng", String(w.lng)); place(w); if (w.alt !== null) set("elevation", String(w.alt)); else void elevation(w.lat, w.lng); setLocMsg("Location, county and area filled in."); } catch (e) { setLocMsg((e as Error).message); }
  };
  const usePin = async (la: number, ln: number) => {
    setMapOpen(false); set("lat", String(la)); set("lng", String(ln)); setLocMsg("Pin saved. Filling in the area…");
    void elevation(la, ln); try { const g = await reverseGeocode(la, ln); if (g.ok) place(g); setLocMsg(g.ok ? "Pin, county and area filled in." : "Pin saved. Type the area if it did not fill in."); } catch { setLocMsg("Pin saved."); }
  };
  // the Project ID is made by itself as soon as the county is known
  useEffect(() => {
    const county = String(d.county ?? "").trim(); if (!county || String(d.projectId ?? "").trim()) return; let off = false;
    fetch(`${API}/api/reports/${id}/ref?county=${encodeURIComponent(county)}`, { headers: h }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (!off && j?.ref) { dirty.current = true; setD((x) => (String(x.projectId ?? "").trim() ? x : { ...x, projectId: j.ref })); } }).catch(() => {});
    return () => { off = true; };
  }, [d.county, d.projectId]); // eslint-disable-line react-hooks/exhaustive-deps
  // the report date and the company fill in by themselves
  useEffect(() => { if (!Object.keys(d).length) return; fillEmpty({ reportDate: todayLong(), company: "Dighaz Engineering Limited", drillingCompany: "Dighaz Engineering Limited" }); }, [Object.keys(d).length > 0]); // eslint-disable-line react-hooks/exhaustive-deps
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
  const SEL = (k: string, label: string, opts: string[], ph = "Type it") => (
    <div><label className={lab}>{label}</label>
      <select className={inp} value={!d[k] ? "" : opts.includes(d[k]!) ? d[k] : "__other"} onChange={(e) => set(k, e.target.value === "__other" ? " " : e.target.value)}>
        <option value="">Choose…</option>{opts.map((x) => <option key={x}>{x}</option>)}<option value="__other">Other (type it)</option></select>
      {d[k] && !opts.includes(d[k]!) && <input className={`${inp} mt-1.5`} value={d[k]!.trim() === "" ? "" : d[k]} placeholder={ph} onChange={(e) => set(k, e.target.value || " ")} />}
    </div>);
  const DT = (k: string, label: string) => <div><label className={lab}>{label}</label><DateSelect value={d[k] ?? ""} onChange={(v) => set(k, v)} cls={inp} /></div>;
  const PL = (k: string, label: string, suggest: (q: string) => ReturnType<typeof countySuggestions>, ph: string, onPick?: (g: { county?: string; sub?: string }) => void) => <div><label className={lab}>{label}</label><PlaceInput className={inp} placeholder={ph} value={d[k] ?? ""} onChange={(v) => set(k, v)} suggest={suggest} maxLength={60} onPick={onPick} /></div>;
  const T = (k: string, label: string, ph = "") => <div><label className={lab}>{label}</label><input className={inp} value={d[k] ?? ""} placeholder={ph} onChange={(e) => set(k, e.target.value)} />{!/(lat|lng|longitude|latitude|elev|phone|email|date|project id|reference|ref\b|depth|\(m\)|\(mm\)|number|diameter|length|capacity|rate|total|days|p\.o)/i.test(label) && <AiWrite adminKey={adminKey} label={label} hint={ph} value={d[k] ?? ""} onText={(t) => set(k, t)} context={`Test pumping report for ${d.clientName ?? ""}. Borehole ${d.boreholeRef ?? ""} at ${[d.village, d.locationName, d.subcounty, d.county].filter(Boolean).join(", ")}.`} />}</div>;
  const A = (k: string, label: string, ph: string, rows = 6) => <div><label className={lab}>{label}</label><textarea className={`${inp} font-mono`} rows={rows} value={d[k] ?? ""} placeholder={ph} onChange={(e) => set(k, e.target.value)} />{!/(lat|lng|longitude|latitude|elev|phone|email|date|project id|reference|ref\b|depth|\(m\)|\(mm\)|number|diameter|length|capacity|rate|total|days|p\.o)/i.test(label) && <AiWrite adminKey={adminKey} label={label} value={d[k] ?? ""} onText={(t) => set(k, t)} context={`Test pumping report for ${d.clientName ?? ""}. Borehole ${d.boreholeRef ?? ""}, ${d.boreholeDepth ?? ""} m deep, at ${[d.village, d.locationName, d.subcounty, d.county].filter(Boolean).join(", ")}. Casing: ${d.casing ?? ""}. Static water level ${d.swl ?? ""} m.`} />}</div>;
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
      <section className={box}><h3 className="mb-3 font-bold text-foreground">1. Client</h3>
        <div className={g2}>
          <div><label className={lab}>Report reference (Project ID)</label><input className={inp} value={d.projectId ?? ""} onChange={(e) => set("projectId", e.target.value)} placeholder="Fills in by itself once the county is chosen" /></div>
          <GoogleFill onFill={(g) => fillEmpty({ clientName: g.name, clientEmail: g.email, ...g.data })} />
          {T("clientName", "Client name")}
          <div><label className={lab}>Client phone</label><PhoneField value={d.clientPhone ?? ""} onChange={(v) => set("clientPhone", v)} className={inp} /></div>
          <div><label className={lab}>Client email</label><input className={inp} type="email" value={d.clientEmail ?? ""} onChange={(e) => set("clientEmail", e.target.value)} onBlur={() => void fromEmail(d.clientEmail ?? "")} placeholder="Past details fill in from this email" /></div>
          {T("clientPobox", "Client P.O. Box")}
        </div></section>
      <section className={box}><h3 className="mb-3 font-bold text-foreground">2. Site location</h3>
        <div className="mb-3 flex flex-wrap items-center gap-2"><button type="button" onClick={() => setMapOpen(true)} className="rounded-xl border border-primary px-4 py-2 text-sm font-bold text-primary">Pick the point on the map</button><button type="button" onClick={useMyLocation} className="rounded-xl border border-border px-4 py-2 text-sm font-bold text-foreground">Use my location</button>{locMsg && <span className="text-xs text-muted-foreground">{locMsg}</span>}</div>
        <div className={g2}>
          <div><label className={lab}>County</label><select className={inp} value={d.county ?? ""} onChange={(e) => set("county", e.target.value)}><option value="">Choose…</option>{COUNTY_LIST.map((c) => <option key={c}>{c}</option>)}</select></div>
          {PL("subcounty", "Sub-county", (q) => subCountySuggestions(q, d.county ?? ""), "Start typing…", (g) => { if (g.county) set("county", g.county); })}
          {PL("locationName", "Ward / location", (q) => wardSuggestions(q, d.county ?? "", d.subcounty ?? ""), "Start typing…", (g) => { if (g.county) set("county", g.county); if (g.sub) set("subcounty", g.sub); })}
          {PL("village", "Village / area", (q) => villageSuggestions(q, d.county ?? ""), "Start typing…")}
          {T("lat", "Latitude (decimal, S is negative)", "-3.53073")}{T("lng", "Longitude (decimal)", "38.32219")}
          {T("elevation", "Elevation (m asl) – fills in from the pin")}
        </div></section>
      <section className={box}><h3 className="mb-3 font-bold text-foreground">3. Borehole</h3>
        <div className={g3}>{T("boreholeRef", "Borehole reference", "HMC-NZV-BH-01")}{T("boreholeDepth", "Depth (m)")}
          <div><label className={lab}>Diameter</label><select className={inp} value={d.boreholeDiameterMm ?? ""} onChange={(e) => set("boreholeDiameterMm", e.target.value)}><option value="">Choose…</option>{[["102", "4 inch (102 mm)"], ["127", "5 inch (127 mm)"], ["152", "6 inch (152 mm)"], ["203", "8 inch (203 mm)"], ["254", "10 inch (254 mm)"]].map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select></div>
          {SEL("casing", "Casing", ["4-inch uPVC casing", "6-inch uPVC casing", "6-inch steel casing", "8-inch steel casing"])}{T("screen", "Screen interval", "130 – 175 m bgl")}{T("screenLength", "Screen length (m)")}
          {SEL("gravel", "Gravel pack", ["Graded gravel pack over the screened interval", "Pea gravel pack", "None (open hole)"])}{SEL("seal", "Sanitary seal", ["Cement grout sanitary seal", "Bentonite and cement sanitary seal", "Clay seal"])}{SEL("wellhead", "Wellhead", ["Sealed steel wellhead cap with sampling tap", "Concrete apron with sealed cap", "Pump house with sealed wellhead"])}
          {DT("drillingDate", "Drilling date")}{DT("testDate", "Test pumping date")}{T("drillingCompany", "Drilled by")}</div>
        <div className="mt-3">{A("geology", "Geology notes (optional): what the driller found", "e.g. weathered gneiss to 20 m, fractured zone 130–175 m", 3)}</div></section>
      <section className={box}><h3 className="mb-3 font-bold text-foreground">3b. Equipment</h3>
        <div className={g3}>{T("pumpModel", "Test pump model")}{T("pumpCapacity", "Rated capacity")}{T("motor", "Motor")}{T("pumpDepth", "Pump intake depth (m)")}{SEL("power", "Power supply", ["Diesel generator", "Grid power", "Solar"])}{SEL("pipe", "Rising main", ["1¼-inch uPVC pipe", "1½-inch uPVC pipe", "2-inch uPVC pipe", "1¼-inch GI pipe", "2-inch GI pipe"])}{SEL("flowMeter", "Flow meter", ["an inline impeller flow meter", "an ultrasonic flow meter", "an inline flow meter, checked by bucket and stopwatch"])}{SEL("levelProbe", "Water level probe", ["an electric dip meter", "a Solinst water level meter", "a pressure transducer data logger"])}</div></section>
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
        <div className={g3}>{T("geologistName", "Engineer / hydrogeologist name")}{T("geologistTitle", "Title")}{DT("reportDate", "Report date")}</div>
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
        {mapOpen && <MapBoundary onClose={() => setMapOpen(false)}><Suspense fallback={null}><MapShot initial={d.lat && d.lng && Number.isFinite(Number(d.lat)) ? { lat: Number(d.lat), lng: Number(d.lng) } : null} query={[d.village, d.locationName, d.subcounty, d.county].filter(Boolean).join(", ")} onClose={() => setMapOpen(false)} onShot={(b, nm) => { setMapOpen(false); void upload(new File([b], `${nm}.jpg`, { type: "image/jpeg" }), "photo"); setMsg("Map picture added to the report."); }} onUsePin={(la, ln) => void usePin(la, ln)} /></Suspense></MapBoundary>}
        {view && st.has && <WordView url={`${API}/api/reports/${id}/download`} headers={h} onClose={() => setView(false)} />}
      </section>
    </div>
  );
}
