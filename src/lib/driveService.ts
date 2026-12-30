import { getDriveAccessToken, connectGoogleDrive } from './firebase';

const DRIVE_API = 'https://www.googleapis.com/drive/v3';
const DRIVE_UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

export interface DriveFileInfo {
  id: string;
  name: string;
  mimeType: string;
  size?: string;
  modifiedTime?: string;
  webViewLink?: string;
}

async function ensureToken(interactive = true): Promise<string> {
  const existing = getDriveAccessToken();
  if (existing) return existing;
  if (!interactive) {
    throw new Error('DRIVE_AUTH_REQUIRED');
  }
  return connectGoogleDrive();
}

export async function findOrCreateFolder(
  folderName: string,
  parentId?: string,
  interactive = true
): Promise<string> {
  const token = await ensureToken(interactive);
  const safeName = folderName.replace(/'/g, "\\'");
  const qParts = [
    `mimeType='application/vnd.google-apps.folder'`,
    `name='${safeName}'`,
    `trashed=false`,
  ];
  if (parentId) qParts.push(`'${parentId}' in parents`);

  const searchRes = await fetch(
    `${DRIVE_API}/files?q=${encodeURIComponent(qParts.join(' and '))}&fields=files(id,name)&pageSize=5`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (searchRes.status === 401) throw new Error('DRIVE_AUTH_REQUIRED');
  if (!searchRes.ok) throw new Error('Failed to search Google Drive folder');
  const searchData = await searchRes.json();
  if (searchData.files && searchData.files.length > 0) {
    return searchData.files[0].id;
  }

  const createRes = await fetch(`${DRIVE_API}/files`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: folderName,
      mimeType: 'application/vnd.google-apps.folder',
      ...(parentId ? { parents: [parentId] } : {}),
    }),
  });
  if (!createRes.ok) throw new Error('Failed to create Google Drive folder');
  const created = await createRes.json();
  return created.id;
}

export async function uploadBlobToDrive(
  blob: Blob,
  fileName: string,
  mimeType: string,
  folderId: string,
  interactive = true
): Promise<DriveFileInfo> {
  const token = await ensureToken(interactive);
  const metadata = {
    name: fileName,
    parents: [folderId],
  };
  const form = new FormData();
  form.append('metadata', new Blob([JSON.stringify(metadata)], { type: 'application/json' }));
  form.append('file', blob, fileName);

  const res = await fetch(
    `${DRIVE_UPLOAD_API}/files?uploadType=multipart&fields=id,name,mimeType,size,modifiedTime,webViewLink`,
    {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}` },
      body: form,
    }
  );
  if (res.status === 401) throw new Error('DRIVE_AUTH_REQUIRED');
  if (!res.ok) throw new Error('Failed to upload file to Google Drive');
  return res.json();
}

export async function listDriveBackups(folderId: string, interactive = true): Promise<DriveFileInfo[]> {
  const token = await ensureToken(interactive);
  const q = `'${folderId}' in parents and trashed=false`;
  const res = await fetch(
    `${DRIVE_API}/files?q=${encodeURIComponent(q)}&fields=files(id,name,mimeType,size,modifiedTime,webViewLink)&orderBy=modifiedTime desc&pageSize=40`,
    { headers: { Authorization: `Bearer ${token}` } }
  );
  if (res.status === 401) throw new Error('DRIVE_AUTH_REQUIRED');
  if (!res.ok) throw new Error('Failed to list Google Drive backups');
  const data = await res.json();
  return data.files || [];
}

export async function downloadDriveFileText(fileId: string, interactive = true): Promise<string> {
  const token = await ensureToken(interactive);
  const res = await fetch(`${DRIVE_API}/files/${fileId}?alt=media`, {
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) throw new Error('DRIVE_AUTH_REQUIRED');
  if (!res.ok) throw new Error('Failed to download backup from Google Drive');
  return res.text();
}

export async function deleteDriveFile(fileId: string, interactive = true): Promise<void> {
  const token = await ensureToken(interactive);
  const res = await fetch(`${DRIVE_API}/files/${fileId}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${token}` },
  });
  if (res.status === 401) throw new Error('DRIVE_AUTH_REQUIRED');
  if (!res.ok) throw new Error('Failed to delete file from Google Drive');
}

export async function getGarageDriveFolders(interactive = true): Promise<{
  rootId: string;
  backupsId: string;
  photosId: string;
}> {
  const rootId = await findOrCreateFolder('GK Car Garage Data', undefined, interactive);
  const backupsId = await findOrCreateFolder('Backups', rootId, interactive);
  const photosId = await findOrCreateFolder('Photos & Bills', rootId, interactive);
  return { rootId, backupsId, photosId };
}
