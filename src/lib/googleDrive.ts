import type { CloudSyncPayload, DriveBookFile } from '../types/book';

const GIS_SCRIPT_URL = 'https://accounts.google.com/gsi/client';
const DRIVE_API_BASE = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_BASE = 'https://www.googleapis.com/upload/drive/v3';
const DRIVE_SCOPE = 'https://www.googleapis.com/auth/drive';
const LIBRARY_FOLDER_NAME = 'AetherFolio Library';
const SYNC_FILENAME = 'aetherfolio-sync.json';
const SESSION_TOKEN_KEY = 'aetherfolio:gdrive-token';
const SESSION_EXPIRY_KEY = 'aetherfolio:gdrive-expiry';

const SUPPORTED_BOOK_RE = /\.(pdf|cbz|zip|txt|md|markdown)$/i;

interface TokenResponse {
  access_token?: string;
  expires_in?: number;
  error?: string;
  error_description?: string;
}

interface GoogleAccountsOAuth2 {
  initTokenClient: (config: {
    client_id: string;
    scope: string;
    callback: (response: TokenResponse) => void;
    error_callback?: (error: { type?: string; message?: string }) => void;
  }) => {
    requestAccessToken: (opts?: { prompt?: string }) => void;
  };
  revoke: (token: string, done?: () => void) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        oauth2?: GoogleAccountsOAuth2;
      };
    };
  }
}

let gisLoadPromise: Promise<void> | null = null;
let cachedAccessToken: string | null = null;
let cachedTokenExpiry = 0;
let cachedFolderId: string | null = null;
let cachedSyncFileId: string | null = null;

export function getGoogleClientId(): string {
  const id =
    (import.meta.env.VITE_GOOGLE_CLIENT_ID as string | undefined) ||
    (import.meta.env.GOOGLE_CLIENT_ID as string | undefined) ||
    '';
  return id.trim();
}

export function isGoogleDriveConfigured(): boolean {
  return Boolean(getGoogleClientId());
}

export function restoreSavedDriveSession(): string | null {
  try {
    const token = sessionStorage.getItem(SESSION_TOKEN_KEY);
    const expiry = Number(sessionStorage.getItem(SESSION_EXPIRY_KEY) || '0');
    if (token && Date.now() < expiry - 60_000) {
      cachedAccessToken = token;
      cachedTokenExpiry = expiry;
      return token;
    }
  } catch {
    // ignore
  }
  return null;
}

export function getActiveAccessToken(): string | null {
  if (cachedAccessToken && Date.now() < cachedTokenExpiry - 60_000) {
    return cachedAccessToken;
  }
  return restoreSavedDriveSession();
}

function saveSessionToken(token: string, expiresInSec: number): void {
  const expiry = Date.now() + expiresInSec * 1000;
  cachedAccessToken = token;
  cachedTokenExpiry = expiry;
  try {
    sessionStorage.setItem(SESSION_TOKEN_KEY, token);
    sessionStorage.setItem(SESSION_EXPIRY_KEY, String(expiry));
  } catch {
    // ignore
  }
}

export function signOutGoogleDrive(): void {
  const token = cachedAccessToken;
  cachedAccessToken = null;
  cachedTokenExpiry = 0;
  cachedFolderId = null;
  cachedSyncFileId = null;
  try {
    sessionStorage.removeItem(SESSION_TOKEN_KEY);
    sessionStorage.removeItem(SESSION_EXPIRY_KEY);
  } catch {
    // ignore
  }
  if (token && window.google?.accounts?.oauth2) {
    try {
      window.google.accounts.oauth2.revoke(token);
    } catch {
      // ignore
    }
  }
}

function loadGisScript(): Promise<void> {
  if (window.google?.accounts?.oauth2) {
    return Promise.resolve();
  }
  if (gisLoadPromise) return gisLoadPromise;

  gisLoadPromise = new Promise((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>('script[src*="accounts.google.com/gsi/client"]');
    if (existing) {
      const check = window.setInterval(() => {
        if (window.google?.accounts?.oauth2) {
          window.clearInterval(check);
          resolve();
        }
      }, 50);
      window.setTimeout(() => {
        window.clearInterval(check);
        if (window.google?.accounts?.oauth2) resolve();
        else {
          gisLoadPromise = null;
          reject(new Error('Google sign-in script timed out. Check ad-blockers and refresh.'));
        }
      }, 8000);
      return;
    }

    const script = document.createElement('script');
    script.src = GIS_SCRIPT_URL;
    script.async = true;
    script.defer = true;
    script.onload = () => window.setTimeout(resolve, 150);
    script.onerror = () => {
      gisLoadPromise = null;
      reject(new Error('Failed to load Google Identity Services script.'));
    };
    document.head.appendChild(script);
  });

  return gisLoadPromise;
}

export function connectGoogleDrive(interactive = true): Promise<string> {
  const clientId = getGoogleClientId();
  if (!clientId) {
    return Promise.reject(
      new Error(
        'Google Drive is not configured yet. Add GOOGLE_CLIENT_ID in Vercel Environment Variables and redeploy.'
      )
    );
  }

  const startOAuth = (): Promise<string> =>
    new Promise<string>((resolve, reject) => {
      const oauth2 = window.google?.accounts?.oauth2;
      if (!oauth2 || typeof oauth2.initTokenClient !== 'function') {
        reject(new Error('Google sign-in is still initializing. Please click Connect Google Drive again.'));
        return;
      }

      try {
        const tokenClient = oauth2.initTokenClient({
          client_id: clientId,
          scope: DRIVE_SCOPE,
          callback: (resp) => {
            if (resp.error || !resp.access_token) {
              reject(
                new Error(resp.error_description || resp.error || 'Google sign-in was cancelled.')
              );
              return;
            }
            saveSessionToken(resp.access_token, resp.expires_in ?? 3500);
            resolve(resp.access_token);
          },
          error_callback: (err) => {
            reject(
              new Error(
                err.message ||
                  'Google sign-in popup was blocked or closed. Please allow popups for this site and try again.'
              )
            );
          },
        });

        tokenClient.requestAccessToken({ prompt: interactive ? 'select_account' : '' });
      } catch (err) {
        const msg = err instanceof Error ? err.message : '';
        reject(
          new Error(
            msg.includes('open')
              ? 'Google sign-in popup was blocked or not ready. Please allow popups for this site and click Connect Google Drive again.'
              : msg || 'Unable to open Google sign-in window.'
          )
        );
      }
    });

  // Call synchronously within the click gesture whenever GSI is already preloaded
  if (window.google?.accounts?.oauth2) {
    return startOAuth();
  }

  return loadGisScript().then(() => startOAuth());
}

async function driveFetch(url: string, init: RequestInit = {}): Promise<Response> {
  const token = getActiveAccessToken();
  if (!token) {
    throw new Error('Google Drive session expired. Please reconnect.');
  }

  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);

  const resp = await fetch(url, { ...init, headers });
  if (resp.status === 401) {
    signOutGoogleDrive();
    throw new Error('Google Drive session expired. Please click Connect Google Drive again.');
  }
  return resp;
}

export async function ensureLibraryFolder(): Promise<string> {
  if (cachedFolderId) return cachedFolderId;

  const q = encodeURIComponent(
    `name = '${LIBRARY_FOLDER_NAME}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`
  );
  const searchResp = await driveFetch(`${DRIVE_API_BASE}/files?q=${q}&fields=files(id,name)&spaces=drive`);
  if (!searchResp.ok) {
    throw new Error('Unable to access Google Drive library folder.');
  }
  const searchData = (await searchResp.json()) as { files?: Array<{ id: string }> };
  if (searchData.files && searchData.files.length > 0) {
    cachedFolderId = searchData.files[0].id;
    return cachedFolderId;
  }

  const createResp = await driveFetch(`${DRIVE_API_BASE}/files?fields=id`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      name: LIBRARY_FOLDER_NAME,
      mimeType: 'application/vnd.google-apps.folder',
    }),
  });
  if (!createResp.ok) {
    throw new Error('Unable to create AetherFolio Library folder in Google Drive.');
  }
  const created = (await createResp.json()) as { id: string };
  cachedFolderId = created.id;
  return cachedFolderId;
}

export async function listDriveBooks(): Promise<DriveBookFile[]> {
  const folderId = await ensureLibraryFolder();
  const q = encodeURIComponent(`'${folderId}' in parents and trashed = false`);
  const fields = encodeURIComponent(
    'files(id,name,mimeType,size,modifiedTime,thumbnailLink)'
  );
  const resp = await driveFetch(
    `${DRIVE_API_BASE}/files?q=${q}&fields=${fields}&orderBy=modifiedTime desc&pageSize=100`
  );
  if (!resp.ok) {
    throw new Error('Failed to list books from Google Drive.');
  }

  const data = (await resp.json()) as {
    files?: Array<{
      id: string;
      name: string;
      mimeType: string;
      size?: string;
      modifiedTime: string;
      thumbnailLink?: string;
    }>;
  };

  return (data.files || [])
    .filter((f) => f.name !== SYNC_FILENAME && SUPPORTED_BOOK_RE.test(f.name))
    .map((f) => ({
      id: f.id,
      name: f.name,
      mimeType: f.mimeType,
      size: Number(f.size || '0'),
      modifiedTime: f.modifiedTime,
      thumbnailLink: f.thumbnailLink,
    }));
}

/**
 * Resumable upload to Google Drive so massive 100MB-1GB+ PDFs upload reliably with progress.
 */
export async function uploadBookToDrive(
  file: File,
  onProgress?: (pct: number) => void
): Promise<DriveBookFile> {
  const folderId = await ensureLibraryFolder();
  const token = getActiveAccessToken();
  if (!token) throw new Error('Not signed in to Google Drive.');

  // Skip duplicate upload if exact same filename + size already exists in the folder
  const existingBooks = await listDriveBooks();
  const duplicate = existingBooks.find(
    (b) => b.name === file.name && Math.abs(b.size - file.size) < 16
  );
  if (duplicate) {
    onProgress?.(100);
    return duplicate;
  }

  const initResp = await fetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=resumable&fields=id,name,mimeType,size,modifiedTime,thumbnailLink`,
    {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json; charset=UTF-8',
        'X-Upload-Content-Type': file.type || 'application/octet-stream',
        'X-Upload-Content-Length': String(file.size),
      },
      body: JSON.stringify({
        name: file.name,
        parents: [folderId],
      }),
    }
  );

  if (!initResp.ok) {
    throw new Error('Failed to start Google Drive upload.');
  }

  const uploadUrl = initResp.headers.get('Location');
  if (!uploadUrl) {
    throw new Error('Google Drive did not return a resumable upload session URL.');
  }

  return new Promise<DriveBookFile>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', uploadUrl, true);
    xhr.setRequestHeader('Content-Type', file.type || 'application/octet-stream');

    xhr.upload.onprogress = (e) => {
      if (e.lengthComputable && onProgress) {
        onProgress(Math.round((e.loaded / e.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          const raw = JSON.parse(xhr.responseText);
          resolve({
            id: raw.id,
            name: raw.name,
            mimeType: raw.mimeType,
            size: Number(raw.size || file.size),
            modifiedTime: raw.modifiedTime || new Date().toISOString(),
            thumbnailLink: raw.thumbnailLink,
          });
        } catch {
          reject(new Error('Invalid response after Google Drive upload.'));
        }
      } else {
        reject(new Error(`Google Drive upload failed (HTTP ${xhr.status}).`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while uploading to Google Drive.'));
    xhr.send(file);
  });
}

export async function downloadDriveBook(
  driveFile: DriveBookFile,
  onProgress?: (pct: number) => void
): Promise<File> {
  const token = getActiveAccessToken();
  if (!token) throw new Error('Not signed in to Google Drive.');

  const url = `${DRIVE_API_BASE}/files/${encodeURIComponent(driveFile.id)}?alt=media`;

  return new Promise<File>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('GET', url, true);
    xhr.responseType = 'blob';
    xhr.setRequestHeader('Authorization', `Bearer ${token}`);

    xhr.onprogress = (e) => {
      const total = e.lengthComputable ? e.total : driveFile.size;
      if (total > 0 && onProgress) {
        onProgress(Math.min(100, Math.round((e.loaded / total) * 100)));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const blob = xhr.response as Blob;
        const file = new File([blob], driveFile.name, {
          type: driveFile.mimeType || blob.type || 'application/pdf',
          lastModified: new Date(driveFile.modifiedTime).getTime() || Date.now(),
        });
        onProgress?.(100);
        resolve(file);
      } else if (xhr.status === 401) {
        signOutGoogleDrive();
        reject(new Error('Google Drive session expired. Please reconnect.'));
      } else {
        reject(new Error(`Failed to download book from Google Drive (HTTP ${xhr.status}).`));
      }
    };

    xhr.onerror = () => reject(new Error('Network error while downloading from Google Drive.'));
    xhr.send();
  });
}

export async function deleteDriveFile(fileId: string): Promise<void> {
  const resp = await driveFetch(`${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}`, {
    method: 'DELETE',
  });
  if (!resp.ok && resp.status !== 404) {
    throw new Error('Unable to delete file from Google Drive.');
  }
}

async function findSyncFileId(): Promise<string | null> {
  if (cachedSyncFileId) return cachedSyncFileId;
  const folderId = await ensureLibraryFolder();
  const q = encodeURIComponent(
    `name = '${SYNC_FILENAME}' and '${folderId}' in parents and trashed = false`
  );
  const resp = await driveFetch(`${DRIVE_API_BASE}/files?q=${q}&fields=files(id)`);
  if (!resp.ok) return null;
  const data = (await resp.json()) as { files?: Array<{ id: string }> };
  if (data.files && data.files.length > 0) {
    cachedSyncFileId = data.files[0].id;
    return cachedSyncFileId;
  }
  return null;
}

export async function loadCloudSyncState(): Promise<CloudSyncPayload> {
  try {
    const fileId = await findSyncFileId();
    if (!fileId) return {};
    const resp = await driveFetch(
      `${DRIVE_API_BASE}/files/${encodeURIComponent(fileId)}?alt=media`
    );
    if (!resp.ok) return {};
    const parsed = await resp.json();
    return parsed && typeof parsed === 'object' ? (parsed as CloudSyncPayload) : {};
  } catch {
    return {};
  }
}

export async function saveCloudSyncState(payload: CloudSyncPayload): Promise<void> {
  const folderId = await ensureLibraryFolder();
  const existingId = await findSyncFileId();
  const jsonBody = JSON.stringify(payload);

  if (existingId) {
    await driveFetch(
      `${DRIVE_UPLOAD_BASE}/files/${encodeURIComponent(existingId)}?uploadType=media`,
      {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: jsonBody,
      }
    );
    return;
  }

  const boundary = 'aetherfolio_sync_boundary';
  const metadata = JSON.stringify({
    name: SYNC_FILENAME,
    mimeType: 'application/json',
    parents: [folderId],
  });
  const multipartBody =
    `--${boundary}\r\n` +
    `Content-Type: application/json; charset=UTF-8\r\n\r\n` +
    `${metadata}\r\n` +
    `--${boundary}\r\n` +
    `Content-Type: application/json\r\n\r\n` +
    `${jsonBody}\r\n` +
    `--${boundary}--`;

  const resp = await driveFetch(
    `${DRIVE_UPLOAD_BASE}/files?uploadType=multipart&fields=id`,
    {
      method: 'POST',
      headers: { 'Content-Type': `multipart/related; boundary=${boundary}` },
      body: multipartBody,
    }
  );
  if (resp.ok) {
    const created = (await resp.json()) as { id: string };
    cachedSyncFileId = created.id;
  }
}
