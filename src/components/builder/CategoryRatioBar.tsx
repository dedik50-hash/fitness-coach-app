import type { SessionBlockItem, WorkoutBlock } from '../../types/workout';
import { getBlockDurationSec } from '../../utils/durationCalculator';

interface CategoryRatioBarProps {
  blocks: SessionBlockItem[];
}

const CATEGORY_META: Record<
  WorkoutBlock['category'],
  { label: string; color: string }
> = {
  warmup: { label: 'חימום', color: '#f59e0b' },
  hiit: { label: 'HIIT', color: '#ef4444' },
  functional: { label: 'פונקציונלי', color: '#0ea5e9' },
  strength: { label: 'כוח', color: '#6366f1' },
  cooldown: { label: 'שחרור', color: '#10b981' },
};

export function CategoryRatioBar({ blocks }: CategoryRatioBarProps) {
  const totals = new Map<WorkoutBlock['category'], number>();
  let totalSec = 0;

  for (const item of blocks) {
    const sec = Math.max(0, getBlockDurationSec(item.block));
    if (sec === 0) continue;
    const cat = item.block.category;
    totals.set(cat, (totals.get(cat) ?? 0) + sec);
    totalSec += sec;
  }

  if (totalSec === 0) {
    return null;
  }

  const segments = (Object.keys(CATEGORY_META) as WorkoutBlock['category'][])
    .map((category) => {
      const sec = totals.get(category) ?? 0;
      const pct = Math.round((sec / totalSec) * 100);
      return {
        category,
        sec,
        pct,
        ...CATEGORY_META[category],
      };
    })
    .filter((seg) => seg.sec > 0);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
      <div
        role="img"
        aria-label="חלוקת משך השיעור לפי קטגוריות"
        style={{
          display: 'flex',
          height: 10,
          width: '100%',
          borderRadius: 999,
          overflow: 'hidden',
          background: '#e2e8f0',
        }}
      >
        {segments.map((seg) => (
          <div
            key={seg.category}
            title={`${seg.label}: ${seg.pct}%`}
            style={{
              width: `${(seg.sec / totalSec) * 100}%`,
              background: seg.color,
              minWidth: 4,
              transition: 'width 180ms ease',
            }}
          />
        ))}
      </div>

      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          gap: 10,
          fontSize: '0.78rem',
          color: '#475569',
        }}
      >
        {segments.map((seg) => (
          <span
            key={seg.category}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}
          >
            <span
              style={{
                width: 8,
                height: 8,
                borderRadius: 999,
                background: seg.color,
                display: 'inline-block',
              }}
            />
            {seg.label} {seg.pct}%
          </span>
        ))}
      </div>
    </div>
  );
}