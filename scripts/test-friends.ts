import 'dotenv/config';
import postgres from 'postgres';

const sql = postgres(process.env.DATABASE_URL!, { ssl: 'require' });

async function run() {
  try {
    // See what users exist
    const users = await sql`SELECT id, user_id, email FROM users LIMIT 5`;
    console.log('Users:', users);

    if (users.length < 2) { console.log('Need at least 2 users'); return; }

    const u1 = users[0];
    const u2 = users[1];

    // Clear previous requests between them
    await sql`DELETE FROM friend_requests WHERE (from_id=${u1.id} AND to_id=${u2.id}) OR (from_id=${u2.id} AND to_id=${u1.id})`;
    await sql`DELETE FROM friendships WHERE (user_a=${u1.id} AND user_b=${u2.id}) OR (user_a=${u2.id} AND user_b=${u1.id})`;
    console.log('Cleared old data');

    // Insert a friend request
    const [req] = await sql`
      INSERT INTO friend_requests (from_id, to_id, status)
      VALUES (${u1.id}, ${u2.id}, 'pending')
      RETURNING *
    `;
    console.log('Request created:', req.id, 'status:', req.status);

    // Accept it — PATCH
    const [updated] = await sql`
      UPDATE friend_requests SET status='accepted' WHERE id=${req.id} RETURNING *
    `;
    console.log('Request accepted:', updated.status);

    // Insert friendship
    const [a, b] = [u1.id, u2.id].sort();
    const [fs] = await sql`
      INSERT INTO friendships (user_a, user_b) VALUES (${a}, ${b}) RETURNING *
    `;
    console.log('Friendship created:', fs.id);

  } catch (e: unknown) {
    console.error('Error:', e instanceof Error ? e.message : e);
  } finally {
    await sql.end();
  }
}

run();
