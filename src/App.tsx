import { useEffect, useMemo, useRef, useState } from 'react';
import { loadItems, markDeleted, saveItem } from './firebaseSync';
import { publishLiveState } from './liveSync';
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
import { CoachRemoteView } from './components/builder/CoachRemoteView';
import { TraineeWorkoutView } from './components/builder/TraineeWorkoutView';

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

const chipStyle = (active: boolean) => ({
  flex: '0 0 auto',
  minHeight: 34,
  padding: '6px 12px',
  borderRadius: 999,
  border: active ? '1px solid #0f172a' : '1px solid #cbd5e1',
  background: active ? '#0f172a' : '#fff',
  color: active ? '#fff' : '#334155',
  fontSize: '0.82rem',
  fontWeight: active ? 700 : 600,
  whiteSpace: 'nowrap' as const,
  cursor: 'pointer',
});

export function App() {
  const [screen, setScreen] = useState<'home' | 'builder'>('home');
  const [builderMode, setBuilderMode] = useState<'session' | 'block'>('session');
  const [editingSession, setEditingSession] = useState<SyncedSession | undefined>(undefined);
  const [editingBlock, setEditingBlock] = useState<SyncedBlock | undefined>(undefined);
  const [remoteSession, setRemoteSession] = useState<SyncedSession | null>(null);
  const [isTraineeView, setIsTraineeView] = useState<boolean>(() => {
    if (typeof window === 'undefined') return false;
    return new URLSearchParams(window.location.search).get('view') === 'trainee';
  });
  const [preview, setPreview] = useState<PreviewTarget>(null);
  const [plusMenuOpen, setPlusMenuOpen] = useState(false);

  const [activeTab, setActiveTab] = useState<'sessions' | 'blocks'>('sessions');
  const [searchQuery, setSearchQuery] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const [savedBlocks, setSavedBlocks] = useState<SyncedBlock[]>(
    () => loadSavedBlocks() as SyncedBlock[]
  );
  const [savedSessions, setSavedSessions] = useState<SyncedSession[]>(
    () => loadSavedSessions() as SyncedSession[]
  );

  const blocksRef = useRef(savedBlocks);
  const sessionsRef = useRef(savedSessions);
  const plusMenuRef = useRef<HTMLDivElement | null>(null);
  blocksRef.current = savedBlocks;
  sessionsRef.current = savedSessions;

  useEffect(() => saveBlocksToStorage(savedBlocks), [savedBlocks]);
  useEffect(() => saveSessionsToStorage(savedSessions), [savedSessions]);

  useEffect(() => {
    setConfirmDeleteId(null);
  }, [searchQuery, activeTab]);

  useEffect(() => {
    if (!plusMenuOpen) return;
    const onPointerDown = (e: MouseEvent) => {
      if (plusMenuRef.current && !plusMenuRef.current.contains(e.target as Node)) {
        setPlusMenuOpen(false);
      }
    };
    window.addEventListener('mousedown', onPointerDown);
    return () => window.removeEventListener('mousedown', onPointerDown);
  }, [plusMenuOpen]);

  useEffect(() => {
    const onPopState = () => {
      if (typeof window === 'undefined') return;
      setIsTraineeView(new URLSearchParams(window.location.search).get('view') === 'trainee');
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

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

  const normalizedQuery = searchQuery.trim().toLowerCase();

  const filteredSessions = useMemo(
    () =>
      savedSessions.filter((s) => {
        const matchesAudience =
          audienceFilter === 'all' || s.trainingAttributes.audience === audienceFilter;
        const matchesLevel =
          levelFilter === 'all' || s.trainingAttributes.level === levelFilter;
        const matchesQuery =
          !normalizedQuery ||
          (s.groupName || 'שיעור').toLowerCase().includes(normalizedQuery);
        return matchesAudience && matchesLevel && matchesQuery;
      }),
    [savedSessions, audienceFilter, levelFilter, normalizedQuery]
  );

  const filteredBlocks = useMemo(
    () =>
      savedBlocks.filter((b) => {
        if (!normalizedQuery) return true;
        const catLabel = CATEGORY_LABELS[b.category].toLowerCase();
        return catLabel.includes(normalizedQuery);
      }),
    [savedBlocks, normalizedQuery]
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
    setConfirmDeleteId(null);
    setSavedBlocks((prev) => prev.filter((x) => x.id !== blockId));
    void markDeleted('blocks', blockId).catch((err) =>
      console.error('Failed deleting block in Firestore:', err)
    );
  };

  const deleteSession = (sessionId: string) => {
    setConfirmDeleteId(null);
    setSavedSessions((prev) => prev.filter((x) => x.id !== sessionId));
    void markDeleted('sessions', sessionId).catch((err) =>
      console.error('Failed deleting session in Firestore:', err)
    );
  };

  const openSessionEditor = (s: SyncedSession) => {
    setPreview(null);
    setRemoteSession(null);
    setEditingSession(s);
    setEditingBlock(undefined);
    setBuilderMode('session');
    setScreen('builder');
  };

  const openBlockEditor = (b: SyncedBlock) => {
    setPreview(null);
    setRemoteSession(null);
    setEditingBlock(b);
    setEditingSession(undefined);
    setBuilderMode('block');
    setScreen('builder');
  };

  const openTraineeScreen = () => {
    setPreview(null);
    setRemoteSession(null);
    setPlusMenuOpen(false);
    if (typeof window !== 'undefined') {
      const url = new URL(window.location.href);
      url.searchParams.set('view', 'trainee');
      window.history.replaceState({}, '', url.toString());
    }
    setIsTraineeView(true);
  };

  const exitTraineeScreen = () => {
    if (typeof window !== 'undefined') {
      window.history.replaceState({}, '', window.location.pathname);
    }
    setIsTraineeView(false);
  };

  if (isTraineeView) {
    return <TraineeWorkoutView onExit={exitTraineeScreen} />;
  }

  if (remoteSession) {
    return (
      <CoachRemoteView
        session={remoteSession}
        exerciseNames={exerciseNameMap}
        onBack={() => setRemoteSession(null)}
        onSyncState={(payload) => {
          const blockIdx = payload.phase?.blockIndex ?? 0;
          const setIdx = payload.phase?.setIndex ?? 0;
          const exIdx = payload.phase?.exerciseIndex ?? 0;

          const currentBlock = remoteSession.blocks[blockIdx];
          const currentSet = currentBlock?.block.sets[setIdx];
          const currentExId =
            payload.phase?.kind === 'work'
              ? currentSet?.exercises[exIdx]?.exerciseId
              : undefined;

          // איתור התרגיל הבא: קודם באותו סט, אחר כך בסט הבא באותו בלוק, ורק אז בבלוק הבא
          let nextExId: string | undefined;
          if (payload.phase?.kind === 'work') {
            nextExId =
              currentSet?.exercises[exIdx + 1]?.exerciseId ??
              currentBlock?.block.sets[setIdx + 1]?.exercises[0]?.exerciseId ??
              remoteSession.blocks[blockIdx + 1]?.block.sets[0]?.exercises[0]?.exerciseId;
          } else {
            nextExId =
              currentSet?.exercises[exIdx]?.exerciseId ??
              currentBlock?.block.sets[setIdx + 1]?.exercises[0]?.exerciseId ??
              remoteSession.blocks[blockIdx + 1]?.block.sets[0]?.exercises[0]?.exerciseId;
          }

          const nextRestSec =
            payload.phase?.kind === 'work'
              ? currentSet?.restBetweenExercisesSec ?? currentBlock?.breakAfterSec ?? 0
              : currentBlock?.breakAfterSec ?? 0;

          void publishLiveState({
            sessionId: payload.sessionId,
            sessionTitle: remoteSession.groupName || 'אימון חי',
            started: payload.started,
            paused: payload.paused,
            phaseIndex: payload.phaseIndex,
            phaseDurationSec: payload.phase?.durationSec ?? 0,
            remainingSec: payload.remainingSec,
            phaseKind: payload.phase?.kind ?? 'work',
            phaseLabel: payload.phase?.label ?? '',
            blockIndex: blockIdx,
            totalBlocks: Math.max(1, remoteSession.blocks.length),
            currentExerciseName: currentExId
              ? exerciseNameMap.get(currentExId) || currentExId
              : payload.phase?.label || '',
            nextExerciseName: nextExId ? exerciseNameMap.get(nextExId) || nextExId : '',
            nextRestSec,
          }).catch((err) => console.error('Failed publishing live workout state:', err));
        }}
      />
    );
  }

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
        padding: '12px 14px calc(88px + env(safe-area-inset-bottom))',
        boxSizing: 'border-box',
      }}
    >
      <div
        style={{
          maxWidth: 880,
          margin: '0 auto',
          display: 'flex',
          flexDirection: 'column',
          gap: 12,
        }}
      >
        <header
          style={{
            position: 'sticky',
            top: 0,
            zIndex: 15,
            background: 'rgba(241, 245, 249, 0.96)',
            backdropFilter: 'blur(8px)',
            padding: '8px 0 10px',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            gap: 10,
          }}
        >
          <div>
            <h1 style={{ margin: 0, fontSize: '1.35rem', fontWeight: 800, letterSpacing: '-0.02em' }}>
              ספרייה
            </h1>
            <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
              {savedSessions.length} שיעורים • {savedBlocks.length} בלוקים
            </div>
          </div>

          <div
            ref={plusMenuRef}
            style={{ display: 'flex', alignItems: 'center', gap: 8, position: 'relative' }}
          >
            <button
              type="button"
              onClick={openTraineeScreen}
              style={{
                minHeight: 40,
                padding: '0 12px',
                borderRadius: 12,
                border: '1px solid #cbd5e1',
                background: '#fff',
                color: '#0f172a',
                fontWeight: 700,
                fontSize: '0.86rem',
                cursor: 'pointer',
              }}
            >
              מסך טאבלט
            </button>

            <button
              type="button"
              onClick={() => setPlusMenuOpen((o) => !o)}
              style={{
                minHeight: 40,
                padding: '0 14px',
                borderRadius: 12,
                border: 'none',
                background: '#0f172a',
                color: '#fff',
                fontWeight: 700,
                fontSize: '0.9rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 6,
                boxShadow: '0 4px 12px rgba(15, 23, 42, 0.16)',
              }}
            >
              <span style={{ fontSize: '1.2rem', lineHeight: 1 }}>+</span>
              <span>חדש</span>
            </button>

            {plusMenuOpen && (
              <div
                style={{
                  position: 'absolute',
                  left: 0,
                  top: 48,
                  background: '#fff',
                  border: '1px solid #cbd5e1',
                  borderRadius: 12,
                  overflow: 'hidden',
                  zIndex: 30,
                  minWidth: 168,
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

        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: 6,
            background: '#e2e8f0',
            padding: 4,
            borderRadius: 12,
          }}
        >
          <button
            type="button"
            onClick={() => {
              setActiveTab('sessions');
              setConfirmDeleteId(null);
            }}
            style={{
              minHeight: 38,
              borderRadius: 9,
              border: 'none',
              background: activeTab === 'sessions' ? '#fff' : 'transparent',
              color: '#0f172a',
              fontWeight: activeTab === 'sessions' ? 800 : 600,
              fontSize: '0.9rem',
              cursor: 'pointer',
              boxShadow: activeTab === 'sessions' ? '0 1px 3px rgba(15,23,42,0.08)' : 'none',
            }}
          >
            שיעורים ({filteredSessions.length})
          </button>
          <button
            type="button"
            onClick={() => {
              setActiveTab('blocks');
              setConfirmDeleteId(null);
            }}
            style={{
              minHeight: 38,
              borderRadius: 9,
              border: 'none',
              background: activeTab === 'blocks' ? '#fff' : 'transparent',
              color: '#0f172a',
              fontWeight: activeTab === 'blocks' ? 800 : 600,
              fontSize: '0.9rem',
              cursor: 'pointer',
              boxShadow: activeTab === 'blocks' ? '0 1px 3px rgba(15,23,42,0.08)' : 'none',
            }}
          >
            בלוקים ({filteredBlocks.length})
          </button>
        </div>

        <input
          type="search"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder={
            activeTab === 'sessions'
              ? 'חיפוש שיעור...'
              : 'חיפוש בלוק (כוח, HIIT, חימום)...'
          }
          style={{
            width: '100%',
            minHeight: 42,
            padding: '8px 14px',
            borderRadius: 12,
            border: '1px solid #cbd5e1',
            background: '#fff',
            fontSize: '0.92rem',
            boxSizing: 'border-box',
          }}
        />

        {activeTab === 'sessions' && (
          <div
            style={{
              display: 'flex',
              gap: 6,
              overflowX: 'auto',
              paddingBottom: 2,
              scrollbarWidth: 'none',
            }}
          >
            <button
              type="button"
              onClick={() => setAudienceFilter('all')}
              style={chipStyle(audienceFilter === 'all')}
            >
              כל הקהלים
            </button>
            {(['mixed', 'women', 'men'] as GenderAudience[]).map((aud) => (
              <button
                key={aud}
                type="button"
                onClick={() => setAudienceFilter(aud)}
                style={chipStyle(audienceFilter === aud)}
              >
                {AUDIENCE_LABELS[aud]}
              </button>
            ))}
            {(['all', 'beginner', 'intermediate', 'advanced'] as const).map((lvl) => (
              <button
                key={lvl}
                type="button"
                onClick={() => setLevelFilter(lvl)}
                style={chipStyle(levelFilter === lvl)}
              >
                {LEVEL_LABELS[lvl]}
              </button>
            ))}
          </div>
        )}

        {activeTab === 'sessions' ? (
          <section style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {filteredSessions.length === 0 ? (
              <div
                style={{
                  background: '#fff',
                  borderRadius: 14,
                  padding: 20,
                  textAlign: 'center',
                  color: '#64748b',
                }}
              >
                לא נמצאו ש
