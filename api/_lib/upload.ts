// Cloudinary upload helper (optional – gracefully no-ops if not configured)
// Set CLOUDINARY_URL in .env to enable file/image uploads.

export async function uploadToCloudinary(
  base64Data: string,
  resourceType: 'image' | 'raw' = 'image'
): Promise<{ url: string; publicId: string } | null> {
  const cloudinaryUrl = process.env.CLOUDINARY_URL;
  if (!cloudinaryUrl) return null;

  // Parse CLOUDINARY_URL: cloudinary://API_KEY:API_SECRET@CLOUD_NAME
  const match = cloudinaryUrl.match(/cloudinary:\/\/(\d+):([^@]+)@(.+)/);
  if (!match) return null;

  const [, apiKey, apiSecret, cloudName] = match;
  const timestamp = Math.round(Date.now() / 1000);

  const { createHash } = await import('crypto');
  const signature = createHash('sha1')
    .update(`timestamp=${timestamp}${apiSecret}`)
    .digest('hex');

  const formData = new URLSearchParams();
  formData.append('file', base64Data);
  formData.append('api_key', apiKey);
  formData.append('timestamp', String(timestamp));
  formData.append('signature', signature);

  const uploadUrl = `https://api.cloudinary.com/v1_1/${cloudName}/${resourceType}/upload`;
  const res = await fetch(uploadUrl, {
    method: 'POST',
    body: formData,
  });

  if (!res.ok) return null;
  const json = await res.json() as { secure_url: string; public_id: string };
  return { url: json.secure_url, publicId: json.public_id };
}
