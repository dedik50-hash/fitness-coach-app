import { useEffect, useMemo, useRef, useState } from 'react';
import { loadItems, markDeleted, saveItem } from './firebaseSync';
import type {
  FitnessLevel,
  GenderAudience,
  Session,
  WorkoutBlock,
} from './types/workout';
import { INITIAL_EXERCISES } from './data/exercises';
import {
  formatDurationMMSS,
  getBlockDurationSec,
  getSessionTotalDurationSec,
} from './utils/durationCalculator';
import {
  loadSavedBlocks,
  loadSavedSessions,
  saveBlocksToStorage,
  saveSessionsToStorage,
} from './utils/storage';
import { SessionWizard } from './components/builder/SessionWizard';
import { CategoryRatioBar } from './components/builder/CategoryRatioBar';

const CATEGORY_LABELS: Record<WorkoutBlock['category'], string> = {
  warmup: 'חימום',
  hiit: 'HIIT',
  functional: 'פונקציונלי',
  strength: 'כוח',
  cooldown: 'שחרור',
};

const AUDIENCE_LABELS: Record<GenderAudience, string> = {
  mixed: 'מעורב',
  women: 'נשים',
  men: 'גברים',
};

const LEVEL_LABELS: Record<FitnessLevel, string> = {
  all: 'כל הרמות',
  beginner: 'מתחילים',
  intermediate: 'בינוני',
  advanced: 'מתקדם',
};

type SyncMeta = {
  updatedAt?: number;
  deletedAt?: number;
};

type SyncedBlock = WorkoutBlock & SyncMeta;
type SyncedSession = Session & SyncMeta;

type PreviewTarget =
  | { kind: 'session'; session: SyncedSession }
  | { kind: 'block'; block: SyncedBlock }
  | null;

function mergeById<T extends { id: string } & SyncMeta>(local: T[], cloud: T[]): T[] {
  const map = new Map<string, T>();
  for (const item of local) map.set(item.id, item);
  for (const cloudItem of cloud) {
    const prev = map.get(cloudItem.id);
    const cloudTs = cloudItem.updatedAt ?? cloudItem.deletedAt ?? 0;
    const localTs = prev?.updatedAt ?? prev?.deletedAt ?? 0;
    if (!prev || cloudTs >= localTs) map.set(cloudItem.id, cloudItem);
  }
  return Array.from(map.values()).filter((item) => !item.deletedAt);
}

export function App() {
  const [screen, setScreen] = useState<'home' | 'builder'>('home');
  const [builderMode, setBuilderMode] = useState<'session' | 'block'>('session');
  const [editingSession, setEditingSession] = useState<SyncedSession | undefined>(undefined);
  const [editingBlock, setEditingBlock] = useState<SyncedBlock | undefined>(undefined);
  const [preview, setPreview] = useState<PreviewTarget>(null);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);

  const [savedBlocks, setSavedBlocks] = useState<SyncedBlock[]>(
    () => loadSavedBlocks() as SyncedBlock[]
  );
  const [savedSessions, setSavedSessions] = useState<SyncedSession[]>(
    () => loadSavedSessions() as SyncedSession[]
  );

  const blocksRef = useRef(savedBlocks);
  const sessionsRef = useRef(savedSessions);
  blocksRef.current = savedBlocks;
  sessionsRef.current = savedSessions;

  useEffect(() => saveBlocksToStorage(savedBlocks), [savedBlocks]);
  useEffect(() => saveSessionsToStorage(savedSessions), [savedSessions]);

  useEffect(() => {
    let active = true;
    Promise.all([
      loadItems<SyncedBlock>('blocks'),
      loadItems<SyncedSession>('sessions'),
    ])
      .then(([cloudBlocks, cloudSessions]) => {
        if (!active) return;
        if (cloudBlocks.length) setSavedBlocks((prev) => mergeById(prev, cloudBlocks));
        if (cloudSessions.length) setSavedSessions((prev) => mergeById(prev, cloudSessions));
      })
      .catch((err) => console.error('Firestore sync failed:', err));
    return () => {
      active = false;
    };
  }, []);

  const [audienceFilter, setAudienceFilter] = useState<GenderAudience | 'all'>('all');
  const [levelFilter, setLevelFilter] = useState<FitnessLevel | 'all'>('all');

  const exerciseNameMap = useMemo(
    () => new Map(INITIAL_EXERCISES.map((ex) => [ex.id, ex.name])),
    []
  );

  const filteredSessions = useMemo(
    () =>
      savedSessions.filter(
        (s) =>
          (audienceFilter === 'all' || s.trainingAttributes.audience === audienceFilter) &&
          (levelFilter === 'all' || s.trainingAttributes.level === levelFilter)
      ),
    [savedSessions, audienceFilter, levelFilter]
  );

  const upsertBlock = (block: WorkoutBlock) => {
    const existing = blocksRef.current.find((b) => b.id === block.id);
    const stamped: SyncedBlock = {
      ...block,
      updatedAt: Math.max(Date.now(), (existing?.updatedAt ?? 0) + 1),
    };
    setSavedBlocks((prev) => {
      const idx = prev.findIndex((b) => b.id === stamped.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = stamped;
        return next;
      }
      return [stamped, ...prev];
    });
    void saveItem('blocks', stamped.id, stamped).catch((err) =>
      console.error('Failed saving block to Firestore:', err)
    );
  };

  const upsertSession = (session: Session) => {
    const existing = sessionsRef.current.find((s) => s.id === session.id);
    const stamped: SyncedSession = {
      ...session,
      updatedAt: Math.max(Date.now(), (existing?.updatedAt ?? 0) + 1),
    };
    setSavedSessions((prev) => {
      const idx = prev.findIndex((s) => s.id === stamped.id);
      if (idx >= 0) {
        const next = [...prev];
        next[idx] = stamped;
        return next;
      }
      return [stamped, ...prev];
    });
    void saveItem('sessions', stamped.id, stamped).catch((err) =>
      console.error('Failed saving session to Firestore:', err)
    );
  };

  const deleteBlock = (blockId: string) => {
    setSavedBlocks((prev) => prev.filter((x) => x.id !== blockId));
    void markDeleted('blocks', blockId).catch((err) =>
      console.error('Failed deleting block in Firestore:', err)
    );
  };

  const deleteSession = (sessionId: string) => {
    setSavedSessions((prev) => prev.filter((x) => x.id !== sessionId));
    void markDeleted('sessions', sessionId).catch((err) =>
      console.error('Failed deleting session in Firestore:', err)
    );
  };

  const openSessionEditor = (s: SyncedSession) => {
    setPreview(null);
    setEditingSession(s);
    setEditingBlock(undefined);
    setBuilderMode('session');
    setScreen('builder');
  };

  const openBlockEditor = (b: SyncedBlock) => {
    setPreview(null);
    setEditingBlock(b);
    setEditingSession(undefined);
    setBuilderMode('block');
    setScreen('builder');
  };

  if (screen === 'builder') {
    return (
      <div
        dir="rtl"
        style={{
          minHeight: '100dvh',
          width: '100%',
          overflowX: 'clip',
          background: '#f8fafc',
        }}
      >
        <SessionWizard
          exercises={INITIAL_EXERCISES}
          savedBlocks={savedBlocks}
          initialMode={builderMode}
          initialSession={editingSession}
          initialBlock={editingBlock}
          onBack={() => setScreen('home')}
          onSaveBlock={(block) => {
            upsertBlock(block);
            if (builderMode === 'block') setScreen('home');
          }}
          onSaveSession={(session) => {
            upsertSession(session);
            setScreen('home');
          }}
        />
      </div>
    );
  }

  return (
    <div
      dir="rtl"
      style={{
        minHeight: '100dvh',
        width: '100%',
        overflowX: 'clip',
        background: '#f1f5f9',
        color: '#0f172a',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        padding: '16px 14px calc(24px + env(safe-area-inset-bottom))',
        boxSizing: 'border-box',
      }}
    >
      <div style={{ maxWidth: 880, margin: '0 auto', display: 'flex', flexDirection: 'column', gap: 16 }}>
        <header
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 15,
            background: 'rgba(241, 245, 249, 0.94)',
            backdropFilter: 'blur(8px)',
            padding: '6px 0 10px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
              ספרייה
            </h1>
            <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
              {filteredSessions.length} שיעורים • {savedBlocks.length} בלוקים
            </div>
          </div>

          <div style={{ position: 'relative' }}>
            <button
              type="button"
              onClick={() => setPlusMenuOpen((o) => !o)}
              aria-label="חדש"
              style={{
                width: 44,
                height: 44,
                borderRadius: 14,
                border: 'none',
                background: '#0f172a',
                color: '#fff',
                fontSize: '1.45rem',
                lineHeight: 1,
                cursor: 'pointer',
                boxShadow: '0 4px 12px rgba(15, 23, 42, 0.16)',
              }}
            >
              +
            </button>
            {plusMenuOpen && (
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 52,
                  background: '#fff',
                  border: '1px solid #cbd5e1',
                  borderRadius: 12,
                  overflow: 'hidden',
                  zIndex: 30,
                  minWidth: 164,
                  boxShadow: '0 10px 25px rgba(15, 23, 42, 0.14)',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    setEditingSession(undefined);
                    setEditingBlock(undefined);
                    setBuilderMode('session');
                    setScreen('builder');
                  }}
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    textAlign: 'right',
                    border: 'none',
                    background: '#fff',
                    cursor: 'pointer',
                    fontWeight: 700,
                    fontSize: '0.92rem',
                  }}
                >
                  שיעור חדש
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPlusMenuOpen(false);
                    setEditingSession(undefined);
                    setEditingBlock(undefined);
                    setBuilderMode('block');
                    setScreen('builder');
                  }}
                  style={{
                    width: '100%',
                    padding: '12px 14px',
                    textAlign: 'right',
                    border: 'none',
                    borderTop: '1px solid #e2e8f0',
                    background: '#fff',
                    cursor: 'pointer',
                    fontWeight: 700,
                    fontSize: '0.92rem',
                  }}
                >
                  בלוק חדש
                </button>
              </div>
            )}
          </div>
        </header>

        <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
          <select
            value={audienceFilter}
            onChange={(e) => setAudienceFilter(e.target.value as GenderAudience | 'all')}
            style={{
              flex: '1 1 130px',
              minHeight: 40,
              padding: '8px 12px',
              borderRadius: 10,
              border: '1px solid #cbd5e1',
              background: '#fff',
              fontSize: '0.9rem',
            }}
          >
            <option value="all">כל הקהלים</option>
            <option value="mixed">מעורב</option>
            <option value="women">נשים</option>
            <option value="men">גברים</option>
          </select>
          <select
            value={levelFilter}
            onChange={(e) => setLevelFilter(e.target.value as FitnessLevel | 'all')}
            style={{
              flex: '1 1 130px',
              minHeight: 40,
              padding: '8px 12px',
              borderRadius: 10,
              border: '1px solid #cbd5e1',
              background: '#fff',
              fontSize: '0.9rem',
            }}
          >
            <option value="all">כל הרמות</option>
            <option value="beginner">מתחילים</option>
            <option value="intermediate">בינוני</option>
            <option value="advanced">מתקדם</option>
          </select>
        </div>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>שיעורים</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))', gap: 10 }}>
            {filteredSessions.map((s) => (
              <div
                key={s.id}
                onClick={() => setPreview({ kind: 'session', session: s })}
                style={{
                  background: '#fff',
                  border: '1px solid #e2e8f0',
                  borderRadius: 14,
                  padding: 14,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  cursor: 'pointer',
                  boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
                }}
              >
                <div>
                  <div style={{ fontWeight: 800, fontSize: '1rem' }}>{s.groupName || 'שיעור'}</div>
                  <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: 2 }}>
                    {s.blocks.length} בלוקים • {formatDurationMMSS(getSessionTotalDurationSec(s))}
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => setPreview({ kind: 'session', session: s })}
                    style={{ flex: '1 1 auto', minHeight: 36, padding: '6px 12px', borderRadius: 9, border: '1px solid #cbd5e1', background: '#f8fafc', fontWeight: 600, cursor: 'pointer' }}
                  >
                    צפה
                  </button>
                  <button
                    type="button"
                    onClick={() => openSessionEditor(s)}
                    style={{ flex: '1 1 auto', minHeight: 36, padding: '6px 12px', borderRadius: 9, border: '1px solid #0f172a', background: '#fff', fontWeight: 600, cursor: 'pointer' }}
                  >
                    ערוך
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteSession(s.id)}
                    style={{ minHeight: 36, padding: '6px 10px', borderRadius: 9, border: '1px solid #fecaca', background: '#fef2f2', color: '#b91c1c', cursor: 'pointer' }}
                  >
                    מחק
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: '1rem', fontWeight: 700 }}>בלוקים</h2>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 260px), 1fr))', gap: 10 }}>
            {savedBlocks.map((b) => (
              <div
                key={b.id}
                onClick={() => setPreview({ kind: 'block', block: b })}
                style={{
                  background: '#fff',
                  border: '1px solid #e2e8f0',
                  borderRadius: 14,
                  padding: 14,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  cursor: 'pointer',
                  boxShadow: '0 1px 2px rgba(15, 23, 42, 0.04)',
                }}
              >
                <div>
                  <div style={{ fontWeight: 700, fontSize: '0.98rem' }}>{CATEGORY_LABELS[b.category]}</div>
                  <div style={{ fontSize: '0.8rem', color: '#64748b', marginTop: 2 }}>
                    {b.sets.length} סטים • {formatDurationMMSS(getBlockDurationSec(b))}
                  </div>
                </div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }} onClick={(e) => e.stopPropagation()}>
                  <button
                    type="button"
                    onClick={() => setPreview({ kind: 'block', block: b })}
                    style={{ flex: '1 1 auto', minHeight: 36, padding: '6px 10px', borderRadius: 9, border: '1px solid #cbd5e1', background: '#f8fafc', fontSize: '0.84rem', cursor: 'pointer' }}
                  >
                    צפה
                  </button>
                  <button
                    type="button"
                    onClick={() => openBlockEditor(b)}
                    style={{ flex: '1 1 auto', minHeight: 36, padding: '6px 10px', borderRadius: 9, border: '1px solid #0f172a', background: '#fff', fontSize: '0.84rem', cursor: 'pointer' }}
                  >
                    ערוך
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteBlock(b.id)}
                    style={{ minHeight: 36, padding: '6px 10px', borderRadius: 9, border: '1px solid #fecaca', background: '#fef2f2', color: '#b91c1c', fontSize: '0.84rem', cursor: 'pointer' }}
                  >
                    מחק
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>
      </div>

      {preview && (
        <div
          onClick={() => setPreview(null)}
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.55)',
            display: 'flex',
            alignItems: 'flex-end',
            justifyContent: 'center',
            padding: '12px 12px calc(12px + env(safe-area-inset-bottom))',
            zIndex: 50,
          }}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            style={{
              width: '100%',
              maxWidth: 640,
              maxHeight: '86dvh',
              overflowY: 'auto',
              WebkitOverflowScrolling: 'touch',
              touchAction: 'pan-y',
              background: '#fff',
              borderRadius: 18,
              padding: 18,
              display: 'flex',
              flexDirection: 'column',
              gap: 14,
            }}
          >
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
              <h3 style={{ margin: 0, fontSize: '1.1rem' }}>
                {preview.kind === 'session'
                  ? preview.session.groupName || 'שיעור'
                  : `בלוק • ${CATEGORY_LABELS[preview.block.category]}`}
              </h3>
              <div style={{ display: 'flex', gap: 8 }}>
                <button
                  type="button"
                  onClick={() =>
                    preview.kind === 'session'
                      ? openSessionEditor(preview.session)
                      : openBlockEditor(preview.block)
                  }
                  style={{ minHeight: 38, padding: '6px 14px', borderRadius: 9, border: 'none', background: '#0f172a', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                >
                  ערוך
                </button>
                <button
                  type="button"
                  onClick={() => setPreview(null)}
                  style={{ minHeight: 38, padding: '6px 12px', borderRadius: 9, border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}
                >
                  סגור
                </button>
              </div>
            </div>

            {preview.kind === 'session' ? (
              <>
                <div style={{ fontSize: '0.85rem', color: '#475569' }}>
                  {AUDIENCE_LABELS[preview.session.trainingAttributes.audience]} •{' '}
                  {LEVEL_LABELS[preview.session.trainingAttributes.level]} •{' '}
                  {formatDurationMMSS(getSessionTotalDurationSec(preview.session))}
                </div>
                <CategoryRatioBar blocks={preview.session.blocks} />
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {preview.session.blocks.map((item, idx) => (
                    <div key={item.itemId} style={{ border: '1px solid #e2e8f0', borderRadius: 12, padding: 12 }}>
                      <div style={{ fontWeight: 700 }}>
                        {idx + 1}. {CATEGORY_LABELS[item.block.category]} • {formatDurationMMSS(getBlockDurationSec(item.block))}
                      </div>
                      {item.block.sets.map((s, sIdx) => (
                        <div key={s.id} style={{ fontSize: '0.82rem', color: '#475569', marginTop: 4 }}>
                          סט {sIdx + 1} ({s.rounds}×{s.workSec}/{s.restBetweenExercisesSec}ש׳):{' '}
                          {s.exercises.length
                            ? s.exercises.map((e) => exerciseNameMap.get(e.exerciseId) || e.exerciseId).join(', ')
                            : 'ללא תרגילים'}
                        </div>
                      ))}
                      {idx < preview.session.blocks.length - 1 && (item.breakAfterSec || 0) > 0 && (
                        <div style={{ fontSize: '0.78rem', color: '#2563eb', marginTop: 6 }}>
                          הפסקה אחרי הבלוק: {item.breakAfterSec} שניות
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              </>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                <div style={{ fontSize: '0.85rem', color: '#475569' }}>
                  {preview.block.sets.length} סטים • {formatDurationMMSS(getBlockDurationSec(preview.block))}
                </div>
                {preview.block.sets.map((s, sIdx) => (
                  <div key={s.id} style={{ border: '1px solid #e2e8f0', borderRadius: 12, padding: 12 }}>
                    <div style={{ fontWeight: 700 }}>
                      סט {sIdx + 1} — {s.rounds} סבבים • {s.workSec}ש׳ עבודה / {s.restBetweenExercisesSec}ש׳ מנוחה
                    </div>
                    <div style={{ fontSize: '0.84rem', color: '#334155', marginTop: 4 }}>
                      {s.exercises.length
                        ? s.exercises.map((e, i) => `${i + 1}. ${exerciseNameMap.get(e.exerciseId) || e.exerciseId}`).join(' · ')
                        : 'ללא תרגילים'}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}

export default App;