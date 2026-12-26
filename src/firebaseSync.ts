import { collection, doc, getDocs, setDoc } from 'firebase/firestore';
import { db } from './firebase';

export type SyncableRecord = {
  id: string;
  updatedAt?: number;
  deletedAt?: number;
};

function stripUndefined(obj: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(obj).filter(([, value]) => value !== undefined)
  );
}

export async function saveItem(
  colName: string,
  id: string,
  data: object
): Promise<number> {
  const updatedAt = Date.now();
  const payload = stripUndefined({
    ...(data as Record<string, unknown>),
    id,
    updatedAt,
  });
  await setDoc(doc(db, colName, id), payload, { merge: true });
  return updatedAt;
}

export async function markDeleted(
  colName: string,
  id: string
): Promise<void> {
  const now = Date.now();
  await setDoc(
    doc(db, colName, id),
    { id, deletedAt: now, updatedAt: now },
    { merge: true }
  );
}

export async function loadItems<T extends SyncableRecord>(
  colName: string
): Promise<T[]> {
  const snap = await getDocs(collection(db, colName));
  return snap.docs
    .map((d) => ({ ...(d.data() as T), id: d.id }))
    .filter((item) => !item.deletedAt);
}