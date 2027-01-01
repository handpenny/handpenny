/** One haggled number as a line: your side on the left, theirs on the right, your limit as a seal. */
import { type CSSProperties, useId } from "react";

interface RailProps {
  label: string;
  /** What the seal means, for example "The most you would pay". */
  limitLabel: string;
  from: number;
  to: number;
  step: number;
  limit: number;
  /** Given while the limit can still be moved. */
  onLimit?: (limit: number) => void;
  /** How far the agent may go today. */
  edge?: number | undefined;
  ours?: number | undefined;
  theirs?: number | undefined;
  show: (value: number) => string;
}

export function Rail(props: RailProps) {
  const { label, limitLabel, from, to, step, limit, onLimit, edge, ours, theirs, show } = props;
  const id = useId();
  const share = (value: number) => Math.min(1, Math.max(0, (value - from) / (to - from)));
  const at = (value: number) => ({ "--at": share(value) }) as CSSProperties;
  const met = ours !== undefined && ours === theirs;
  return (
    <div className="rail">
      <div className="rail-head">
        <label htmlFor={id}>
          {label}
          <small>{limitLabel}</small>
        </label>
        <output htmlFor={id}>{show(limit)}</output>
      </div>
      <div className="rail-line">
        <div className="rail-track" />
        {edge !== undefined && <div className="rail-reach" style={at(edge)} />}
        {theirs !== undefined && !met && <div className="rail-mark sell" style={at(theirs)} />}
        {ours !== undefined && !met && <div className="rail-mark buy" style={at(ours)} />}
        {met && <div className="rail-mark met" style={at(ours)} />}
        <input
          id={id}
          type="range"
          min={from}
          max={to}
          step={step}
          value={limit}
          disabled={!onLimit}
          aria-valuetext={show(limit)}
          onChange={(event) => onLimit?.(Number(event.target.value))}
        />
      </div>
      <div className="rail-ends">
        {met ? (
          <span className="met" style={at(ours)}>
            {show(ours)} agreed
          </span>
        ) : (
          <>
            <span className="buy">
              {show(ours ?? from)} {onLimit && <small>your agent starts here</small>}
            </span>
            <span className="sell">
              {show(theirs ?? to)} {onLimit && <small>the seller starts here</small>}
            </span>
          </>
        )}
      </div>
    </div>
  );
}
