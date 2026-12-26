import { useEffect, useMemo, useRef, useState } from 'react';
import type { Session, WorkoutBlock } from '../../types/workout';
import {
  formatDurationMMSS,
  getBlockDurationSec,
  getSessionTotalDurationSec,
} from '../../utils/durationCalculator';

const CATEGORY_LABELS: Record<WorkoutBlock['category'], string> = {
  warmup: 'חימום',
  hiit: 'HIIT',
  functional: 'פונקציונלי',
  strength: 'כוח',
  cooldown: 'שחרור',
};

type Phase =
  | {
      kind: 'work';
      blockIndex: number;
      setIndex: number;
      round: number;
      exerciseIndex: number;
      durationSec: number;
      label: string;
    }
  | {
      kind: 'rest';
      blockIndex: number;
      setIndex: number;
      round: number;
      durationSec: number;
      label: string;
    }
  | {
      kind: 'break';
      blockIndex: number;
      durationSec: number;
      label: string;
    };

type CoachRemoteViewProps = {
  session: Session;
  exerciseNames: Map<string, string>;
  onBack: () => void;
  onSyncState?: (payload: {
    sessionId: string;
    started: boolean;
    paused: boolean;
    phaseIndex: number;
    remainingSec: number;
    phase: Phase | null;
  }) => void;
};

function buildPhases(session: Session): Phase[] {
  const phases: Phase[] = [];
  session.blocks.forEach((entry, blockIndex) => {
    const block = entry.block;
    const catLabel = CATEGORY_LABELS[block.category] || 'בלוק';

    block.sets.forEach((set, setIndex) => {
      const rounds = Math.max(1, set.rounds || 1);
      for (let round = 1; round <= rounds; round++) {
        set.exercises.forEach((ex, exerciseIndex) => {
          const workSec = Math.max(1, set.workSec || 30);
          phases.push({
            kind: 'work',
            blockIndex,
            setIndex,
            round,
            exerciseIndex,
            durationSec: workSec,
            label: `${catLabel} • סט ${setIndex + 1} • סבב ${round}`,
          });

          const restSec = set.restBetweenExercisesSec || 0;
          const isLastExerciseInSet = exerciseIndex === set.exercises.length - 1;
          const isLastRoundInSet = round === rounds;
          if (restSec > 0 && !(isLastExerciseInSet && isLastRoundInSet)) {
            phases.push({
              kind: 'rest',
              blockIndex,
              setIndex,
              round,
              durationSec: restSec,
              label: `מנוחה בין תרגילים • ${catLabel}`,
            });
          }
        });
      }
    });

    const breakSec = entry.breakAfterSec || 0;
    if (breakSec > 0 && blockIndex < session.blocks.length - 1) {
      const nextCat =
        CATEGORY_LABELS[session.blocks[blockIndex + 1].block.category] || 'הבלוק הבא';
      phases.push({
        kind: 'break',
        blockIndex,
        durationSec: breakSec,
        label: `התארגנות לקראת בלוק ${blockIndex + 2}: ${nextCat}`,
      });
    }
  });
  return phases;
}

export function CoachRemoteView({
  session,
  exerciseNames,
  onBack,
  onSyncState,
}: CoachRemoteViewProps) {
  const phases = useMemo(() => buildPhases(session), [session]);
  const [phaseIndex, setPhaseIndex] = useState(0);
  const [remainingSec, setRemainingSec] = useState<number>(() => phases[0]?.durationSec ?? 0);
  const [started, setStarted] = useState(false);
  const [paused, setPaused] = useState(true);
  const [muted, setMuted] = useState(false);
  const [locked, setLocked] = useState(false);

  const lastSpokenRef = useRef<string>('');
  const currentPhase = phases[phaseIndex] ?? null;
  const totalSessionSec = useMemo(() => getSessionTotalDurationSec(session), [session]);

  useEffect(() => {
    setPhaseIndex(0);
    setRemainingSec(phases[0]?.durationSec ?? 0);
    setStarted(false);
    setPaused(true);
  }, [session.id, phases]);

  const speakCountdown = (sec: number) => {
    if (muted || typeof window === 'undefined' || !('speechSynthesis' in window)) return;
    const key = `${phaseIndex}-${sec}`;
    if (lastSpokenRef.current === key) return;
    lastSpokenRef.current = key;

    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(String(sec));
    utter.lang = 'he-IL';
    const voices = window.speechSynthesis.getVoices();
    const heFemale =
      voices.find(
        (v) =>
          v.lang.toLowerCase().startsWith('he') &&
          /female|woman|carmit|אישה/i.test(v.name)
      ) || voices.find((v) => v.lang.toLowerCase().startsWith('he'));
    if (heFemale) utter.voice = heFemale;
    utter.rate = 1.05;
    window.speechSynthesis.speak(utter);
  };

  useEffect(() => {
    if (!started || paused || !currentPhase) return;

    const id = window.setInterval(() => {
      setRemainingSec((prev) => {
        if (prev <= 1) {
          if (phaseIndex + 1 < phases.length) {
            const nextIdx = phaseIndex + 1;
            setPhaseIndex(nextIdx);
            return phases[nextIdx].durationSec;
          }
          setPaused(true);
          return 0;
        }
        const nextVal = prev - 1;
        if (nextVal >= 1 && nextVal <= 3) {
          speakCountdown(nextVal);
        }
        return nextVal;
      });
    }, 1000);

    return () => window.clearInterval(id);
  }, [started, paused, phaseIndex, phases, currentPhase, muted]);

  useEffect(() => {
    onSyncState?.({
      sessionId: session.id,
      started,
      paused,
      phaseIndex,
      remainingSec,
      phase: currentPhase,
    });
  }, [session.id, started, paused, phaseIndex, remainingSec, currentPhase, onSyncState]);

  const startSession = () => {
    setStarted(true);
    setPaused(false);
    if (remainingSec <= 0 && phases[0]) {
      setPhaseIndex(0);
      setRemainingSec(phases[0].durationSec);
    }
  };

  const adjustSec = (delta: number) => {
    setRemainingSec((prev) => Math.max(0, prev + delta));
  };

  const skipPhase = () => {
    if (phaseIndex + 1 < phases.length) {
      const nextIdx = phaseIndex + 1;
      setPhaseIndex(nextIdx);
      setRemainingSec(phases[nextIdx].durationSec);
    } else {
      setPaused(true);
      setRemainingSec(0);
    }
  };

  const currentBlockEntry = currentPhase
    ? session.blocks[currentPhase.blockIndex]
    : session.blocks[0];
  const nextBlockEntry = currentPhase
    ? session.blocks[currentPhase.blockIndex + 1]
    : session.blocks[1];
  const activeSet =
    currentPhase && currentPhase.kind !== 'break'
      ? currentBlockEntry?.block.sets[currentPhase.setIndex]
      : undefined;

  const progressPct = useMemo(() => {
    if (!currentPhase || currentPhase.durationSec <= 0) return 0;
    return Math.max(
      0,
      Math.min(
        100,
        ((currentPhase.durationSec - remainingSec) / currentPhase.durationSec) * 100
      )
    );
  }, [currentPhase, remainingSec]);

  const timerColor =
    remainingSec <= 3 && started && !paused
      ? '#dc2626'
      : currentPhase?.kind === 'rest'
        ? '#d97706'
        : '#0f172a';

  return (
    <div
      dir="rtl"
      style={{
        minHeight: '100dvh',
        background: '#f8fafc',
        color: '#0f172a',
        padding: '14px 16px calc(20px + env(safe-area-inset-bottom))',
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
        }}
      >
        <button
          type="button"
          disabled={locked}
          onClick={onBack}
          style={{
            background: 'transparent',
            border: 'none',
            fontWeight: 700,
            fontSize: '0.95rem',
            cursor: locked ? 'not-allowed' : 'pointer',
            color: '#334155',
          }}
        >
          < חזרה לשיעור
        </button>
        <div
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            gap: 6,
            padding: '5px 12px',
            borderRadius: 999,
            background: '#ecfdf5',
            border: '1px solid #a7f3d0',
            color: '#065f46',
            fontSize: '0.78rem',
            fontWeight: 700,
          }}
        >
          <span
            style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981' }}
          />
          מחובר לטאבלט • LIVE SYNC ACTIVE
        </div>
      </div>

      <div>
        <h1 style={{ margin: 0, fontSize: '1.25rem', fontWeight: 900 }}>
          שלט מאמן • COACH REMOTE
        </h1>
        <div style={{ fontSize: '0.84rem', color: '#475569', marginTop: 2 }}>
          {session.groupName || 'שיעור'} • סך הכל: {formatDurationMMSS(totalSessionSec)}
        </div>
      </div>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: `repeat(${Math.max(1, session.blocks.length)}, 1fr)`,
          gap: 6,
        }}
      >
        {session.blocks.map((b, idx) => {
          const active = currentPhase?.blockIndex === idx;
          const done = (currentPhase?.blockIndex ?? 0) > idx;
          return (
            <div
              key={b.itemId}
              style={{
                height: 7,
                borderRadius: 999,
                background: active ? '#0284c7' : done ? '#94a3b8' : '#e2e8f0',
              }}
            />
          );
        })}
      </div>

      <div
        style={{
          background: '#fff',
          border: '1px solid #e2e8f0',
          borderRadius: 20,
          padding: '20px 16px',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          gap: 10,
          boxShadow: '0 4px 16px rgba(15, 23, 42, 0.05)',
        }}
      >
        <span
          style={{
            padding: '4px 12px',
            borderRadius: 999,
            background: '#f1f5f9',
            fontSize: '0.8rem',
            fontWeight: 700,
            color: '#334155',
          }}
        >
          {currentPhase?.kind === 'break'
            ? 'הפסקה בין בלוקים • INTER-BLOCK BREAK'
            : currentPhase?.kind === 'rest'
              ? 'מנוחה • REST'
              : 'סבב עבודה • ACTIVE WORK'}
        </span>

        <div style={{ fontSize: '1.15rem', fontWeight: 800, textAlign: 'center' }}>
          {currentPhase?.label || 'מוכן להתחלה'}
        </div>

        <div
          style={{
            fontSize: 'clamp(3.6rem, 12vw, 5.5rem)',
            fontWeight: 900,
            lineHeight: 1,
            fontVariantNumeric: 'tabular-nums',
            color: timerColor,
          }}
        >
          {formatDurationMMSS(remainingSec)}
        </div>

        <div
          style={{
            width: '100%',
            height: 8,
            borderRadius: 999,
            background: '#e2e8f0',
            overflow: 'hidden',
          }}
        >
          <div
            style={{
              width: `${progressPct}%`,
              height: '100%',
              background:
                remainingSec <= 3 && started && !paused ? '#dc2626' : '#0284c7',
              transition: 'width 0.35s linear',
            }}
          />
        </div>

        <div style={{ display: 'flex', gap: 10, marginTop: 4 }}>
          <button
            type="button"
            disabled={locked}
            onClick={() => adjustSec(15)}
            style={{
              padding: '7px 14px',
              borderRadius: 999,
              border: '1px solid #cbd5e1',
              background: '#fff',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            +15 שנ
          </button>
          <button
            type="button"
            disabled={locked}
            onClick={() => adjustSec(-10)}
            style={{
              padding: '7px 14px',
              borderRadius: 999,
              border: '1px solid #cbd5e1',
              background: '#fff',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            -10 שנ
          </button>
        </div>
      </div>

      {!started ? (
        <button
          type="button"
          onClick={startSession}
          style={{
            minHeight: 56,
            borderRadius: 14,
            border: 'none',
            background: '#16a34a',
            color: '#fff',
            fontWeight: 900,
            fontSize: '1.1rem',
            cursor: 'pointer',
          }}
        >
          התחל שיעור
        </button>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <button
            type="button"
            disabled={locked}
            onClick={() => setPaused((p) => !p)}
            style={{
              minHeight: 52,
              borderRadius: 14,
              border: 'none',
              background: '#1e293b',
              color: '#fff',
              fontWeight: 800,
              fontSize: '1rem',
              cursor: 'pointer',
            }}
          >
            {paused ? 'המשך שיעור' : 'השהה הפסקה / טיימר'}
          </button>

          <button
            type="button"
            disabled={locked}
            onClick={skipPhase}
            style={{
              minHeight: 54,
              borderRadius: 14,
              border: 'none',
              background: '#22c55e',
              color: '#fff',
              fontWeight: 900,
              fontSize: '1rem',
              cursor: 'pointer',
            }}
          >
            דלג לשלב הבא • SKIP
          </button>
        </div>
      )}

      <div
        style={{
          background: '#fff',
          border: '1px solid #e2e8f0',
          borderRadius: 16,
          padding: 14,
          display: 'flex',
          flexDirection: 'column',
          gap: 8,
        }}
      >
        <div style={{ fontWeight: 800, fontSize: '0.92rem' }}>
          {nextBlockEntry
            ? `הבא בתור: בלוק ${(currentPhase?.blockIndex ?? 0) + 2} - ${
                CATEGORY_LABELS[nextBlockEntry.block.category]
              } (${formatDurationMMSS(getBlockDurationSec(nextBlockEntry.block))})`
            : activeSet
              ? `סט ${activeSet.rounds} סבבים - ${activeSet.workSec}ש עבודה / ${activeSet.restBetweenExercisesSec}ש מנוחה`
              : 'סיום שיעור'}
        </div>

        {nextBlockEntry && (
          <div style={{ display: 'flex', gap: 8, overflowX: 'auto' }}>
            {nextBlockEntry.block.sets[0]?.exercises.slice(0, 4).map((ex, i) => (
              <div
                key={`${ex.exerciseId}-${i}`}
                style={{
                  flex: '0 0 auto',
                  padding: '8px 12px',
                  borderRadius: 10,
                  border: '1px solid #e2e8f0',
                  background: '#f8fafc',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                }}
              >
                {exerciseNames.get(ex.exerciseId) || ex.exerciseId}
              </div>
            ))}
          </div>
        )}
      </div>

      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          marginTop: 'auto',
        }}
      >
        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          style={{
            minHeight: 40,
            padding: '0 14px',
            borderRadius: 10,
            border: '1px solid #cbd5e1',
            background: '#fff',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {muted ? 'קול כבוי' : 'ספירה קולית (3-2-1)'}
        </button>

        <button
          type="button"
          onClick={() => setLocked((l) => !l)}
          style={{
            minHeight: 40,
            padding: '0 14px',
            borderRadius: 10,
            border: '1px solid #cbd5e1',
            background: locked ? '#0f172a' : '#fff',
            color: locked ? '#fff' : '#0f172a',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {locked ? 'מסך נעול' : 'נעילת מסך'}
        </button>
      </div>
    </div>
  );
}
