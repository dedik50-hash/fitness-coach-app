export type BlockCategory =
  | 'warmup'
  | 'hiit'
  | 'functional'
  | 'strength'
  | 'cooldown';

export type BuilderOrder = 'exercises-first' | 'timing-first';

export type TimingMode = 'fixed' | 'variable';

export type GenderAudience = 'mixed' | 'women' | 'men';

export type FitnessLevel = 'beginner' | 'intermediate' | 'advanced' | 'all';

export interface Exercise {
  id: string;
  name: string;
  category: BlockCategory;
  tags: string[];
  muscleGroups: string[];
  animationKey: string;
  coachNote?: string;
}

export interface SetExercise {
  instanceId: string;
  exerciseId: string;
  customWorkSec?: number;
  customRestSec?: number;
}

export interface WorkoutSet {
  id: string;
  timingMode: TimingMode;
  workSec: number;
  restBetweenExercisesSec: number;
  rounds: number;
  restBetweenRoundsSec: number;
  exercises: SetExercise[];
}

export interface WorkoutBlock {
  id: string;
  title: string;
  category: BlockCategory;
  sets: WorkoutSet[];
  builderOrder: BuilderOrder;
  isTemplate: boolean;
  updatedAt: number;
}

export interface SessionBlockItem {
  itemId: string;
  block: WorkoutBlock;
  breakAfterSec: number;
}

export interface TrainingAttributes {
  audience: GenderAudience;
  level: FitnessLevel;
  focusCategories: BlockCategory[];
}

export interface Session {
  id: string;
  groupName: string;
  targetDurationSec: number;
  trainingAttributes: TrainingAttributes;
  tags: string[];
  playlistUrl?: string;
  savedPlaylists?: string[];
  blocks: SessionBlockItem[];
  updatedAt: number;
}