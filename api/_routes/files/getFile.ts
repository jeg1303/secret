import type { VercelRequest, VercelResponse } from '@vercel/node';
import { getRawSql } from '../../_lib/db.js';
import { ensureUploadedFilesTable } from '../../_lib/fileStore.js';

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' });

  const id = String(req.query.id || '').trim();
  if (!id) return res.status(400).json({ error: 'File ID required' });

  await ensureUploadedFilesTable();
  const sql = getRawSql();
  const rows = await sql`
    SELECT file_name, mime_type, data_b64
    FROM uploaded_files
    WHERE id = ${id}
    LIMIT 1
  `;

  if (!rows.length) return res.status(404).json({ error: 'File not found' });

  const row = rows[0] as { file_name: string; mime_type: string; data_b64: string };
  const buf = Buffer.from(row.data_b64, 'base64');
  const safeName = row.file_name.replace(/[^a-zA-Z0-9._-]/g, '_');
  const isInline = row.mime_type.startsWith('image/') || row.mime_type === 'application/pdf';

  res.setHeader('Content-Type', row.mime_type || 'application/octet-stream');
  res.setHeader('Content-Length', String(buf.length));
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  res.setHeader(
    'Content-Disposition',
    `${isInline ? 'inline' : 'attachment'}; filename="${safeName}"`
  );
  return res.status(200).send(buf);
}
