/**
 * Starts the express app inline and tests login — no separate process needed.
 */
import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import type { VercelRequest, VercelResponse } from '@vercel/node';
import loginHandler from '../api/auth/login.js';

type Handler = (req: VercelRequest, res: VercelResponse) => Promise<unknown>;
function wrap(h: Handler) {
  return (req: Request, res: Response) =>
    h(req as unknown as VercelRequest, res as unknown as VercelResponse);
}

const app = express();
app.use(express.json());
app.all('/api/auth/login', wrap(loginHandler));

const srv = app.listen(3099, async () => {
  console.log('Test server on 3099');
  try {
    const r = await fetch('http://localhost:3099/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'test2@test.com', password: 'testpass123' }),
    });
    const body = await r.text();
    console.log('Status:', r.status);
    console.log('Body:', body.slice(0, 400));
  } catch (e: any) {
    console.error('Error:', e.message, e.cause?.message);
  } finally {
    srv.close();
    process.exit(0);
  }
});
