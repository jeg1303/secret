import 'dotenv/config';

const BASE = 'http://localhost:3001';

async function req(method: string, path: string, body?: unknown, token?: string) {
  const r = await fetch(`${BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const text = await r.text();
  try { return { status: r.status, json: JSON.parse(text) }; }
  catch { return { status: r.status, json: text }; }
}

async function run() {
  const l1 = await req('POST', '/api/auth/login', { email: 'ftest_alice@nnp.test', password: 'password123' });
  const l2 = await req('POST', '/api/auth/login', { email: 'ftest_bob@nnp.test',   password: 'password123' });
  if (l1.status !== 200 || l2.status !== 200) { console.log('Login failed — run test-friends-full first'); return; }

  const tA = (l1.json as any).token;
  const tB = (l2.json as any).token;
  const uB = (l2.json as any).user;

  // Get or create conversation
  const convR = await req('POST', '/api/conversations', { friendId: uB._id }, tA);
  console.log('Conv:', convR.status, (convR.json as any)?._id ?? (convR.json as any)?.error);

  const convId = (convR.json as any)?._id;
  if (!convId) return;

  // Send a message
  const msgR = await req('POST', `/api/conversations/${convId}/messages`, { content: 'hello world' }, tA);
  console.log('Send message:', msgR.status, JSON.stringify(msgR.json).slice(0, 300));
}

run().catch(console.error);
