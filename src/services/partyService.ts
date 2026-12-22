import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
} from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import { clampText, makeSafeId } from '../lib/format';
import { WatchParty, WatchPartyMessage } from '../types';

function toMs(val: unknown): number {
  if (val instanceof Timestamp) return val.toMillis();
  if (typeof val === 'number') return val;
  return Date.now();
}

export async function createWatchParty(
  videoId: string,
  initialTimeSeconds = 0
): Promise<WatchParty> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to host a Watch Party.');
  const id = makeSafeId('party');
  const hostName = clampText(user.displayName || 'Host', 80) || 'Host';
  const currentTimeSeconds = Math.max(0, Math.min(86400, Number(initialTimeSeconds) || 0));
  const path = `watchParties/${id}`;
  try {
    await setDoc(doc(db, 'watchParties', id), {
      id,
      videoId,
      hostId: user.uid,
      hostName,
      isPlaying: true,
      currentTimeSeconds,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return {
      id,
      videoId,
      hostId: user.uid,
      hostName,
      isPlaying: true,
      currentTimeSeconds,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function fetchWatchParty(partyId: string): Promise<WatchParty | null> {
  try {
    const snap = await getDoc(doc(db, 'watchParties', partyId));
    if (!snap.exists()) return null;
    const d = snap.data();
    return {
      id: snap.id,
      videoId: String(d.videoId ?? ''),
      hostId: String(d.hostId ?? ''),
      hostName: String(d.hostName ?? 'Host'),
      isPlaying: Boolean(d.isPlaying),
      currentTimeSeconds: Number(d.currentTimeSeconds ?? 0),
      createdAtMs: toMs(d.createdAt),
      updatedAtMs: toMs(d.updatedAt),
    };
  } catch {
    return null;
  }
}

export function subscribeWatchParty(
  partyId: string,
  onChange: (party: WatchParty | null) => void
): () => void {
  const ref = doc(db, 'watchParties', partyId);
  return onSnapshot(
    ref,
    (snap) => {
      if (!snap.exists()) {
        onChange(null);
        return;
      }
      const d = snap.data();
      onChange({
        id: snap.id,
        videoId: String(d.videoId ?? ''),
        hostId: String(d.hostId ?? ''),
        hostName: String(d.hostName ?? 'Host'),
        isPlaying: Boolean(d.isPlaying),
        currentTimeSeconds: Number(d.currentTimeSeconds ?? 0),
        createdAtMs: toMs(d.createdAt),
        updatedAtMs: toMs(d.updatedAt),
      });
    },
    () => {
      onChange(null);
    }
  );
}

export async function updateWatchPartyState(
  partyId: string,
  patch: { isPlaying?: boolean; currentTimeSeconds?: number; videoId?: string }
): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (patch.isPlaying !== undefined) payload.isPlaying = Boolean(patch.isPlaying);
  if (patch.currentTimeSeconds !== undefined) {
    payload.currentTimeSeconds = Math.max(0, Math.min(86400, Number(patch.currentTimeSeconds) || 0));
  }
  if (patch.videoId) payload.videoId = patch.videoId;
  try {
    await updateDoc(doc(db, 'watchParties', partyId), payload);
  } catch {
    // Non-host or network hiccup — ignore silently
  }
}

export async function endWatchParty(partyId: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) return;
  try {
    await deleteDoc(doc(db, 'watchParties', partyId));
  } catch {
    // Ignore if already ended
  }
}

export function subscribePartyMessages(
  partyId: string,
  onChange: (messages: WatchPartyMessage[]) => void
): () => void {
  let unsubscribed = false;
  let unsubFallback: (() => void) | null = null;
  const q = query(
    collection(db, `watchParties/${partyId}/messages`),
    where('partyId', '==', partyId),
    orderBy('createdAt', 'asc'),
    limit(80)
  );
  const unsubPrimary = onSnapshot(
    q,
    (snap) => {
      onChange(
        snap.docs.map((d) => {
          const data = d.data();
          return {
            id: d.id,
            partyId: String(data.partyId ?? partyId),
            senderId: String(data.senderId ?? ''),
            senderName: String(data.senderName ?? 'Guest'),
            senderPhoto: String(data.senderPhoto ?? ''),
            text: String(data.text ?? ''),
            createdAtMs: toMs(data.createdAt),
          };
        })
      );
    },
    () => {
      if (unsubscribed) return;
      // Fallback without composite index
      const fallback = query(
        collection(db, `watchParties/${partyId}/messages`),
        where('partyId', '==', partyId),
        limit(80)
      );
      unsubFallback = onSnapshot(
        fallback,
        (snap) => {
          onChange(
            snap.docs
              .map((d) => {
                const data = d.data();
                return {
                  id: d.id,
                  partyId: String(data.partyId ?? partyId),
                  senderId: String(data.senderId ?? ''),
                  senderName: String(data.senderName ?? 'Guest'),
                  senderPhoto: String(data.senderPhoto ?? ''),
                  text: String(data.text ?? ''),
                  createdAtMs: toMs(data.createdAt),
                };
              })
              .sort((a, b) => a.createdAtMs - b.createdAtMs)
          );
        },
        () => {
          // Ignore fallback errors after cleanup or network drop
        }
      );
    }
  );
  return () => {
    unsubscribed = true;
    unsubPrimary();
    if (unsubFallback) {
      unsubFallback();
      unsubFallback = null;
    }
  };
}

export async function sendPartyMessage(partyId: string, text: string): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to send messages.');
  const cleanText = clampText(text, 500);
  if (!cleanText) return;
  const id = makeSafeId('pmsg');
  const senderName = clampText(user.displayName || 'Viewer', 80) || 'Viewer';
  const senderPhoto = (user.photoURL || '').slice(0, 1024);
  try {
    await setDoc(doc(db, `watchParties/${partyId}/messages`, id), {
      id,
      partyId,
      senderId: user.uid,
      senderName,
      senderPhoto,
      text: cleanText,
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `watchParties/${partyId}/messages/${id}`);
  }
}
