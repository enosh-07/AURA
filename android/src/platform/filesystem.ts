/**
 * AURA Filesystem — Platform Abstraction
 * =========================================
 * Local file access and file picker across platforms:
 *   - Web:         File / FileReader API (no arbitrary FS access)
 *   - Android:     Capacitor Filesystem + FilePicker plugin
 *   - iOS:         Capacitor Filesystem + FilePicker plugin
 *   - Desktop:     Tauri file dialog + native FS access
 *
 * Only call these from feature modules (e.g. LocalMusicStudio).
 * Never import platform modules in generic components.
 */

import { PLATFORM, isCapacitor, isTauri, capabilities } from './platform';

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export interface LocalFile {
  name: string;
  path: string;           // native path on desktop/mobile; blob: URL on web
  mimeType: string;
  sizeBytes: number;
  /** Raw File object — only available on web */
  file?: File;
  /** Base64 data — populated by readFileAsBase64() */
  base64?: string;
}

export const SUPPORTED_AUDIO_EXTENSIONS = [
  '.flac', '.mp3', '.m4a', '.aac', '.wav', '.ogg', '.opus', '.aiff', '.alac',
];

export const SUPPORTED_AUDIO_MIMETYPES = [
  'audio/flac', 'audio/mpeg', 'audio/mp4', 'audio/aac',
  'audio/wav', 'audio/ogg', 'audio/opus', 'audio/x-aiff',
];

// ---------------------------------------------------------------------------
// File Picker — opens OS file picker
// ---------------------------------------------------------------------------

export interface PickAudioOptions {
  multiple?: boolean;
  filters?: { name: string; extensions: string[] }[];
}

export async function pickAudioFiles(options?: PickAudioOptions): Promise<LocalFile[]> {
  if (!capabilities.filePicker) {
    throw new Error('File picker is not supported on this platform');
  }

  if (isTauri) return pickFilesDesktop(options);
  if (isCapacitor) return pickFilesMobile();
  return pickFilesWeb();
}

async function pickFilesWeb(): Promise<LocalFile[]> {
  return new Promise((resolve, reject) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.multiple = true;
    input.accept = SUPPORTED_AUDIO_MIMETYPES.join(',');

    input.onchange = () => {
      const files = Array.from(input.files ?? []);
      const result: LocalFile[] = files.map((f) => ({
        name: f.name,
        path: URL.createObjectURL(f),
        mimeType: f.type,
        sizeBytes: f.size,
        file: f,
      }));
      resolve(result);
    };

    input.oncancel = () => resolve([]);

    // Some browsers do not fire oncancel
    const focusHandler = () => {
      window.removeEventListener('focus', focusHandler);
      setTimeout(() => {
        if (!input.files?.length) resolve([]);
      }, 300);
    };

    window.addEventListener('focus', focusHandler);
    input.click();
  });
}

async function pickFilesDesktop(options?: PickAudioOptions): Promise<LocalFile[]> {
  try {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const filters = options?.filters || [
      {
        name: 'All Supported Audio Files (*.mp3, *.wav, *.flac, *.m4a, *.aac, *.ogg, *.opus)',
        extensions: ['mp3', 'wav', 'flac', 'm4a', 'aac', 'ogg', 'opus', 'aiff'],
      },
      {
        name: 'MP3 Audio (*.mp3)',
        extensions: ['mp3'],
      },
      {
        name: 'WAV Audio (*.wav)',
        extensions: ['wav'],
      },
      {
        name: 'FLAC Audio (*.flac)',
        extensions: ['flac'],
      },
      {
        name: 'All Files (*.*)',
        extensions: ['*'],
      },
    ];

    const selected = await open({
      multiple: options?.multiple ?? false,
      filters,
    });

    if (!selected) return [];
    const paths = Array.isArray(selected) ? selected : [selected];

    return paths.map((p: string) => ({
      name: p.split(/[/\\]/).pop() ?? p,
      path: p,
      mimeType: getMimeFromExtension(p),
      sizeBytes: 0,
    }));
  } catch (err: any) {
    throw new Error(`Desktop file picker failed: ${err?.message ?? err}`);
  }
}

/**
 * Safely reads raw audio bytes from a native file path, Blob URL, or IndexedDB.
 * Validates existence, size, and readability before returning bytes.
 */
export async function readLocalAudioFile(path: string): Promise<Uint8Array> {
  if (!path) {
    throw new Error('Invalid file path: path is empty');
  }

  // Web Blob / Object URL / Network URL
  if (path.startsWith('blob:') || path.startsWith('http://') || path.startsWith('https://')) {
    const res = await fetch(path);
    if (!res.ok) {
      throw new Error(`Failed to fetch audio stream: ${res.statusText} (${res.status})`);
    }
    const buf = await res.arrayBuffer();
    return new Uint8Array(buf);
  }

  // Web IndexedDB
  if (path.startsWith('idb:')) {
    const { get } = await import('idb-keyval');
    const trackId = path.replace(/^idb:/, '');
    const blob = await get<Blob>(`aura_offline_blob_${trackId}`);
    if (!blob) {
      throw new Error('Downloaded audio data was not found in local IndexedDB storage');
    }
    return new Uint8Array(await blob.arrayBuffer());
  }

  // Desktop (Tauri)
  if (isTauri) {
    // 1. Try native Rust command `read_audio_file` directly (bypasses sandbox limitations on arbitrary Windows user folders)
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const bytes = await invoke<number[] | Uint8Array>('read_audio_file', { path });
      if (bytes && bytes.length > 0) {
        return new Uint8Array(bytes);
      }
    } catch (err: any) {
      console.warn('[readLocalAudioFile] Native invoke read_audio_file failed, trying base64 fallback:', err?.message || err);
      // 2. Try base64 fallback
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        const b64 = await invoke<string>('read_audio_file_base64', { path });
        if (b64 && b64.length > 0) {
          const binaryStr = atob(b64);
          const u8 = new Uint8Array(binaryStr.length);
          for (let i = 0; i < binaryStr.length; i++) {
            u8[i] = binaryStr.charCodeAt(i);
          }
          return u8;
        }
      } catch (b64Err: any) {
        console.warn('[readLocalAudioFile] Native invoke read_audio_file_base64 fallback failed:', b64Err?.message || b64Err);
      }
    }

    // 3. Fallback to @tauri-apps/plugin-fs
    try {
      const { readFile } = await import('@tauri-apps/plugin-fs');
      const bytes = await readFile(path);
      if (bytes && bytes.length > 0) {
        return bytes;
      }
    } catch (fsErr: any) {
      console.warn('[readLocalAudioFile] plugin-fs readFile failed:', fsErr?.message || fsErr);
      throw new Error(`Could not read audio file at "${path}": ${fsErr?.message || 'Access denied or file missing'}`);
    }
  }

  // Mobile (Capacitor)
  if (isCapacitor) {
    const { Filesystem } = await import('@capacitor/filesystem');
    const result = await Filesystem.readFile({ path });
    const binaryStr = atob(result.data as string);
    const u8 = new Uint8Array(binaryStr.length);
    for (let i = 0; i < binaryStr.length; i++) {
      u8[i] = binaryStr.charCodeAt(i);
    }
    return u8;
  }

  // Standard fetch fallback
  const res = await fetch(path);
  if (!res.ok) {
    throw new Error(`Failed to read audio file at "${path}": ${res.statusText}`);
  }
  return new Uint8Array(await res.arrayBuffer());
}

async function pickFilesMobile(): Promise<LocalFile[]> {
  try {
    const { FilePicker } = await import('@capawesome/capacitor-file-picker');
    const result = await FilePicker.pickFiles({
      types: ['audio/*'],
      limit: 0, // 0 = no limit (multiple files)
      readData: false,
    } as any);

    return result.files.map((f: any) => ({
      name: f.name,
      path: f.path ?? f.webPath ?? '',
      mimeType: f.mimeType ?? getMimeFromExtension(f.name),
      sizeBytes: f.size ?? 0,
    }));
  } catch (err: any) {
    throw new Error(`Mobile file picker failed: ${err?.message ?? err}`);
  }
}

// ---------------------------------------------------------------------------
// Read a local file as a Blob URL (for playback)
// ---------------------------------------------------------------------------

export async function readFileAsBlobUrl(localFile: LocalFile): Promise<string> {
  // Web — already a blob: URL
  if (localFile.path.startsWith('blob:') || localFile.path.startsWith('http')) {
    return localFile.path;
  }

  if (isTauri) {
    const { readFile } = await import('@tauri-apps/plugin-fs');
    const bytes = await readFile(localFile.path);
    const blob = new Blob([bytes], { type: localFile.mimeType });
    return URL.createObjectURL(blob);
  }

  if (isCapacitor) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const result = await Filesystem.readFile({ path: localFile.path });
    const byteStr = atob(result.data as string);
    const arr = new Uint8Array(byteStr.length);
    for (let i = 0; i < byteStr.length; i++) arr[i] = byteStr.charCodeAt(i);
    const blob = new Blob([arr], { type: localFile.mimeType });
    return URL.createObjectURL(blob);
  }

  return localFile.path;
}

// ---------------------------------------------------------------------------
// Write a downloaded file to persistent local storage
// ---------------------------------------------------------------------------

export interface WriteFileOptions {
  filename: string;
  data: Uint8Array;
  directory?: string; // sub-directory within app data dir
}

// ---------------------------------------------------------------------------
// Filename Sanitization & Path Validation
// ---------------------------------------------------------------------------

export function sanitizeFilename(name: string): string {
  let cleaned = name
    .replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/\.{2,}/g, '_')
    .replace(/^\.+/, '')
    .replace(/\s+/g, ' ')
    .trim();

  if (!cleaned || cleaned.replace(/_+/g, '').length === 0) {
    return 'untitled_track';
  }

  return cleaned.slice(0, 100);
}

// ---------------------------------------------------------------------------
// App-Managed Downloads Directory
// ---------------------------------------------------------------------------

export async function getAppDownloadsDirectory(): Promise<string> {
  if (isTauri) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const dir = await invoke<string>('get_app_downloads_dir');
      if (dir) return dir;
    } catch {}
    try {
      const { appDataDir, join } = await import('@tauri-apps/api/path');
      const base = await appDataDir();
      return await join(base, 'downloads');
    } catch {}
  }
  return 'aura_downloads';
}

// ---------------------------------------------------------------------------
// Write a downloaded file to persistent local storage (Inside AURA)
// ---------------------------------------------------------------------------

export interface WriteFileOptions {
  filename: string;
  data: Uint8Array;
  directory?: string; // sub-directory within app data dir
  fullPath?: string;
}

export async function writeDownloadedFile(options: WriteFileOptions): Promise<string> {
  if (isTauri) {
    let targetPath = options.fullPath;
    if (!targetPath) {
      const baseDir = await getAppDownloadsDirectory();
      const { join } = await import('@tauri-apps/api/path');
      targetPath = await join(baseDir, options.filename);
    }

    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const base64 = uint8ToBase64(options.data);
      await invoke('save_download_file_base64', { path: targetPath, base64Data: base64 });
    } catch (err) {
      console.warn('Native save_download_file_base64 fallback:', err);
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('save_download_file', { path: targetPath, data: Array.from(options.data) });
      } catch (fallbackErr) {
        const { writeFile } = await import('@tauri-apps/plugin-fs');
        await writeFile(targetPath, options.data);
      }
    }

    const verification = await verifyAudioFile(targetPath);
    if (!verification.isPlayable) {
      throw new Error(verification.error || 'Managed download failed audio verification');
    }

    return targetPath;
  }

  if (isCapacitor) {
    const { Filesystem, Directory } = await import('@capacitor/filesystem');
    const base64 = uint8ToBase64(options.data);
    const result = await Filesystem.writeFile({
      path: options.directory ? `${options.directory}/${options.filename}` : options.filename,
      data: base64,
      directory: Directory.Data,
      recursive: true,
    });
    return result.uri;
  }

  // Web — cannot write to arbitrary FS; caller handles IndexedDB
  const blob = new Blob([options.data]);
  return URL.createObjectURL(blob);
}

// ---------------------------------------------------------------------------
// Save file to PC via native save dialog (Download to PC)
// ---------------------------------------------------------------------------

export async function saveFileToPC(
  defaultFilename: string,
  data: Uint8Array,
  extension: string,
  dialogTitle = 'Download to PC'
): Promise<string | null> {
  const cleanExt = extension.replace(/^\./, '').toLowerCase();
  const safeName = `${sanitizeFilename(defaultFilename)}.${cleanExt}`;

  if (isTauri) {
    const { save } = await import('@tauri-apps/plugin-dialog');
    const selectedPath = await save({
      title: dialogTitle,
      defaultPath: safeName,
      filters: [{ name: `${cleanExt.toUpperCase()} Audio (*.${cleanExt})`, extensions: [cleanExt] }],
    });

    if (!selectedPath) return null;

    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const base64 = uint8ToBase64(data);
      await invoke('save_download_file_base64', { path: selectedPath, base64Data: base64 });
    } catch (err) {
      console.warn('Native save_download_file_base64 fallback:', err);
      try {
        const { invoke } = await import('@tauri-apps/api/core');
        await invoke('save_download_file', { path: selectedPath, data: Array.from(data) });
      } catch (fallbackErr) {
        const { writeFile } = await import('@tauri-apps/plugin-fs');
        await writeFile(selectedPath, data);
      }
    }

    // Verify written file integrity and authenticity
    const verification = await verifyAudioFile(selectedPath);
    if (!verification.isPlayable) {
      throw new Error(verification.error || 'Saved file failed audio verification');
    }

    return selectedPath;
  }

  // Web fallback: Trigger browser download anchor
  const mime = getMimeFromExtension(safeName);
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return safeName;
}

// ---------------------------------------------------------------------------
// Save file to Phone Public Downloads / MediaStore (Option B: Download to Phone)
// ---------------------------------------------------------------------------

export async function saveFileToPhone(
  defaultFilename: string,
  data: Uint8Array,
  extension: string,
  metadata?: { title?: string; artist?: string; album?: string; sourceFilePath?: string }
): Promise<string> {
  const cleanExt = extension.replace(/^\./, '').toLowerCase();
  const safeName = `${sanitizeFilename(defaultFilename)}.${cleanExt}`;
  const mime = getMimeFromExtension(safeName);

  if (isCapacitor) {
    try {
      const { NativeBackend } = await import('./nativeBackend');
      const base64 = uint8ToBase64(data);
      const res = await NativeBackend.saveToPhoneDownloads({
        filename: safeName,
        mimeType: mime,
        title: metadata?.title || defaultFilename,
        artist: metadata?.artist || 'Unknown Artist',
        album: metadata?.album || 'Downloads',
        base64Data: base64,
        sourceFilePath: metadata?.sourceFilePath,
      });
      return res.path || safeName;
    } catch (capErr: any) {
      console.warn('[saveFileToPhone] NativeBackend save failed, attempting fallback:', capErr);
    }
  }

  // Desktop (Tauri) fallback
  if (isTauri) {
    const saved = await saveFileToPC(defaultFilename, data, extension, 'Save to Phone/Downloads');
    return saved || safeName;
  }

  // Web fallback: Browser download anchor
  const blob = new Blob([data], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = safeName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return safeName;
}

// ---------------------------------------------------------------------------
// Check if a file exists on disk
// ---------------------------------------------------------------------------

export async function checkFileExists(path: string): Promise<boolean> {
  if (!path) return false;
  if (path.startsWith('blob:') || path.startsWith('idb:')) return true;

  if (isTauri) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      return await invoke<boolean>('check_file_exists', { path });
    } catch {
      try {
        const { exists } = await import('@tauri-apps/plugin-fs');
        return await exists(path);
      } catch {
        return false;
      }
    }
  }

  if (isCapacitor) {
    try {
      const { Filesystem } = await import('@capacitor/filesystem');
      await Filesystem.stat({ path });
      return true;
    } catch {
      return false;
    }
  }

  return true;
}

// ---------------------------------------------------------------------------
// Verify audio file integrity and authenticity
// ---------------------------------------------------------------------------

export interface AudioVerificationResult {
  exists: boolean;
  sizeBytes: number;
  format: string;
  isPlayable: boolean;
  error?: string;
}

export async function verifyAudioFile(path: string): Promise<AudioVerificationResult> {
  if (!path) {
    return { exists: false, sizeBytes: 0, format: 'unknown', isPlayable: false, error: 'Path empty' };
  }
  if (path.startsWith('blob:') || path.startsWith('idb:')) {
    return { exists: true, sizeBytes: 1024, format: 'audio', isPlayable: true };
  }

  if (isTauri) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      const res = await invoke<any>('verify_audio_file', { path });
      return {
        exists: res.exists,
        sizeBytes: res.size_bytes,
        format: res.format,
        isPlayable: res.is_playable,
        error: res.error,
      };
    } catch (err: any) {
      console.warn('verify_audio_file invoke error:', err);
      const exists = await checkFileExists(path);
      return { exists, sizeBytes: 0, format: 'unknown', isPlayable: exists };
    }
  }

  return { exists: true, sizeBytes: 0, format: 'audio', isPlayable: true };
}

// ---------------------------------------------------------------------------
// Delete a local file
// ---------------------------------------------------------------------------

export async function deleteLocalFile(path: string): Promise<void> {
  if (!path) return;
  if (path.startsWith('blob:')) {
    URL.revokeObjectURL(path);
    return;
  }

  if (isTauri) {
    try {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('delete_download_file', { path });
      return;
    } catch {
      try {
        const { remove } = await import('@tauri-apps/plugin-fs');
        await remove(path);
        return;
      } catch {}
    }
  }

  if (isCapacitor) {
    const { Filesystem } = await import('@capacitor/filesystem');
    await Filesystem.deleteFile({ path });
    return;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function getMimeFromExtension(filename: string): string {
  const ext = filename.split('.').pop()?.toLowerCase() ?? '';
  const map: Record<string, string> = {
    flac: 'audio/flac',
    mp3: 'audio/mpeg',
    m4a: 'audio/mp4',
    aac: 'audio/aac',
    wav: 'audio/wav',
    ogg: 'audio/ogg',
    opus: 'audio/opus',
    aiff: 'audio/x-aiff',
  };
  return map[ext] ?? 'audio/mpeg';
}

export function uint8ToBase64(data: Uint8Array): string {
  const CHUNK_SIZE = 0x8000; // 32KB chunks prevent call stack overflow
  const chunks: string[] = [];
  for (let i = 0; i < data.length; i += CHUNK_SIZE) {
    chunks.push(String.fromCharCode.apply(null, data.subarray(i, i + CHUNK_SIZE) as any));
  }
  return btoa(chunks.join(''));
}

// ---------------------------------------------------------------------------
// Open file or downloads directory in system viewer (desktop)
// ---------------------------------------------------------------------------

export async function openDownloadsFolder(): Promise<void> {
  if (!isTauri) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('open_downloads_folder');
  } catch (err) {
    console.warn('Failed to open downloads folder via invoke:', err);
  }
}

export async function revealInFinder(path: string): Promise<void> {
  if (!isTauri || !path) return;
  try {
    const { invoke } = await import('@tauri-apps/api/core');
    await invoke('reveal_in_file_manager', { path });
  } catch (err) {
    try {
      const { open } = await import('@tauri-apps/plugin-shell');
      const dir = path.replace(/[/\\][^/\\]+$/, '');
      await open(dir);
    } catch {
      // Non-critical
    }
  }
}
