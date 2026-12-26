import { useEffect, useRef, useState } from 'react';
import { subscribeLiveState, type LiveWorkoutState } from '../../liveSync';
import { formatDurationMMSS } from '../../utils/durationCalculator';

type TraineeWorkoutViewProps = {
  onExit?: () => void;
};

export function TraineeWorkoutView({ onExit }: TraineeWorkoutViewProps) {
  const [live, setLive] = useState<LiveWorkoutState | null>(null);
  const [muted, setMuted] = useState(false);
  const lastSpokenRef = useRef<string>('');

  useEffect(() => {
    const unsub = subscribeLiveState((data) => {
      setLive(data);
    });
    return () => unsub();
  }, []);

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

  if (!live || !live.started) {
    return (
      <div
        dir="rtl"
        style={{
          minHeight: '100dvh',
          background: '#0f172a',
          color: '#f8fafc',
          display: 'flex',
          flexDirection: 'column',
          alignItems: 'center',
          justifyContent: 'center',
          gap: 16,
          padding: 24,
          textAlign: 'center',
          fontFamily: 'system-ui, -apple-system, sans-serif',
        }}
      >
        <div style={{ fontSize: '2rem', fontWeight: 900 }}>
          {live?.sessionTitle || 'ממתין לתחילת האימון...'}
        </div>
        <div style={{ fontSize: '1.1rem', color: '#94a3b8' }}>
          הטאבלט מסונכרן ומוכן — האימון יעלה מיד כשהמאמנת תלחץ "התחל שיעור"
        </div>
        {onExit && (
          <button
            type="button"
            onClick={onExit}
            style={{
              marginTop: 12,
              padding: '10px 18px',
              borderRadius: 12,
              border: '1px solid #334155',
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
  const isRest = live.phaseKind === 'rest' || live.phaseKind === 'break';

  const bgGradient = isWarning
    ? 'linear-gradient(135deg, #fee2e2 0%, #fecaca 100%)'
    : isRest
      ? 'linear-gradient(135deg, #f0f9ff 0%, #e0f2fe 100%)'
      : 'linear-gradient(135deg, #f8fafc 0%, #eef2ff 100%)';

  const accentColor = isWarning
    ? '#dc2626'
    : isRest
      ? '#0284c7'
      : '#16a34a';

  const progressRatio =
    live.phaseDurationSec > 0
      ? Math.max(
          0,
          Math.min(1, (live.phaseDurationSec - live.remainingSec) / live.phaseDurationSec)
        )
      : 0;

  const radius = 128;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - progressRatio);

  return (
    <div
      dir="rtl"
      style={{
        minHeight: '100dvh',
        background: bgGradient,
        color: '#0f172a',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '18px 28px',
        boxSizing: 'border-box',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        transition: 'background 0.4s ease',
      }}
    >
      {/* שורה עליונה */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 16,
        }}
      >
        <div style={{ fontSize: '1.1rem', fontWeight: 800 }}>
          {`בלוק ${live.blockIndex + 1} מתוך ${live.totalBlocks}`}
        </div>
        <div style={{ fontSize: '1.35rem', fontWeight: 900 }}>
          {live.sessionTitle}
        </div>
        <div
          style={{
            padding: '6px 14px',
            borderRadius: 999,
            background: '#fff',
            border: `2px solid ${accentColor}`,
            color: accentColor,
            fontWeight: 800,
            fontSize: '0.95rem',
          }}
        >
          {live.paused
            ? 'מושהה'
            : live.phaseKind === 'work'
              ? 'סבב עבודה'
              : live.phaseKind === 'rest'
                ? 'מנוחה'
                : 'הפסקה בין בלוקים'}
        </div>
      </div>

      {/* תוכן מרכזי רוחבי לטאבלט */}
      <div
        style={{
          flex: 1,
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))',
          alignItems: 'center',
          gap: 28,
          maxWidth: 1200,
          width: '100%',
          margin: '0 auto',
        }}
      >
        {/* טיימר וקשת התקדמות */}
        <div
          style={{
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            position: 'relative',
          }}
        >
          <svg width="310" height="310" viewBox="0 0 310 310" style={{ transform: 'rotate(-90deg)' }}>
            <circle
              cx="155"
              cy="155"
              r={radius}
              fill="none"
              stroke="rgba(15, 23, 42, 0.08)"
              strokeWidth="22"
            />
            <circle
              cx="155"
              cy="155"
              r={radius}
              fill="none"
              stroke={accentColor}
              strokeWidth="22"
              strokeLinecap="round"
              strokeDasharray={circumference}
              strokeDashoffset={dashOffset}
              style={{ transition: 'stroke-dashoffset 0.35s linear, stroke 0.3s ease' }}
            />
          </svg>

          <div
            style={{
              position: 'absolute',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
            }}
          >
            <div
              style={{
                fontSize: 'clamp(4.5rem, 11vw, 6.2rem)',
                fontWeight: 900,
                lineHeight: 1,
                fontVariantNumeric: 'tabular-nums',
                color: isWarning ? '#b91c1c' : '#0f172a',
              }}
            >
              {formatDurationMMSS(live.remainingSec)}
            </div>
            <div style={{ fontSize: '1.1rem', fontWeight: 700, color: '#475569', marginTop: 6 }}>
              {isWarning ? '3 שניות אחרונות!' : live.phaseLabel}
            </div>
          </div>
        </div>

        {/* כרטיס תרגיל נוכחי והבא בתור */}
        <div
          style={{
            background: 'rgba(255, 255, 255, 0.92)',
            borderRadius: 24,
            padding: '28px 24px',
            boxShadow: '0 10px 30px rgba(15, 23, 42, 0.08)',
            display: 'flex',
            flexDirection: 'column',
            gap: 18,
          }}
        >
          <div>
            <div style={{ fontSize: '0.95rem', fontWeight: 700, color: '#64748b' }}>
              עכשיו
            </div>
            <div style={{ fontSize: 'clamp(2rem, 4.5vw, 3rem)', fontWeight: 900, marginTop: 4 }}>
              {live.currentExerciseName || live.phaseLabel}
            </div>
          </div>

          <div
            style={{
              borderTop: '1px solid #e2e8f0',
              paddingTop: 14,
              display: 'flex',
              flexDirection: 'column',
              gap: 4,
            }}
          >
            <div style={{ fontSize: '0.9rem', fontWeight: 700, color: '#64748b' }}>
              הבא בתור
            </div>
            <div style={{ fontSize: '1.35rem', fontWeight: 800, color: '#1e293b' }}>
              {live.nextExerciseName || 'סיום השיעור'}
              {live.nextRestSec > 0 ? ` (${live.nextRestSec} שנ מנוחה)` : ''}
            </div>
          </div>
        </div>
      </div>

      {/* שורה תחתונה נקייה */}
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 12,
        }}
      >
        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          style={{
            minHeight: 42,
            padding: '0 16px',
            borderRadius: 12,
            border: '1px solid #cbd5e1',
            background: '#fff',
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          {muted ? 'קול כבוי' : 'ספירה קולית פעילה (3-2-1)'}
        </button>

        {onExit && (
          <button
            type="button"
            onClick={onExit}
            style={{
              minHeight: 42,
              padding: '0 16px',
              borderRadius: 12,
              border: '1px solid #cbd5e1',
              background: '#fff',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            יציאה מתצוגת טאבלט
          </button>
        )}
      </div>
    </div>
  );
}
