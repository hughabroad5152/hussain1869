import { escapeCsvCell } from '../lib/csv';
import { Video } from '../types';

export interface DriveVideoFile {
  id: string;
  name: string;
  mimeType: string;
  sizeBytes: number;
  modifiedTime: string;
  thumbnailLink?: string;
  webViewLink?: string;
  webContentLink?: string;
}

export class WorkspaceAuthError extends Error {
  constructor(message = 'Google permission expired. Please reconnect your Google account.') {
    super(message);
    this.name = 'WorkspaceAuthError';
  }
}

export async function listDriveVideoFiles(
  accessToken: string,
  searchQuery = ''
): Promise<DriveVideoFile[]> {
  const escaped = searchQuery.trim().replace(/\\/g, '\\\\').replace(/'/g, "\\'");
  const qParts = ["mimeType contains 'video/'", 'trashed = false'];
  if (escaped) {
    qParts.push(`name contains '${escaped}'`);
  }

  const params = new URLSearchParams({
    q: qParts.join(' and '),
    pageSize: '40',
    orderBy: 'modifiedTime desc',
    fields:
      'files(id,name,mimeType,size,modifiedTime,thumbnailLink,webViewLink,webContentLink)',
  });

  const res = await fetch(`https://www.googleapis.com/drive/v3/files?${params.toString()}`, {
    headers: {
      Authorization: `Bearer ${accessToken}`,
    },
  });

  if (res.status === 401 || res.status === 403) {
    throw new WorkspaceAuthError();
  }
  if (!res.ok) {
    throw new Error(`Could not load Google Drive videos (${res.status}).`);
  }

  const data = (await res.json()) as {
    files?: {
      id: string;
      name: string;
      mimeType: string;
      size?: string;
      modifiedTime?: string;
      thumbnailLink?: string;
      webViewLink?: string;
      webContentLink?: string;
    }[];
  };

  return (data.files ?? []).map((f) => ({
    id: f.id,
    name: f.name,
    mimeType: f.mimeType,
    sizeBytes: Number(f.size ?? 0),
    modifiedTime: f.modifiedTime ?? '',
    thumbnailLink: f.thumbnailLink,
    webViewLink: f.webViewLink,
    webContentLink: f.webContentLink,
  }));
}

export function formatDriveSize(bytes: number): string {
  if (!bytes || bytes <= 0) return '—';
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}

function buildAnalyticsRows(videos: Video[]): (string | number)[][] {
  const header = [
    'Title',
    'Category',
    'Visibility',
    'Duration',
    'Views',
    'Likes',
    'Comments',
    'Engagement Rate (%)',
    'Published Date',
  ];

  const rows = videos.map((v) => {
    const eng =
      v.viewsCount > 0 ? Number((((v.likesCount + v.commentsCount) / v.viewsCount) * 100).toFixed(2)) : 0;
    const dateStr = new Date(v.createdAtMs).toISOString().slice(0, 10);
    return [
      v.title,
      v.category,
      v.visibility,
      v.duration,
      v.viewsCount,
      v.likesCount,
      v.commentsCount,
      eng,
      dateStr,
    ];
  });

  const totalViews = videos.reduce((s, v) => s + v.viewsCount, 0);
  const totalLikes = videos.reduce((s, v) => s + v.likesCount, 0);
  const totalComments = videos.reduce((s, v) => s + v.commentsCount, 0);
  const avgEng =
    totalViews > 0 ? Number((((totalLikes + totalComments) / totalViews) * 100).toFixed(2)) : 0;

  return [
    header,
    ...rows,
    ['TOTAL', '', '', '', totalViews, totalLikes, totalComments, avgEng, new Date().toISOString().slice(0, 10)],
  ];
}

export async function exportChannelAnalyticsToNewSheet(
  accessToken: string,
  channelName: string,
  videos: Video[]
): Promise<{ spreadsheetId: string; spreadsheetUrl: string }> {
  const title = `KinoFrame Analytics — ${channelName}`;
  const sheetTabName = 'Channel Analytics';

  const createRes = await fetch('https://sheets.googleapis.com/v4/spreadsheets', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      properties: { title },
      sheets: [{ properties: { title: sheetTabName } }],
    }),
  });

  if (createRes.status === 401 || createRes.status === 403) {
    throw new WorkspaceAuthError();
  }
  if (!createRes.ok) {
    throw new Error(`Could not create Google Sheet (${createRes.status}).`);
  }

  const created = (await createRes.json()) as {
    spreadsheetId: string;
    spreadsheetUrl: string;
  };

  const rows = buildAnalyticsRows(videos);
  const range = encodeURIComponent(`'${sheetTabName}'!A1:I${rows.length}`);
  const writeRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${created.spreadsheetId}/values/${range}?valueInputOption=RAW`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values: rows }),
    }
  );

  if (writeRes.status === 401 || writeRes.status === 403) {
    throw new WorkspaceAuthError();
  }
  if (!writeRes.ok) {
    throw new Error(`Spreadsheet created, but could not write rows (${writeRes.status}).`);
  }

  return {
    spreadsheetId: created.spreadsheetId,
    spreadsheetUrl: created.spreadsheetUrl,
  };
}

export async function syncChannelAnalyticsToExistingSheet(
  accessToken: string,
  spreadsheetId: string,
  videos: Video[]
): Promise<{ spreadsheetUrl: string }> {
  // Always inspect actual sheet metadata first instead of hardcoding tab names.
  const metaRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetUrl,sheets.properties.title`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  if (metaRes.status === 401 || metaRes.status === 403) {
    throw new WorkspaceAuthError();
  }
  if (!metaRes.ok) {
    throw new Error(`Could not open the linked Google Sheet (${metaRes.status}).`);
  }

  const meta = (await metaRes.json()) as {
    spreadsheetUrl: string;
    sheets?: { properties?: { title?: string } }[];
  };
  const firstTabTitle = meta.sheets?.[0]?.properties?.title;
  if (!firstTabTitle) {
    throw new Error('The linked spreadsheet has no readable tabs.');
  }

  const escapedTab = firstTabTitle.replace(/'/g, "''");
  const clearRange = encodeURIComponent(`'${escapedTab}'!A1:I500`);
  await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${clearRange}:clear`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${accessToken}` },
    }
  );

  const rows = buildAnalyticsRows(videos);
  const writeRange = encodeURIComponent(`'${escapedTab}'!A1:I${rows.length}`);
  const writeRes = await fetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values/${writeRange}?valueInputOption=RAW`,
    {
      method: 'PUT',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ values: rows }),
    }
  );

  if (writeRes.status === 401 || writeRes.status === 403) {
    throw new WorkspaceAuthError();
  }
  if (!writeRes.ok) {
    throw new Error(`Could not update spreadsheet values (${writeRes.status}).`);
  }

  return { spreadsheetUrl: meta.spreadsheetUrl };
}

export function downloadAnalyticsCsv(videos: Video[], channelName: string): void {
  const rows = buildAnalyticsRows(videos);
  const csv = rows
    .map((row) => row.map(escapeCsvCell).join(','))
    .join('\r\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  const slug = channelName.toLowerCase().replace(/[^a-z0-9]+/g, '-').slice(0, 32) || 'channel';
  a.href = url;
  a.download = `kinoframe-${slug}-${new Date().toISOString().slice(0, 10)}.csv`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
