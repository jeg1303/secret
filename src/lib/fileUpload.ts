/**
 * Client-side file & image upload helper.
 * Compresses large images via canvas for instant mobile uploads and converts
 * files to base64 Data URLs for JSON submission (compatible with Vercel Express).
 */

export const MAX_FILE_BYTES = 3.2 * 1024 * 1024; // ~3.2 MB raw -> ~4.2 MB base64 (under Vercel 4.5 MB cap)

export interface PreparedUpload {
  file: string;      // base64 data URL
  fileName: string;
  fileType: string;
  isImage: boolean;
  sizeBytes: number;
}

function readAsDataUrl(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Could not read file'));
    reader.readAsDataURL(file);
  });
}

async function compressImage(file: File, maxDim = 1400, quality = 0.82): Promise<string> {
  const dataUrl = await readAsDataUrl(file);
  if (file.size < 450 * 1024 || file.type === 'image/gif') return dataUrl;

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      let { width, height } = img;
      if (width > maxDim || height > maxDim) {
        const scale = Math.min(maxDim / width, maxDim / height);
        width = Math.round(width * scale);
        height = Math.round(height * scale);
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(dataUrl);
      ctx.drawImage(img, 0, 0, width, height);
      resolve(canvas.toDataURL('image/jpeg', quality));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export async function prepareFileForUpload(file: File): Promise<PreparedUpload> {
  const isImage = file.type.startsWith('image/');
  if (!isImage && file.size > MAX_FILE_BYTES) {
    throw new Error('File too large (max 3 MB)');
  }
  const dataUrl = isImage ? await compressImage(file) : await readAsDataUrl(file);
  return {
    file: dataUrl,
    fileName: file.name || (isImage ? 'photo.jpg' : 'file'),
    fileType: isImage && file.size >= 450 * 1024 && file.type !== 'image/gif' ? 'image/jpeg' : file.type || 'application/octet-stream',
    isImage,
    sizeBytes: file.size,
  };
}

export const CALL_MSG_PREFIX = '__NNP_CALL__:';

export interface ParsedCallMessage {
  callId?: string;
  callType: 'voice' | 'video';
  status: 'completed' | 'missed' | 'declined' | 'busy' | 'no-answer' | 'cancelled';
  duration: number;
  callerId: string;
}

export function parseCallMessage(content?: string): ParsedCallMessage | null {
  if (!content || !content.startsWith(CALL_MSG_PREFIX)) return null;
  try {
    return JSON.parse(content.slice(CALL_MSG_PREFIX.length)) as ParsedCallMessage;
  } catch {
    return null;
  }
}

export function formatCallDuration(secs: number): string {
  if (!secs || secs <= 0) return '0s';
  const h = Math.floor(secs / 3600);
  const m = Math.floor((secs % 3600) / 60);
  const s = secs % 60;
  if (h > 0) return `${h}h ${m}m`;
  if (m > 0) return `${m}:${String(s).padStart(2, '0')}`;
  return `${s}s`;
}

export function formatMessagePreview(msg?: { deleted?: boolean; type?: string; content?: string; fileName?: string }): string {
  if (!msg) return 'No messages yet';
  if (msg.deleted) return '🚫 Message deleted';
  const call = parseCallMessage(msg.content);
  if (call) {
    const icon = call.callType === 'video' ? '📹' : '📞';
    const label = call.callType === 'video' ? 'Video call' : 'Voice call';
    if (call.status === 'completed') return `${icon} ${label} • ${formatCallDuration(call.duration)}`;
    if (call.status === 'missed' || call.status === 'no-answer') return `${icon} Missed ${label.toLowerCase()}`;
    if (call.status === 'declined') return `${icon} Declined ${label.toLowerCase()}`;
    return `${icon} ${label}`;
  }
  if (msg.type === 'image') return msg.content ? `📷 ${msg.content}` : '📷 Photo';
  if (msg.type === 'file') return `📎 ${msg.fileName || 'File'}`;
  return msg.content || '';
}
