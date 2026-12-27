import { useEffect, useMemo, useRef, useState } from 'react';
import { subscribeLiveState, type LiveWorkoutState } from '../../liveSync';
import { formatDurationMMSS } from '../../utils/durationCalculator';

type TraineeWorkoutViewProps = {
  onExit?: () => void;
};

function lerp(a: number, b: number, t: number) {
  return a + (b - a) * t;
}

function mixHex(hexA: string, hexB: string, t: number) {
  const clamped = Math.max(0, Math.min(1, t));
  const a = parseInt(hexA.slice(1), 16);
  const b = parseInt(hexB.slice(1), 16);
  const r = Math.round(lerp((a >> 16) & 255, (b >> 16) & 255, clamped));
  const g = Math.round(lerp((a >> 8) & 255, (b >> 8) & 255, clamped));
  const bl = Math.round(lerp(a & 255, b & 255, clamped));
  return `rgb(${r}, ${g}, ${bl})`;
}

function getWorkPaletteByStep(elapsedSec: number, durationSec: number) {
  const safeDuration = Math.max(10, durationSec);
  const stepElapsed = Math.floor(Math.max(0, elapsedSec) / 10) * 10;
  const ratio = Math.max(0, Math.min(1, stepElapsed / safeDuration));

  if (ratio < 0.5) {
    const t = ratio / 0.5;
    return {
      accent: mixHex('#dc2626', '#16a34a', t),
      bgStart: mixHex('#fef2f2', '#f0fdf4', t),
      bgEnd: mixHex('#fee2e2', '#dcfce7', t),
      hint: 'עבודה — מדרגת עצימות ראשונה',
    };
  }

  const t = (ratio - 0.5) / 0.5;
  return {
    accent: mixHex('#16a34a', '#0284c7', t),
    bgStart: mixHex('#f0fdf4', '#f0f9ff', t),
    bgEnd: mixHex('#dcfce7', '#e0f2fe', t),
    hint: 'מתקרבים למנוחה',
  };
}

function useSmoothProgress(live: LiveWorkoutState | null) {
  const [progress, setProgress] = useState(0);
  const anchorRef = useRef<{
    key: string;
    baseElapsedSec: number;
    anchorPerfMs: number;
    durationSec: number;
    paused: boolean;
  } | null>(null);

  useEffect(() => {
    if (!live || !live.started || live.phaseDurationSec <= 0) {
      anchorRef.current = null;
      setProgress(0);
      return;
    }

    const durationSec = live.phaseDurationSec;
    const serverElapsed = Math.max(0, Math.min(durationSec, durationSec - live.remainingSec));
    const phaseKey = `${live.sessionId}:${live.phaseIndex}:${durationSec}`;
    const prev = anchorRef.current;
    const nowPerf = performance.now();

    let shouldReanchor = !prev || prev.key !== phaseKey || prev.paused !== live.paused;
    if (!shouldReanchor && prev && !live.paused) {
      const predictedElapsed = prev.baseElapsedSec + (nowPerf - prev.anchorPerfMs) / 1000;
      if (Math.abs(predictedElapsed - serverElapsed) > 1.6) {
        shouldReanchor = true;
      }
    }

    if (shouldReanchor) {
      anchorRef.current = {
        key: phaseKey,
        baseElapsedSec: serverElapsed,
        anchorPerfMs: nowPerf,
        durationSec,
        paused: live.paused,
      };
      setProgress(serverElapsed / durationSec);
    }
  }, [
    live?.sessionId,
    live?.phaseIndex,
    live?.phaseDurationSec,
    live?.remainingSec,
    live?.paused,
    live?.started,
  ]);

  useEffect(() => {
    if (!live || !live.started || live.phaseDurationSec <= 0) return;
    let rafId = 0;

    const tick = () => {
      const anchor = anchorRef.current;
      if (anchor) {
        const elapsed = anchor.paused
          ? anchor.baseElapsedSec
          : anchor.baseElapsedSec + (performance.now() - anchor.anchorPerfMs) / 1000;
        const clamped = Math.max(0, Math.min(anchor.durationSec, elapsed));
        setProgress(clamped / anchor.durationSec);
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [live?.started, live?.phaseDurationSec, live?.paused]);

  return progress;
}

function formatExerciseTitle(raw: string): string {
  return raw
    .split('/')
    .map((part) => part.trim())
    .filter(Boolean)
    .join(' / ');
}

export function TraineeWorkoutView({ onExit }: TraineeWorkoutViewProps) {
  const [live, setLive] = useState<LiveWorkoutState | null>(null);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [muted, setMuted] = useState(false);
  const [audioUnlocked, setAudioUnlocked] = useState(false);
  const lastSpokenRef = useRef<string>('');

  useEffect(() => {
    const unsub = subscribeLiveState(
      (data) => {
        setSyncError(null);
        setLive(data);
      },
      (err) => setSyncError(err.message)
    );
    return () => unsub();
  }, []);

  const unlockAudio = () => {
    if (audioUnlocked) return;
    setAudioUnlocked(true);
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const warm = new SpeechSynthesisUtterance('');
      warm.volume = 0;
      window.speechSynthesis.speak(warm);
    }
  };

  useEffect(() => {
    if (!live || !live.started || live.paused || muted) return;
    if (live.remainingSec < 1 || live.remainingSec > 3) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const key = `${live.sessionId}-${live.phaseIndex}-${live.remainingSec}`;
    if (lastSpokenRef.current === key) return;
    lastSpokenRef.current = key;

    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(String(live.remainingSec));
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
  }, [live, muted]);

  const smoothProgress = useSmoothProgress(live);

  const palette = useMemo(() => {
    if (!live) {
      return { accent: '#0284c7', bgStart: '#0f172a', bgEnd: '#1e293b', hint: '' };
    }
    const isRest = live.phaseKind === 'rest' || live.phaseKind === 'break';
    if (isRest) {
      return { accent: '#0284c7', bgStart: '#f0f9ff', bgEnd: '#dbeafe', hint: 'זמן התאוששות' };
    }
    const elapsedSec = Math.max(0, live.phaseDurationSec - live.remainingSec);
    return getWorkPaletteByStep(elapsedSec, live.phaseDurationSec);
  }, [live]);

  if (!live || !live.started) {
    return (
      <div
        dir="rtl"
        onClick={unlockAudio}
        style={{
          minHeight: '100dvh',
          background: 'linear-gradient(135deg, #0f172a 0%, #1e293b 100%)',
          color: '#f8fafc',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
          padding: 32,
          textAlign: 'center',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        <div style={{ fontSize: '2.4rem', fontWeight: 900, lineHeight: 1.2 }}>
          {live?.sessionTitle || 'ממתין לתחילת האימון...'}
        </div>
        <div style={{ fontSize: '1.15rem', color: '#94a3b8' }}>
          {syncError
            ? `שגיאת סנכרון: ${syncError}`
            : 'המסך מחובר ומסונכרן — האימון יעלה מיד כשהמאמן ילחץ "התחל שיעור"'}
        </div>
        {onExit && (
          <button
            type="button"
            onClick={onExit}
            style={{
              marginTop: 16,
              padding: '10px 20px',
              borderRadius: 12,
              border: '1px solid #475569',
              background: '#1e293b',
              color: '#f8fafc',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            חזרה לספרייה
          </button>
        )}
      </div>
    );
  }

  const isWarning = live.remainingSec <= 3 && !live.paused;
  const elapsedSec = Math.max(0, live.phaseDurationSec - live.remainingSec);
  const stepNumber = Math.floor(elapsedSec / 10) + 1;

  const size = 340;
  const strokeWidth = 22;
  const radius = (size - strokeWidth) / 2 - 8;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - smoothProgress);

  const currentExercise = formatExerciseTitle(live.currentExerciseName || live.phaseLabel || '');
  const nextExercise = formatExerciseTitle(live.nextExerciseName || 'סיום השיעור');

  return (
    <div
      dir="rtl"
      onClick={unlockAudio}
      style={{
        minHeight: '100dvh',
        background: `linear-gradient(135deg, ${palette.bgStart} 0%, ${palette.bgEnd} 100%)`,
        color: '#0f172a',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '20px 32px',
        boxSizing: 'border-box',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        transition: 'background 0.8s ease',
        overflowX: 'hidden',
      }}
    >
      <header
        style={{
          display: 'grid',
          gridTemplateColumns: '1fr auto 1fr',
          alignItems: 'center',
          gap: 16,
        }}
      >
        <div
          style={{
            justifySelf: 'start',
            fontSize: '1.1rem',
            fontWeight: 800,
            color: '#334155',
            background: 'rgba(255,255,255,0.85)',
            padding: '8px 16px',
            borderRadius: 999,
            border: '1px solid #e2e8f0',
          }}
        >
          {`בלוק ${live.blockIndex + 1} מתוך ${live.totalBlocks}`}
        </div>

        <div style={{ fontSize: '1.45rem', fontWeight: 900, textAlign: 'center' }}>
          {live.sessionTitle}
        </div>

        <div
          style={{
            justifySelf: 'end',
            padding: '8px 18px',
            borderRadius: 999,
            background: '#fff',
            border: `2px solid ${palette.accent}`,
            color: palette.accent,
            fontWeight: 800,
            fontSize: '1rem',
            transition: 'color 0.6s ease, border-color 0.6s ease',
          }}
        >
          {live.paused
            ? 'מושהה'
            : live.phaseKind === 'work'
              ? `סבב עבודה • מקטע ${stepNumber}`
              : live.phaseKind === 'rest'
                ? 'מנוחה'
                : 'הפסקה בין בלוקים'}
        </div>
      </header>

      <main
        style={{
          flex: 1,
          display: 'grid',
          gridTemplateColumns: 'minmax(300px, 380px) minmax(0, 1fr)',
          alignItems: 'center',
          gap: 40,
          maxWidth: 1220,
          width: '100%',
          margin: '0 auto',
          padding: '16px 0',
        }}
      >
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
            width: size,
            height: size,
            margin: '0 auto',
          }}
        >
          <svg
            width={size}
            height={size}
            viewBox={`0 0 ${size} ${size}`}
            style={{ transform: 'rotate(-90deg)', overflow: 'visible' }}
          >
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="rgba(255, 255, 255, 0.78)"
              stroke="rgba(15, 23, 42, 0.08)"
              strokeWidth={strokeWidth}
            />
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={isWarning ? '#dc2626' : palette.accent}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{ transition: 'stroke 0.7s ease' }}
            />
          </svg>

          <div
            style={{
              position: 'absolute',
              inset: 34,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              gap: 10,
            }}
          >
            <div
              style={{
                fontSize: '4.4rem',
                fontWeight: 900,
                lineHeight: 1,
                letterSpacing: '-0.03em',
                fontVariantNumeric: 'tabular-nums',
                color: isWarning ? '#b91c1c' : '#0f172a',
              }}
            >
              {formatDurationMMSS(live.remainingSec)}
            </div>
            <div
              style={{
                fontSize: '1.05rem',
                fontWeight: 700,
                lineHeight: 1.35,
                color: isWarning ? '#dc2626' : '#475569',
                maxWidth: 210,
              }}
            >
              {isWarning ? '3 שניות אחרונות!' : palette.hint || live.phaseLabel}
            </div>
          </div>
        </div>

        <section
          style={{
            background: 'rgba(255, 255, 255, 0.95)',
            borderRadius: 28,
            padding: '32px 36px',
            boxShadow: '0 14px 36px rgba(15, 23, 42, 0.08)',
            border: '1px solid rgba(226, 232, 240, 0.9)',
            display: 'flex',
            flexDirection: 'column',
            gap: 24,
            textAlign: 'center',
            minWidth: 0,
          }}
        >
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
            <div style={{ fontSize: '1rem', fontWeight: 800, color: palette.accent }}>
              עכשיו
            </div>
            <div
              style={{
                fontSize: 'clamp(1.65rem, 2.9vw, 2.55rem)',
                fontWeight: 900,
                lineHeight: 1.35,
                color: '#0f172a',
                overflowWrap: 'anywhere',
                wordBreak: 'break-word',
                whiteSpace: 'normal',
                minHeight: '2.7em',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {currentExercise}
            </div>
          </div>

          <div
            style={{
              borderTop: '1.5px solid #e2e8f0',
              paddingTop: 20,
              display: 'flex',
              flexDirection: 'column',
              gap: 8,
            }}
          >
            <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#64748b' }}>
              הבא בתור
            </div>
            <div
              style={{
                fontSize: 'clamp(1.2rem, 2vw, 1.65rem)',
                fontWeight: 800,
                lineHeight: 1.35,
                color: '#334155',
                overflowWrap: 'anywhere',
                wordBreak: 'break-word',
              }}
            >
              {nextExercise}
              {live.nextRestSec > 0 ? ` (${live.nextRestSec} שנ׳ מנוחה)` : ''}
            </div>
          </div>
        </section>
      </main>

      <footer
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <button
          type="button"
          onClick={(e) => {
            e.stopPropagation();
            unlockAudio();
            setMuted((m) => !m);
          }}
          style={{
            minHeight: 42,
            padding: '0 18px',
            borderRadius: 12,
            border: '1px solid #cbd5e1',
            background: '#fff',
            color: '#0f172a',
            fontWeight: 700,
            fontSize: '0.92rem',
            cursor: 'pointer',
          }}
        >
          {muted ? 'קול כבוי' : 'ספירה קולית פעילה (3-2-1)'}
        </button>

        {onExit && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onExit();
            }}
            style={{
              minHeight: 42,
              padding: '0 18px',
              borderRadius: 12,
              border: '1px solid #cbd5e1',
              background: '#fff',
              color: '#334155',
              fontWeight: 700,
              fontSize: '0.92rem',
              cursor: 'pointer',
            }}
          >
            יציאה מתצוגת טאבלט
          </button>
        )}
      </footer>
    </div>
  );
}
