// Cloudinary upload helper
// Reads CLOUDINARY_URL (cloudinary://API_KEY:API_SECRET@CLOUD_NAME)

export async function uploadToCloudinary(
  base64Data: string,
  resourceType: 'image' | 'raw' | 'auto' = 'auto',
  fileName?: string
): Promise<{ url: string; publicId: string; format?: string } | null> {
  const cloudinaryUrl = process.env.CLOUDINARY_URL;
  if (!cloudinaryUrl) {
    console.error('[upload] CLOUDINARY_URL is not configured');
    return null;
  }

  const match = cloudinaryUrl.match(/cloudinary:\/\/([^:]+):([^@]+)@(.+)/);
  if (!match) {
    console.error('[upload] Invalid CLOUDINARY_URL format');
    return null;
  }

  const [, apiKey, apiSecret, cloudName] = match;
  const timestamp = Math.round(Date.now() / 1000);

  const params: Record<string, string> = { timestamp: String(timestamp) };
  if (fileName && resourceType === 'raw') {
    const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
    params.public_id = `nnp_${timestamp}_${safeName}`;
  }

  const sortedToSign = Object.keys(params)
    .sort()
    .map((k) => `${k}=${params[k]}`)
    .join('&');

  const { createHash } = await import('crypto');
  const signature = createHash('sha1')
    .update(`${sortedToSign}${apiSecret}`)
    .digest('hex');

  const formData = new URLSearchParams();
  formData.append('file', base64Data);
  formData.append('api_key', apiKey);
  formData.append('timestamp', String(timestamp));
  if (params.public_id) formData.append('public_id', params.public_id);
  formData.append('signature', signature);

  const uploadUrl = `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`;
  const res = await fetch(uploadUrl, {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) {
    const text = await res.text().catch(() => '');
    console.error('[upload] Cloudinary error:', res.status, text);
    return null;
  }
  const json = (await res.json()) as { secure_url: string; public_id: string; format?: string };
  return { url: json.secure_url, publicId: json.public_id, format: json.format };
}
