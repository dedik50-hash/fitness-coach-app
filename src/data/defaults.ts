import type {
  BlockCategory,
  BuilderOrder,
  Session,
  WorkoutBlock,
  WorkoutSet,
} from '../types/workout';

function makeId(prefix: string): string {
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

export function createBlankSet(overrides?: Partial<WorkoutSet>): WorkoutSet {
  return {
    id: makeId('set'),
    timingMode: 'fixed',
    workSec: 30,
    restBetweenExercisesSec: 10,
    rounds: 1,
    restBetweenRoundsSec: 20,
    exercises: [],
    ...overrides,
  };
}

export function createBlankBlock(
  category: BlockCategory = 'functional',
  builderOrder: BuilderOrder = 'exercises-first'
): WorkoutBlock {
  return {
    id: makeId('block'),
    title: '',
    category,
    sets: [createBlankSet()],
    builderOrder,
    isTemplate: false,
    updatedAt: Date.now(),
  };
}

export function createBlankSession(targetDurationSec = 45 * 60): Session {
  return {
    id: makeId('session'),
    groupName: '',
    targetDurationSec,
    trainingAttributes: {
      audience: 'mixed',
      level: 'all',
      focusCategories: ['functional'],
    },
    tags: [],
    playlistUrl: '',
    savedPlaylists: [],
    blocks: [],
    updatedAt: Date.now(),
  };
}