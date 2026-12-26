import { useEffect, useMemo, useState } from 'react';
import type {
  BlockCategory,
  Exercise,
  FitnessLevel,
  GenderAudience,
  Session,
  WorkoutBlock,
} from '../../types/workout';
import {
  createBlankBlock,
  createBlankSession,
  createBlankSet,
} from '../../data/defaults';
import {
  formatDurationMMSS,
  getBlockDurationSec,
  getSessionTotalDurationSec,
} from '../../utils/durationCalculator';
import { CategoryRatioBar } from './CategoryRatioBar';
import { BlockPreviewSheet } from './BlockPreviewSheet';

interface SessionWizardProps {
  exercises: Exercise[];
  savedBlocks: WorkoutBlock[];
  initialMode?: 'session' | 'block';
  initialSession?: Session;
  initialBlock?: WorkoutBlock;
  onBack: () => void;
  onSaveBlock: (block: WorkoutBlock) => void;
  onSaveSession: (session: Session) => void;
}

const CATEGORY_LABELS: Record<BlockCategory, string> = {
  warmup: 'חימום',
  hiit: 'HIIT',
  functional: 'פונקציונלי',
  strength: 'כוח',
  cooldown: 'שחרור',
};

const CATEGORY_TIMING_DEFAULTS: Record<
  BlockCategory,
  { workSec: number; restBetweenExercisesSec: number; rounds: number; restBetweenRoundsSec: number }
> = {
  warmup: { workSec: 30, restBetweenExercisesSec: 10, rounds: 1, restBetweenRoundsSec: 15 },
  hiit: { workSec: 30, restBetweenExercisesSec: 15, rounds: 3, restBetweenRoundsSec: 45 },
  functional: { workSec: 40, restBetweenExercisesSec: 15, rounds: 2, restBetweenRoundsSec: 30 },
  strength: { workSec: 45, restBetweenExercisesSec: 20, rounds: 3, restBetweenRoundsSec: 60 },
  cooldown: { workSec: 35, restBetweenExercisesSec: 5, rounds: 1, restBetweenRoundsSec: 10 },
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

type TimingTone = 'work' | 'rest' | 'rounds' | 'roundRest';

const TIMING_TONES: Record<
  TimingTone,
  { accent: string; bg: string; border: string; chipActiveBg: string }
> = {
  work: { accent: '#15803d', bg: '#f6fbf7', border: '#bbf7d0', chipActiveBg: '#166534' },
  rest: { accent: '#0369a1', bg: '#f4f9fc', border: '#bae6fd', chipActiveBg: '#075985' },
  rounds: { accent: '#4338ca', bg: '#f7f8fe', border: '#c7d2fe', chipActiveBg: '#3730a3' },
  roundRest: { accent: '#b45309', bg: '#fdf9f3', border: '#fde68a', chipActiveBg: '#92400e' },
};

const fieldStyle = {
  width: '100%',
  maxWidth: '100%',
  minWidth: 0,
  minHeight: 40,
  padding: '7px 10px',
  borderRadius: 10,
  border: '1px solid #cbd5e1',
  background: '#fff',
  fontSize: '0.9rem',
  boxSizing: 'border-box' as const,
};

function getBlockPlaylistUrl(b: WorkoutBlock): string {
  const raw = (b as unknown as Record<string, unknown>).playlistUrl;
  return typeof raw === 'string' ? raw : '';
}

function withBlockPlaylistUrl(b: WorkoutBlock, playlistUrl: string): WorkoutBlock {
  return Object.assign({}, b, { playlistUrl }) as WorkoutBlock;
}

interface SingleRowTimeStepperProps {
  label: string;
  tone: TimingTone;
  unit?: string;
  value: number;
  min: number;
  step: number;
  presets: [number, number, number];
  onChange: (nextValue: number) => void;
}

function SingleRowTimeStepper({
  label,
  tone,
  unit = 'ש׳',
  value,
  min,
  step,
  presets,
  onChange,
}: SingleRowTimeStepperProps) {
  const [draft, setDraft] = useState<string>(String(value));
  const [focused, setFocused] = useState(false);
  const palette = TIMING_TONES[tone];

  useEffect(() => {
    if (!focused) setDraft(String(value));
  }, [value, focused]);

  const commitDraft = (raw: string) => {
    const cleaned = raw.replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '');
    if (!cleaned) {
      setDraft(String(min));
      onChange(min);
      return;
    }
    const parsed = Math.max(min, Number(cleaned));
    setDraft(String(parsed));
    onChange(parsed);
  };

  return (
    <div
      style={{
        width: '100%',
        maxWidth: '100%',
        minWidth: 0,
        boxSizing: 'border-box',
        border: `1.5px solid ${palette.border}`,
        borderRadius: 10,
        padding: '6px 8px',
        background: palette.bg,
        display: 'flex',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        gap: 6,
      }}
    >
      <span style={{ minWidth: 62, fontSize: '0.8rem', fontWeight: 700, color: '#1e293b' }}>
        {label}
      </span>

      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        <button
          type="button"
          onClick={() => {
            const next = Math.max(min, value - step);
            setDraft(String(next));
            onChange(next);
          }}
          aria-label={`הפחת ${label}`}
          style={{
            width: 30,
            height: 30,
            borderRadius: 7,
            border: '1px solid #cbd5e1',
            background: '#fff',
            fontSize: '1rem',
            fontWeight: 700,
            cursor: 'pointer',
            padding: 0,
          }}
        >
          −
        </button>

        <input
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          value={draft}
          onFocus={(e) => {
            setFocused(true);
            e.currentTarget.select();
          }}
          onChange={(e) => {
            const digitsOnly = e.target.value.replace(/[^\d]/g, '');
            const normalized = digitsOnly.replace(/^0+(?=\d)/, '');
            setDraft(normalized);
            if (normalized !== '') {
              onChange(Math.max(min, Number(normalized)));
            }
          }}
          onBlur={() => {
            setFocused(false);
            commitDraft(draft);
          }}
          style={{
            width: 44,
            height: 30,
            textAlign: 'center',
            borderRadius: 7,
            border: '1px solid #cbd5e1',
            background: '#fff',
            fontSize: '0.88rem',
            fontWeight: 700,
            boxSizing: 'border-box',
            padding: '0 4px',
          }}
        />

        <button
          type="button"
          onClick={() => {
            const next = Math.max(min, value + step);
            setDraft(String(next));
            onChange(next);
          }}
          aria-label={`הוסף ${label}`}
          style={{
            width: 30,
            height: 30,
            borderRadius: 7,
            border: `1px solid ${palette.accent}`,
            background: palette.accent,
            color: '#fff',
            fontSize: '1rem',
            fontWeight: 700,
            cursor: 'pointer',
            padding: 0,
          }}
        >
          +
        </button>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        {presets.map((p) => {
          const active = value === p;
          return (
            <button
              key={p}
              type="button"
              onClick={() => {
                const next = Math.max(min, p);
                setDraft(String(next));
                onChange(next);
              }}
              style={{
                minWidth: 32,
                height: 28,
                padding: '0 6px',
                borderRadius: 999,
                border: active ? `1px solid ${palette.chipActiveBg}` : '1px solid #cbd5e1',
                background: active ? palette.chipActiveBg : '#fff',
                color: active ? '#fff' : '#334155',
                fontSize: '0.72rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              {p}
              {unit}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function SessionWizard({
  exercises,
  savedBlocks,
  initialMode = 'session',
  initialSession,
  initialBlock,
  onBack,
  onSaveBlock,
  onSaveSession,
}: SessionWizardProps) {
  const [mode, setMode] = useState<'session' | 'block'>(initialMode);
  const [editingSessionBlockIndex, setEditingSessionBlockIndex] = useState<number | null>(null);
  const [previewBlock, setPreviewBlock] = useState<WorkoutBlock | null>(null);

  const [session, setSession] = useState<Session>(() =>
    initialSession ? structuredClone(initialSession) : createBlankSession(45 * 60)
  );
  const [targetMinutesDraft, setTargetMinutesDraft] = useState<string>(() =>
    String(Math.round((initialSession?.targetDurationSec ?? 45 * 60) / 60))
  );
  const [targetMinutesFocused, setTargetMinutesFocused] = useState(false);
  const [sessionDetailsOpen, setSessionDetailsOpen] = useState<boolean>(
    () => !(initialSession?.blocks?.length)
  );

  const [block, setBlock] = useState<WorkoutBlock>(() => {
    if (initialBlock) return structuredClone(initialBlock);
    const initial = createBlankBlock('functional', 'exercises-first');
    return { ...initial, sets: [createBlankSet(CATEGORY_TIMING_DEFAULTS.functional)] };
  });

  const [activeSetIndex, setActiveSetIndex] = useState(0);
  const [openSessionBlocks, setOpenSessionBlocks] = useState<Record<string, boolean>>({});
  const [libraryFilter, setLibraryFilter] = useState<BlockCategory | 'all'>('all');
  const [openLibraryBlocks, setOpenLibraryBlocks] = useState<Record<string, boolean>>({});
  const [exerciseSearch, setExerciseSearch] = useState('');
  const [exerciseCategoryFilter, setExerciseCategoryFilter] = useState<BlockCategory | 'all'>('all');

  useEffect(() => {
    setMode(initialMode);
  }, [initialMode]);

  useEffect(() => {
    if (initialSession) {
      setSession(structuredClone(initialSession));
      setSessionDetailsOpen(initialSession.blocks.length === 0);
      if (!targetMinutesFocused) {
        setTargetMinutesDraft(String(Math.round(initialSession.targetDurationSec / 60)));
      }
    }
  }, [initialSession, targetMinutesFocused]);

  useEffect(() => {
    if (initialBlock) {
      const cloned = { ...structuredClone(initialBlock), builderOrder: 'exercises-first' as const };
      setBlock(cloned);
      setActiveSetIndex(0);
    }
  }, [initialBlock]);

  const exerciseMap = useMemo(() => new Map(exercises.map((ex) => [ex.id, ex])), [exercises]);
  const safeSetIndex = Math.min(activeSetIndex, Math.max(0, block.sets.length - 1));
  const activeSet = block.sets[safeSetIndex];

  const filteredLibraryBlocks = useMemo(
    () =>
      libraryFilter === 'all'
        ? savedBlocks
        : savedBlocks.filter((b) => b.category === libraryFilter),
    [savedBlocks, libraryFilter]
  );

  const summarizeBlockPreview = (b: WorkoutBlock) => {
    const names: string[] = [];
    for (const s of b.sets) {
      for (const item of s.exercises) {
        const name = exerciseMap.get(item.exerciseId)?.name;
        if (name && !names.includes(name)) names.push(name);
        if (names.length >= 3) break;
      }
      if (names.length >= 3) break;
    }
    return names.length ? names.join(' · ') : 'ללא תרגילים';
  };

  const handleCategoryChange = (nextCat: BlockCategory) => {
    const defaults = CATEGORY_TIMING_DEFAULTS[nextCat];
    setBlock((prev) => ({
      ...prev,
      category: nextCat,
      title: CATEGORY_LABELS[nextCat],
      builderOrder: 'exercises-first',
      sets: prev.sets.map((s) => (s.exercises.length === 0 ? { ...s, ...defaults } : s)),
      updatedAt: Date.now(),
    }));
    setExerciseCategoryFilter(nextCat);
  };

  const addSet = () => {
    setBlock((prev) => {
      const base = prev.sets[safeSetIndex] || createBlankSet(CATEGORY_TIMING_DEFAULTS[prev.category]);
      const newSet = createBlankSet({
        timingMode: base.timingMode,
        workSec: base.workSec,
        restBetweenExercisesSec: base.restBetweenExercisesSec,
        rounds: base.rounds,
        restBetweenRoundsSec: base.restBetweenRoundsSec,
      });
      setActiveSetIndex(prev.sets.length);
      return { ...prev, sets: [...prev.sets, newSet], updatedAt: Date.now() };
    });
  };

  const removeSet = (idx: number) => {
    if (block.sets.length <= 1) return;
    setBlock((prev) => {
      const nextSets = prev.sets.filter((_, i) => i !== idx);
      setActiveSetIndex((cur) => Math.min(cur, nextSets.length - 1));
      return { ...prev, sets: nextSets, updatedAt: Date.now() };
    });
  };

  const updateSetAt = (
    setIdx: number,
    field: 'workSec' | 'restBetweenExercisesSec' | 'rounds' | 'restBetweenRoundsSec',
    raw: number,
    min: number,
    fallback: number
  ) => {
    const val = Math.max(min, Number.isFinite(raw) ? raw : fallback);
    setBlock((prev) => ({
      ...prev,
      sets: prev.sets.map((s, i) => (i === setIdx ? { ...s, [field]: val } : s)),
      updatedAt: Date.now(),
    }));
  };

  const addExercise = (exerciseId: string) => {
    setBlock((prev) => ({
      ...prev,
      sets: prev.sets.map((s, i) =>
        i === safeSetIndex
          ? {
              ...s,
              exercises: [
                ...s.exercises,
                {
                  instanceId: `inst-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
                  exerciseId,
                  customWorkSec: s.workSec,
                },
              ],
            }
          : s
      ),
      updatedAt: Date.now(),
    }));
  };

  const removeExercise = (setIdx: number, instanceId: string) => {
    setBlock((prev) => ({
      ...prev,
      sets: prev.sets.map((s, i) =>
        i === setIdx
          ? { ...s, exercises: s.exercises.filter((e) => e.instanceId !== instanceId) }
          : s
      ),
      updatedAt: Date.now(),
    }));
  };

  const handleSaveCurrentBlock = () => {
    const normalized: WorkoutBlock = withBlockPlaylistUrl(
      {
        ...block,
        title: CATEGORY_LABELS[block.category],
        builderOrder: 'exercises-first',
        isTemplate: true,
        updatedAt: Date.now(),
      },
      getBlockPlaylistUrl(block)
    );
    onSaveBlock(normalized);

    if (editingSessionBlockIndex !== null) {
      setSession((prev) => ({
        ...prev,
        blocks: prev.blocks.map((item, i) =>
          i === editingSessionBlockIndex ? { ...item, block: structuredClone(normalized) } : item
        ),
        updatedAt: Date.now(),
      }));
      setEditingSessionBlockIndex(null);
      setMode('session');
    }
  };

  const attachLibraryBlockToSession = (tpl: WorkoutBlock) => {
    setSession((prev) => ({
      ...prev,
      blocks: [
        ...prev.blocks,
        {
          itemId: `item-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          block: withBlockPlaylistUrl(
            {
              ...structuredClone(tpl),
              title: CATEGORY_LABELS[tpl.category],
              builderOrder: 'exercises-first',
              isTemplate: false,
              updatedAt: Date.now(),
            },
            getBlockPlaylistUrl(tpl)
          ),
          breakAfterSec: 0,
        },
      ],
      updatedAt: Date.now(),
    }));
    setSessionDetailsOpen(false);
  };

  const moveSessionBlock = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= session.blocks.length || fromIdx === toIdx) return;
    setSession((prev) => {
      const next = [...prev.blocks];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      return { ...prev, blocks: next, updatedAt: Date.now() };
    });
  };

  const updateBreakAfter = (index: number, delta: number) => {
    setSession((prev) => ({
      ...prev,
      blocks: prev.blocks.map((item, i) =>
        i === index
          ? { ...item, breakAfterSec: Math.max(0, (item.breakAfterSec || 0) + delta) }
          : item
      ),
      updatedAt: Date.now(),
    }));
  };

  const removeSessionBlock = (index: number) => {
    setSession((prev) => ({
      ...prev,
      blocks: prev.blocks.filter((_, i) => i !== index),
      updatedAt: Date.now(),
    }));
  };

  const filteredExercises = exercises.filter((ex) => {
    const matchCat = exerciseCategoryFilter === 'all' || ex.category === exerciseCategoryFilter;
    const q = exerciseSearch.trim().toLowerCase();
    const matchQ =
      !q ||
      ex.name.toLowerCase().includes(q) ||
      ex.tags.some((t) => t.toLowerCase().includes(q));
    return matchCat && matchQ;
  });

  return (
    <div
      dir="rtl"
      style={{
        minHeight: '100dvh',
        width: '100%',
        maxWidth: '100%',
        overflowX: 'clip',
        background: '#f1f5f9',
        color: '#0f172a',
        fontFamily: 'system-ui, -apple-system, sans-serif',
        paddingBottom: 'calc(24px + env(safe-area-inset-bottom))',
        boxSizing: 'border-box',
      }}
    >
      <header
        style={{
          position: 'sticky',
          top: 0,
          zIndex: 20,
          padding: '10px 12px',
          background: 'rgba(255, 255, 255, 0.96)',
          backdropFilter: 'blur(8px)',
          borderBottom: '1px solid #e2e8f0',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: 8,
          boxSizing: 'border-box',
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0, flex: 1 }}>
          <button
            type="button"
            onClick={() => {
              if (editingSessionBlockIndex !== null) {
                setEditingSessionBlockIndex(null);
                setMode('session');
              } else {
                onBack();
              }
            }}
            style={{
              minHeight: 38,
              padding: '6px 12px',
              borderRadius: 9,
              border: '1px solid #cbd5e1',
              background: '#fff',
              cursor: 'pointer',
              fontWeight: 700,
              flexShrink: 0,
            }}
          >
            ← חזרה
          </button>
          <strong style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {mode === 'block'
              ? `${CATEGORY_LABELS[block.category]} · ${formatDurationMMSS(getBlockDurationSec(block))}`
              : session.groupName || 'שיעור'}
          </strong>
        </div>

        <button
          type="button"
          onClick={
            mode === 'block'
              ? handleSaveCurrentBlock
              : () => onSaveSession({ ...session, updatedAt: Date.now() })
          }
          style={{
            minHeight: 38,
            padding: '8px 16px',
            borderRadius: 9,
            border: 'none',
            background: '#0f172a',
            color: '#fff',
            fontWeight: 700,
            cursor: 'pointer',
            flexShrink: 0,
          }}
        >
          שמור
        </button>
      </header>

      <main style={{ width: '100%', maxWidth: 860, margin: '0 auto', padding: '12px', boxSizing: 'border-box' }}>
        {mode === 'block' ? (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10, minWidth: 0 }}>
            <div
              style={{
                background: '#fff',
                border: '1px solid #e2e8f0',
                borderRadius: 12,
                padding: 10,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                boxSizing: 'border-box',
              }}
            >
              <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontWeight: 700, fontSize: '0.82rem' }}>
                קטגוריה
                <select
                  value={block.category}
                  onChange={(e) => handleCategoryChange(e.target.value as BlockCategory)}
                  style={fieldStyle}
                >
                  {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </label>

              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 8, alignItems: 'center' }}>
                <input
                  value={getBlockPlaylistUrl(block)}
                  onChange={(e) =>
                    setBlock((prev) =>
                      withBlockPlaylistUrl({ ...prev, updatedAt: Date.now() }, e.target.value)
                    )
                  }
                  placeholder="קישור Spotify לבלוק"
                  style={fieldStyle}
                />
                <button
                  type="button"
                  onClick={() =>
                    window.open(
                      getBlockPlaylistUrl(block).trim() || 'https://open.spotify.com',
                      '_blank',
                      'noopener,noreferrer'
                    )
                  }
                  style={{
                    minHeight: 40,
                    padding: '7px 14px',
                    borderRadius: 10,
                    border: 'none',
                    background: '#1DB954',
                    color: '#fff',
                    fontWeight: 700,
                    cursor: 'pointer',
                    flexShrink: 0,
                  }}
                >
                  Spotify
                </button>
              </div>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, alignItems: 'center' }}>
                {block.sets.map((s, idx) => {
                  const selected = idx === safeSetIndex;
                  return (
                    <button
                      key={s.id}
                      type="button"
                      onClick={() => setActiveSetIndex(idx)}
                      style={{
                        minHeight: 34,
                        padding: '5px 12px',
                        borderRadius: 999,
                        border: selected ? '1px solid #0f172a' : '1px solid #cbd5e1',
                        background: selected ? '#0f172a' : '#f8fafc',
                        color: selected ? '#fff' : '#0f172a',
                        fontWeight: 700,
                        fontSize: '0.82rem',
                        cursor: 'pointer',
                      }}
                    >
                      סט {idx + 1}
                    </button>
                  );
                })}

                <button
                  type="button"
                  onClick={addSet}
                  style={{
                    minHeight: 34,
                    padding: '5px 11px',
                    borderRadius: 999,
                    border: '1px dashed #0f172a',
                    background: '#fff',
                    fontWeight: 700,
                    fontSize: '0.82rem',
                    cursor: 'pointer',
                  }}
                >
                  + סט
                </button>

                {block.sets.length > 1 && (
                  <button
                    type="button"
                    onClick={() => removeSet(safeSetIndex)}
                    style={{
                      marginInlineStart: 'auto',
                      minHeight: 34,
                      padding: '5px 10px',
                      borderRadius: 8,
                      border: '1px solid #fecaca',
                      background: '#fef2f2',
                      color: '#b91c1c',
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    מחק סט {safeSetIndex + 1}
                  </button>
                )}
              </div>
            </div>

            {activeSet && (
              <div
                style={{
                  background: '#fff',
                  border: '1px solid #cbd5e1',
                  borderRadius: 12,
                  padding: 10,
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                  boxSizing: 'border-box',
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, marginBottom: 2 }}>
                  <strong style={{ fontSize: '0.9rem' }}>
                    סט {safeSetIndex + 1} · {activeSet.rounds}×{activeSet.workSec}/{activeSet.restBetweenExercisesSec}ש׳
                  </strong>
                  <span style={{ fontSize: '0.76rem', color: '#64748b' }}>
                    {activeSet.exercises.length} תרגילים
                  </span>
                </div>

                <SingleRowTimeStepper
                  label="עבודה"
                  tone="work"
                  value={activeSet.workSec}
                  min={5}
                  step={5}
                  presets={[30, 45, 60]}
                  onChange={(next) => updateSetAt(safeSetIndex, 'workSec', next, 5, 30)}
                />
                <SingleRowTimeStepper
                  label="מנוחה"
                  tone="rest"
                  value={activeSet.restBetweenExercisesSec}
                  min={0}
                  step={5}
                  presets={[10, 15, 30]}
                  onChange={(next) => updateSetAt(safeSetIndex, 'restBetweenExercisesSec', next, 0, 10)}
                />
                <SingleRowTimeStepper
                  label="סבבים"
                  tone="rounds"
                  unit=""
                  value={activeSet.rounds}
                  min={1}
                  step={1}
                  presets={[2, 3, 4]}
                  onChange={(next) => updateSetAt(safeSetIndex, 'rounds', next, 1, 1)}
                />
                <SingleRowTimeStepper
                  label="בין סבבים"
                  tone="roundRest"
                  value={activeSet.restBetweenRoundsSec}
                  min={0}
                  step={10}
                  presets={[30, 45, 60]}
                  onChange={(next) => updateSetAt(safeSetIndex, 'restBetweenRoundsSec', next, 0, 20)}
                />

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 4 }}>
                  {activeSet.exercises.map((item, i) => (
                    <span
                      key={item.instanceId}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: 6,
                        padding: '4px 10px',
                        borderRadius: 999,
                        background: '#e2e8f0',
                        fontSize: '0.78rem',
                        fontWeight: 600,
                      }}
                    >
                      {i + 1}. {exerciseMap.get(item.exerciseId)?.name || item.exerciseId}
                      <button
                        type="button"
                        onClick={() => removeExercise(safeSetIndex, item.instanceId)}
                        style={{ border: 'none', background: 'transparent', cursor: 'pointer', fontWeight: 700 }}
                      >
                        ×
                      </button>
                    </span>
                  ))}
                </div>
              </div>
            )}

            <div
              style={{
                background: '#fff',
                border: '1px solid #e2e8f0',
                borderRadius: 12,
                padding: 10,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                boxSizing: 'border-box',
              }}
            >
              <strong style={{ fontSize: '0.9rem' }}>הוספה לסט {safeSetIndex + 1}</strong>

              <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 120px)', gap: 8 }}>
                <input
                  value={exerciseSearch}
                  onChange={(e) => setExerciseSearch(e.target.value)}
                  placeholder="חיפוש תרגיל..."
                  style={fieldStyle}
                />
                <select
                  value={exerciseCategoryFilter}
                  onChange={(e) => setExerciseCategoryFilter(e.target.value as BlockCategory | 'all')}
                  style={fieldStyle}
                >
                  <option value="all">הכול</option>
                  {Object.entries(CATEGORY_LABELS).map(([k, v]) => (
                    <option key={k} value={k}>
                      {v}
                    </option>
                  ))}
                </select>
              </div>

              <div
                style={{
                  maxHeight: '42dvh',
                  overflowY: 'auto',
                  WebkitOverflowScrolling: 'touch',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 6,
                }}
              >
                {filteredExercises.map((ex) => (
                  <div
                    key={ex.id}
                    style={{
                      display: 'flex',
                      justifyContent: 'space-between',
                      alignItems: 'center',
                      gap: 8,
                      padding: '8px 10px',
                      border: '1px solid #e2e8f0',
                      borderRadius: 9,
                      minWidth: 0,
                    }}
                  >
                    <span style={{ fontSize: '0.88rem', minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {ex.name}
                    </span>
                    <button
                      type="button"
                      onClick={() => addExercise(ex.id)}
                      style={{
                        minHeight: 32,
                        padding: '4px 11px',
                        borderRadius: 8,
                        border: 'none',
                        background: '#0f172a',
                        color: '#fff',
                        fontSize: '0.8rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      + הוסף
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: 12, minWidth: 0 }}>
            <div
              style={{
                background: '#fff',
                border: '1px solid #e2e8f0',
                borderRadius: 12,
                padding: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 10,
                boxSizing: 'border-box',
              }}
            >
              <button
                type="button"
                onClick={() => setSessionDetailsOpen((prev) => !prev)}
                style={{
                  border: 'none',
                  background: 'transparent',
                  padding: 0,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  cursor: 'pointer',
                  textAlign: 'right',
                }}
              >
                <strong style={{ fontSize: '0.92rem' }}>
                  {session.groupName?.trim() || 'שיעור חדש'}
                </strong>
                <span style={{ fontSize: '0.8rem', color: '#64748b' }}>
                  {sessionDetailsOpen ? 'סגור ▴' : 'ערוך פרטים ▾'}
                </span>
              </button>

              {sessionDetailsOpen && (
                <>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                    <label style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem', fontWeight: 700, minWidth: 0 }}>
                      שם קבוצה
                      <input
                        value={session.groupName}
                        onChange={(e) => setSession({ ...session, groupName: e.target.value })}
                        placeholder="שם קבוצה"
                        style={fieldStyle}
                      />
                    </label>

                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem', fontWeight: 700, minWidth: 0 }}>
                      משך יעד (דקות)
                      <input
                        type="text"
                        inputMode="numeric"
                        pattern="[0-9]*"
                        value={targetMinutesDraft}
                        onFocus={(e) => {
                          setTargetMinutesFocused(true);
                          e.currentTarget.select();
                        }}
                        onChange={(e) => {
                          const normalized = e.target.value.replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '');
                          setTargetMinutesDraft(normalized);
                          if (normalized !== '') {
                            const mins = Math.max(10, Number(normalized));
                            setSession({ ...session, targetDurationSec: mins * 60 });
                          }
                        }}
                        onBlur={() => {
                          setTargetMinutesFocused(false);
                          const normalized = targetMinutesDraft.replace(/[^\d]/g, '').replace(/^0+(?=\d)/, '');
                          const mins = normalized ? Math.max(10, Number(normalized)) : 45;
                          setTargetMinutesDraft(String(mins));
                          setSession({ ...session, targetDurationSec: mins * 60 });
                        }}
                        style={fieldStyle}
                      />
                    </label>

                    <label style={{ display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem', fontWeight: 700, minWidth: 0 }}>
                      סוג קהל
                      <select
                        value={session.trainingAttributes.audience}
                        onChange={(e) =>
                          setSession({
                            ...session,
                            trainingAttributes: {
                              ...session.trainingAttributes,
                              audience: e.target.value as GenderAudience,
                            },
                          })
                        }
                        style={fieldStyle}
                      >
                        {Object.entries(AUDIENCE_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </label>

                    <label style={{ gridColumn: '1 / -1', display: 'flex', flexDirection: 'column', gap: 4, fontSize: '0.8rem', fontWeight: 700, minWidth: 0 }}>
                      רמת קושי
                      <select
                        value={session.trainingAttributes.level}
                        onChange={(e) =>
                          setSession({
                            ...session,
                            trainingAttributes: {
                              ...session.trainingAttributes,
                              level: e.target.value as FitnessLevel,
                            },
                          })
                        }
                        style={fieldStyle}
                      >
                        {Object.entries(LEVEL_LABELS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) auto', gap: 8, alignItems: 'center' }}>
                    <input
                      value={session.playlistUrl || ''}
                      onChange={(e) => setSession({ ...session, playlistUrl: e.target.value })}
                      placeholder="קישור Spotify לשיעור"
                      style={fieldStyle}
                    />
                    <button
                      type="button"
                      onClick={() =>
                        window.open(
                          (session.playlistUrl || '').trim() || 'https://open.spotify.com',
                          '_blank',
                          'noopener,noreferrer'
                        )
                      }
                      style={{
                        minHeight: 40,
                        padding: '7px 14px',
                        borderRadius: 10,
                        border: 'none',
                        background: '#1DB954',
                        color: '#fff',
                        fontWeight: 700,
                        cursor: 'pointer',
                        flexShrink: 0,
                      }}
                    >
                      Spotify
                    </button>
                  </div>
                </>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontWeight: 700, fontSize: '0.92rem' }}>
                  סה״כ: {formatDurationMMSS(getSessionTotalDurationSec(session))}
                </div>
                <CategoryRatioBar blocks={session.blocks} />
              </div>
            </div>

            <div
              style={{
                background: '#fff',
                border: '1px solid #e2e8f0',
                borderRadius: 12,
                padding: 12,
                display: 'flex',
                flexDirection: 'column',
                gap: 8,
                boxSizing: 'border-box',
              }}
            >
              <strong style={{ fontSize: '0.9rem' }}>
                בלוקים בשיעור ({session.blocks.length})
              </strong>

              {session.blocks.length === 0 ? (
                <div style={{ fontSize: '0.82rem', color: '#64748b' }}>
                  עדיין לא צורפו בלוקים. בחר מהספרייה למטה.
                </div>
              ) : (
                session.blocks.map((item, idx) => {
                  const isOpen = !!openSessionBlocks[item.itemId];
                  return (
                    <div key={item.itemId} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                      <div style={{ border: '1px solid #cbd5e1', borderRadius: 12, overflow: 'hidden' }}>
                        <div
                          style={{
                            display: 'flex',
                            flexWrap: 'wrap',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            gap: 8,
                            padding: '10px 12px',
                            background: '#fff',
                          }}
                        >
                          <div
                            onClick={() =>
                              setOpenSessionBlocks((prev) => ({ ...prev, [item.itemId]: !isOpen }))
                            }
                            style={{ cursor: 'pointer', flex: '1 1 160px', minWidth: 0 }}
                          >
                            <strong>
                              {idx + 1}. {CATEGORY_LABELS[item.block.category]} ·{' '}
                              {formatDurationMMSS(getBlockDurationSec(item.block))}
                            </strong>
                            <div style={{ fontSize: '0.78rem', color: '#64748b' }}>
                              {summarizeBlockPreview(item.block)}
                            </div>
                          </div>
                          <div style={{ display: 'flex', gap: 4, alignItems: 'center' }}>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => moveSessionBlock(idx, idx - 1)}
                              aria-label="הזז בלוק למעלה"
                              style={{
                                minWidth: 30,
                                minHeight: 34,
                                borderRadius: 8,
                                border: '1px solid #cbd5e1',
                                background: idx === 0 ? '#f1f5f9' : '#fff',
                                cursor: idx === 0 ? 'default' : 'pointer',
                              }}
                            >
                              ▲
                            </button>
                            <button
                              type="button"
                              disabled={idx === session.blocks.length - 1}
                              onClick={() => moveSessionBlock(idx, idx + 1)}
                              aria-label="הזז בלוק למטה"
                              style={{
                                minWidth: 30,
                                minHeight: 34,
                                borderRadius: 8,
                                border: '1px solid #cbd5e1',
                                background: idx === session.blocks.length - 1 ? '#f1f5f9' : '#fff',
                                cursor: idx === session.blocks.length - 1 ? 'default' : 'pointer',
                              }}
                            >
                              ▼
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setEditingSessionBlockIndex(idx);
                                setBlock({ ...structuredClone(item.block), builderOrder: 'exercises-first' });
                                setActiveSetIndex(0);
                                setMode('block');
                              }}
                              style={{
                                minHeight: 34,
                                padding: '5px 10px',
                                borderRadius: 8,
                                border: '1px solid #0f172a',
                                background: '#fff',
                                cursor: 'pointer',
                              }}
                            >
                              ערוך
                            </button>
                            <button
                              type="button"
                              onClick={() => removeSessionBlock(idx)}
                              style={{
                                minHeight: 34,
                                padding: '5px 10px',
                                borderRadius: 8,
                                border: '1px solid #fecaca',
                                background: '#fef2f2',
                                color: '#b91c1c',
                                cursor: 'pointer',
                              }}
                            >
                              הסר
                            </button>
                          </div>
                        </div>

                        {isOpen && (
                          <div
                            style={{
                              padding: '10px 12px',
                              borderTop: '1px solid #e2e8f0',
                              background: '#f8fafc',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 6,
                              fontSize: '0.82rem',
                            }}
                          >
                            {item.block.sets.map((s, sIdx) => (
                              <div key={s.id}>
                                <strong>סט {sIdx + 1}</strong> ({s.rounds}×{s.workSec}/{s.restBetweenExercisesSec}ש׳):{' '}
                                {s.exercises.length
                                  ? s.exercises
                                      .map((e) => exerciseMap.get(e.exerciseId)?.name || e.exerciseId)
                                      .join(', ')
                                  : 'ללא תרגילים'}
                              </div>
                            ))}
                          </div>
                        )}
                      </div>

                      {idx < session.blocks.length - 1 && (
                        <div
                          style={{
                            alignSelf: 'center',
                            width: '100%',
                            maxWidth: 320,
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '6px 12px',
                            borderRadius: 999,
                            background: '#eff6ff',
                            border: '1px solid #bfdbfe',
                            fontSize: '0.8rem',
                            boxSizing: 'border-box',
                          }}
                        >
                          <span>הפסקה</span>
                          <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                            <button type="button" onClick={() => updateBreakAfter(idx, -10)} style={{ minWidth: 32, minHeight: 28 }}>
                              -10
                            </button>
                            <strong>{item.breakAfterSec || 0}ש׳</strong>
                            <button type="button" onClick={() => updateBreakAfter(idx, 10)} style={{ minWidth: 32, minHeight: 28 }}>
                              +10
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>

            {savedBlocks.length > 0 && (
              <div
                style={{
                  border: '1px solid #e2e8f0',
                  borderRadius: 12,
                  padding: 10,
                  background: '#f8fafc',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 8,
                }}
              >
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                  <strong style={{ fontSize: '0.88rem' }}>ספריית בלוקים לצירוף</strong>
                  <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                    {filteredLibraryBlocks.length}
                  </span>
                </div>

                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 5 }}>
                  <button
                    type="button"
                    onClick={() => setLibraryFilter('all')}
                    style={{
                      padding: '4px 9px',
                      borderRadius: 999,
                      border: libraryFilter === 'all' ? '1px solid #0f172a' : '1px solid #cbd5e1',
                      background: libraryFilter === 'all' ? '#0f172a' : '#fff',
                      color: libraryFilter === 'all' ? '#fff' : '#334155',
                      fontSize: '0.76rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                    }}
                  >
                    הכול
                  </button>
                  {Object.entries(CATEGORY_LABELS).map(([k, label]) => {
                    const cat = k as BlockCategory;
                    const active = libraryFilter === cat;
                    return (
                      <button
                        key={cat}
                        type="button"
                        onClick={() => setLibraryFilter(cat)}
                        style={{
                          padding: '4px 9px',
                          borderRadius: 999,
                          border: active ? '1px solid #0f172a' : '1px solid #cbd5e1',
                          background: active ? '#0f172a' : '#fff',
                          color: active ? '#fff' : '#334155',
                          fontSize: '0.76rem',
                          fontWeight: 700,
                          cursor: 'pointer',
                        }}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>

                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {filteredLibraryBlocks.map((tpl) => {
                    const isExpanded = !!openLibraryBlocks[tpl.id];
                    return (
                      <div
                        key={tpl.id}
                        style={{
                          background: '#fff',
                          border: '1px solid #e2e8f0',
                          borderRadius: 10,
                          overflow: 'hidden',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            gap: 8,
                            padding: '8px 10px',
                          }}
                        >
                          <button
                            type="button"
                            onClick={() =>
                              setOpenLibraryBlocks((prev) => ({ ...prev, [tpl.id]: !isExpanded }))
                            }
                            style={{
                              flex: 1,
                              minWidth: 0,
                              border: 'none',
                              background: 'transparent',
                              padding: 0,
                              textAlign: 'right',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: 8,
                              cursor: 'pointer',
                            }}
                          >
                            <span style={{ fontSize: '0.86rem', fontWeight: 700, color: '#0f172a' }}>
                              {CATEGORY_LABELS[tpl.category]} · {formatDurationMMSS(getBlockDurationSec(tpl))}
                            </span>
                            <span style={{ fontSize: '0.78rem', color: '#64748b', flexShrink: 0 }}>
                              {isExpanded ? '▴' : '▾'}
                            </span>
                          </button>

                          <button
                            type="button"
                            onClick={() => attachLibraryBlockToSession(tpl)}
                            style={{
                              minHeight: 30,
                              padding: '4px 10px',
                              borderRadius: 7,
                              border: 'none',
                              background: '#0f172a',
                              color: '#fff',
                              fontSize: '0.78rem',
                              fontWeight: 700,
                              cursor: 'pointer',
                              flexShrink: 0,
                            }}
                          >
                            צרף
                          </button>
                        </div>

                        {isExpanded && (
                          <div
                            style={{
                              padding: '8px 10px',
                              borderTop: '1px solid #f1f5f9',
                              background: '#f8fafc',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: 5,
                              fontSize: '0.78rem',
                              color: '#334155',
                            }}
                          >
                            {tpl.sets.map((s, sIdx) => (
                              <div key={s.id}>
                                <strong>סט {sIdx + 1}</strong> ({s.rounds}×{s.workSec}/{s.restBetweenExercisesSec}ש׳):{' '}
                                {s.exercises.length
                                  ? s.exercises
                                      .map((e) => exerciseMap.get(e.exerciseId)?.name || e.exerciseId)
                                      .join(', ')
                                  : 'ללא תרגילים'}
                              </div>
                            ))}
                            <div style={{ display: 'flex', gap: 8, marginTop: 2 }}>
                              <button
                                type="button"
                                onClick={() => setPreviewBlock(tpl)}
                                style={{
                                  border: '1px solid #cbd5e1',
                                  background: '#fff',
                                  borderRadius: 6,
                                  padding: '3px 8px',
                                  fontSize: '0.74rem',
                                  cursor: 'pointer',
                                }}
                              >
                                פרטים מלאים
                              </button>
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      <BlockPreviewSheet
        block={previewBlock}
        exercises={exercises}
        onClose={() => setPreviewBlock(null)}
        onAttach={(tpl) => attachLibraryBlockToSession(tpl)}
        onEdit={(tpl) => {
          setBlock({ ...structuredClone(tpl), builderOrder: 'exercises-first' });
          setActiveSetIndex(0);
          setEditingSessionBlockIndex(null);
          setMode('block');
        }}
      />
    </div>
  );
}