import React, { useMemo } from 'react';
import { motion } from 'framer-motion';
import { ContributionDay } from '@/types';
import { cn } from '@utils/index';
import { format, parseISO, eachDayOfInterval, subDays, startOfWeek, endOfWeek } from 'date-fns';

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

    paddedDays.forEach((day, i) => {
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

  return (
    <div className={cn('w-full', className)}>
      <h3 className="text-sm font-semibold text-fg-DEFAULT mb-3">
        {totalContributions.toLocaleString()} contributions in the last year
      </h3>

      <div className="overflow-x-auto">
        <div className="inline-block min-w-full">
          {/* Month labels */}
          <div className="flex mb-1 ml-8">
            {weeks.map((_, wi) => {
              const label = monthLabels.find((m) => m.weekIndex === wi);
              return (
                <div key={wi} className="w-3.5 mr-0.5 text-[10px] text-fg-subtle shrink-0">
                  {label?.month || ''}
                </div>
              );
            })}
          </div>

          <div className="flex gap-0.5">
            {/* Day labels */}
            <div className="flex flex-col gap-0.5 mr-2">
              {DAYS.map((day, i) => (
                <div key={i} className="h-3.5 text-[10px] text-fg-subtle leading-none flex items-center">
                  {day}
                </div>
              ))}
            </div>

            {/* Grid */}
            {weeks.map((week, wi) => (
              <div key={wi} className="flex flex-col gap-0.5">
                {week.map((day, di) => (
                  <motion.div
                    key={day.formatted}
                    initial={{ opacity: 0, scale: 0 }}
                    animate={{ opacity: 1, scale: 1 }}
                    transition={{ delay: wi * 0.005 + di * 0.002, duration: 0.15 }}
                    title={`${day.count} contributions on ${format(day.date, 'MMM d, yyyy')}`}
                    className={cn('contribution-cell', LEVEL_CLASSES[getLevel(day.count)])}
                  />
                ))}
              </div>
            ))}
          </div>

          {/* Legend */}
          <div className="flex items-center gap-1.5 mt-3 justify-end">
            <span className="text-[10px] text-fg-subtle">Less</span>
            {[0, 1, 2, 3, 4].map((level) => (
              <div key={level} className={cn('w-3 h-3 rounded-sm', LEVEL_CLASSES[level])} />
            ))}
            <span className="text-[10px] text-fg-subtle">More</span>
          </div>
        </div>
      </div>
    </div>
  );
};

export default ContributionGraph;
