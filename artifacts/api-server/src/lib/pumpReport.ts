import { analyse, parseReadings, parseSteps, type PumpResult } from "./pumpCalc";
import { stepFigure, specificFigure, semiLogFigure, logLogFigure, levelFigure, recoveryFigure } from "./pumpFigures";
import type { Flow, Sec } from "./hydroWrite";
import type { DocFigure, DocAppendix } from "./hydroDocx";
import { claude } from "./claude";

export const PUMP_SECTIONS: Sec[] = [
  { id: "1", num: "1.0", title: "EXECUTIVE SUMMARY", level: 1 },
  { id: "1.1", num: "1.1", title: "Project Overview and Objectives", level: 2 },
  { id: "1.2", num: "1.2", title: "Key Findings", level: 2 },
  { id: "1.3", num: "1.3", title: "Final Operational Recommendations", level: 2 },
  { id: "2", num: "2.0", title: "PROJECT BACKGROUND AND SITE DESCRIPTION", level: 1 },
  { id: "2.1", num: "2.1", title: "Geographic Location and Coordinates", level: 2 },
  { id: "2.2", num: "2.2", title: "Regional and Local Hydrogeological Setting", level: 2 },
  { id: "2.3", num: "2.3", title: "Borehole Construction and Completion Details", level: 2 },
  { id: "3", num: "3.0", title: "EQUIPMENT AND TEST SETUP", level: 1 },
  { id: "3.1", num: "3.1", title: "Test Pump Specifications", level: 2 },
  { id: "3.2", num: "3.2", title: "Discharge Pipe Network and Non-Return Valve", level: 2 },
  { id: "3.3", num: "3.3", title: "Flow Measurement Devices", level: 2 },
  { id: "3.4", num: "3.4", title: "Water Level Monitoring Tools", level: 2 },
  { id: "4", num: "4.0", title: "TEST PUMPING METHODOLOGY", level: 1 },
  { id: "4.1", num: "4.1", title: "Pre-Test Monitoring", level: 2 },
  { id: "4.2", num: "4.2", title: "Step-Drawdown Test Protocol", level: 2 },
  { id: "4.3", num: "4.3", title: "Constant Rate Discharge Test Protocol", level: 2 },
  { id: "4.4", num: "4.4", title: "Recovery Monitoring Protocol", level: 2 },
  { id: "5", num: "5.0", title: "DATA PRESENTATION AND GRAPHICAL ANALYSIS", level: 1 },
  { id: "5.1", num: "5.1", title: "Raw Test Logs", level: 2 },
  { id: "5.2", num: "5.2", title: "Time Against Drawdown", level: 2 },
  { id: "5.3", num: "5.3", title: "Diagnostic Plots: Semi-Log and Log-Log Analysis", level: 2 },
  { id: "6", num: "6.0", title: "AQUIFER AND WELL PARAMETER EVALUATION", level: 1 },
  { id: "6.1", num: "6.1", title: "Well Efficiency and Well Loss", level: 2 },
  { id: "6.2", num: "6.2", title: "Transmissivity Estimation", level: 2 },
  { id: "6.3", num: "6.3", title: "Storativity, Hydraulic Conductivity and Specific Capacity", level: 2 },
  { id: "7", num: "7.0", title: "WATER QUALITY ASSESSMENT", level: 1 },
  { id: "7.1", num: "7.1", title: "On-Site Physical Testing", level: 2 },
  { id: "7.2", num: "7.2", title: "Laboratory Chemical and Microbiological Analysis", level: 2 },
  { id: "8", num: "8.0", title: "ENGINEERING RECOMMENDATIONS AND CONCLUSIONS", level: 1 },
  { id: "8.1", num: "8.1", title: "Safe Sustainable Yield", level: 2 },
  { id: "8.2", num: "8.2", title: "Recommended Pump Installation Depth", level: 2 },
  { id: "8.3", num: "8.3", title: "Duty Cycle and Operational Constraints", level: 2 },
  { id: "8.4", num: "8.4", title: "Monitoring and Maintenance", level: 2 },
];

export const PUMP_REFERENCES = [
  "Cooper, H. H. and Jacob, C. E. (1946). A generalized graphical method for evaluating formation constants and summarizing well-field history. Transactions of the American Geophysical Union, 27(4), 526-534.",
  "Theis, C. V. (1935). The relation between the lowering of the piezometric surface and the rate and duration of discharge of a well using groundwater storage. Transactions of the American Geophysical Union, 16(2), 519-524.",
  "Rorabaugh, M. I. (1953). Graphical and theoretical analysis of step-drawdown test data. Proceedings of the American Society of Civil Engineers, 79, 362.",
  "Logan, J. (1964). Estimating transmissibility from routine production tests of water wells. Ground Water, 2(1), 35-37.",
  "Walton, W. C. (1962). Selected analytical methods for well and aquifer evaluation. Illinois State Water Survey Bulletin 49.",
  "Kruseman, G. P. and de Ridder, N. A. (1994). Analysis and Evaluation of Pumping Test Data (2nd ed.). ILRI Publication 47, Wageningen.",
  "Kenya Bureau of Standards (2018). KS EAS 12:2018 Potable water: Specification. Nairobi: KEBS.",
  "World Health Organization (2022). Guidelines for Drinking-water Quality: Fourth edition incorporating the first and second addenda. Geneva: WHO.",
  "Water Resources Authority (2007). Water Resources Management Rules (Legal Notice 171). Nairobi: Government of Kenya.",
];

const num = (x: unknown, d = NaN) => { const n = Number(String(x ?? "").replace(",", ".").trim()); return Number.isFinite(n) ? n : d; };
const s = (x: unknown, d = "") => { const t = String(x ?? "").trim(); return t || d; };
const f1 = (n: number | null | undefined, d = 1, u = "") => (n === null || n === undefined || !Number.isFinite(n) ? "Not determined" : `${n.toFixed(d)}${u ? " " + u : ""}`);
const dms = (v: number, p: string, n: string) => { const a = Math.abs(v), d = Math.floor(a), m = Math.floor((a - d) * 60), sec = ((a - d) * 60 - m) * 60; return `${d}°${String(m).padStart(2, "0")}'${sec.toFixed(1)}" ${v >= 0 ? p : n}`; };
const hm = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(Math.round(min % 60)).padStart(2, "0")}`;

/** every ~n-th reading, always keeping the first and the last */
const thin = <T,>(a: T[], max: number) => { if (a.length <= max) return a; const out: T[] = []; for (let i = 0; i < max; i++) out.push(a[Math.round((i * (a.length - 1)) / (max - 1))]!); return out.filter((x, i, b) => b.indexOf(x) === i); };

/** "6.5-8.5", "<= 1500", "≥5", "1500" against a value */
function verdict(val: string, lim: string): string {
  const v = parseFloat(val.replace(/[^\d.\-]/g, "")); if (!Number.isFinite(v) || /^<|nil|nd/i.test(val.trim()) && false) return "";
  const l = lim.replace(/\s/g, "").replace(/,/g, ""); if (!l || l === "-") return "";
  let m = /^(\d+(?:\.\d+)?)[-–](\d+(?:\.\d+)?)$/.exec(l); if (m) return v >= +m[1]! && v <= +m[2]! ? "Within" : "Outside";
  m = /^(?:≤|<=|<)(\d+(?:\.\d+)?)$/.exec(l); if (m) return v <= +m[1]! ? "Within" : "Exceeds";
  m = /^(?:≥|>=|>)(\d+(?:\.\d+)?)$/.exec(l); if (m) return v >= +m[1]! ? "Within" : "Below";
  m = /^(\d+(?:\.\d+)?)$/.exec(l); if (m) return v <= +m[1]! ? "Within" : "Exceeds";
  return "";
}
export function parseWq(text: unknown): string[][] {
  return String(text ?? "").split(/\r?\n/).map((l) => l.split(/[,;\t]/).map((x) => x.trim())).filter((a) => a.length >= 3 && a[0]);
}

export interface PumpBuild {
  flow: Record<string, Flow[]>; figures: DocFigure[]; appendices: DocAppendix[]; result: PumpResult; cover: [string, string][]; keyTable: string[][]; warnings: string[];
}

export function inputOf(data: Record<string, any>) {
  const swl = num(data.swl), steps = parseSteps(data.stepText, swl);
  return { swl, steps, constRate: num(data.constRate), const: parseReadings(data.constText), recovery: parseReadings(data.recText), boreholeDepth: num(data.boreholeDepth, undefined as any), pumpDepth: num(data.pumpDepth, undefined as any), screenLength: num(data.screenLength, undefined as any), wellRadiusMm: num(data.boreholeDiameterMm, 0) / 2 || undefined };
}
export function checkPump(data: Record<string, any>): string[] {
  const p = inputOf(data), bad: string[] = [];
  if (!Number.isFinite(p.swl)) bad.push("Enter the static water level.");
  if (!(p.constRate > 0)) bad.push("Enter the constant-rate test discharge (m³/h).");
  if (p.const.length < 5) bad.push("Enter at least 5 constant-rate readings (minutes, water level).");
  if (!s(data.clientName)) bad.push("Enter the client name.");
  if (!s(data.county)) bad.push("Enter the county.");
  return bad;
}

async function narrative(data: Record<string, any>, r: PumpResult, progress: (m: string) => Promise<void>): Promise<{ setting: string[]; wq: string }> {
  const where = [s(data.village), s(data.locationName), s(data.subcounty), s(data.county)].filter(Boolean).join(", ");
  const fallback = { setting: [`The borehole is located at ${where || "the project site"}. Groundwater in the area occurs in weathered and fractured zones of the underlying rocks, and its yield depends on the thickness, connectivity and recharge of those zones.`, `The test results in this report show how the aquifer at this borehole responded to pumping. The drawdown and recovery records are used in the sections that follow to describe the aquifer and the borehole.`], wq: "The field readings above are compared with the WHO guideline values and the Kenyan drinking-water standard. Laboratory analysis of a sample taken at the end of the test is recommended before the water is used for drinking." };
  try {
    await progress("Writing the hydrogeological setting…");
    const out = await claude({ tier: "simple", json: true, maxTokens: 1800, system: "You are a Kenyan consulting hydrogeologist writing sections of a borehole test pumping report. Formal, plain English. Do not invent numbers, dates, names or measurements. Return JSON only.", messages: [{ role: "user", content: `Site: ${where}. Borehole depth ${s(data.boreholeDepth)} m. Static water level ${r.swl} m. Geology notes from the client: ${s(data.geology, "none supplied")}. Write: "setting": an array of 2 short paragraphs on the regional and local hydrogeological setting of this area of Kenya (general knowledge only; say what is typical for the area and do not state exact figures you are unsure of); "wq": one paragraph (70 words max) saying that on-site water readings are compared with WHO and Kenyan drinking-water standards and what the reader should do next. Readings supplied: ${s(data.wqText, "none")}. Return {"setting":[..],"wq":".."}.` }] });
    const j = JSON.parse(out.text.replace(/^```json|```$/g, "").trim()) as { setting?: string[]; wq?: string };
    return { setting: Array.isArray(j.setting) && j.setting.length ? j.setting.map(String).slice(0, 3) : fallback.setting, wq: s(j.wq, fallback.wq) };
  } catch { return fallback; }
}

export async function buildPump(data: Record<string, any>, progress: (m: string) => Promise<void>, photos: { buf: Buffer; w: number; h: number; name: string }[] = []): Promise<PumpBuild> {
  const bad = checkPump(data); if (bad.length) throw new Error(bad[0]);
  const p = inputOf(data), r = analyse(p as any), Q = r.qTest;
  const warnings: string[] = [];
  const bh = num(data.boreholeDepth), pumpD = num(data.pumpDepth);
  const lat = num(data.lat), lng = num(data.lng);
  const where = [s(data.village), s(data.locationName), s(data.subcounty), s(data.county) && `${s(data.county)} County`].filter(Boolean).join(", ");
  const ref = s(data.boreholeRef, "the borehole");
  const dur = r.durationMin, durTxt = dur >= 120 ? `${Math.round(dur / 60 * 10) / 10} hours` : `${dur} minutes`;
  const fin = r.constRows[r.constRows.length - 1]!;
  const rec = r.recoveryPct;
  const flow: Record<string, Flow[]> = {}; const P = (id: string, ...ps: string[]) => { (flow[id] ??= []).push(...ps.map((t) => ({ p: t }))); };
  const TB = (id: string, caption: string, head: string[], rows: string[][]) => { (flow[id] ??= []).push({ table: { caption, head, rows } }); };
  const BL = (id: string, items: string[]) => { (flow[id] ??= []).push({ bullets: items }); };
  const ai = await narrative(data, r, progress);
  await progress("Calculating the results…");

  // 1 executive summary
  P("1.1", `This report presents the results of a borehole test pumping carried out for ${s(data.clientName)} at ${where}. The borehole, reference ${ref}${bh ? `, was drilled to ${bh} m below ground level (m bgl)` : ""}. The test was carried out by ${s(data.company, "Dighaz Engineering Limited")} on ${s(data.testDate, "the date shown on the title page")}.`, "The objectives of the test pumping were:");
  BL("1.1", ["To determine the safe sustainable yield of the borehole.", "To evaluate the aquifer properties, including transmissivity and storativity.", "To assess the efficiency of the borehole and how the water level behaves under pumping.", "To check the water clarity and the on-site physical water quality.", "To give recommendations for the permanent pump installation and operation."]);
  const keyRows = [
    ["Borehole depth", bh ? `${bh} m bgl` : "Not supplied"], ["Static water level (SWL)", `${f1(r.swl, 2)} m bgl`], ["Constant-rate test discharge", `${Q} m³/h`], ["Test duration", durTxt],
    ["Maximum drawdown", `${f1(r.maxDrawdown, 2)} m`], ["Pumping water level at end of test", `${f1(fin.level, 2)} m bgl`], ["Specific capacity at end of test", `${f1(r.endSpecCap, 2)} m³/h per m`],
    ["Transmissivity (Cooper-Jacob)", r.T === null ? "Not determined" : `${r.T} m²/day`], ["Transmissivity (Logan)", r.Tlogan === null ? "Not determined" : `${r.Tlogan} m²/day`],
    ["Well efficiency at test rate", r.efficiency === null ? "Not determined (step test needed)" : `${r.efficiency}%`], ["Recovery", rec === null ? "Not recorded" : `${rec}% in ${r.recoveryMin} minutes`],
    ["Safe sustainable yield", `${r.safeYield} m³/h`], ["Recommended pump setting", r.pumpSetting === null ? "Not determined" : `${r.pumpSetting} m bgl`]];
  TB("1.2", "Key findings of the test pumping", ["Parameter", "Value / finding"], keyRows);
  const maxRate = Math.min(Q, Math.round(r.safeYield * 1.15 * 10) / 10);
  P("1.3", `Based on the constant-rate test and the recovery analysis, the following operating recommendations are made:`);
  BL("1.3", [`A production pump rated at about ${r.safeYield} m³/h (and not above ${maxRate} m³/h) should be installed.`, r.pumpSetting === null ? "The pump setting should be fixed by the engineer from the data." : `The pump intake should be set at about ${r.pumpSetting} m bgl.`, `The pump should run for ${rec !== null && rec < 90 ? "12" : "16"} hours in 24, with the rest of the day for the water level to recover.`, "A low-water cut-off (dry-run protection) should be fitted.", "The yield and water level should be checked again once a year.", "A laboratory analysis of the water (chemical and microbiological) should be completed before the water is used for drinking."]);

  // 2 background
  P("2.1", `The borehole is at ${where}. The position recorded at the wellhead is given below.`);
  TB("2.1", "Coordinates of the borehole", ["Coordinate system", "Latitude / Northing", "Longitude / Easting"], Number.isFinite(lat) && Number.isFinite(lng) ? [["WGS 84 (decimal degrees)", lat.toFixed(5) + "°", lng.toFixed(5) + "°"], ["WGS 84 (degrees, minutes, seconds)", dms(lat, "N", "S"), dms(lng, "E", "W")], ["Elevation (approx.)", s(data.elevation) ? `${s(data.elevation)} m asl` : "Not recorded", ""]] : [["Coordinates", "Not recorded", ""]]);
  for (const t of ai.setting) P("2.2", t);
  P("2.3", `The borehole was drilled by ${s(data.drillingCompany, s(data.company, "Dighaz Engineering Limited"))}. The main completion details are in the table below.`);
  TB("2.3", "Borehole construction and completion details", ["Item", "Detail"], ([["Borehole reference", s(data.boreholeRef)], ["Total drilled depth", bh ? `${bh} m bgl` : ""], ["Borehole diameter", s(data.boreholeDiameterMm) ? `${s(data.boreholeDiameterMm)} mm` : ""], ["Casing", s(data.casing)], ["Screen interval", s(data.screen)], ["Gravel pack", s(data.gravel)], ["Sanitary seal", s(data.seal)], ["Wellhead completion", s(data.wellhead)], ["Drilling date", s(data.drillingDate)], ["Test pumping date", s(data.testDate)]] as string[][]).filter((x) => x[1]));

  // 3 equipment
  P("3.1", "The test pump was chosen to deliver more than the expected sustainable yield, so that the aquifer was properly tested. The pump used is described below.");
  TB("3.1", "Test pump specifications", ["Specification", "Detail"], ([["Pump model", s(data.pumpModel)], ["Rated capacity", s(data.pumpCapacity) || `${Q} m³/h (test rate)`], ["Motor rating", s(data.motor)], ["Pump intake depth", Number.isFinite(pumpD) ? `${pumpD} m bgl` : ""], ["Power supply", s(data.power)]] as string[][]).filter((x) => x[1]));
  P("3.2", `${s(data.pipe) ? `The rising main was ${s(data.pipe)}. ` : ""}A non-return valve was fitted above the pump to stop water flowing back into the borehole when the pump stopped, and a gate valve at the surface was used to set the discharge rate for each step. The water was led away from the borehole through a hose to a point downslope, so that it could not flow back into the ground near the borehole and spoil the test.`);
  P("3.3", `${s(data.flowMeter) ? `Discharge was measured with ${s(data.flowMeter)}. ` : "Discharge was measured with a flow meter on the discharge line. "}The rate was checked from time to time by the bucket-and-stopwatch method and the valve was adjusted to keep the rate steady.`);
  P("3.4", `${s(data.levelProbe) ? `Water levels were measured with ${s(data.levelProbe)}. ` : "Water levels were measured with an electric dip meter. "}All levels are given in metres below the top of the casing or the ground level used for the test, as recorded on site.`);

  // 4 method
  P("4.1", `The static water level before pumping started was ${f1(r.swl, 2)} m bgl. ${s(data.preTest)}`.trim());
  P("4.2", r.stepRows.length ? `The step-drawdown test was run in ${r.stepRows.length} steps of increasing discharge (${r.stepRows.map((x) => x.rate).join(", ")} m³/h), each lasting about ${Math.round(r.stepRows.reduce((a, b) => a + b.minutes, 0) / r.stepRows.length)} minutes. The water level at the end of each step was recorded and used to separate the aquifer loss from the well loss.` : "No step-drawdown test was supplied for this borehole, so the well loss and well efficiency could not be worked out.");
  P("4.3", `The constant-rate test was run at ${Q} m³/h for ${durTxt}. The water level was read often at the start and less often later, and the discharge was held steady throughout.`);
  P("4.4", `When the pump was stopped, the water level was read as it rose again, for ${r.recoveryMin ? `${r.recoveryMin} minutes` : "the recovery period"}. The recovery record is used as a check on the transmissivity and to see how quickly the aquifer refills.`);

  // 5 data
  if (r.stepRows.length) TB("5.1", "Step-drawdown test results", ["Step", "Q (m³/h)", "Duration (min)", "Drawdown s (m)", "Specific capacity Q/s (m³/h per m)", "s/Q (m per m³/h)"], r.stepRows.map((x) => [String(x.n), String(x.rate), String(x.minutes), x.drawdown.toFixed(2), x.specCap.toFixed(2), x.sOverQ.toFixed(4)]));
  const rowsC = thin(r.constRows, 30);
  TB("5.1", `Constant-rate test log (${Q} m³/h)`, ["Time (min)", "Time (h:min)", "Water level (m bgl)", "Drawdown (m)"], rowsC.map((x) => [String(x.t), hm(x.t), x.level.toFixed(2), x.drawdown.toFixed(2)]));
  if (r.recRows.length) TB("5.1", "Recovery test log", ["Time since pumping stopped (min)", "Water level (m bgl)", "Residual drawdown (m)", "t/t′"], thin(r.recRows, 25).map((x) => [String(x.t), x.level.toFixed(2), x.residual.toFixed(2), x.ratio.toFixed(2)]));
  P("5.2", `The drawdown after one hour was ${f1(r.constRows.find((x) => x.t >= 60)?.drawdown, 2)} m and at the end of the test (${durTxt}) it was ${f1(fin.drawdown, 2)} m, which puts the pumping water level at ${f1(fin.level, 2)} m bgl.${r.lateChange === null ? "" : ` During the last quarter of the test the drawdown changed by ${f1(r.lateChange, 2)} m, so the water level ${r.stabilised ? "had settled" : "was still falling slowly"} at the end of the test.`}`);
  if (Number.isFinite(bh) && fin.level < bh) P("5.2", `At the end of the test the water was still ${f1(bh - fin.level, 1)} m above the bottom of the borehole.`);
  P("5.3", r.dsLog === null ? "There were not enough readings to draw a straight line through the drawdown against log time." : `Plotted against the logarithm of time, the later readings (from ${Math.max(10, Math.round(dur / 20))} minutes) fall on a straight line with a slope of ${r.dsLog} m per log cycle (correlation R² = ${r.cjFit!.r2.toFixed(3)}). This straight line is what the Cooper-Jacob method needs. The log-log plot is used to look for changes in the shape of the curve that point to boundaries or leakage.`);

  // 6 parameters
  if (r.B !== null && r.C !== null) {
    P("6.1", `The step test was analysed with the Rorabaugh/Jacob equation s = BQ + CQ², where BQ is the loss in the aquifer and CQ² is the loss in the well. The straight line through s/Q against Q gives B = ${r.B} m per m³/h (intercept) and C = ${r.C} m per (m³/h)² (slope).`);
    TB("6.1", "Well loss analysis", ["Item", "Value"], [["Aquifer loss coefficient B", `${r.B} h/m²`], ["Well loss coefficient C", `${r.C} h²/m⁵`], ["C in Walton's units", `${r.Cmin} min²/m⁵`], ["Condition of the well (Walton)", r.wellClass], [`Well efficiency at ${Q} m³/h`, r.efficiency === null ? "Not determined" : `${r.efficiency}%`], ["Fit of the line (R²)", r.stepFit!.r2.toFixed(3)]]);
    P("6.1", `Well efficiency is BQ ÷ (BQ + CQ²) at the test discharge. ${r.efficiency !== null ? `At ${Q} m³/h it is ${r.efficiency}%.` : ""} Walton classes the well as "${r.wellClass.toLowerCase()}".`);
  } else P("6.1", "A step-drawdown test was not supplied, so the well efficiency and the well loss are not given in this report.");
  P("6.2", `Logan's approximation uses the specific capacity at the end of the test: T = 1.22 × Q ÷ s. With Q = ${(Q * 24).toFixed(1)} m³/day and s = ${f1(fin.drawdown, 2)} m, T = ${r.Tlogan} m²/day.`);
  if (r.T !== null) P("6.2", `The Cooper-Jacob straight-line method uses T = 2.303 Q ÷ (4π Δs), where Δs = ${r.dsLog} m per log cycle. With Q = ${(Q * 24).toFixed(1)} m³/day this gives T = ${r.T} m²/day.`);
  if (r.Trec !== null) P("6.2", `The recovery data, analysed with the Theis recovery method (residual drawdown against t/t′), give a slope of ${r.recDs} m per log cycle and T = ${r.Trec} m²/day.`);
  const tr: string[][] = [["Logan's approximation (specific capacity)", f1(r.Tlogan, 1)], ["Cooper-Jacob (pumping)", f1(r.T, 1)], ["Theis recovery", f1(r.Trec, 1)]];
  TB("6.2", "Transmissivity from the different methods (m²/day)", ["Method", "Transmissivity (m²/day)"], tr);
  P("6.2", r.Tbest === null ? "" : `The adopted transmissivity is ${r.Tbest} m²/day, the average of the Cooper-Jacob and recovery results${r.T === null || r.Trec === null ? " (only one of them was available)" : ""}. Logan's value is a quick field estimate and is shown for comparison only.`);
  P("6.3", `The specific capacity at the end of the test is ${f1(r.endSpecCap, 2)} m³/h per metre of drawdown.${r.K !== null ? ` Taking the saturated thickness as ${f1(r.T !== null && r.K ? r.T / r.K : null, 1)} m, the hydraulic conductivity is about ${r.K} m/day.` : ""}${r.S !== null ? ` The storativity estimated from the time where the straight line meets zero drawdown is about ${r.S}. Because it comes from the pumped borehole itself and not from an observation well, this value is only an indication.` : " Storativity could not be estimated because no borehole diameter was supplied, and it needs an observation well to be reliable."}`);

  // 7 water quality
  const wq = parseWq(data.wqText);
  if (wq.length) {
    TB("7.1", "On-site physical water quality", ["Parameter", "Unit", "Result", "WHO guideline", "Kenyan standard (KS)", "Status"], wq.map((a) => [a[0]!, a[1] ?? "", a[2] ?? "", a[3] ?? "-", a[4] ?? "-", verdict(a[2] ?? "", a[4] && a[4] !== "-" ? a[4] : a[3] ?? "") || "—"]));
    P("7.1", ai.wq);
  } else P("7.1", "No on-site water quality readings were supplied. The water should be tested for pH, electrical conductivity, temperature, turbidity and total dissolved solids before it is used.");
  P("7.2", s(data.labNote, "A water sample should be taken at the end of the constant-rate test in sterile bottles and analysed by an accredited laboratory for the major ions, the health-related chemicals (fluoride, nitrate, iron, manganese) and the microbiological indicators (total coliforms and E. coli). The laboratory certificate should be added to this report as an appendix."));

  // 8 recommendations
  P("8.1", `The safe sustainable yield of ${ref} is set at ${r.safeYield} m³/h. This is ${r.safeBasis}. At this rate the water level is expected to be about ${r.predicted[0]!.level} m bgl after 24 hours, ${r.predicted[1]!.level} m bgl after 30 days and ${r.predicted[2]!.level} m bgl after 180 days of continuous pumping, found by extending the straight line of the drawdown against log time.`);
  TB("8.1", "Predicted pumping water level at the safe yield", ["Pumping time", "Drawdown (m)", "Water level (m bgl)"], r.predicted.map((x) => [x.label, x.drawdown.toFixed(2), x.level.toFixed(2)]));
  P("8.2", `${r.pumpNote} ${r.pumpSetting !== null ? `The recommended pump intake is therefore about ${r.pumpSetting} m bgl.` : ""} ${Number.isFinite(pumpD) ? `The test pump was at ${pumpD} m bgl.` : ""} The setting is a recommendation from the test data and should be confirmed by the supervising engineer.`);
  const hrs = rec !== null && rec < 90 ? 12 : 16;
  P("8.3", `To protect the aquifer the pump should work for no more than ${hrs} hours in each 24 hours, with ${24 - hrs} hours of rest for the water level to recover. At ${r.safeYield} m³/h this gives about ${Math.round(r.safeYield * hrs * 10) / 10} m³ per day.${rec !== null ? ` During the test the water level recovered ${rec}% in ${r.recoveryMin} minutes.` : ""}`);
  BL("8.3", [`Pump rate: not more than ${maxRate} m³/h.`, "Fit a low-water cut-off switch to stop dry running.", "Rest the pump one day each week for inspection.", "Service the pump and clean the borehole once a year."]);
  P("8.4", "Monthly: measure the water level and the discharge rate and record them, check the pipes for leaks, and record the power used. Every three months: sample the water and check the pump, valves and pressure gauge. Every year: pull the pump for inspection, develop the borehole to remove fine sediment, and repeat a short pumping test to compare the yield and drawdown with this report.");

  // figures
  await progress("Drawing the graphs…");
  const figures: DocFigure[] = [];
  const add = async (after: string, caption: string, buf: Buffer) => figures.push({ buf, w: 1400, h: 800, caption, after });
  if (r.stepRows.length >= 2) { await add("5.1", "Step-drawdown test: drawdown against discharge", await stepFigure(r)); await add("6.1", "Step-drawdown test: s/Q against Q", await specificFigure(r)); }
  await add("5.2", "Constant-rate test: pumping water level", await levelFigure(r, r.pumpSetting));
  await add("5.3", "Constant-rate test: drawdown against time (semi-log)", await semiLogFigure(r));
  await add("5.3", "Constant-rate test: log-log diagnostic plot", await logLogFigure(r));
  if (r.recFit) await add("6.2", "Recovery test: residual drawdown against t/t′", await recoveryFigure(r));
  const appendices: DocAppendix[] = [];
  appendices.push({ title: "Constant-Rate Test: Complete Data Sheet", intro: "All readings taken during the constant-rate test.", caption: "Complete constant-rate test readings", head: ["Time (min)", "Time (h:min)", "Water level (m bgl)", "Drawdown (m)"], rows: r.constRows.map((x) => [String(x.t), hm(x.t), x.level.toFixed(2), x.drawdown.toFixed(2)]) });
  if (r.recRows.length) appendices.push({ title: "Recovery Test: Complete Data Sheet", intro: "All readings taken after the pump was stopped.", caption: "Complete recovery readings", head: ["Time since stop (min)", "Water level (m bgl)", "Residual drawdown (m)", "t/t′"], rows: r.recRows.map((x) => [String(x.t), x.level.toFixed(2), x.residual.toFixed(2), x.ratio.toFixed(2)]) });
  if (photos.length) appendices.push({ title: "Site Photographs and Laboratory Certificates", caption: "Site photographs", head: [], rows: [], plates: photos.map((x) => ({ buf: x.buf, w: x.w, h: x.h, caption: x.name || "Site photograph" })) });
  appendices.push({ title: "Method Notes", caption: "Methods used", head: ["Quantity", "Method / formula"], rows: [["Well loss", "s = BQ + CQ² (Jacob/Rorabaugh), B and C from s/Q = B + CQ"], ["Well efficiency", "BQ ÷ (BQ + CQ²) × 100"], ["Transmissivity (specific capacity)", "T = 1.22 Q ÷ s (Logan, 1964)"], ["Transmissivity (pumping)", "T = 2.303 Q ÷ (4π Δs) (Cooper and Jacob, 1946)"], ["Transmissivity (recovery)", "T = 2.303 Q ÷ (4π Δs′), residual drawdown against t/t′ (Theis, 1935)"], ["Storativity", "S = 2.25 T t₀ ÷ r² (indicative)"], ["Safe yield", r.safeBasis]] });

  const cover: [string, string][] = [["Client", s(data.clientName)], ["P.O. Box", s(data.clientPobox)], ["Project location", where], ["Borehole reference", s(data.boreholeRef)], ["Borehole depth", bh ? `${bh} m bgl` : ""], ["GPS coordinates", Number.isFinite(lat) ? `Lat: ${lat.toFixed(5)} | Long: ${lng.toFixed(5)}` : ""], ["Test pumping date", s(data.testDate)], ["Tested by", s(data.company, "Dighaz Engineering Limited")], ["Report status", "FINAL"]];
  return { flow, figures, appendices, result: r, cover, keyTable: keyRows, warnings };
}
