import 'dotenv/config';
import postgres from 'postgres';

const sql = postgres(process.env.DATABASE_URL!, { ssl: 'require' });

async function run() {
  try {
    // Test a simple OR query like conversations handler uses
    const testId = '00000000-0000-0000-0000-000000000000';
    const rows = await sql`
      SELECT id, participant_a, participant_b
      FROM conversations
      WHERE participant_a = ${testId} OR participant_b = ${testId}
      ORDER BY updated_at DESC
    `;
    console.log('OR query works, rows:', rows.length);

    // Test IN query like friends handler uses
    const ids = [testId];
    const users = await sql`
      SELECT id, name FROM users
      WHERE id = ANY(${ids})
    `;
    console.log('IN query works, rows:', users.length);

  } catch (e: unknown) {
    console.error('Error:', e instanceof Error ? e.message : e);
  } finally {
    await sql.end();
  }
}

run();
