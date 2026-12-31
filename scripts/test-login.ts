import 'dotenv/config';

async function run() {
  try {
    const r = await fetch('http://localhost:3001/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'test2@test.com', password: 'testpass123' }),
    });
    const text = await r.text();
    console.log('Status:', r.status);
    console.log('Body:', text);
  } catch (e: any) {
    console.error('Fetch error:', e.message);
  }
}

run();
