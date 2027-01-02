/**
 * Shared Express app wrapping all API route handlers.
 * Used by:
 *   - api/[...route].ts        (Vercel single catch-all serverless function)
 *   - netlify/functions/api.ts (Netlify serverless function)
 *   - server.ts                (Local dev server)
 */

import express from 'express';
import type { Request, Response } from 'express';
import type { VercelRequest, VercelResponse } from '@vercel/node';

// ── handler imports ──────────────────────────────────────────────────────────
import signupHandler         from './_routes/auth/signup.js';
import loginHandler          from './_routes/auth/login.js';
import logoutHandler         from './_routes/auth/logout.js';
import meHandler             from './_routes/auth/me.js';
import forgotPasswordHandler from './_routes/auth/forgot-password.js';
import resetPasswordHandler  from './_routes/auth/reset-password.js';
import changePasswordHandler from './_routes/auth/changePassword.js';
import checkUsernameHandler  from './_routes/auth/checkUsername.js';
import authConfigHandler     from './_routes/auth/config.js';
import googleAuthHandler     from './_routes/auth/google.js';

import usersSearchHandler  from './_routes/users/search.js';
import usersProfileHandler from './_routes/users/profile.js';

import friendsIndexHandler    from './_routes/friends/index.js';
import friendsRequestHandler  from './_routes/friends/request.js';
import friendsRequestsHandler from './_routes/friends/requests.js';
import friendsByIdHandler     from './_routes/friends/[id].js';

import convsIndexHandler    from './_routes/conversations/index.js';
import convsMessagesHandler from './_routes/conversations/[convId]/messages.js';
import convsMsgByIdHandler  from './_routes/conversations/[convId]/messages/[msgId].js';
import convsMsgReactHandler from './_routes/conversations/[convId]/messages/[msgId]/react.js';
import convsSeenHandler     from './_routes/conversations/[convId]/seen.js';
import convsTypingHandler   from './_routes/conversations/[convId]/typing.js';
import convsSearchHandler   from './_routes/conversations/[convId]/search.js';

import groupsIndexHandler      from './_routes/groups/index.js';
import groupsByIdHandler       from './_routes/groups/[groupId]/index.js';
import groupsMessagesHandler   from './_routes/groups/[groupId]/messages.js';
import groupsMsgByIdHandler    from './_routes/groups/[groupId]/messages/[msgId].js';
import groupsMsgReactHandler   from './_routes/groups/[groupId]/messages/[msgId]/react.js';
import groupsMembersHandler    from './_routes/groups/[groupId]/members.js';
import groupsMemberByIdHandler from './_routes/groups/[groupId]/members/[userId].js';
import groupsLeaveHandler      from './_routes/groups/[groupId]/leave.js';

import callSignalHandler from './_routes/calls/signal.js';
import callsIndexHandler from './_routes/calls/index.js';
import pusherAuthHandler from './_routes/pusher/auth.js';

import vapidKeyHandler from './_routes/notifications/vapidKey.js';
import pushSubscribeHandler from './_routes/notifications/subscribe.js';
import pushTestHandler from './_routes/notifications/test.js';

import adminLoginHandler from './_routes/admin/login.js';
import adminUsersHandler from './_routes/admin/users.js';
import adminUserByIdHandler from './_routes/admin/userById.js';
import adminResetCodeHandler from './_routes/admin/resetCode.js';
import adminUserStatusHandler from './_routes/admin/userStatus.js';
import adminAnnounceHandler from './_routes/admin/announce.js';
import adminReportsHandler from './_routes/admin/reports.js';
import getFileHandler from './_routes/files/getFile.js';
import statusesHandler from './_routes/statuses/index.js';
import groupPollsHandler from './_routes/groups/polls.js';
import userViewHandler from './_routes/users/view.js';
import userSafetyHandler from './_routes/users/safety.js';
import chatExtrasHandler from './_routes/chat/extras.js';
import niroFeaturesHandler from './_routes/niro/features.js';
import niroSocialHandler from './_routes/niro/social.js';

// ── adapter: Express req/res → VercelRequest/VercelResponse ──────────────────
type Handler = (req: VercelRequest, res: VercelResponse) => Promise<unknown>;

function wrap(handler: Handler) {
  return (req: Request, res: Response) =>
    handler(req as unknown as VercelRequest, res as unknown as VercelResponse);
}

/**
 * Wrap a Vercel handler and inject route params into req.query.
 * Uses a Proxy so we never mutate the read-only Express req.query getter.
 */
function wrapParams(handler: Handler, getParams: (req: Request) => Record<string, string>) {
  return (req: Request, res: Response) => {
    const extraParams = getParams(req);
    const fakeQuery = new Proxy(req.query as Record<string, unknown>, {
      get(target, key: string) {
        return extraParams[key] ?? target[key];
      },
    });
    const fakeReq = new Proxy(req as unknown as VercelRequest, {
      get(target, key: string) {
        if (key === 'query') return fakeQuery;
        return (target as unknown as Record<string, unknown>)[key];
      },
    });
    return handler(fakeReq, res as unknown as VercelResponse);
  };
}

// ── Express app ───────────────────────────────────────────────────────────────
const app = express();

// Skip body-parser when Vercel/serverless runtime already parsed req.body
const jsonParser = express.json({ limit: '15mb' });
const urlencodedParser = express.urlencoded({ extended: true, limit: '15mb' });
app.use((req, res, next) => {
  if (req.body !== undefined) return next();
  jsonParser(req, res, next);
});
app.use((req, res, next) => {
  if (req.body !== undefined) return next();
  urlencodedParser(req, res, next);
});

// ── health check ─────────────────────────────────────────────────────────────
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    db: !!process.env.DATABASE_URL,
    jwt: !!process.env.JWT_SECRET,
    pusher: !!process.env.PUSHER_KEY,
  });
});

// ── auth ─────────────────────────────────────────────────────────────────────
app.all('/api/auth/signup',          wrap(signupHandler));
app.all('/api/auth/login',           wrap(loginHandler));
app.all('/api/auth/logout',          wrap(logoutHandler));
app.all('/api/auth/me',              wrap(meHandler));
app.all('/api/auth/forgot-password', wrap(forgotPasswordHandler));
app.all('/api/auth/reset-password',  wrap(resetPasswordHandler));
app.all('/api/auth/change-password', wrap(changePasswordHandler));
app.all('/api/auth/check-username',  wrap(checkUsernameHandler));
app.all('/api/auth/config',          wrap(authConfigHandler));
app.all('/api/auth/google',          wrap(googleAuthHandler));

// ── users ────────────────────────────────────────────────────────────────────
app.all('/api/users/search',  wrap(usersSearchHandler));
app.all('/api/users/profile', wrap(usersProfileHandler));

// ── friends ──────────────────────────────────────────────────────────────────
app.all('/api/friends/request',     wrap(friendsRequestHandler));
app.all('/api/friends/requests',    wrap(friendsRequestsHandler));
app.all('/api/friends/request/:id', wrapParams(friendsByIdHandler, (r) => ({ id: String(r.params.id) })));
app.all('/api/friends',             wrap(friendsIndexHandler));
app.all('/api/friends/:id',         wrapParams(friendsByIdHandler, (r) => ({ id: String(r.params.id) })));

// ── conversations ─────────────────────────────────────────────────────────────
app.all('/api/conversations',                               wrap(convsIndexHandler));
app.all('/api/conversations/:convId/messages/:msgId/react', wrapParams(convsMsgReactHandler, (r) => ({ convId: String(r.params.convId), msgId: String(r.params.msgId) })));
app.all('/api/conversations/:convId/messages/:msgId',       wrapParams(convsMsgByIdHandler,  (r) => ({ convId: String(r.params.convId), msgId: String(r.params.msgId) })));
app.all('/api/conversations/:convId/messages',              wrapParams(convsMessagesHandler, (r) => ({ convId: String(r.params.convId) })));
app.all('/api/conversations/:convId/seen',                  wrapParams(convsSeenHandler,     (r) => ({ convId: String(r.params.convId) })));
app.all('/api/conversations/:convId/typing',                wrapParams(convsTypingHandler,   (r) => ({ convId: String(r.params.convId) })));
app.all('/api/conversations/:convId/search',                wrapParams(convsSearchHandler,   (r) => ({ convId: String(r.params.convId) })));

// ── groups ────────────────────────────────────────────────────────────────────
app.all('/api/groups',                                 wrap(groupsIndexHandler));
app.all('/api/groups/:groupId/messages/:msgId/react',  wrapParams(groupsMsgReactHandler,   (r) => ({ groupId: String(r.params.groupId), msgId: String(r.params.msgId) })));
app.all('/api/groups/:groupId/messages/:msgId',        wrapParams(groupsMsgByIdHandler,    (r) => ({ groupId: String(r.params.groupId), msgId: String(r.params.msgId) })));
app.all('/api/groups/:groupId/messages',               wrapParams(groupsMessagesHandler,   (r) => ({ groupId: String(r.params.groupId) })));
app.all('/api/groups/:groupId/members/:userId',        wrapParams(groupsMemberByIdHandler, (r) => ({ groupId: String(r.params.groupId), userId: String(r.params.userId) })));
app.all('/api/groups/:groupId/members',                wrapParams(groupsMembersHandler,    (r) => ({ groupId: String(r.params.groupId) })));
app.all('/api/groups/:groupId/leave',                  wrapParams(groupsLeaveHandler,      (r) => ({ groupId: String(r.params.groupId) })));
app.all('/api/groups/:groupId',                        wrapParams(groupsByIdHandler,       (r) => ({ groupId: String(r.params.groupId) })));

// ── calls ─────────────────────────────────────────────────────────────────────
app.all('/api/calls',        wrap(callsIndexHandler));
app.all('/api/calls/signal', wrap(callSignalHandler));

// ── pusher ────────────────────────────────────────────────────────────────────
app.all('/api/pusher/auth', wrap(pusherAuthHandler));

// ── notifications (Web Push for phone / background alerts) ────────────────────
app.all('/api/notifications/vapid-key', wrap(vapidKeyHandler));
app.all('/api/notifications/subscribe', wrap(pushSubscribeHandler));
app.all('/api/notifications/test',      wrap(pushTestHandler));

// ── files (Postgres fallback storage for photos & documents) ──────────────────
app.all('/api/files/:id', wrapParams(getFileHandler, (r) => ({ id: String(r.params.id) })));

// ── statuses (24h stories with songs) ─────────────────────────────────────────
app.all('/api/statuses',            wrap(statusesHandler));
app.all('/api/statuses/:id/view',   wrapParams(statusesHandler, (r) => ({ id: String(r.params.id), action: 'view' })));
app.all('/api/statuses/:id',        wrapParams(statusesHandler, (r) => ({ id: String(r.params.id) })));

// ── user public profile, blocks & reports ─────────────────────────────────────
app.all('/api/users/blocks',        wrapParams(userSafetyHandler, () => ({ mode: 'blocks' })));
app.all('/api/users/block',         wrapParams(userSafetyHandler, () => ({ mode: 'block' })));
app.all('/api/users/report',        wrapParams(userSafetyHandler, () => ({ mode: 'report' })));
app.all('/api/users/:id/profile',   wrapParams(userViewHandler, (r) => ({ id: String(r.params.id) })));

// ── group polls ───────────────────────────────────────────────────────────────
app.all('/api/groups/:groupId/polls/:pollId/vote', wrapParams(groupPollsHandler, (r) => ({ groupId: String(r.params.groupId), pollId: String(r.params.pollId) })));
app.all('/api/groups/:groupId/polls',              wrapParams(groupPollsHandler, (r) => ({ groupId: String(r.params.groupId) })));

// ── chat extras (media gallery, pin, disappear timer, star, global search) ────
app.all('/api/chats/:id/media',     wrapParams(chatExtrasHandler, (r) => ({ id: String(r.params.id), mode: 'media' })));
app.all('/api/chats/:id/pin',       wrapParams(chatExtrasHandler, (r) => ({ id: String(r.params.id), mode: 'pin' })));
app.all('/api/chats/:id/meta',      wrapParams(chatExtrasHandler, (r) => ({ id: String(r.params.id), mode: 'meta' })));
app.all('/api/chats/:id/disappear', wrapParams(chatExtrasHandler, (r) => ({ id: String(r.params.id), mode: 'disappear' })));
app.all('/api/messages/starred',    wrapParams(chatExtrasHandler, () => ({ mode: 'starred' })));
app.all('/api/messages/:id/star',   wrapParams(chatExtrasHandler, (r) => ({ id: String(r.params.id), mode: 'star' })));
app.all('/api/search',              wrapParams(chatExtrasHandler, () => ({ mode: 'search' })));

// ── NIRO 5.0 features (notes, scheduled, view-once, translate, ai, sessions, games, group items) ──
app.all('/api/notes/:id',              wrapParams(niroFeaturesHandler, (r) => ({ mode: 'notes', id: String(r.params.id) })));
app.all('/api/notes',                  wrapParams(niroFeaturesHandler, () => ({ mode: 'notes' })));
app.all('/api/scheduled/flush',        wrapParams(niroFeaturesHandler, () => ({ mode: 'scheduled-flush' })));
app.all('/api/scheduled/:id',          wrapParams(niroFeaturesHandler, (r) => ({ mode: 'scheduled', id: String(r.params.id) })));
app.all('/api/scheduled',              wrapParams(niroFeaturesHandler, () => ({ mode: 'scheduled' })));
app.all('/api/messages/:id/view-once', wrapParams(niroFeaturesHandler, (r) => ({ mode: 'view-once', id: String(r.params.id) })));
app.all('/api/link-preview',           wrapParams(niroFeaturesHandler, () => ({ mode: 'link-preview' })));
app.all('/api/translate',              wrapParams(niroFeaturesHandler, () => ({ mode: 'translate' })));
app.all('/api/sessions/ping',          wrapParams(niroFeaturesHandler, () => ({ mode: 'sessions' })));
app.all('/api/sessions/:id',           wrapParams(niroFeaturesHandler, (r) => ({ mode: 'sessions', id: String(r.params.id) })));
app.all('/api/sessions',               wrapParams(niroFeaturesHandler, () => ({ mode: 'sessions' })));
app.all('/api/statuses/:id/react',     wrapParams(niroFeaturesHandler, (r) => ({ mode: 'status-react', id: String(r.params.id) })));
app.all('/api/ai/ask',                 wrapParams(niroFeaturesHandler, () => ({ mode: 'ai' })));
app.all('/api/gifs',                   wrapParams(niroFeaturesHandler, () => ({ mode: 'gifs' })));
app.all('/api/export',                 wrapParams(niroFeaturesHandler, () => ({ mode: 'export' })));
app.all('/api/groups/:groupId/items/:id', wrapParams(niroSocialHandler, (r) => ({ mode: 'group-items', groupId: String(r.params.groupId), id: String(r.params.id) })));
app.all('/api/groups/:groupId/items',     wrapParams(niroSocialHandler, (r) => ({ mode: 'group-items', groupId: String(r.params.groupId) })));
app.all('/api/chats/:id/games',           wrapParams(niroSocialHandler, (r) => ({ mode: 'games', id: String(r.params.id) })));
app.all('/api/games/:gameId/move',        wrapParams(niroSocialHandler, (r) => ({ mode: 'game-move', gameId: String(r.params.gameId) })));

// ── admin ─────────────────────────────────────────────────────────────────────
app.all('/api/admin/login',                wrap(adminLoginHandler));
app.all('/api/admin/announce',             wrap(adminAnnounceHandler));
app.all('/api/admin/reports/:id',          wrapParams(adminReportsHandler,    (r) => ({ id: String(r.params.id) })));
app.all('/api/admin/reports',              wrap(adminReportsHandler));
app.all('/api/admin/users',                wrap(adminUsersHandler));
app.all('/api/admin/users/:id/reset-code', wrapParams(adminResetCodeHandler,  (r) => ({ id: String(r.params.id) })));
app.all('/api/admin/users/:id/status',     wrapParams(adminUserStatusHandler, (r) => ({ id: String(r.params.id) })));
app.all('/api/admin/users/:id',            wrapParams(adminUserByIdHandler,   (r) => ({ id: String(r.params.id) })));

export default app;
