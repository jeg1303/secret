import 'dotenv/config';

const BASE = 'http://localhost:3001';

async function post(url: string, body: unknown, token?: string) {
  const r = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  return { status: r.status, body: text };
}

async function get(url: string, token: string) {
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  const text = await r.text();
  return { status: r.status, body: text };
}

async function patch(url: string, body: unknown, token: string) {
  const r = await fetch(url, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  return { status: r.status, body: text };
}

async function run() {
  // Login two users
  const l1 = await post(`${BASE}/api/auth/login`, { email: 'jegan@gmail.com', password: 'testpass123' });
  console.log('Login1:', l1.status, l1.body.slice(0, 80));
  if (l1.status !== 200) { console.log('Login1 failed — trying test@test.com'); }

  const l2 = await post(`${BASE}/api/auth/login`, { email: 'pramila@gmail.com', password: 'testpass123' });
  console.log('Login2:', l2.status, l2.body.slice(0, 80));

  const token1 = JSON.parse(l1.body).token;
  const token2 = JSON.parse(l2.body).token;
  const user2  = JSON.parse(l2.body).user;

  console.log('\nUser2 userId:', user2?.userId);

  // User1 sends request to User2
  const send = await post(`${BASE}/api/friends/request`, { toUserId: user2?.userId }, token1);
  console.log('\nSend request:', send.status, send.body);

  if (send.status !== 201 && send.status !== 409) return;

  // User2 gets their requests
  const reqs = await get(`${BASE}/api/friends/requests`, token2);
  console.log('\nGet requests:', reqs.status, reqs.body.slice(0, 300));

  const reqList = JSON.parse(reqs.body);
  const incoming = reqList.find((r: any) => r.from?._id !== user2?._id);
  console.log('\nIncoming request id:', incoming?._id);

  if (!incoming) { console.log('No incoming request found'); return; }

  // User2 accepts
  const accept = await patch(`${BASE}/api/friends/request/${incoming._id}`, { action: 'accept' }, token2);
  console.log('\nAccept:', accept.status, accept.body);
}

run().catch(console.error);
