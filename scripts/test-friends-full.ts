/**
 * Full friend request flow test.
 * Creates two fresh users, sends a request, fetches it, accepts it.
 */
import 'dotenv/config';
import postgres from 'postgres';

const BASE = 'http://localhost:3001';
const sql  = postgres(process.env.DATABASE_URL!, { ssl: 'require' });

async function req(method: string, path: string, body?: unknown, token?: string) {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await r.text();
  let json: unknown;
  try { json = JSON.parse(text); } catch { json = text; }
  return { status: r.status, json };
}

async function run() {
  // ── clean up stale test data ─────────────────────────────────────────────
  await sql`DELETE FROM users WHERE email LIKE 'ftest_%@nnp.test'`;

  // ── register two fresh users ─────────────────────────────────────────────
  const s1 = await req('POST', '/api/auth/signup', { name: 'FTest Alice', email: 'ftest_alice@nnp.test', password: 'password123' });
  console.log('Signup Alice:', s1.status, (s1.json as any)?.error ?? 'ok');
  if (s1.status !== 201) return;

  const s2 = await req('POST', '/api/auth/signup', { name: 'FTest Bob', email: 'ftest_bob@nnp.test', password: 'password123' });
  console.log('Signup Bob:  ', s2.status, (s2.json as any)?.error ?? 'ok');
  if (s2.status !== 201) return;

  const tA  = (s1.json as any).token;
  const tB  = (s2.json as any).token;
  const uA  = (s1.json as any).user;
  const uB  = (s2.json as any).user;
  console.log(`Alice: _id=${uA._id}  userId=${uA.userId}`);
  console.log(`Bob:   _id=${uB._id}  userId=${uB.userId}`);

  // ── Alice sends a friend request to Bob (by Bob's public userId) ─────────
  const send = await req('POST', '/api/friends/request', { toUserId: uB.userId }, tA);
  console.log('\nSend request:', send.status, send.json);
  if (send.status !== 201) return;

  const requestId = (send.json as any).id;
  console.log('requestId =', requestId);

  // ── Bob fetches his pending requests ────────────────────────────────────
  const getReqs = await req('GET', '/api/friends/requests', undefined, tB);
  console.log('\nBob requests:', getReqs.status, JSON.stringify(getReqs.json).slice(0, 300));

  const list = getReqs.json as any[];
  const incoming = list?.find((r: any) => r.from?._id === uA._id);
  console.log('Found incoming _id =', incoming?._id);

  if (!incoming) { console.log('❌ No incoming request visible to Bob'); return; }

  // ── Bob accepts ──────────────────────────────────────────────────────────
  const accept = await req('PATCH', `/api/friends/request/${incoming._id}`, { action: 'accept' }, tB);
  console.log('\nAccept:', accept.status, accept.json);

  if (accept.status === 200) {
    console.log('\n✅ Friend request flow works end-to-end');
  } else {
    console.log('\n❌ Accept failed');
  }

  // ── Verify friendship in DB ──────────────────────────────────────────────
  const [aId, bId] = [uA._id, uB._id].sort();
  const fs = await sql`SELECT * FROM friendships WHERE user_a=${aId} AND user_b=${bId}`;
  console.log('Friendship in DB:', fs.length > 0 ? '✅ exists' : '❌ missing');
}

run()
  .catch(console.error)
  .finally(() => sql.end());
