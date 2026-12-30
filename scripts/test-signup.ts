import 'dotenv/config';
import postgres from 'postgres';

const sql = postgres(process.env.DATABASE_URL!, { ssl: 'require' });

async function run() {
  try {
    // Check tables exist
    const tables = await sql`
      SELECT table_name FROM information_schema.tables
      WHERE table_schema = 'public'
      ORDER BY table_name
    `;
    console.log('Tables:', tables.map(t => t.table_name));

    // Try inserting a user
    const result = await sql`
      INSERT INTO users (id, user_id, name, email, password, bio, avatar, is_online, last_seen)
      VALUES (
        gen_random_uuid(),
        'nnp_test123',
        'Test User',
        'test@test.com',
        'hashedpassword',
        '',
        '',
        true,
        now()
      )
      RETURNING id, user_id, name, email
    `;
    console.log('Insert result:', result);
  } catch (e: unknown) {
    console.error('Error:', e instanceof Error ? e.message : e);
  } finally {
    await sql.end();
  }
}

run();
