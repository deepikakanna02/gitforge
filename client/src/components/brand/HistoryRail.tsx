import React, { useId } from 'react';
import { cn } from '@utils/index';

/**
 * A history drawn as rails and nodes: lane 0 is the main line, lane 1 a branch that
 * leaves at `branchFrom` and rejoins at `mergeAt` (row indexes, top to bottom = newest
 * to oldest is up to the caller). Rails draw in once; reduced motion shows them at rest.
 */
export interface RailEntry {
  lane: 0 | 1;
  title: React.ReactNode;
  meta?: React.ReactNode;
  kind?: 'commit' | 'merge' | 'branch';
}

interface Props {
  entries: RailEntry[];
  branchFrom?: number;
  mergeAt?: number;
  rowHeight?: number;
  className?: string;
  animate?: boolean;
  label?: string;
}

const LANE_X = [14, 44];

const HistoryRail: React.FC<Props> = ({ entries, branchFrom, mergeAt, rowHeight = 56, className, animate = true, label }) => {
  const id = useId();
  const height = entries.length * rowHeight;
  const y = (i: number) => i * rowHeight + rowHeight / 2;
  const hasBranch = branchFrom !== undefined && mergeAt !== undefined;

  // Branch path: from the merge row (top) down to the branch row (bottom), leaving and
  // rejoining the main rail with soft curves rather than right angles.
  const branchPath = hasBranch
    ? (() => {
        const top = y(mergeAt!);
        const bottom = y(branchFrom!);
        const bend = rowHeight * 0.7;
        return `M${LANE_X[0]} ${top} C ${LANE_X[0]} ${top + bend * 0.6}, ${LANE_X[1]} ${top + bend * 0.4}, ${LANE_X[1]} ${top + bend} L ${LANE_X[1]} ${bottom - bend} C ${LANE_X[1]} ${bottom - bend * 0.4}, ${LANE_X[0]} ${bottom - bend * 0.6}, ${LANE_X[0]} ${bottom}`;
      })()
    : null;

  return (
    <figure className={cn('relative', className)} aria-label={label}>
      <svg width={LANE_X[1] + 14} height={height} className="absolute left-0 top-0 overflow-visible" aria-hidden>
        <path
          d={`M${LANE_X[0]} ${y(0)} L ${LANE_X[0]} ${y(entries.length - 1)}`}
          className="fill-none stroke-fg-subtle"
          strokeWidth={2}
          strokeLinecap="round"
        />
        {branchPath && (
          <path
            d={branchPath}
              className={cn('fill-none stroke-accent-fg', animate && 'rail-draw')}
            strokeWidth={2}
            strokeLinecap="round"
            style={{ animationDelay: animate ? '250ms' : undefined }}
          />
        )}
        {entries.map((e, i) => {
          const cx = LANE_X[e.lane];
          const merge = e.kind === 'merge';
          return (
            <g key={`${id}-${i}`}>
              <circle
                cx={cx}
                cy={y(i)}
                r={merge ? 6 : 5}
                strokeWidth={2}
                className={cn(
                  'fill-canvas-overlay',
                  merge ? 'stroke-done-fg' : e.lane === 1 ? 'stroke-accent-fg' : 'stroke-fg-subtle'
                )}
              />
              {merge && <circle cx={cx} cy={y(i)} r={2} className="fill-done-fg" />}
            </g>
          );
        })}
      </svg>
      <ol className="relative" style={{ paddingLeft: LANE_X[1] + 26 }}>
        {entries.map((e, i) => (
          <li key={i} className="flex flex-col justify-center min-w-0" style={{ height: rowHeight }}>
            <span className="text-sm font-medium text-fg truncate">{e.title}</span>
            {e.meta && <span className="text-xs text-fg-muted truncate">{e.meta}</span>}
          </li>
        ))}
      </ol>
    </figure>
  );
};

export default HistoryRail;
