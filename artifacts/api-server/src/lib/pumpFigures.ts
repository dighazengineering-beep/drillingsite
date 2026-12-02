import { chartBase } from "./hydroFigures";
import type { PumpResult } from "./pumpCalc";

interface Series { pts: [number, number][]; color: string; line?: boolean; label?: string; dash?: boolean }
interface Plot { title: string; xl: string; yl: string; xlog?: boolean; ylog?: boolean; down?: boolean; series: Series[]; xmin?: number; ymin?: number; ymax?: number; xmax?: number }

const nice = (lo: number, hi: number, n = 6) => { const span = hi - lo || 1, raw = span / n, p = 10 ** Math.floor(Math.log10(raw)); const f = raw / p; const st = (f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10) * p; return { lo: Math.floor(lo / st) * st, hi: Math.ceil(hi / st) * st, st }; };
const fmt = (v: number) => (Math.abs(v) >= 1000 ? String(Math.round(v)) : String(Math.round(v * 1000) / 1000));

async function plot(o: Plot, W = 1400, H = 800): Promise<Buffer> {
  const L = 130, R = 60, T = 80, B = 120;
  const { c, g } = chartBase(W, H, o.title);
  const all = o.series.flatMap((s) => s.pts).filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y) && (!o.xlog || x > 0) && (!o.ylog || y > 0));
  const pw = W - L - R, ph = H - T - B;
  const tx = (x: number) => (o.xlog ? Math.log10(x) : x), ty = (y: number) => (o.ylog ? Math.log10(y) : y);
  const xs = all.map(([x]) => tx(x)), ys = all.map(([, y]) => ty(y));
  let x0 = o.xmin !== undefined ? tx(o.xmin) : Math.min(...xs, Infinity), x1 = o.xmax !== undefined ? tx(o.xmax) : Math.max(...xs, -Infinity);
  let y0 = o.ymin !== undefined ? ty(o.ymin) : Math.min(...ys), y1 = o.ymax !== undefined ? ty(o.ymax) : Math.max(...ys);
  if (!all.length) { x0 = 0; x1 = 1; y0 = 0; y1 = 1; }
  if (o.xlog) { x0 = Math.floor(x0); x1 = Math.ceil(x1); if (x1 === x0) x1 = x0 + 1; } else { const n = nice(x0, x1); x0 = n.lo; x1 = n.hi; }
  if (o.ylog) { y0 = Math.floor(y0); y1 = Math.ceil(y1); if (y1 === y0) y1 = y0 + 1; } else { const n = nice(Math.min(y0, o.down ? 0 : y0), y1); y0 = n.lo; y1 = n.hi; }
  const X = (x: number) => L + ((tx(x) - x0) / (x1 - x0)) * pw;
  const Y = (y: number) => { const f = (ty(y) - y0) / (y1 - y0); return o.down ? T + f * ph : T + ph - f * ph; };
  g.font = "18px ReportSans"; g.lineWidth = 1;
  // grid and tick labels
  const xt: number[] = []; if (o.xlog) for (let e = x0; e <= x1; e++) { for (let m = 1; m < 10; m++) { const v = m * 10 ** e; if (Math.log10(v) <= x1 + 1e-9) xt.push(v); } } else { const st = nice(x0, x1).st; for (let v = x0; v <= x1 + 1e-9; v += st) xt.push(v); }
  g.textAlign = "center"; g.fillStyle = "#334";
  for (const v of xt) { const px = X(v); const major = !o.xlog || /^10*$/.test(String(Math.round(v / 10 ** Math.floor(Math.log10(v))))) && v / 10 ** Math.floor(Math.log10(v)) === 1; g.strokeStyle = major ? "#c9d2dc" : "#e8edf2"; g.beginPath(); g.moveTo(px, T); g.lineTo(px, T + ph); g.stroke(); if (major || !o.xlog) g.fillText(fmt(v), px, T + ph + 28); }
  const yt: number[] = []; if (o.ylog) for (let e = y0; e <= y1; e++) { for (let m = 1; m < 10; m++) { const v = m * 10 ** e; if (Math.log10(v) <= y1 + 1e-9) yt.push(v); } } else { const st = nice(y0, y1).st; for (let v = y0; v <= y1 + 1e-9; v += st) yt.push(v); }
  g.textAlign = "right";
  for (const v of yt) { const py = Y(v); const major = !o.ylog || v / 10 ** Math.floor(Math.log10(v)) === 1; g.strokeStyle = major ? "#c9d2dc" : "#e8edf2"; g.beginPath(); g.moveTo(L, py); g.lineTo(L + pw, py); g.stroke(); if (major || !o.ylog) g.fillText(fmt(v), L - 10, py + 6); }
  g.strokeStyle = "#334"; g.lineWidth = 2; g.strokeRect(L, T, pw, ph);
  g.fillStyle = "#223"; g.font = "bold 20px ReportSans"; g.textAlign = "center"; g.fillText(o.xl, L + pw / 2, H - 28);
  g.save(); g.translate(34, T + ph / 2); g.rotate(-Math.PI / 2); g.fillText(o.yl, 0, 0); g.restore();
  g.save(); g.beginPath(); g.rect(L, T, pw, ph); g.clip();
  for (const s of o.series) {
    const pts = s.pts.filter(([x, y]) => Number.isFinite(x) && Number.isFinite(y) && (!o.xlog || x > 0) && (!o.ylog || y > 0));
    g.strokeStyle = s.color; g.fillStyle = s.color;
    if (s.line) { g.lineWidth = 3; g.setLineDash(s.dash ? [14, 9] : []); g.beginPath(); pts.forEach(([x, y], i) => (i ? g.lineTo(X(x), Y(y)) : g.moveTo(X(x), Y(y)))); g.stroke(); g.setLineDash([]); }
    else for (const [x, y] of pts) { g.beginPath(); g.arc(X(x), Y(y), 6, 0, 7); g.fill(); }
  }
  g.restore();
  // legend
  const lab = o.series.filter((s) => s.label); let lx = L + 18; g.font = "17px ReportSans"; g.textAlign = "left";
  lab.forEach((s) => { const ly = T + 26; g.fillStyle = "#ffffffdd"; const w = g.measureText(s.label!).width; g.fillRect(lx - 6, ly - 18, w + 50, 26); g.strokeStyle = s.color; g.fillStyle = s.color; if (s.line) { g.lineWidth = 3; g.setLineDash(s.dash ? [8, 5] : []); g.beginPath(); g.moveTo(lx, ly - 5); g.lineTo(lx + 30, ly - 5); g.stroke(); g.setLineDash([]); } else { g.beginPath(); g.arc(lx + 15, ly - 5, 6, 0, 7); g.fill(); } g.fillStyle = "#223"; g.fillText(s.label!, lx + 38, ly); lx += w + 70; });
  return c.toBuffer("image/png");
}

const BLUE = "#0B3A8C", GREEN = "#2E8B3D", RED = "#c0392b";
const lineOf = (f: { slope: number; intercept: number } | null, xs: number[], inv = (v: number) => v): [number, number][] => (f && xs.length ? [Math.min(...xs), Math.max(...xs)].map((x) => [inv(x), f.intercept + f.slope * x] as [number, number]) : []);

export async function stepFigure(r: PumpResult): Promise<Buffer> {
  const q = r.stepRows.map((s) => s.rate), hi = Math.max(...q, 1);
  const curve: [number, number][] = r.B !== null && r.C !== null ? Array.from({ length: 21 }, (_, i) => { const x = (hi * 1.1 * i) / 20; return [x, r.B! * x + r.C! * x * x] as [number, number]; }) : [];
  return plot({ title: "Step-drawdown test: drawdown against discharge", xl: "Discharge, Q (m³/h)", yl: "Drawdown, s (m)", down: true, xmin: 0, ymin: 0, series: [
    { pts: r.stepRows.map((s) => [s.rate, s.drawdown]), color: BLUE, label: "Measured drawdown" }, { pts: curve, color: RED, line: true, label: "s = BQ + CQ²" }] });
}
export async function specificFigure(r: PumpResult): Promise<Buffer> {
  const hi = Math.max(...r.stepRows.map((s) => s.rate), 1);
  return plot({ title: "Step-drawdown test: s/Q against Q", xl: "Discharge, Q (m³/h)", yl: "Specific drawdown, s/Q (m per m³/h)", xmin: 0, ymin: 0, series: [
    { pts: r.stepRows.map((s) => [s.rate, s.sOverQ]), color: BLUE, label: "s/Q" },
    ...(r.stepFit ? [{ pts: [0, hi * 1.1].map((x) => [x, r.stepFit!.intercept + r.stepFit!.slope * x] as [number, number]), color: RED, line: true, label: `B = ${r.B}, C = ${r.C}` }] : [])] });
}
export async function semiLogFigure(r: PumpResult): Promise<Buffer> {
  const pts = r.constRows.filter((x) => x.t > 0 && x.drawdown > 0).map((x) => [x.t, x.drawdown] as [number, number]);
  const ts = pts.map((p) => p[0]);
  const line = r.cjFit && ts.length ? [Math.max(1, Math.min(...ts)), Math.max(...ts)].map((t) => [t, r.cjFit!.intercept + r.cjFit!.slope * Math.log10(t)] as [number, number]) : [];
  return plot({ title: "Constant-rate test: drawdown against time (semi-log)", xl: "Time since pumping started, t (min, log scale)", yl: "Drawdown, s (m)", xlog: true, down: true, ymin: 0, series: [{ pts, color: BLUE, label: "Measured drawdown" }, { pts: line, color: RED, line: true, label: r.dsLog ? `Cooper–Jacob line, Δs = ${r.dsLog} m per log cycle` : "Straight-line fit" }] });
}
export async function logLogFigure(r: PumpResult): Promise<Buffer> {
  const pts = r.constRows.filter((x) => x.t > 0 && x.drawdown > 0).map((x) => [x.t, x.drawdown] as [number, number]);
  return plot({ title: "Constant-rate test: log–log diagnostic plot", xl: "Time, t (min, log scale)", yl: "Drawdown, s (m, log scale)", xlog: true, ylog: true, series: [{ pts, color: BLUE, label: "Measured drawdown" }, { pts, color: "#7f93b8", line: true }] });
}
export async function levelFigure(r: PumpResult, pump?: number | null): Promise<Buffer> {
  const pts = [[0, r.swl] as [number, number], ...r.constRows.map((x) => [x.t, x.level] as [number, number])];
  const T = Math.max(...pts.map((p) => p[0]), 1);
  return plot({ title: "Constant-rate test: pumping water level", xl: "Time since pumping started, t (min)", yl: "Water level (m below ground)", down: true, xmin: 0, series: [
    { pts, color: BLUE, line: true, label: "Pumping water level" }, { pts: [[0, r.swl], [T, r.swl]], color: GREEN, line: true, dash: true, label: `Static water level ${r.swl} m` },
    ...(pump ? [{ pts: [[0, pump], [T, pump]] as [number, number][], color: RED, line: true, dash: true, label: `Pump intake ${pump} m` }] : [])] });
}
export async function recoveryFigure(r: PumpResult): Promise<Buffer> {
  const pts = r.recRows.filter((x) => x.residual > 0).map((x) => [x.ratio, x.residual] as [number, number]);
  const line = r.recFit && pts.length ? [Math.min(...pts.map((p) => p[0])), Math.max(...pts.map((p) => p[0]))].map((x) => [x, r.recFit!.intercept + r.recFit!.slope * Math.log10(x)] as [number, number]) : [];
  return plot({ title: "Recovery test: residual drawdown against t/t′", xl: "t/t′ (log scale)", yl: "Residual drawdown, s′ (m)", xlog: true, down: false, ymin: 0, series: [{ pts, color: BLUE, label: "Measured residual drawdown" }, { pts: line, color: RED, line: true, label: r.recDs ? `Δs′ = ${r.recDs} m per log cycle` : "Straight-line fit" }] });
}
