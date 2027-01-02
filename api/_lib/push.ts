import * as webpush from 'web-push';
import { getRawSql } from './db.js';

let configured = false;
let tableReady = false;

function ensureConfigured(): boolean {
  if (configured) return true;
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  const subject = process.env.VAPID_SUBJECT || 'mailto:jegannaathan4@gmail.com';
  if (!pub || !priv) return false;
  webpush.setVapidDetails(subject, pub, priv);
  configured = true;
  return true;
}

export function getPublicVapidKey(): string {
  return process.env.VAPID_PUBLIC_KEY || '';
}

export async function ensurePushTable(): Promise<void> {
  if (tableReady) return;
  const sql = getRawSql();
  await sql`
    CREATE TABLE IF NOT EXISTS push_subscriptions (
      id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id    UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      endpoint   TEXT NOT NULL UNIQUE,
      p256dh     TEXT NOT NULL,
      auth       TEXT NOT NULL,
      user_agent TEXT DEFAULT '',
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;
  tableReady = true;
}

export interface PushPayload {
  title: string;
  body: string;
  tag?: string;
  icon?: string;
  requireInteraction?: boolean;
  data?: Record<string, unknown>;
}

export interface PushSendResult {
  sent: number;
  failed: number;
  total: number;
  configured: boolean;
}

export async function sendPushToUser(userId: string, payload: PushPayload): Promise<PushSendResult> {
  if (!ensureConfigured()) {
    return { sent: 0, failed: 0, total: 0, configured: false };
  }
  try {
    await ensurePushTable();
    const sql = getRawSql();
    const subs = await sql`
      SELECT id, endpoint, p256dh, auth
      FROM push_subscriptions
      WHERE user_id = ${userId}
    `;
    if (!subs.length) return { sent: 0, failed: 0, total: 0, configured: true };

    const json = JSON.stringify({
      title: payload.title,
      body: payload.body,
      tag: payload.tag,
      icon: payload.icon || '/icons/icon-192.png',
      requireInteraction: payload.requireInteraction ?? false,
      data: payload.data ?? {},
    });

    let sent = 0;
    let failed = 0;

    await Promise.all(
      Array.from(subs).map(async (sub: any) => {
        try {
          await webpush.sendNotification(
            {
              endpoint: sub.endpoint,
              keys: { p256dh: sub.p256dh, auth: sub.auth },
            },
            json,
            {
              TTL: payload.requireInteraction ? 60 : 86400,
              urgency: payload.requireInteraction ? 'high' : 'normal',
            }
          );
          sent++;
        } catch (err: any) {
          failed++;
          console.error('[push] device error:', err?.statusCode, err?.body || err?.message);
          if (err?.statusCode === 404 || err?.statusCode === 410) {
            await sql`DELETE FROM push_subscriptions WHERE id = ${sub.id}`.catch(() => {});
          }
        }
      })
    );

    return { sent, failed, total: subs.length, configured: true };
  } catch (err) {
    console.error('[push] send error:', err);
    return { sent: 0, failed: 1, total: 0, configured: true };
  }
}
