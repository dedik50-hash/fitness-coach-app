import { useEffect, useMemo, useRef, useState } from 'react';
import { subscribeLiveState, type LiveWorkoutState } from '../../liveSync';
import { formatDurationMMSS } from '../../utils/durationCalculator';

type TraineeWorkoutViewProps = {
  onExit?: () => void;
};

type Palette = {
  accent: string;
  bgStart: string;
  bgEnd: string;
  hint: string;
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

// פלטה: אדום כהה -> אדום בהיר -> כתום -> כחול
function getWorkPalette(elapsedSec: number, durationSec: number): Palette {
  const safeDuration = Math.max(1, durationSec);
  const ratio = Math.max(0, Math.min(1, elapsedSec / safeDuration));

  if (ratio < 0.33) {
    const t = ratio / 0.33;
    return {
      accent: mixHex('#7f1d1d', '#ef4444', t),
      bgStart: mixHex('#450a0a', '#fef2f2', t),
      bgEnd: mixHex('#7f1d1d', '#fee2e2', t),
      hint: 'פתיחה — עצימות עולה',
    };
  }

  if (ratio < 0.68) {
    const t = (ratio - 0.33) / 0.35;
    return {
      accent: mixHex('#ef4444', '#f97316', t),
      bgStart: mixHex('#fef2f2', '#fff7ed', t),
      bgEnd: mixHex('#fee2e2', '#ffedd5', t),
      hint: 'שיא המאמץ',
    };
  }

  const t = (ratio - 0.68) / 0.32;
  return {
    accent: mixHex('#f97316', '#0284c7', t),
    bgStart: mixHex('#fff7ed', '#f0f9ff', t),
    bgEnd: mixHex('#ffedd5', '#dbeafe', t),
    hint: 'סיום מקטע — מתקרבים למנוחה',
  };
}

function useSyncedClock(live: LiveWorkoutState | null) {
  const [displayRemainingSec, setDisplayRemainingSec] = useState(0);
  const [smoothProgress, setSmoothProgress] = useState(0);

  const syncRef = useRef<{
    key: string;
    durationSec: number;
    remainingAtSync: number;
    syncPerfMs: number;
    paused: boolean;
    started: boolean;
  } | null>(null);

  useEffect(() => {
    if (!live || !live.started || live.phaseDurationSec <= 0) {
      syncRef.current = null;
      setDisplayRemainingSec(0);
      setSmoothProgress(0);
      return;
    }

    const durationSec = Math.max(1, live.phaseDurationSec);
    const serverRemaining = Math.max(0, Math.min(durationSec, live.remainingSec));
    const key = `${live.sessionId}:${live.phaseIndex}:${durationSec}`;
    const now = performance.now();
    const prev = syncRef.current;

    // מקבלים עיגון חדש כשמשתנה שלב/סטטוס השהיה, או כשיש סטייה אמיתית (> 1.5s) מהשעון המקומי
    let predictedRemaining = serverRemaining;
    if (prev && prev.key === key && prev.started && !prev.paused) {
      const elapsedSinceSync = (now - prev.syncPerfMs) / 1000;
      predictedRemaining = Math.max(0, prev.remainingAtSync - elapsedSinceSync);
    }

    const drift = Math.abs(predictedRemaining - serverRemaining);
    const shouldAnchor =
      !prev ||
      prev.key !== key ||
      prev.paused !== live.paused ||
      prev.started !== live.started ||
      drift > 1.5;

    if (shouldAnchor) {
      syncRef.current = {
        key,
        durationSec,
        remainingAtSync: serverRemaining,
        syncPerfMs: now,
        paused: live.paused,
        started: live.started,
      };
      setDisplayRemainingSec(Math.ceil(serverRemaining));
      setSmoothProgress(Math.max(0, Math.min(1, 1 - serverRemaining / durationSec)));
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
    let lastSecShown = -1;

    const tick = () => {
      const anchor = syncRef.current;
      if (anchor) {
        const elapsedSinceSync = anchor.paused
          ? 0
          : Math.max(0, (performance.now() - anchor.syncPerfMs) / 1000);
        const rem = Math.max(0, anchor.remainingAtSync - elapsedSinceSync);
        const elapsedTotal = Math.max(0, Math.min(anchor.durationSec, anchor.durationSec - rem));

        setSmoothProgress(elapsedTotal / anchor.durationSec);

        const secInt = Math.ceil(rem);
        if (secInt !== lastSecShown) {
          lastSecShown = secInt;
          setDisplayRemainingSec(secInt);
        }
      }
      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [live?.started, live?.phaseDurationSec, live?.paused]);

  return { displayRemainingSec, smoothProgress };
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

  const { displayRemainingSec, smoothProgress } = useSyncedClock(live);

  useEffect(() => {
    if (!live || !live.started || live.paused || muted) return;
    if (displayRemainingSec < 1 || displayRemainingSec > 3) return;
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;

    const key = `${live.sessionId}-${live.phaseIndex}-${displayRemainingSec}`;
    if (lastSpokenRef.current === key) return;
    lastSpokenRef.current = key;

    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(String(displayRemainingSec));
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
  }, [live, displayRemainingSec, muted]);

  const palette = useMemo<Palette>(() => {
    if (!live) {
      return { accent: '#0284c7', bgStart: '#0f172a', bgEnd: '#1e293b', hint: '' };
    }
    const isRest = live.phaseKind === 'rest' || live.phaseKind === 'break';
    if (isRest) {
      return { accent: '#0284c7', bgStart: '#f0f9ff', bgEnd: '#dbeafe', hint: 'זמן התאוששות' };
    }
    const elapsedSec = Math.max(0, live.phaseDurationSec - displayRemainingSec);
    return getWorkPalette(elapsedSec, live.phaseDurationSec);
  }, [live, displayRemainingSec]);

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

  const isWarning = displayRemainingSec <= 3 && !live.paused;
  const elapsedSec = Math.max(0, live.phaseDurationSec - displayRemainingSec);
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
        transition: 'background 0.6s ease',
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
            background: 'rgba(255,255,255,0.88)',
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
            transition: 'color 0.5s ease, border-color 0.5s ease',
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
              fill="rgba(255, 255, 255, 0.82)"
              stroke="rgba(15, 23, 42, 0.08)"
              strokeWidth={strokeWidth}
            />
            <circle
              cx={size / 2}
              cy={size / 2}
              r={radius}
              fill="none"
              stroke={isWarning ? '#7f1d1d' : palette.accent}
              strokeWidth={strokeWidth}
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{ transition: 'stroke 0.5s ease' }}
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
                color: isWarning ? '#7f1d1d' : '#0f172a',
              }}
            >
              {formatDurationMMSS(displayRemainingSec)}
            </div>
            <div
              style={{
                fontSize: '1.05rem',
                fontWeight: 700,
                lineHeight: 1.35,
                color: isWarning ? '#7f1d1d' : '#475569',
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
