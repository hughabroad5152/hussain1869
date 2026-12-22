import { auth } from '../lib/firebase';
import {
  AutomationRule,
  FileClassificationResult,
  GeneratedVideoMetadata,
} from '../types';

async function getBearerHeaders(): Promise<Record<string, string>> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in with a verified account to use AI automation tools.');
  }
  const token = await user.getIdToken();
  return {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json',
  };
}

export async function fetchAiStatus(): Promise<{ configured: boolean; model: string }> {
  const res = await fetch('/api/ai/status');
  if (!res.ok) {
    return { configured: false, model: 'gemini-helium' };
  }
  return (await res.json()) as { configured: boolean; model: string };
}

export async function classifyFileEventWithAi(params: {
  source: string;
  filename: string;
  mime_type: string;
  sender: string;
  summary: string;
  rules?: AutomationRule[];
}): Promise<FileClassificationResult & { matched_rule?: string | null }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/ai/classify-file', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const payload = (await res.json().catch(() => ({}))) as Partial<
    FileClassificationResult & { matched_rule?: string | null; error?: string }
  >;
  if (!res.ok) {
    throw new Error(payload.error || `File classification failed (HTTP ${res.status}).`);
  }
  return payload as FileClassificationResult & { matched_rule?: string | null };
}

export async function generateUploadMetadataWithAi(params: {
  filename: string;
  titleHint?: string;
  notes?: string;
  durationSeconds?: number;
  categoryHint?: string;
}): Promise<GeneratedVideoMetadata> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/ai/generate-metadata', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const payload = (await res.json().catch(() => ({}))) as Partial<
    GeneratedVideoMetadata & { error?: string }
  >;
  if (!res.ok) {
    throw new Error(payload.error || `AI metadata generation failed (HTTP ${res.status}).`);
  }
  return {
    title: payload.title || params.titleHint || params.filename || 'Untitled Video',
    description: payload.description || '',
    category: payload.category || 'Cinema',
    tags: Array.isArray(payload.tags) ? payload.tags : [],
    chapters: Array.isArray(payload.chapters) ? payload.chapters : [],
  };
}

export async function testAlertWebhook(params: {
  webhookUrl: string;
  eventType?: string;
  message?: string;
}): Promise<{ ok: boolean; status: number }> {
  const headers = await getBearerHeaders();
  const res = await fetch('/api/ai/test-webhook', {
    method: 'POST',
    headers,
    body: JSON.stringify(params),
  });
  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    status?: number;
    error?: string;
  };
  if (!res.ok) {
    throw new Error(payload.error || `Webhook test failed (HTTP ${res.status}).`);
  }
  return { ok: Boolean(payload.ok), status: Number(payload.status || 200) };
}
