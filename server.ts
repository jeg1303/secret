/**
 * Local development server – wraps the Vercel serverless handlers in Express.
 * Run via:  npm run dev:server
 * Or both together:  npm run dev:all
 */

import 'dotenv/config';
import express from 'express';
import type { Request, Response } from 'express';
import type { VercelRequest, VercelResponse } from '@vercel/node';

// ── handler imports ──────────────────────────────────────────────────────────
import signupHandler        from './api/auth/signup.js';
import loginHandler         from './api/auth/login.js';
import logoutHandler        from './api/auth/logout.js';
import meHandler            from './api/auth/me.js';
import forgotPasswordHandler from './api/auth/forgot-password.js';

import usersSearchHandler   from './api/users/search.js';
import usersProfileHandler  from './api/users/profile.js';

import friendsIndexHandler  from './api/friends/index.js';
import friendsRequestHandler from './api/friends/request.js';
import friendsRequestsHandler from './api/friends/requests.js';
import friendsByIdHandler   from './api/friends/[id].js';

import convsIndexHandler    from './api/conversations/index.js';
import convsMessagesHandler from './api/conversations/[convId]/messages.js';
import convsMsgByIdHandler  from './api/conversations/[convId]/messages/[msgId].js';
import convsMsgReactHandler from './api/conversations/[convId]/messages/[msgId]/react.js';
import convsSeenHandler     from './api/conversations/[convId]/seen.js';
import convsTypingHandler   from './api/conversations/[convId]/typing.js';
import convsSearchHandler   from './api/conversations/[convId]/search.js';

import groupsIndexHandler   from './api/groups/index.js';
import groupsByIdHandler    from './api/groups/[groupId]/index.js';
import groupsMessagesHandler from './api/groups/[groupId]/messages.js';
import groupsMsgByIdHandler from './api/groups/[groupId]/messages/[msgId].js';
import groupsMsgReactHandler from './api/groups/[groupId]/messages/[msgId]/react.js';
import groupsMembersHandler from './api/groups/[groupId]/members.js';
import groupsMemberByIdHandler from './api/groups/[groupId]/members/[userId].js';
import groupsLeaveHandler   from './api/groups/[groupId]/leave.js';

import callSignalHandler    from './api/calls/signal.js';

import pusherAuthHandler    from './api/pusher/auth.js';

// ── adapter: Express req/res → VercelRequest/VercelResponse ──────────────────
type Handler = (req: VercelRequest, res: VercelResponse) => Promise<unknown>;

/**
 * Wrap a Vercel handler for Express — no route params.
 */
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
    // Build a proxy that merges express query + route params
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

const app = express();
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// ── health check ─────────────────────────────────────────────────────────────
app.get('/api/health', (_req, res) => {
  res.json({ ok: true, db: !!process.env.DATABASE_URL, jwt: !!process.env.JWT_SECRET });
});

// ── auth ─────────────────────────────────────────────────────────────────────
app.all('/api/auth/signup',          wrap(signupHandler));
app.all('/api/auth/login',           wrap(loginHandler));
app.all('/api/auth/logout',          wrap(logoutHandler));
app.all('/api/auth/me',              wrap(meHandler));
app.all('/api/auth/forgot-password', wrap(forgotPasswordHandler));

// ── users ────────────────────────────────────────────────────────────────────
app.all('/api/users/search',   wrap(usersSearchHandler));
app.all('/api/users/profile',  wrap(usersProfileHandler));

// ── friends ──────────────────────────────────────────────────────────────────
app.all('/api/friends/request',   wrap(friendsRequestHandler));
app.all('/api/friends/requests',  wrap(friendsRequestsHandler));
app.all('/api/friends/request/:id', wrapParams(friendsByIdHandler, (r) => ({ id: r.params.id })));
app.all('/api/friends',           wrap(friendsIndexHandler));
app.all('/api/friends/:id',       wrapParams(friendsByIdHandler, (r) => ({ id: r.params.id })));

// ── conversations ─────────────────────────────────────────────────────────────
app.all('/api/conversations', wrap(convsIndexHandler));
app.all('/api/conversations/:convId/messages/:msgId/react', wrapParams(convsMsgReactHandler, (r) => ({ convId: r.params.convId, msgId: r.params.msgId })));
app.all('/api/conversations/:convId/messages/:msgId',       wrapParams(convsMsgByIdHandler,  (r) => ({ convId: r.params.convId, msgId: r.params.msgId })));
app.all('/api/conversations/:convId/messages',              wrapParams(convsMessagesHandler, (r) => ({ convId: r.params.convId })));
app.all('/api/conversations/:convId/seen',                  wrapParams(convsSeenHandler,     (r) => ({ convId: r.params.convId })));
app.all('/api/conversations/:convId/typing',                wrapParams(convsTypingHandler,   (r) => ({ convId: r.params.convId })));
app.all('/api/conversations/:convId/search',                wrapParams(convsSearchHandler,   (r) => ({ convId: r.params.convId })));

// ── groups ────────────────────────────────────────────────────────────────────
app.all('/api/groups', wrap(groupsIndexHandler));
app.all('/api/groups/:groupId/messages/:msgId/react', wrapParams(groupsMsgReactHandler,   (r) => ({ groupId: r.params.groupId, msgId: r.params.msgId })));
app.all('/api/groups/:groupId/messages/:msgId',       wrapParams(groupsMsgByIdHandler,    (r) => ({ groupId: r.params.groupId, msgId: r.params.msgId })));
app.all('/api/groups/:groupId/messages',              wrapParams(groupsMessagesHandler,   (r) => ({ groupId: r.params.groupId })));
app.all('/api/groups/:groupId/members/:userId',       wrapParams(groupsMemberByIdHandler, (r) => ({ groupId: r.params.groupId, userId: r.params.userId })));
app.all('/api/groups/:groupId/members',               wrapParams(groupsMembersHandler,    (r) => ({ groupId: r.params.groupId })));
app.all('/api/groups/:groupId/leave',                 wrapParams(groupsLeaveHandler,      (r) => ({ groupId: r.params.groupId })));
app.all('/api/groups/:groupId',                       wrapParams(groupsByIdHandler,        (r) => ({ groupId: r.params.groupId })));

// ── calls ─────────────────────────────────────────────────────────────────────
app.all('/api/calls/signal', wrap(callSignalHandler));

// ── pusher ────────────────────────────────────────────────────────────────────
app.all('/api/pusher/auth', wrap(pusherAuthHandler));

// ── start ─────────────────────────────────────────────────────────────────────
const PORT = process.env.API_PORT ?? 3001;
app.listen(PORT, () => {
  console.log(`API server running on http://localhost:${PORT}`);
});
