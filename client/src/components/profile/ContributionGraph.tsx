import React, { useLayoutEffect, useMemo, useRef } from 'react';
import { ContributionDay } from '@/types';
import { cn } from '@utils/index';
import { format, eachDayOfInterval, subDays, startOfWeek} from 'date-fns';

interface ContributionGraphProps {
  contributions: ContributionDay[];
  username?: string;
  className?: string;
}

const getLevel = (count: number): 0 | 1 | 2 | 3 | 4 => {
  if (count === 0) return 0;
  if (count <= 3) return 1;
  if (count <= 6) return 2;
  if (count <= 9) return 3;
  return 4;
};

const LEVEL_CLASSES = [
  'contribution-0',
  'contribution-1',
  'contribution-2',
  'contribution-3',
  'contribution-4',
];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const DAYS = ['', 'Mon', '', 'Wed', '', 'Fri', ''];

const ContributionGraph: React.FC<ContributionGraphProps> = ({ contributions, username, className }) => {
  const { weeks, totalContributions, monthLabels } = useMemo(() => {
    const today = new Date();
    const startDate = subDays(today, 364);

    // Build a lookup map
    const contribMap: Record<string, number> = {};
    contributions.forEach(({ date, count }) => {
      contribMap[date] = count;
    });

    // Build all days in range
    const allDays = eachDayOfInterval({ start: startDate, end: today });

    // Group into weeks (columns) — pad start to Sunday
    const firstDay = startOfWeek(startDate, { weekStartsOn: 0 });
    const paddedDays = eachDayOfInterval({ start: firstDay, end: today });

    const weeksArr: { date: Date; count: number; formatted: string }[][] = [];
    let week: typeof weeksArr[0] = [];

    paddedDays.forEach((day) => {
      const formatted = format(day, 'yyyy-MM-dd');
      week.push({ date: day, count: contribMap[formatted] || 0, formatted });
      if (week.length === 7) {
        weeksArr.push(week);
        week = [];
      }
    });
    if (week.length > 0) weeksArr.push(week);

    // Month labels (track which week each month starts in)
    const monthLabelMap: { month: string; weekIndex: number }[] = [];
    let lastMonth = -1;
    weeksArr.forEach((wk, wi) => {
      const firstDayOfWeek = wk.find((d) => d.date >= startDate);
      if (firstDayOfWeek) {
        const m = firstDayOfWeek.date.getMonth();
        if (m !== lastMonth) {
          monthLabelMap.push({ month: MONTHS[m], weekIndex: wi });
          lastMonth = m;
        }
      }
    });

    const total = allDays.reduce((sum, d) => sum + (contribMap[format(d, 'yyyy-MM-dd')] || 0), 0);

    return { weeks: weeksArr, totalContributions: total, monthLabels: monthLabelMap };
  }, [contributions]);

  const activeDays = weeks.flat().filter((d) => d.count > 0).length;
  // Narrow screens can't show the whole year: start at the most recent weeks.
  const scroller = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    if (scroller.current) scroller.current.scrollLeft = scroller.current.scrollWidth;
  }, [weeks]);

  return (
    <div className={cn('w-full', className)}>
      <p className="text-sm font-semibold text-fg mb-3">
        <span className="tabular">{totalContributions.toLocaleString()}</span> {totalContributions === 1 ? 'contribution' : 'contributions'} in the last year
        {username && <span className="sr-only"> by {username}</span>}
      </p>

      <div ref={scroller} className="overflow-x-auto no-scrollbar">
        <div
          className="inline-block min-w-full"
          role="img"
          aria-label={`Contribution calendar: ${totalContributions} contributions on ${activeDays} days in the last year.`}
        >
          <div className="flex mb-1 ml-8" aria-hidden>
            {weeks.map((_, wi) => {
              const label = monthLabels.find((m) => m.weekIndex === wi);
              return <div key={wi} className="w-[11px] mr-[2px] shrink-0 text-[10px] leading-none text-fg-subtle whitespace-nowrap overflow-visible">{label?.month || ''}</div>;
            })}
          </div>
          <div className="flex gap-[2px]" aria-hidden>
            <div className="flex flex-col gap-[2px] w-6 mr-2">
              {DAYS.map((day, i) => <div key={i} className="h-[11px] text-[10px] leading-none text-fg-subtle">{day}</div>)}
            </div>
            {weeks.map((week, wi) => (
              <div key={wi} className="flex flex-col gap-[2px]">
                {week.map((day) => (
                  <div
                    key={day.formatted}
                    title={`${day.count === 0 ? 'No' : day.count} ${day.count === 1 ? 'contribution' : 'contributions'} on ${format(day.date, 'MMM d, yyyy')}`}
                    className={cn('contribution-cell', LEVEL_CLASSES[getLevel(day.count)])}
                  />
                ))}
              </div>
            ))}
          </div>
          <div className="flex items-center gap-1 mt-3 justify-end text-[10px] text-fg-subtle" aria-hidden>
            Less
            {LEVEL_CLASSES.map((c) => <div key={c} className={cn('contribution-cell', c)} />)}
            More
          </div>
        </div>
      </div>
    </div>
  );
};

export default ContributionGraph;
