import { doc, onSnapshot, serverTimestamp, setDoc } from 'firebase/firestore';
import { db } from './firebase';

export type LiveWorkoutState = {
  sessionId: string;
  sessionTitle: string;
  started: boolean;
  paused: boolean;
  blockIndex: number;
  totalBlocks: number;
  phaseIndex: number;
  phaseKind: 'work' | 'rest' | 'break' | string;
  phaseLabel: string;
  phaseDurationSec: number;
  remainingSec: number;
  currentExerciseName: string;
  nextExerciseName: string;
  nextRestSec: number;
  updatedAt?: unknown;
};

const LIVE_DOC_REF = doc(db, 'live_sessions', 'current');

export async function publishLiveState(state: LiveWorkoutState): Promise<void> {
  await setDoc(
    LIVE_DOC_REF,
    {
      ...state,
      updatedAt: serverTimestamp(),
    },
    { merge: true }
  );
}

export function subscribeLiveState(
  onData: (state: LiveWorkoutState | null) => void,
  onError?: (error: Error) => void
): () => void {
  return onSnapshot(
    LIVE_DOC_REF,
    (snap) => {
      if (!snap.exists()) {
        onData(null);
        return;
      }
      onData(snap.data() as LiveWorkoutState);
    },
    (err) => {
      onError?.(err);
    }
  );
}
