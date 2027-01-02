import type { VercelRequest, VercelResponse } from '@vercel/node';
import { v4 as uuidv4 } from 'uuid';
import { requireAuth } from '../../_lib/auth.js';
import { getDB, getRawSql } from '../../_lib/db.js';
import { uploadToCloudinary } from '../../_lib/upload.js';
import { triggerConv, triggerGroup, triggerUser } from '../../_lib/pusherServer.js';
import { sendPushToUser } from '../../_lib/push.js';

function isSafeExternalUrl(raw: string): boolean {
  try {
    const u = new URL(raw);
    if (u.protocol !== 'http:' && u.protocol !== 'https:') return false;
    const h = u.hostname.toLowerCase();
    if (
      h === 'localhost' ||
      h === '127.0.0.1' ||
      h === '0.0.0.0' ||
      h === '::1' ||
      h.endsWith('.local') ||
      /^10\./.test(h) ||
      /^192\.168\./.test(h) ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(h) ||
      /^169\.254\./.test(h)
    ) {
      return false;
    }
    return true;
  } catch {
    return false;
  }
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  const me = await requireAuth(req, res);
  if (!me) return;

  const sql = getRawSql();
  const mode = String(req.query.mode || '');

  try {
    // ── SAVED NOTES (Private Self-Chat) ────────────────────────────────────
    if (mode === 'notes') {
      if (req.method === 'GET') {
        const rows = await sql`
          SELECT id, content, type, file_url, file_name, created_at
          FROM saved_notes
          WHERE user_id = ${me.id}
          ORDER BY created_at ASC
          LIMIT 200
        `;
        return res.status(200).json({
          notes: Array.from(rows).map((r: any) => ({
            _id: r.id,
            content: r.content,
            type: r.type,
            fileUrl: r.file_url,
            fileName: r.file_name,
            createdAt: r.created_at,
          })),
        });
      }
      if (req.method === 'POST') {
        let content = String(req.body?.content ?? '').trim();
        let type = 'text';
        let fileUrl = '';
        let fileName = '';
        if (req.body?.file) {
          const mime = String(req.body?.fileType ?? '');
          const isImg = /^image\//i.test(mime) || /^data:image\//i.test(String(req.body.file));
          fileName = String(req.body?.fileName ?? (isImg ? 'note.jpg' : 'file')).slice(0, 120);
          const up = await uploadToCloudinary(String(req.body.file), isImg ? 'image' : 'raw', fileName);
          if (!up) return res.status(502).json({ error: 'Upload failed' });
          fileUrl = up.url;
          type = isImg ? 'image' : 'file';
        }
        if (!content && !fileUrl) return res.status(400).json({ error: 'Note content required' });
        const id = uuidv4();
        const rows = await sql`
          INSERT INTO saved_notes (id, user_id, content, type, file_url, file_name)
          VALUES (${id}, ${me.id}, ${content}, ${type}, ${fileUrl}, ${fileName})
          RETURNING *
        `;
        const r = rows[0] as any;
        return res.status(201).json({
          note: { _id: r.id, content: r.content, type: r.type, fileUrl: r.file_url, fileName: r.file_name, createdAt: r.created_at },
        });
      }
      if (req.method === 'DELETE' && req.query.id) {
        await sql`DELETE FROM saved_notes WHERE id = ${String(req.query.id)} AND user_id = ${me.id}`;
        return res.status(200).json({ ok: true });
      }
    }

    // ── SCHEDULED MESSAGES ─────────────────────────────────────────────────
    if (mode === 'scheduled') {
      if (req.method === 'GET') {
        const rows = await sql`
          SELECT id, conv_id, conv_type, content, send_at, status, created_at
          FROM scheduled_messages
          WHERE sender_id = ${me.id} AND status = 'pending'
          ORDER BY send_at ASC
          LIMIT 50
        `;
        return res.status(200).json({ scheduled: Array.from(rows) });
      }
      if (req.method === 'POST') {
        const convId = String(req.body?.convId || '');
        const convType = req.body?.convType === 'group' ? 'group' : 'conversation';
        const content = String(req.body?.content || '').trim().slice(0, 2000);
        const sendAtRaw = String(req.body?.sendAt || '');
        const sendAt = new Date(sendAtRaw);
        if (!convId || !content || Number.isNaN(sendAt.getTime())) {
          return res.status(400).json({ error: 'convId, content, and valid sendAt are required' });
        }
        const id = uuidv4();
        const rows = await sql`
          INSERT INTO scheduled_messages (id, sender_id, conv_id, conv_type, content, send_at, status)
          VALUES (${id}, ${me.id}, ${convId}, ${convType}, ${content}, ${sendAt.toISOString()}, 'pending')
          RETURNING *
        `;
        return res.status(201).json({ scheduled: rows[0] });
      }
      if (req.method === 'DELETE' && req.query.id) {
        await sql`DELETE FROM scheduled_messages WHERE id = ${String(req.query.id)} AND sender_id = ${me.id}`;
        return res.status(200).json({ ok: true });
      }
    }

    if (mode === 'scheduled-flush' && req.method === 'POST') {
      const due = await sql`
        SELECT id, conv_id, conv_type, content
        FROM scheduled_messages
        WHERE sender_id = ${me.id} AND status = 'pending' AND send_at <= NOW()
        LIMIT 20
      `;
      const db = getDB();
      let sent = 0;
      for (const item of Array.from(due) as any[]) {
        const msgId = uuidv4();
        const { data: msg } = await db
          .from('messages')
          .insert({
            id: msgId,
            conversation_id: item.conv_id,
            conv_type: item.conv_type,
            sender_id: me.id,
            content: item.content,
            type: 'text',
            file_url: '',
            file_name: '',
            reactions: JSON.stringify([]),
            status: 'sent',
          })
          .select('*')
          .single();
        if (!msg) continue;
        await sql`UPDATE scheduled_messages SET status = 'sent' WHERE id = ${item.id}`;
        const out = {
          _id: msg.id,
          conversationId: msg.conversation_id,
          sender: msg.sender_id,
          content: msg.content,
          type: msg.type,
          reactions: [],
          status: 'sent',
          edited: false,
          deleted: false,
          createdAt: msg.created_at,
          updatedAt: msg.updated_at,
        };
        if (item.conv_type === 'group') {
          await sql`UPDATE groups SET last_message_id = ${msg.id}, updated_at = NOW() WHERE id = ${item.conv_id}`;
          await triggerGroup(item.conv_id, 'new-message', out).catch(() => {});
        } else {
          await sql`UPDATE conversations SET last_message_id = ${msg.id}, updated_at = NOW() WHERE id = ${item.conv_id}`;
          await triggerConv(item.conv_id, 'new-message', out).catch(() => {});
        }
        sent++;
      }
      return res.status(200).json({ sent });
    }

    // ── VIEW-ONCE CONSUME ──────────────────────────────────────────────────
    if (mode === 'view-once' && req.method === 'POST' && req.query.id) {
      const msgId = String(req.query.id);
      const rows = await sql`
        SELECT id, sender_id, conversation_id, conv_type, file_url, file_name, type, is_view_once, viewed_by_json
        FROM messages WHERE id = ${msgId} LIMIT 1
      `;
      if (!rows.length) return res.status(404).json({ error: 'Message not found' });
      const m = rows[0] as any;
      if (!m.is_view_once) return res.status(200).json({ fileUrl: m.file_url, type: m.type, fileName: m.file_name });
      if (!m.file_url) return res.status(410).json({ error: 'Already viewed and expired' });

      const viewedBy: string[] = Array.isArray(m.viewed_by_json) ? m.viewed_by_json : [];
      if (m.sender_id !== me.id) {
        if (viewedBy.includes(me.id)) return res.status(410).json({ error: 'Already opened once' });
        const next = [...viewedBy, me.id];
        // Burn media URL for DMs immediately on open
        if (m.conv_type === 'conversation') {
          await sql`UPDATE messages SET viewed_by_json = ${JSON.stringify(next)}::jsonb, file_url = '', content = '🔥 View-once media opened' WHERE id = ${msgId}`;
          await triggerConv(String(m.conversation_id), 'message-updated', { _id: m.id, deleted: false, content: '🔥 View-once media opened', fileUrl: '', isViewOnce: true }).catch(() => {});
        } else {
          await sql`UPDATE messages SET viewed_by_json = ${JSON.stringify(next)}::jsonb WHERE id = ${msgId}`;
        }
      }
      return res.status(200).json({ fileUrl: m.file_url, type: m.type, fileName: m.file_name });
    }

    // ── LINK PREVIEW (SSRF-safe metadata fetch) ────────────────────────────
    if (mode === 'link-preview' && req.method === 'GET') {
      const target = String(req.query.url || '').trim();
      if (!isSafeExternalUrl(target)) return res.status(400).json({ error: 'Invalid URL' });
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), 3500);
      try {
        const resp = await fetch(target, {
          signal: ac.signal,
          headers: { 'User-Agent': 'NIROBot/1.0 (+https://secret-one-tau.vercel.app)' },
        });
        const html = (await resp.text()).slice(0, 60000);
        const pick = (re: RegExp) => (html.match(re)?.[1] || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').trim();
        const title = pick(/property=["']og:title["'][^>]*content=["']([^"']+)/i) || pick(/<title[^>]*>([^<]+)/i);
        const description = pick(/property=["']og:description["'][^>]*content=["']([^"']+)/i) || pick(/name=["']description["'][^>]*content=["']([^"']+)/i);
        const image = pick(/property=["']og:image["'][^>]*content=["']([^"']+)/i);
        const domain = new URL(target).hostname.replace(/^www\./, '');
        return res.status(200).json({ url: target, title: title.slice(0, 120), description: description.slice(0, 200), image, domain });
      } catch {
        return res.status(200).json({ url: target, title: '', description: '', image: '', domain: new URL(target).hostname });
      } finally {
        clearTimeout(timer);
      }
    }

    // ── LIVE MESSAGE TRANSLATION (MyMemory free API) ───────────────────────
    if (mode === 'translate' && req.method === 'POST') {
      const text = String(req.body?.text || '').trim().slice(0, 500);
      const to = String(req.body?.to || 'en').replace(/[^a-z-]/gi, '').slice(0, 10) || 'en';
      if (!text) return res.status(400).json({ error: 'Text required' });
      const apiRes = await fetch(
        `https://api.mymemory.translated.net/get?q=${encodeURIComponent(text)}&langpair=autodetect|${encodeURIComponent(to)}`
      );
      const data = (await apiRes.json()) as any;
      const translated = data?.responseData?.translatedText || text;
      return res.status(200).json({ translated, to });
    }

    // ── ACTIVE DEVICES / SESSIONS ──────────────────────────────────────────
    if (mode === 'sessions') {
      if (req.method === 'GET') {
        const rows = await sql`
          SELECT id, device_label, last_active_at, revoked, created_at
          FROM user_sessions
          WHERE user_id = ${me.id} AND revoked = false
          ORDER BY last_active_at DESC
          LIMIT 25
        `;
        return res.status(200).json({ sessions: Array.from(rows) });
      }
      if (req.method === 'POST') {
        const sessionId = String(req.body?.sessionId || uuidv4());
        const label = String(req.body?.deviceLabel || 'Web Browser').slice(0, 80);
        const existing = await sql`SELECT id, revoked FROM user_sessions WHERE id = ${sessionId} AND user_id = ${me.id} LIMIT 1`;
        if (existing.length && (existing[0] as any).revoked) {
          return res.status(401).json({ error: 'This session was signed out remotely', revoked: true });
        }
        if (existing.length) {
          await sql`UPDATE user_sessions SET last_active_at = NOW(), device_label = ${label} WHERE id = ${sessionId}`;
        } else {
          await sql`INSERT INTO user_sessions (id, user_id, device_label) VALUES (${sessionId}, ${me.id}, ${label})`;
        }
        return res.status(200).json({ ok: true, sessionId });
      }
      if (req.method === 'DELETE' && req.query.id) {
        await sql`UPDATE user_sessions SET revoked = true WHERE id = ${String(req.query.id)} AND user_id = ${me.id}`;
        return res.status(200).json({ ok: true });
      }
    }

    // ── STATUS EMOJI REACTION ──────────────────────────────────────────────
    if (mode === 'status-react' && req.method === 'POST' && req.query.id) {
      const statusId = String(req.query.id);
      const emoji = String(req.body?.emoji || '❤️').slice(0, 8);
      await sql`
        INSERT INTO status_reactions (status_id, user_id, emoji)
        VALUES (${statusId}, ${me.id}, ${emoji})
        ON CONFLICT (status_id, user_id) DO UPDATE SET emoji = EXCLUDED.emoji, created_at = NOW()
      `;
      const st = await sql`SELECT user_id FROM statuses WHERE id = ${statusId} LIMIT 1`;
      if (st.length && String((st[0] as any).user_id) !== me.id) {
        const ownerId = String((st[0] as any).user_id);
        await triggerUser(ownerId, 'status-reaction', { statusId, emoji, by: me.name }).catch(() => {});
        await sendPushToUser(ownerId, { title: 'NIRO Story Reaction', body: `${me.name} reacted ${emoji} to your story`, tag: `story-${statusId}` }).catch(() => {});
      }
      return res.status(200).json({ ok: true, emoji });
    }

    // ── NIRO SMART ASSISTANT (@niro) ───────────────────────────────────────
    if (mode === 'ai' && req.method === 'POST') {
      const prompt = String(req.body?.prompt || '').trim().slice(0, 1200);
      if (!prompt) return res.status(400).json({ error: 'Ask something!' });

      // Optional Gemini API if user configured GEMINI_API_KEY in Vercel
      const geminiKey = process.env.GEMINI_API_KEY;
      if (geminiKey) {
        const lowerQ = prompt.toLowerCase();
        let extraContext = '';
        if (lowerQ.includes('summar') || lowerQ.includes('unread') || lowerQ.includes('catch me up') || lowerQ.includes('recent') || lowerQ.includes('reply')) {
          const recent = await sql`
            SELECT m.content, u.name AS sender
            FROM messages m
            JOIN users u ON u.id = m.sender_id
            WHERE m.deleted = false AND m.sender_id != ${me.id}
              AND (
                (m.conv_type = 'conversation' AND EXISTS (
                  SELECT 1 FROM conversations c WHERE c.id = m.conversation_id AND (c.participant_a = ${me.id} OR c.participant_b = ${me.id})
                ))
                OR (m.conv_type = 'group' AND EXISTS (
                  SELECT 1 FROM group_members gm WHERE gm.group_id = m.conversation_id AND gm.user_id = ${me.id}
                ))
              )
            ORDER BY m.created_at DESC
            LIMIT 10
          `;
          if (recent.length) {
            extraContext = '\nRecent incoming messages:\n' + Array.from(recent).map((r: any) => `- ${r.sender}: ${String(r.content || 'Media').slice(0, 120)}`).join('\n');
          }
        }

        const models = ['gemini-3.5-flash-lite', 'gemini-3.8-flash'];
        for (const model of models) {
          try {
            const gRes = await fetch(
              `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(geminiKey)}`,
              {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                  contents: [{
                    role: 'user',
                    parts: [{
                      text: `You are NIRO, a concise friendly assistant inside a private messaging app. User ${me.name} asks: ${prompt}${extraContext}`,
                    }],
                  }],
                }),
              }
            );
            if (gRes.ok) {
              const gData = (await gRes.json()) as any;
              const reply = gData?.candidates?.[0]?.content?.parts?.[0]?.text;
              if (reply) return res.status(200).json({ reply, engine: model });
            }
          } catch {}
        }
      }

      // Built-in smart summary / assistant powered by live Postgres data
      const lower = prompt.toLowerCase();
      if (lower.includes('summar') || lower.includes('unread') || lower.includes('catch me up') || lower.includes('recent')) {
        const recent = await sql`
          SELECT m.content, u.name AS sender, m.created_at
          FROM messages m
          JOIN users u ON u.id = m.sender_id
          WHERE m.deleted = false AND m.sender_id != ${me.id}
            AND (
              (m.conv_type = 'conversation' AND EXISTS (
                SELECT 1 FROM conversations c WHERE c.id = m.conversation_id AND (c.participant_a = ${me.id} OR c.participant_b = ${me.id})
              ))
              OR (m.conv_type = 'group' AND EXISTS (
                SELECT 1 FROM group_members gm WHERE gm.group_id = m.conversation_id AND gm.user_id = ${me.id}
              ))
            )
          ORDER BY m.created_at DESC
          LIMIT 8
        `;
        if (!recent.length) {
          return res.status(200).json({ reply: 'You are all caught up! No recent incoming messages yet.', engine: 'niro-local' });
        }
        const lines = Array.from(recent).map((r: any) => `• ${r.sender}: ${String(r.content || 'Media').slice(0, 70)}`);
        return res.status(200).json({
          reply: `Here is your quick catch-up, ${me.name}:\n${lines.join('\n')}`,
          engine: 'niro-local',
        });
      }

      if (lower.includes('reply') || lower.includes('suggest')) {
        return res.status(200).json({
          reply: 'Quick reply ideas:\n• "On my way! Give me 10 mins 😊"\n• "Sounds great, let’s do that!"\n• "Busy right now — call you in a bit?"',
          engine: 'niro-local',
        });
      }

      return res.status(200).json({
        reply: `Hi ${me.name}! I can summarize your recent chats ("summarize my recent messages"), suggest replies ("suggest replies"), or answer anything with Gemini once GEMINI_API_KEY is added in Vercel.`,
        engine: 'niro-local',
      });
    }

    // ── GIF SEARCH (GIPHY if key present, else animated stickers) ──────────
    if (mode === 'gifs' && req.method === 'GET') {
      const q = String(req.query.q || 'happy').trim();
      const key = process.env.GIPHY_API_KEY;
      if (key) {
        try {
          const gRes = await fetch(
            `https://api.giphy.com/v1/gifs/search?api_key=${encodeURIComponent(key)}&q=${encodeURIComponent(q)}&limit=18&rating=pg-13`
          );
          if (gRes.ok) {
            const gData = (await gRes.json()) as any;
            const gifs = (gData?.data || []).map((g: any) => ({
              id: g.id,
              title: g.title,
              url: g.images?.fixed_height?.url || g.images?.original?.url,
            }));
            return res.status(200).json({ gifs, source: 'giphy' });
          }
        } catch {}
      }
      return res.status(200).json({ gifs: [], source: 'stickers' });
    }

    // ── FULL DATA EXPORT (JSON backup) ─────────────────────────────────────
    if (mode === 'export' && req.method === 'GET') {
      const [userRows, noteRows, msgRows, groupRows] = await Promise.all([
        sql`SELECT id, user_id, name, email, bio, mood_emoji, mood_text, created_at FROM users WHERE id = ${me.id}`,
        sql`SELECT id, content, type, file_name, created_at FROM saved_notes WHERE user_id = ${me.id} ORDER BY created_at ASC`,
        sql`
          SELECT m.id, m.conversation_id, m.conv_type, m.sender_id, m.content, m.type, m.file_name, m.created_at
          FROM messages m
          WHERE m.deleted = false AND (
            (m.conv_type = 'conversation' AND EXISTS (
              SELECT 1 FROM conversations c WHERE c.id = m.conversation_id AND (c.participant_a = ${me.id} OR c.participant_b = ${me.id})
            ))
            OR (m.conv_type = 'group' AND EXISTS (
              SELECT 1 FROM group_members gm WHERE gm.group_id = m.conversation_id AND gm.user_id = ${me.id}
            ))
          )
          ORDER BY m.created_at ASC
          LIMIT 2000
        `,
        sql`SELECT g.id, g.name, g.description FROM groups g JOIN group_members gm ON gm.group_id = g.id WHERE gm.user_id = ${me.id}`,
      ]);
      return res.status(200).json({
        exportedAt: new Date().toISOString(),
        profile: userRows[0] || null,
        savedNotes: Array.from(noteRows),
        groups: Array.from(groupRows),
        messages: Array.from(msgRows),
      });
    }

    return res.status(405).json({ error: 'Method not allowed' });
  } catch (err: any) {
    console.error('[niro/features]', mode, err);
    return res.status(500).json({ error: err?.message || 'Feature error' });
  }
}
