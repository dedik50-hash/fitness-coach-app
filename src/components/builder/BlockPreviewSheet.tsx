import { useEffect, useState } from 'react';
import type { BlockCategory, Exercise, WorkoutBlock } from '../../types/workout';
import { formatDurationMMSS, getBlockDurationSec } from '../../utils/durationCalculator';

interface BlockPreviewSheetProps {
  block: WorkoutBlock | null;
  exercises: Exercise[];
  onClose: () => void;
  onAttach?: (block: WorkoutBlock) => void;
  onEdit?: (block: WorkoutBlock) => void;
}

const CATEGORY_LABELS: Record<BlockCategory, string> = {
  warmup: 'חימום',
  hiit: 'HIIT',
  functional: 'פונקציונלי',
  strength: 'כוח',
  cooldown: 'שחרור',
};

export function BlockPreviewSheet({
  block,
  exercises,
  onClose,
  onAttach,
  onEdit,
}: BlockPreviewSheetProps) {
  const [isLandscapeTablet, setIsLandscapeTablet] = useState(false);

  useEffect(() => {
    const check = () => {
      setIsLandscapeTablet(window.innerWidth >= 900 && window.innerWidth > window.innerHeight);
    };
    check();
    window.addEventListener('resize', check);
    return () => window.removeEventListener('resize', check);
  }, []);

  if (!block) return null;

  const exerciseMap = new Map(exercises.map((ex) => [ex.id, ex.name]));
  const totalSec = getBlockDurationSec(block);

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(15, 23, 42, 0.45)',
        zIndex: 60,
        display: 'flex',
        justifyContent: isLandscapeTablet ? 'flex-start' : 'center',
        alignItems: isLandscapeTablet ? 'stretch' : 'flex-end',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        dir="rtl"
        style={{
          width: isLandscapeTablet ? 'min(440px, 48vw)' : '100%',
          maxWidth: isLandscapeTablet ? 440 : 720,
          maxHeight: isLandscapeTablet ? '100vh' : '78dvh',
          background: '#ffffff',
          borderRadius: isLandscapeTablet ? '0 18px 18px 0' : '18px 18px 0 0',
          boxShadow: '0 -10px 30px rgba(15, 23, 42, 0.18)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
        }}
      >
        {!isLandscapeTablet && (
          <div style={{ display: 'flex', justifyContent: 'center', paddingTop: 8 }}>
            <div style={{ width: 38, height: 4, borderRadius: 999, background: '#cbd5e1' }} />
          </div>
        )}

        <div
          style={{
            padding: '12px 16px',
            borderBottom: '1px solid #e2e8f0',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <div>
            <div style={{ fontWeight: 800, fontSize: '1.05rem' }}>
              {CATEGORY_LABELS[block.category]}
            </div>
            <div style={{ fontSize: '0.8rem', color: '#64748b' }}>
              {block.sets.length} סטים • {formatDurationMMSS(totalSec)}
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="סגור"
            style={{
              width: 36,
              height: 36,
              borderRadius: 999,
              border: '1px solid #cbd5e1',
              background: '#f8fafc',
              fontSize: '1rem',
              cursor: 'pointer',
            }}
          >
            ✕
          </button>
        </div>

        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            padding: '14px 16px',
            display: 'flex',
            flexDirection: 'column',
            gap: 10,
          }}
        >
          {block.sets.map((set, idx) => (
            <div
              key={set.id}
              style={{
                border: '1px solid #e2e8f0',
                borderRadius: 12,
                padding: 12,
                background: '#f8fafc',
                display: 'flex',
                flexDirection: 'column',
                gap: 6,
              }}
            >
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  fontSize: '0.86rem',
                  fontWeight: 700,
                }}
              >
                <span>סט {idx + 1}</span>
                <span style={{ color: '#475569' }}>
                  {set.rounds} סבבים · {set.workSec}/{set.restBetweenExercisesSec}ש׳
                </span>
              </div>

              {set.restBetweenRoundsSec > 0 && (
                <div style={{ fontSize: '0.76rem', color: '#64748b' }}>
                  מנוחה בין סבבים: {set.restBetweenRoundsSec}ש׳
                </div>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.86rem' }}>
                {set.exercises.length === 0 ? (
                  <span style={{ color: '#94a3b8' }}>אין תרגילים בסט</span>
                ) : (
                  set.exercises.map((item, exIdx) => (
                    <div key={item.instanceId}>
                      {exIdx + 1}. {exerciseMap.get(item.exerciseId) || item.exerciseId}
                    </div>
                  ))
                )}
              </div>
            </div>
          ))}
        </div>

        <div
          style={{
            padding: '12px 16px',
            borderTop: '1px solid #e2e8f0',
            background: '#ffffff',
            display: 'flex',
            gap: 10,
          }}
        >
          {onAttach && (
            <button
              type="button"
              onClick={() => {
                onAttach(block);
                onClose();
              }}
              style={{
                flex: 1,
                minHeight: 46,
                borderRadius: 12,
                border: 'none',
                background: '#16a34a',
                color: '#ffffff',
                fontWeight: 800,
                fontSize: '0.95rem',
                cursor: 'pointer',
              }}
            >
              צרף לשיעור
            </button>
          )}

          {onEdit && (
            <button
              type="button"
              onClick={() => {
                onEdit(block);
                onClose();
              }}
              style={{
                minHeight: 46,
                padding: '0 16px',
                borderRadius: 12,
                border: '1px solid #0f172a',
                background: '#ffffff',
                color: '#0f172a',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              ערוך
            </button>
          )}
        </div>
      </div>
    </div>
  );
}