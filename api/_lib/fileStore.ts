import { v4 as uuidv4 } from 'uuid';
import { getRawSql } from './db.js';

let tableReady = false;

export async function ensureUploadedFilesTable(): Promise<void> {
  if (tableReady) return;
  const sql = getRawSql();
  await sql`
    CREATE TABLE IF NOT EXISTS uploaded_files (
      id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      file_name  TEXT NOT NULL,
      mime_type  TEXT NOT NULL,
      data_b64   TEXT NOT NULL,
      size_bytes INT NOT NULL DEFAULT 0,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  tableReady = true;
}

/**
 * Fallback file/image storage in Neon Postgres so uploads ALWAYS succeed
 * even if Cloudinary is not configured or has an invalid cloud name.
 */
export async function saveFileToDB(
  dataUrl: string,
  fileName: string
): Promise<{ url: string; publicId: string }> {
  await ensureUploadedFilesTable();
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
  const mimeType = match ? match[1] : 'application/octet-stream';
  const base64 = match ? match[2] : dataUrl;
  const sizeBytes = Math.round((base64.length * 3) / 4);

  const id = uuidv4();
  const sql = getRawSql();
  await sql`
    INSERT INTO uploaded_files (id, file_name, mime_type, data_b64, size_bytes)
    VALUES (${id}, ${fileName.slice(0, 120)}, ${mimeType.slice(0, 100)}, ${base64}, ${sizeBytes})
  `;
  return { url: `/api/files/${id}`, publicId: id };
}
