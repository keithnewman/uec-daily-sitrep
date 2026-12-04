import * as Plot from "@observablehq/plot";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Measure } from "../data/measures";
import { isoDate } from "../data/places";
import { dLong, fmt, nf } from "../lib/format";
import { fromFrame, seriesName, type Series } from "../lib/seasons";

const DAY = 864e5;
// Previous seasons: one dash pattern each, most recent first. Colours come from
// CSS (.p1 to .p4, darker = more recent), so a theme switch needs no redraw.
const DASH = ["7 4", "2 3", "10 3 2 3", "3 6", "1 3", "12 4"];

type Style = Pick<Series, "k" | "slot" | "cls" | "dash">;
export const seriesClass = (s: Style) =>
  s.cls ?? (s.k === 0 ? "s-cur" : `s-prev p${Math.min(s.slot, 3) + 1}`);
export const seriesDash = (s: Style) =>
  s.dash !== undefined ? (s.dash ?? undefined) : s.k === 0 ? undefined : DASH[s.slot % DASH.length];

/** A short line in a series' colour and dash, for legends and tooltips. */
export function Swatch({ s, width = 28 }: { s: Style; width?: number }) {
  return (
    <svg width={width} height={10} aria-hidden="true" className={seriesClass(s)}>
      <line x1={0} x2={width} y1={5} y2={5} stroke="currentColor" strokeWidth={s.k === 0 ? 2.5 : 2} strokeDasharray={seriesDash(s)} />
    </svg>
  );
}

function niceTicks(lo: number, hi: number, n: number, whole: boolean): number[] {
  // Counts start at 0 and step in whole numbers, even when every value is 0 or 1.
  if (whole) hi = Math.max(hi, lo + 1);
  else if (lo === hi) { lo -= 1; hi += 1; }
  const raw = whole ? Math.max(1, (hi - lo) / n) : (hi - lo) / n;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const step = (whole && raw <= 10 ? [1, 2, 5, 10] : [1, 2, 2.5, 5, 10]).map((s) => s * mag).find((s) => raw <= s) ?? 10 * mag;
  const out: number[] = [];
  for (let v = Math.floor(lo / step) * step; v <= Math.ceil(hi / step) * step + step / 2; v += step) {
    out.push(+v.toFixed(10));
  }
  return out;
}

interface LineChartProps {
  series: Series[];
  measure: Measure;
  /** Accessible name: the chart's heading and summary. */
  label: string;
  small?: boolean;
  /** id of the visible hint explaining the keyboard controls. Every chart has one. */
  hintId: string;
  /** How previous seasons are lined up, to give each season's real date. */
  byWeekday?: boolean;
  /** Top of the y axis at least, so charts side by side share a scale. */
  yMax?: number;
  /** Bottom of the y axis at most (percentages don't start at 0). */
  yMin?: number;
  /**
   * Several measures on one chart: each series carries its own label and style,
   * and none gets the current season's area fill and end dot.
   */
  multi?: boolean;
  /** Start a count axis at zero (the default); false fits the axis to the data. */
  zero?: boolean;
  /** Room for direct labels at the right, in px, when they are longer than a season. */
  labelSpace?: number;
  /** With the axis at zero, shade this season's lines down to the baseline (multi charts only). */
  shadeCurrent?: boolean;
}

/**
 * A season-comparison line chart drawn with Observable Plot, with a crosshair
 * and tooltip on hover and from the keyboard (arrow keys by a day, Page
 * Up/Down by a week, Home/End, Escape to hide). Small multiples get the same
 * keyboard behaviour; `small` only changes the size and the labels.
 *
 * React note: Plot isn't a React library, so this component gives React an
 * empty <div> and fills it itself. `useRef` gets hold of the <div>;
 * `useEffect` runs Plot after React has rendered, and again whenever the
 * data, the measure or the width change. Its cleanup removes the old chart.
 */
export function LineChart({ series, measure, label, small = false, hintId, byWeekday = false, yMax, yMin, multi = false, zero = true, labelSpace, shadeCurrent = false }: LineChartProps) {
  const wrap = useRef<HTMLDivElement>(null);
  const host = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [hover, setHover] = useState<number | null>(null);
  const [readout, setReadout] = useState("");

  useEffect(() => {
    const el = wrap.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const w = Math.round(entry?.contentRect.width ?? 0);
      setWidth((old) => (Math.abs(old - w) > 4 ? w : old));
    });
    ro.observe(el);
    setWidth(Math.round(el.getBoundingClientRect().width) || 600);
    return () => ro.disconnect();
  }, []);

  // Everything that depends only on the data and the size.
  const geo = useMemo(() => {
    const all = series.flatMap((s) => s.points);
    const vals = all.map((p) => p.v).filter((v): v is number => v != null);
    if (!vals.length || !width) return null;
    const W = Math.max(260, width);
    const H = small ? 160 : Math.round(Math.min(340, Math.max(240, W * 0.4)));
    const m = { top: 10, right: small ? 10 : (labelSpace ?? (multi ? 130 : 70)), bottom: 26, left: small ? 46 : 54 };
    let lo = Math.min(...vals, yMin ?? Infinity);
    const hi0 = Math.max(...vals, yMax ?? -Infinity);
    if (measure.unit === "count" && zero) lo = 0;
    const yTicks = niceTicks(lo, hi0, small ? 3 : 5, measure.unit === "count");
    const y0 = yTicks[0] as number, y1 = yTicks[yTicks.length - 1] as number;
    const xs = all.map((p) => p.x.getTime());
    const x0 = new Date(Math.min(...xs)), x1 = new Date(Math.max(...xs));
    const months: Date[] = [];
    for (let d = new Date(Date.UTC(x0.getUTCFullYear(), x0.getUTCMonth() + 1, 1)); d <= x1; d = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1))) {
      months.push(d);
    }
    const ih = H - m.top - m.bottom, iw = W - m.left - m.right;
    const px = (d: Date) => m.left + ((d.getTime() - x0.getTime()) / (x1.getTime() - x0.getTime() || 1)) * iw;
    const py = (v: number) => m.top + (1 - (v - y0) / (y1 - y0)) * ih;
    return { W, H, m, y0, y1, yTicks, x0, x1, months, px, py, iw, ih, ndays: Math.round((x1.getTime() - x0.getTime()) / DAY) };
  }, [series, measure, width, small, yMax, yMin, zero, multi, labelSpace]);

  // Draw the chart with Plot.
  useEffect(() => {
    const el = host.current;
    if (!el || !geo) return;
    const { W, H, m, y0, y1, yTicks, x0, x1, months, py, ih } = geo;
    const marks: Plot.Markish[] = [];
    if (multi) {
      // Bands first, so every line draws over them; then previous seasons, then this season.
      for (const s of series.filter((x) => x.band)) {
        const pts = s.points.map((p) => ({ x: p.x, y1: p.v == null ? null : s.band!.lower(p.row), y2: p.v }));
        marks.push(Plot.areaY(pts, { x: "x", y1: "y1", y2: "y2", fill: "currentColor", fillOpacity: 0.28, className: seriesClass(s) }));
      }
      // With the axis at zero, this season's lines can be shaded down to the baseline.
      if (zero && shadeCurrent) {
        for (const s of series.filter((x) => x.k === 0 && !x.band)) {
          marks.push(Plot.areaY(s.points, { x: "x", y1: y0, y2: "v", fill: "currentColor", fillOpacity: 0.16, className: seriesClass(s) }));
        }
      }
      for (const s of [...series].sort((a, b) => b.k - a.k)) {
        marks.push(Plot.lineY(s.points, { x: "x", y: "v", stroke: "currentColor", strokeWidth: s.k === 0 ? 2.5 : 2, strokeDasharray: seriesDash(s), className: seriesClass(s) }));
      }
    }
    // Oldest first, so more recent seasons draw on top.
    for (const s of multi ? [] : [...series].slice(1).reverse()) {
      marks.push(Plot.lineY(s.points, { x: "x", y: "v", stroke: "currentColor", strokeWidth: 2, strokeDasharray: seriesDash(s), className: seriesClass(s) }));
    }
    const cur = multi ? undefined : series[0];
    const curPts = cur ? cur.points.filter((p) => p.v != null) : [];
    const last = curPts[curPts.length - 1];
    if (cur && last) {
      marks.push(
        Plot.areaY(cur.points, { x: "x", y1: y0, y2: "v", fill: "currentColor", fillOpacity: 0.08, className: "s-cur" }),
        Plot.lineY(cur.points, { x: "x", y: "v", stroke: "currentColor", strokeWidth: 2.5, className: "s-cur" }),
        Plot.dot([last], { x: "x", y: "v", r: 4.5, fill: "currentColor", stroke: "white", strokeWidth: 2, className: "s-cur end-dot" }),
      );
    }
    if (!small) {
      // Direct labels in the right margin, nudged apart so they never overlap.
      const labels = series
        .map((s) => {
          const lp = s.points.filter((p) => p.v != null).pop();
          return lp ? { s, py: py(lp.v as number) } : null;
        })
        .filter((l): l is { s: Series; py: number } => l != null)
        .sort((a, b) => a.py - b.py);
      for (let i = 1; i < labels.length; i++) {
        const prev = labels[i - 1] as { py: number }, here = labels[i] as { py: number };
        if (here.py - prev.py < 14) here.py = prev.py + 14;
      }
      const overflow = labels.length ? (labels[labels.length - 1] as { py: number }).py - (m.top + ih) : 0;
      if (overflow > 0) labels.forEach((l) => (l.py -= overflow));
      const toValue = (p: number) => y0 + (1 - (p - m.top) / ih) * (y1 - y0);
      for (const l of labels) {
        marks.push(
          Plot.text([{ x: x1, y: toValue(l.py), t: seriesName(l.s) }], {
            x: "x", y: "y", text: "t", dx: 10, textAnchor: "start", fill: "currentColor",
            fontWeight: l.s.k === 0 ? 700 : 400, className: l.s.k === 0 ? "dlabel" : "dlabel prev", clip: false,
          }),
        );
      }
    }
    const svg = Plot.plot({
      width: W, height: H,
      marginTop: m.top, marginRight: m.right, marginBottom: m.bottom, marginLeft: m.left,
      style: { background: "transparent", color: "var(--text-2)", fontFamily: "var(--font)", fontSize: "12px", overflow: "visible" },
      x: { type: "utc", domain: [x0, x1], ticks: months, tickFormat: (d: Date) => d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" }), label: null },
      y: { domain: [y0, y1], ticks: yTicks, grid: true, label: null, tickFormat: (v: number) => (measure.unit === "pct" ? `${Math.round(v * 100)}%` : nf.format(v)) },
      marks,
    });
    svg.setAttribute("aria-hidden", "true");
    el.replaceChildren(svg);
    return () => svg.remove();
  }, [geo, series, measure, small, multi, shadeCurrent, zero]);

  if (!geo) {
    return (
      <div ref={wrap} className="chart">
        <p className="note">No figures reported for this measure.</p>
      </div>
    );
  }

  const cur = series[0];
  const lastIdx = (() => {
    const lp = cur?.points.filter((p) => p.v != null).pop();
    return lp ? Math.round((lp.x.getTime() - geo.x0.getTime()) / DAY) : geo.ndays;
  })();
  const dayAt = (i: number) => new Date(geo.x0.getTime() + i * DAY);
  const rowsAt = (i: number) => {
    const xd = dayAt(i);
    return series.map((s) => ({ s, p: s.byX.get(isoDate(xd)), xd: fromFrame(xd, s.k, byWeekday) }));
  };
  const move = (i: number, announce: boolean) => {
    const idx = Math.max(0, Math.min(geo.ndays, i));
    setHover(idx);
    if (announce) {
      setReadout(
        rowsAt(idx)
          .map(({ s, p, xd }) => `${seriesName(s)}${s.label ? ` (${s.season})` : ""}, ${dLong.format(p?.date ?? xd)}: ${p ? fmt(measure, p.v) : "not in season"}`)
          .join(". "),
      );
    }
  };

  const hx = hover == null ? null : geo.px(dayAt(hover));
  const tipLeft = hx == null ? 0 : hx + 12 + 220 > geo.W ? Math.max(0, hx - 232) : hx + 12;

  return (
    <>
      {/* The chart is an image that can be focused and explored with the arrow keys,
          which read out each day's values; the hint below says so. */}
      {/* eslint-disable-next-line jsx-a11y/no-noninteractive-element-interactions */}
      <div
        ref={wrap}
        className="chart"
        role="img"
        aria-roledescription="interactive chart"
        aria-label={label}
        aria-describedby={hintId}
        // eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex
        tabIndex={0}
        onPointerMove={(e) => {
          const r = e.currentTarget.getBoundingClientRect();
          const x = e.clientX - r.left;
          if (x < geo.m.left || x > geo.W - geo.m.right) return;
          move(Math.round(((x - geo.m.left) / geo.iw) * geo.ndays), false);
        }}
        onPointerLeave={() => {
          if (document.activeElement !== wrap.current) setHover(null);
        }}
        onFocus={() => move(hover ?? lastIdx, true)}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          const step = ({ ArrowLeft: -1, ArrowRight: 1, PageUp: -7, PageDown: 7 } as Record<string, number>)[e.key];
          const base = hover ?? lastIdx;
          if (step) move(base + step, true);
          else if (e.key === "Home") move(0, true);
          else if (e.key === "End") move(geo.ndays, true);
          else if (e.key === "Escape") setHover(null);
          else return;
          e.preventDefault();
        }}
      >
        <div ref={host} />
        {hover != null && hx != null && (
          <svg className="xhair-layer" width={geo.W} height={geo.H} aria-hidden="true">
            <line className="xhair" x1={hx} x2={hx} y1={geo.m.top} y2={geo.m.top + geo.ih} />
            {rowsAt(hover).map(({ s, p }) =>
              p && p.v != null ? (
                <circle key={seriesName(s)} className={`${seriesClass(s)} ${s.k ? "hover-prev" : "hover-cur"}`} cx={hx} cy={geo.py(p.v)} r={s.k ? 3.5 : 4.5} />
              ) : null,
            )}
          </svg>
        )}
        {hover != null && (
          <div className="tip" style={{ left: tipLeft, top: geo.m.top }} aria-hidden="true">
            <table>
              <caption>{measure.label}</caption>
              <tbody>
                {rowsAt(hover).map(({ s, p, xd }) => (
                  <tr key={seriesName(s)}>
                    <td><Swatch s={s} width={18} /></td>
                    {s.label && <td>{s.label}</td>}
                    <th scope="row">{dLong.format(p?.date ?? xd)}</th>
                    <td className="v">{p ? fmt(measure, p.v) : "not in season"}</td>
                    {measure.detail && <td>{p ? measure.detail(p.row) : ""}</td>}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
      <div className="vh" aria-live="polite">
        {readout}
      </div>
    </>
  );
}
