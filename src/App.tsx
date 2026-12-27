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

type LivePhasePayload = {
  kind?: string;
  label?: string;
  durationSec?: number;
  blockIndex?: number;
  setIndex?: number;
  exerciseIndex?: number;
};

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
    if (typeof window
