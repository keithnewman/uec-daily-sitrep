import { nf } from "../lib/format";
import { Abbr } from "./Abbr";

export interface Part {
  name: string;
  value: number;
  /** Fill class: f-cat1 to f-cat3, f-kind1, f-kind2 or f-other (grey hatch). */
  fill: string;
}

const share = (v: number, total: number) =>
  v > 0 && v / total < 0.001 ? "under 0.1%" : `${((v / total) * 100).toFixed(1)}%`;

/**
 * One bar split into parts in proportion to a total, with a key giving each
 * part's count and share. The key is real text, so screen readers read it;
 * the bar is hidden from them, as it only repeats the key.
 */
export function CompositionBar({ heading, parts, total, totalName, note }: {
  heading: string;
  parts: Part[];
  total: number;
  totalName: string;
  note?: string;
}) {
  return (
    <div className="comp">
      <h4>
        <Abbr text={heading} />
      </h4>
      <div className="comp-bar" aria-hidden="true">
        {parts.filter((p) => p.value > 0).map((p) => (
          <div key={p.name} className={`comp-seg ${p.fill}`} style={{ flex: `${p.value} 0 0` }} title={`${p.name}: ${nf.format(p.value)} (${share(p.value, total)})`} />
        ))}
      </div>
      <ul className="comp-keys">
        {parts.map((p) => (
          <li key={p.name}>
            <span className={`comp-sw ${p.fill}`} />
            <span>{p.name}</span>
            <span className="v">{nf.format(p.value)}</span>
            <span className="p">{share(p.value, total)}</span>
          </li>
        ))}
        <li className="total">
          <span />
          <span>{totalName}</span>
          <span className="v">{nf.format(total)}</span>
          <span className="p">100%</span>
        </li>
      </ul>
      {note && (
        <p className="note">
          <Abbr text={note} />
        </p>
      )}
    </div>
  );
}
