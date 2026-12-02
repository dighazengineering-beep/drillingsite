/** Test pumping analysis: step-drawdown, constant-rate (Cooper-Jacob) and recovery (Theis). Every number in the report comes from here, never from the AI. */

export interface Step { rate: number; minutes: number; drawdown: number }           // rate m³/h, length of step, drawdown at the end of the step (m)
export interface Reading { t: number; level: number }                              // minutes, water level (m below the measuring point)
export interface PumpInput {
  swl: number;                      // static water level before the test (m)
  steps: Step[];
  constRate: number;                // m³/h
  const: Reading[];                 // pumping water levels
  recovery: Reading[];              // t = minutes since pumping stopped
  boreholeDepth?: number; pumpDepth?: number; screenLength?: number; wellRadiusMm?: number;
}
export interface Fit { slope: number; intercept: number; r2: number }
export interface PumpResult {
  swl: number; qTest: number; durationMin: number;
  stepRows: { n: number; rate: number; minutes: number; drawdown: number; specCap: number; sOverQ: number }[];
  stepFit: Fit | null; B: number | null; C: number | null; Cmin: number | null; wellClass: string; efficiency: number | null;
  constRows: { t: number; level: number; drawdown: number }[]; maxDrawdown: number; endSpecCap: number;
  cjFit: Fit | null; dsLog: number | null; T: number | null; K: number | null; S: number | null; t0: number | null;
  lateChange: number | null;
  recRows: { t: number; level: number; residual: number; ratio: number }[]; recFit: Fit | null; recDs: number | null; Trec: number | null; recoveryPct: number | null; recoveryMin: number;
  Tbest: number | null; stabilised: boolean; Tlogan: number | null;
  safeYield: number; safeBasis: string; pumpSetting: number | null; predicted: { label: string; minutes: number; drawdown: number; level: number }[]; pumpNote: string;
}

const r = (x: number, d = 2) => Math.round(x * 10 ** d) / 10 ** d;
export function fit(xs: number[], ys: number[]): Fit | null {
  const n = xs.length; if (n < 2) return null;
  const mx = xs.reduce((a, b) => a + b, 0) / n, my = ys.reduce((a, b) => a + b, 0) / n;
  let sxx = 0, sxy = 0, syy = 0; for (let i = 0; i < n; i++) { sxx += (xs[i]! - mx) ** 2; sxy += (xs[i]! - mx) * (ys[i]! - my); syy += (ys[i]! - my) ** 2; }
  if (sxx === 0) return null;
  const slope = sxy / sxx; return { slope, intercept: my - slope * mx, r2: syy === 0 ? 1 : (sxy * sxy) / (sxx * syy) };
}

/** Lines of "minutes, level" (comma, tab, space or semicolon) -> readings. Bad lines are skipped. */
export function parseReadings(text: unknown): Reading[] {
  return String(text ?? "").split(/\r?\n/).map((l) => l.trim().split(/[\s,;\t]+/).map((x) => Number(x.replace(",", ".")))).filter((a) => a.length >= 2 && Number.isFinite(a[0]) && Number.isFinite(a[1]) && a[0]! >= 0).map((a) => ({ t: a[0]!, level: a[1]! })).sort((a, b) => a.t - b.t);
}
/** Lines of "rate, minutes, level" (the water level at the end of each step) -> steps; the drawdown is level - SWL. */
export function parseSteps(text: unknown, swl: number): Step[] {
  return String(text ?? "").split(/\r?\n/).map((l) => l.trim().split(/[\s,;\t]+/).map((x) => Number(x.replace(",", ".")))).filter((a) => a.length >= 3 && a.slice(0, 3).every(Number.isFinite) && a[0]! > 0).map((a) => ({ rate: a[0]!, minutes: a[1]!, drawdown: a[2]! - swl })).filter((s) => s.drawdown > 0).sort((a, b) => a.rate - b.rate);
}

export function analyse(p: PumpInput): PumpResult {
  const swl = p.swl, Q = p.constRate; const Qd = Q * 24; // m³/day
  // step test
  const stepRows = p.steps.map((s, i) => ({ n: i + 1, rate: s.rate, minutes: s.minutes, drawdown: r(s.drawdown), specCap: r(s.rate / s.drawdown), sOverQ: r(s.drawdown / s.rate, 4) }));
  const stepFit = fit(p.steps.map((s) => s.rate), p.steps.map((s) => s.drawdown / s.rate));
  const B = stepFit ? Math.max(0, stepFit.intercept) : null, C = stepFit ? Math.max(0, stepFit.slope) : null;
  const Cmin = C === null ? null : C * 3600;   // min²/m⁵ (Walton)
  const wellClass = Cmin === null ? "Not determined" : Cmin < 0.5 ? "Properly designed and developed" : Cmin < 1 ? "Mild deterioration or clogging" : Cmin < 4 ? "Clogging is a problem" : "Severe clogging, difficult to restore";
  const effAt = (q: number) => (B !== null && C !== null && B * q + C * q * q > 0 ? (B * q) / (B * q + C * q * q) : null);
  // constant-rate test
  const constRows = p.const.map((x) => ({ t: x.t, level: x.level, drawdown: r(x.level - swl) }));
  const maxDrawdown = constRows.length ? Math.max(...constRows.map((x) => x.drawdown)) : 0;
  const durationMin = p.const.length ? Math.max(...p.const.map((x) => x.t)) : 0;
  const endDd = constRows.length ? constRows[constRows.length - 1]!.drawdown : 0;
  const late = constRows.filter((x) => x.t >= Math.max(10, durationMin / 20) && x.drawdown > 0);
  const cjFit = fit(late.map((x) => Math.log10(x.t)), late.map((x) => x.drawdown));
  const dsLog = cjFit && cjFit.slope > 0 ? cjFit.slope : null;
  const T = dsLog ? (2.303 * Qd) / (4 * Math.PI * dsLog) : null;
  const b = p.screenLength && p.screenLength > 0 ? p.screenLength : p.boreholeDepth && p.boreholeDepth > swl ? p.boreholeDepth - swl : null;
  const K = T !== null && b ? T / b : null;
  const t0 = cjFit && cjFit.slope > 0 ? 10 ** (-cjFit.intercept / cjFit.slope) : null;      // minutes where the line meets zero drawdown
  const rw = (p.wellRadiusMm ?? 0) / 1000;
  const S = T !== null && t0 !== null && rw > 0 ? (2.25 * T * (t0 / 1440)) / (rw * rw) : null;
  const lastQuarter = constRows.filter((x) => x.t >= durationMin * 0.75); const lateChange = lastQuarter.length >= 2 ? r(lastQuarter[lastQuarter.length - 1]!.drawdown - lastQuarter[0]!.drawdown) : null;
  const stabilised = lateChange !== null && Math.abs(lateChange) <= 0.1 * Math.max(endDd, 1) / 1;
  // recovery
  const recRows = p.recovery.filter((x) => x.t > 0).map((x) => ({ t: x.t, level: x.level, residual: r(x.level - swl), ratio: r((durationMin + x.t) / x.t, 2) }));
  const recFit = fit(recRows.filter((x) => x.residual > 0).map((x) => Math.log10(x.ratio)), recRows.filter((x) => x.residual > 0).map((x) => x.residual));
  const recDs = recFit && recFit.slope > 0 ? recFit.slope : null;
  const Trec = recDs ? (2.303 * Qd) / (4 * Math.PI * recDs) : null;
  const recoveryMin = recRows.length ? Math.max(...recRows.map((x) => x.t)) : 0;
  const lastRes = recRows.length ? recRows[recRows.length - 1]!.residual : null;
  const recoveryPct = lastRes !== null && endDd > 0 ? r(Math.min(100, Math.max(0, (1 - lastRes / endDd) * 100)), 1) : null;
  const Tlogan = endDd > 0 ? 1.22 * Qd / endDd : null;   // Logan (1964): T = 1.22 Q/s, m²/day
  const Tbest = T !== null && Trec !== null ? (T + Trec) / 2 : T ?? Trec;
  // safe yield and pump setting (indicative; the engineer confirms)
  let frac = 0.75, basis = "75% of the constant-rate test discharge";
  if (!stabilised || (recoveryPct !== null && recoveryPct < 90)) { frac = 0.6; basis = "60% of the constant-rate test discharge, because the water level had not stabilised or recovery was incomplete"; }
  else if (recoveryPct !== null && recoveryPct >= 95 && stabilised) { frac = 0.8; basis = "80% of the constant-rate test discharge (water level stable and recovery above 95%)"; }
  const safeYield = r(Q * frac, 1);
  const lineAt = (tmin: number) => (cjFit ? cjFit.intercept + cjFit.slope * Math.log10(tmin) : endDd);
  const preds = [["24 hours", 1440], ["30 days", 43200], ["180 days", 259200]] as const;
  const predicted = preds.map(([label, m]) => { const s = Math.max(endDd, lineAt(m)) * (safeYield / Q); return { label, minutes: m, drawdown: r(s), level: r(swl + s) }; });
  const worst = predicted[predicted.length - 1]!;
  let pumpSetting: number | null = r(worst.level + 5, 0);
  let pumpNote = `Indicative pump intake depth: the predicted pumping level after 180 days at ${safeYield} m³/h plus a 5 m safety margin.`;
  if (p.boreholeDepth && pumpSetting > p.boreholeDepth - 3) { pumpNote += ` This is close to or below the borehole bottom (${p.boreholeDepth} m), so the abstraction rate should be reduced or the borehole deepened.`; }
  return {
    swl, qTest: Q, durationMin, stepRows, stepFit, B: B === null ? null : r(B, 4), C: C === null ? null : r(C, 5), Cmin: Cmin === null ? null : r(Cmin, 3), wellClass, efficiency: effAt(Q) === null ? null : r(effAt(Q)! * 100, 1),
    constRows, maxDrawdown, endSpecCap: endDd > 0 ? r(Q / endDd) : 0, cjFit, dsLog: dsLog === null ? null : r(dsLog, 3), T: T === null ? null : r(T, 1), K: K === null ? null : r(K, 2), S: S === null ? null : Number(S.toPrecision(2)), t0: t0 === null ? null : r(t0, 2),
    lateChange, recRows, recFit, recDs: recDs === null ? null : r(recDs, 3), Trec: Trec === null ? null : r(Trec, 1), recoveryPct, recoveryMin, Tbest: Tbest === null ? null : r(Tbest, 1), stabilised, Tlogan: Tlogan === null ? null : r(Tlogan, 1),
    safeYield, safeBasis: basis, pumpSetting, predicted, pumpNote,
  };
}
