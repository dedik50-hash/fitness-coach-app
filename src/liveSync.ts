import { doc, onSnapshot, setDoc } from 'firebase/firestore';
import { db } from './firebase';

export type LivePhaseKind = 'work' | 'rest' | 'break';

export type LiveWorkoutState = {
  sessionId: string;
  sessionTitle: string;
  started: boolean;
  paused: boolean;
  phaseIndex: number;
  phaseDurationSec: number;
  remainingSec: number;
  phaseKind: LivePhaseKind;
  phaseLabel: string;
  blockIndex: number;
  totalBlocks: number;
  currentExerciseName: string;
  nextExerciseName: string;
  nextRestSec: number;
  updatedAt: number;
};

const LIVE_DOC_REF = doc(db, 'live_sessions', 'current');

export function publishLiveState(state: LiveWorkoutState) {
  return setDoc(LIVE_DOC_REF, { ...state, updatedAt: Date.now() }, { merge: true });
}

export function subscribeLiveState(
  callback: (state: LiveWorkoutState | null) => void
) {
  return onSnapshot(LIVE_DOC_REF, (snap) => {
    if (!snap.exists()) {
      callback(null);
      return;
    }
    callback(snap.data() as LiveWorkoutState);
  });
}
