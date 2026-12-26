import type { Session, WorkoutBlock } from '../types/workout';

const SESSIONS_KEY = 'fitness_coach_sessions_v1';
const BLOCKS_KEY = 'fitness_coach_blocks_v1';

function safeParseArray<T>(raw: string | null): T[] {
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as T[]) : [];
  } catch {
    return [];
  }
}

export function loadSavedSessions(): Session[] {
  if (typeof window === 'undefined') return [];
  return safeParseArray<Session>(window.localStorage.getItem(SESSIONS_KEY));
}

export function saveSessionsToStorage(sessions: Session[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(SESSIONS_KEY, JSON.stringify(sessions));
  } catch {
    // התעלמות משגיאת מכסה/פרטיות בדפדפן
  }
}

export function loadSavedBlocks(): WorkoutBlock[] {
  if (typeof window === 'undefined') return [];
  return safeParseArray<WorkoutBlock>(window.localStorage.getItem(BLOCKS_KEY));
}

export function saveBlocksToStorage(blocks: WorkoutBlock[]): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(BLOCKS_KEY, JSON.stringify(blocks));
  } catch {
    // התעלמות משגיאת מכסה/פרטיות בדפדפן
  }
}