import 'dotenv/config';
import postgres from 'postgres';
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { dirname, join } from 'path';

const __dirname = dirname(fileURLToPath(import.meta.url));
const sql = postgres(process.env.DATABASE_URL!, { ssl: 'require' });
const schema = readFileSync(join(__dirname, '../supabase/schema.sql'), 'utf8');

async function run() {
  try {
    await sql.unsafe(schema);
    console.log('✓ Schema applied successfully to Neon');
  } catch (e: unknown) {
    console.error('✗ Error:', e instanceof Error ? e.message : e);
    process.exit(1);
  } finally {
    await sql.end();
  }
}

run();
