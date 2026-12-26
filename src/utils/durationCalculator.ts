import type {
  Session,
  SessionBlockItem,
  WorkoutBlock,
  WorkoutSet,
} from '../types/workout';

export function getSingleRoundDurationSec(set: WorkoutSet): number {
  if (!set.exercises.length) return 0;

  let total = 0;

  set.exercises.forEach((ex, index) => {
    const work =
      set.timingMode === 'variable' && typeof ex.customWorkSec === 'number'
        ? ex.customWorkSec
        : set.workSec;

    const restAfter =
      typeof ex.customRestSec === 'number'
        ? ex.customRestSec
        : set.restBetweenExercisesSec;

    total += Math.max(0, work);

    if (index < set.exercises.length - 1) {
      total += Math.max(0, restAfter);
    }
  });

  return total;
}

export function getSetDurationSec(set: WorkoutSet): number {
  const rounds = Math.max(1, set.rounds || 1);
  const roundSec = getSingleRoundDurationSec(set);

  // אם הוגדרו תרגילים בסט — מחשבים לפי סבבים ומנוחות;
  // אם עוד לא צורפו תרגילים לסט, נותנים אומדן עבודה מינימלי כדי ששינוי סטים/סבבים יורגש.
  if (roundSec === 0) {
    return rounds * Math.max(0, set.workSec);
  }

  const restBetweenRoundsTotal =
    rounds > 1 ? Math.max(0, set.restBetweenRoundsSec) * (rounds - 1) : 0;

  return roundSec * rounds + restBetweenRoundsTotal;
}

export function getBlockDurationSec(block: WorkoutBlock): number {
  return block.sets.reduce((sum, set) => sum + getSetDurationSec(set), 0);
}

export function getSessionBlockItemDurationSec(item: SessionBlockItem): number {
  return getBlockDurationSec(item.block) + Math.max(0, item.breakAfterSec || 0);
}

export function getSessionTotalDurationSec(session: Session): number {
  return session.blocks.reduce(
    (sum, item) => sum + getSessionBlockItemDurationSec(item),
    0
  );
}

export function formatDurationMMSS(totalSec: number): string {
  const safeSec = Math.max(0, Math.round(totalSec));
  const mins = Math.floor(safeSec / 60);
  const secs = safeSec % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}