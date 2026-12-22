import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
} from 'firebase/firestore';
import { makeSafeId } from '../lib/format';
import { auth, db, handleFirestoreError, OperationType } from '../lib/firebase';
import {
  AutomationRule,
  AutomationSettings,
  ClassificationCategory,
  ClassificationJobStatus,
  FileClassificationJob,
  RuleMatchType,
  Video,
} from '../types';

function toMillis(val: unknown): number {
  if (val && typeof val === 'object' && 'toMillis' in val && typeof val.toMillis === 'function') {
    return val.toMillis() as number;
  }
  return typeof val === 'number' ? val : Date.now();
}

export const DEFAULT_AUTOMATION_SETTINGS: Omit<AutomationSettings, 'updatedBy' | 'updatedAtMs'> = {
  integrityReminderDays: 7,
  lastIntegrityCheckMs: 0,
  webhookUrl: '',
  webhookEnabled: false,
  autoBackupVerify: true,
  renameTemplate: 'YYYY-MM-DD_<Category>_<ShortSlug>.<ext>',
};

export async function fetchAutomationRules(onlyEnabled = false): Promise<AutomationRule[]> {
  try {
    const col = collection(db, 'automationRules');
    const q = onlyEnabled
      ? query(col, where('enabled', '==', true), limit(50))
      : query(col, limit(50));
    const snap = await getDocs(q);
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          name: String(data.name ?? 'Rule'),
          enabled: Boolean(data.enabled),
          matchType: (data.matchType as RuleMatchType) ?? 'keyword',
          matchValue: String(data.matchValue ?? ''),
          category: (data.category as ClassificationCategory) ?? 'Needs_Review',
          targetFolder: String(data.targetFolder ?? '/Needs_Review'),
          renameTemplate: String(data.renameTemplate ?? 'YYYY-MM-DD_<Category>_<ShortSlug>.<ext>'),
          backupRequired: Boolean(data.backupRequired),
          requireApproval: Boolean(data.requireApproval),
          notifyChannels: Array.isArray(data.notifyChannels)
            ? data.notifyChannels.map((c) => String(c))
            : [],
          updatedBy: String(data.updatedBy ?? ''),
          updatedAtMs: toMillis(data.updatedAt),
        };
      })
      .sort((a, b) => b.updatedAtMs - a.updatedAtMs);
  } catch {
    return [];
  }
}

export async function saveAutomationRule(
  input: Omit<AutomationRule, 'id' | 'updatedBy' | 'updatedAtMs'> & { id?: string }
): Promise<AutomationRule> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin sign-in required.');
  const id = input.id && input.id.trim() ? input.id.trim() : makeSafeId('rule');
  const cleanChannels = input.notifyChannels
    .map((c) => c.trim().slice(0, 40))
    .filter(Boolean)
    .slice(0, 6);
  const payload = {
    id,
    name: input.name.trim().slice(0, 80),
    enabled: Boolean(input.enabled),
    matchType: input.matchType,
    matchValue: input.matchValue.trim().slice(0, 120),
    category: input.category,
    targetFolder: (input.targetFolder.trim().startsWith('/') ? input.targetFolder.trim() : `/${input.targetFolder.trim()}`).slice(0, 200),
    renameTemplate: input.renameTemplate.trim().slice(0, 160),
    backupRequired: Boolean(input.backupRequired),
    requireApproval: Boolean(input.requireApproval),
    notifyChannels: cleanChannels,
    updatedBy: user.uid,
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'automationRules', id), payload);
    return {
      ...payload,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `automationRules/${id}`);
  }
}

export async function toggleAutomationRule(rule: AutomationRule, enabled: boolean): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin sign-in required.');
  try {
    await updateDoc(doc(db, 'automationRules', rule.id), {
      enabled,
      updatedBy: user.uid,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `automationRules/${rule.id}`);
  }
}

export async function deleteAutomationRule(ruleId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'automationRules', ruleId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, `automationRules/${ruleId}`);
  }
}

export async function fetchClassificationJobs(): Promise<FileClassificationJob[]> {
  try {
    const snap = await getDocs(query(collection(db, 'classificationJobs'), limit(120)));
    return snap.docs
      .map((d) => {
        const data = d.data();
        return {
          id: String(data.id ?? d.id),
          source: String(data.source ?? 'upload'),
          originalFilename: String(data.originalFilename ?? ''),
          mimeType: String(data.mimeType ?? ''),
          sender: String(data.sender ?? ''),
          summary: String(data.summary ?? ''),
          sha256: String(data.sha256 ?? ''),
          category: (data.category as ClassificationCategory) ?? 'Needs_Review',
          targetFolder: String(data.targetFolder ?? '/Needs_Review'),
          newFilename: String(data.newFilename ?? ''),
          backupRequired: Boolean(data.backupRequired),
          backupVerified: Boolean(data.backupVerified),
          notifyChannels: Array.isArray(data.notifyChannels)
            ? data.notifyChannels.map((c) => String(c))
            : [],
          needsHumanApproval: Boolean(data.needsHumanApproval),
          status: (data.status as ClassificationJobStatus) ?? 'needs_review',
          confidence: typeof data.confidence === 'number' ? data.confidence : 0.5,
          sensitivity: (data.sensitivity as FileClassificationJob['sensitivity']) ?? 'INTERNAL',
          reason: String(data.reason ?? ''),
          createdBy: String(data.createdBy ?? ''),
          reviewedBy: String(data.reviewedBy ?? ''),
          createdAtMs: toMillis(data.createdAt),
          updatedAtMs: toMillis(data.updatedAt),
        };
      })
      .sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch {
    return [];
  }
}

export async function createClassificationJob(input: {
  source: string;
  originalFilename: string;
  mimeType: string;
  sender: string;
  summary: string;
  sha256?: string;
  category: ClassificationCategory;
  targetFolder: string;
  newFilename: string;
  backupRequired: boolean;
  backupVerified?: boolean;
  notifyChannels: string[];
  needsHumanApproval: boolean;
  confidence?: number;
  sensitivity?: FileClassificationJob['sensitivity'];
  reason: string;
}): Promise<FileClassificationJob> {
  const user = auth.currentUser;
  if (!user) throw new Error('Sign in required to log classification job.');
  const id = makeSafeId('cjob');
  const status: ClassificationJobStatus = input.needsHumanApproval ? 'needs_review' : 'auto_routed';
  const cleanSha = (input.sha256 || '').trim();
  const payload = {
    id,
    source: input.source.trim().slice(0, 40) || 'upload',
    originalFilename: input.originalFilename.trim().slice(0, 240),
    mimeType: input.mimeType.trim().slice(0, 128),
    sender: input.sender.trim().slice(0, 200),
    summary: input.summary.trim().slice(0, 1000),
    sha256: /^[0-9a-fA-F]{64}$/.test(cleanSha) ? cleanSha.toLowerCase() : '',
    category: input.category,
    targetFolder: (input.targetFolder.trim().startsWith('/') ? input.targetFolder.trim() : `/${input.targetFolder.trim()}`).slice(0, 240),
    newFilename: input.newFilename.trim().slice(0, 240),
    backupRequired: Boolean(input.backupRequired),
    backupVerified: Boolean(input.backupVerified),
    notifyChannels: input.notifyChannels.map((c) => c.trim().slice(0, 40)).filter(Boolean).slice(0, 6),
    needsHumanApproval: Boolean(input.needsHumanApproval),
    status,
    confidence: Math.max(0, Math.min(1, Number(input.confidence ?? 0.5))),
    sensitivity: input.sensitivity ?? 'INTERNAL',
    reason: input.reason.trim().slice(0, 500),
    createdBy: user.uid,
    reviewedBy: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'classificationJobs', id), payload);
    return {
      ...payload,
      createdAtMs: Date.now(),
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, `classificationJobs/${id}`);
  }
}

export async function reviewClassificationJob(
  jobId: string,
  decision: 'approved' | 'rejected',
  reasonNote?: string
): Promise<void> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin sign-in required.');
  const patch: Record<string, unknown> = {
    status: decision,
    needsHumanApproval: false,
    reviewedBy: user.uid,
    updatedAt: serverTimestamp(),
  };
  if (decision === 'approved') {
    patch.backupVerified = true;
  }
  if (reasonNote && reasonNote.trim()) {
    patch.reason = reasonNote.trim().slice(0, 500);
  }
  try {
    await updateDoc(doc(db, 'classificationJobs', jobId), patch);
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `classificationJobs/${jobId}`);
  }
}

export async function fetchAutomationSettings(): Promise<AutomationSettings | null> {
  try {
    const snap = await getDoc(doc(db, 'adminConfig', 'automation'));
    if (!snap.exists()) return null;
    const data = snap.data();
    return {
      integrityReminderDays: Math.max(1, Math.min(90, Number(data.integrityReminderDays || 7))),
      lastIntegrityCheckMs: Math.max(0, Number(data.lastIntegrityCheckMs || 0)),
      webhookUrl: String(data.webhookUrl ?? ''),
      webhookEnabled: Boolean(data.webhookEnabled),
      autoBackupVerify: data.autoBackupVerify !== false,
      renameTemplate: String(data.renameTemplate ?? 'YYYY-MM-DD_<Category>_<ShortSlug>.<ext>'),
      updatedBy: String(data.updatedBy ?? ''),
      updatedAtMs: toMillis(data.updatedAt),
    };
  } catch {
    return null;
  }
}

export async function saveAutomationSettings(
  input: Omit<AutomationSettings, 'updatedBy' | 'updatedAtMs'>
): Promise<AutomationSettings> {
  const user = auth.currentUser;
  if (!user) throw new Error('Admin sign-in required.');
  const payload = {
    integrityReminderDays: Math.max(1, Math.min(90, Math.floor(input.integrityReminderDays || 7))),
    lastIntegrityCheckMs: Math.max(0, Math.floor(input.lastIntegrityCheckMs || 0)),
    webhookUrl: input.webhookUrl.trim().slice(0, 2048),
    webhookEnabled: Boolean(input.webhookEnabled),
    autoBackupVerify: Boolean(input.autoBackupVerify),
    renameTemplate: input.renameTemplate.trim().slice(0, 160) || 'YYYY-MM-DD_<Category>_<ShortSlug>.<ext>',
    updatedBy: user.uid,
    updatedAt: serverTimestamp(),
  };
  try {
    await setDoc(doc(db, 'adminConfig', 'automation'), payload);
    return {
      ...payload,
      updatedAtMs: Date.now(),
    };
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, 'adminConfig/automation');
  }
}

/**
 * Automated duplicate file detection against existing library videos.
 * Checks exact SHA-256 checksum first, then falls back to exact size + normalized title match.
 */
export function findDuplicateVideoCandidate(
  videos: Video[],
  params: { sha256?: string; fileSizeBytes?: number; filename?: string }
): { video: Video; matchType: 'sha256' | 'size_and_name' } | null {
  const cleanSha = (params.sha256 || '').trim().toLowerCase();
  if (cleanSha && cleanSha.length === 64) {
    const exact = videos.find(
      (v) => !v.isDeleted && v.sha256 && v.sha256.toLowerCase() === cleanSha
    );
    if (exact) return { video: exact, matchType: 'sha256' };
  }

  const normalizedName = (params.filename || '')
    .replace(/\.[^.]+$/, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '');
  if (params.fileSizeBytes && params.fileSizeBytes > 0 && normalizedName.length >= 4) {
    const candidate = videos.find((v) => {
      if (v.isDeleted || !v.fileSizeBytes || v.fileSizeBytes !== params.fileSizeBytes) return false;
      const vt = v.title.toLowerCase().replace(/[^a-z0-9]+/g, '');
      return vt === normalizedName || vt.includes(normalizedName) || normalizedName.includes(vt);
    });
    if (candidate) return { video: candidate, matchType: 'size_and_name' };
  }
  return null;
}
