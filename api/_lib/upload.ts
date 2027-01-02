import { saveFileToDB } from './fileStore.js';

/**
 * Upload helper: tries Cloudinary first (if CLOUDINARY_URL is valid),
 * and seamlessly falls back to Postgres (/api/files/:id) so image & file
 * uploads ALWAYS work without ever breaking for users.
 */
export async function uploadToCloudinary(
  base64Data: string,
  resourceType: 'image' | 'raw' | 'auto' = 'auto',
  fileName = 'file'
): Promise<{ url: string; publicId: string; format?: string } | null> {
  const cloudinaryUrl = process.env.CLOUDINARY_URL;
  if (cloudinaryUrl) {
    const match = cloudinaryUrl.match(/cloudinary:\/\/([^:]+):([^@]+)@(.+)/);
    if (match) {
      try {
        const [, apiKey, apiSecret, cloudName] = match;
        const timestamp = Math.round(Date.now() / 1000);
        const params: Record<string, string> = { timestamp: String(timestamp) };
        if (fileName && resourceType === 'raw') {
          params.public_id = `nnp_${timestamp}_${fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80)}`;
        }
        const sortedToSign = Object.keys(params)
          .sort()
          .map((k) => `${k}=${params[k]}`)
          .join('&');
        const { createHash } = await import('crypto');
        const signature = createHash('sha1').update(`${sortedToSign}${apiSecret}`).digest('hex');

        const formData = new URLSearchParams();
        formData.append('file', base64Data);
        formData.append('api_key', apiKey);
        formData.append('timestamp', String(timestamp));
        if (params.public_id) formData.append('public_id', params.public_id);
        formData.append('signature', signature);

        const uploadUrl = `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`;
        const res = await fetch(uploadUrl, { method: 'POST', body: formData });
        if (res.ok) {
          const json = (await res.json()) as { secure_url: string; public_id: string; format?: string };
          return { url: json.secure_url, publicId: json.public_id, format: json.format };
        }
        console.warn('[upload] Cloudinary returned', res.status, '— falling back to DB file storage');
      } catch (err) {
        console.warn('[upload] Cloudinary error — falling back to DB file storage:', err);
      }
    }
  }

  // Fallback: store directly in Postgres and serve via /api/files/:id
  try {
    return await saveFileToDB(base64Data, fileName);
  } catch (err) {
    console.error('[upload] DB fallback error:', err);
    return null;
  }
}
