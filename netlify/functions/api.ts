/**
 * Netlify catch-all function.
 * All /api/* requests are routed here via netlify.toml redirects.
 * Uses serverless-http to wrap the Express app from server.ts.
 */

import serverless from 'serverless-http';
import express from 'express';
import type { Request, Response } from 'express';
import type { VercelRequest, VercelResponse } from '@vercel/node';

// ── handler imports ──────────────────────────────────────────────────────────
import signupHandler         from '../../api/auth/signup.js';
import loginHandler          from '../../api/auth/login.js';
import logoutHandler         from '../../api/auth/logout.js';
import meHandler             from '../../api/auth/me.js';
import forgotPasswordHandler from '../../api/auth/forgot-password.js';

import usersSearchHandler  from '../../api/users/search.js';
import usersProfileHandler from '../../api/users/profile.js';

import friendsIndexHandler    from '../../api/friends/index.js';
import friendsRequestHandler  from '../../api/friends/request.js';
import friendsRequestsHandler from '../../api/friends/requests.js';
import friendsByIdHandler     from '../../api/friends/[id].js';

import convsIndexHandler    from '../../api/conversations/index.js';
import convsMessagesHandler from '../../api/conversations/[convId]/messages.js';
import convsMsgByIdHandler  from '../../api/conversations/[convId]/messages/[msgId].js';
import convsMsgReactHandler from '../../api/conversations/[convId]/messages/[msgId]/react.js';
import convsSeenHandler     from '../../api/conversations/[convId]/seen.js';
import convsTypingHandler   from '../../api/conversations/[convId]/typing.js';
import convsSearchHandler   from '../../api/conversations/[convId]/search.js';

import groupsIndexHandler      from '../../api/groups/index.js';
import groupsByIdHandler       from '../../api/groups/[groupId]/index.js';
import groupsMessagesHandler   from '../../api/groups/[groupId]/messages.js';
import groupsMsgByIdHandler    from '../../api/groups/[groupId]/messages/[msgId].js';
import groupsMsgReactHandler   from '../../api/groups/[groupId]/messages/[msgId]/react.js';
import groupsMembersHandler    from '../../api/groups/[groupId]/members.js';
import groupsMemberByIdHandler from '../../api/groups/[groupId]/members/[userId].js';
import groupsLeaveHandler      from '../../api/groups/[groupId]/leave.js';

import callSignalHandler from '../../api/calls/signal.js';
import pusherAuthHandler from '../../api/pusher/auth.js';

// ── adapter ───────────────────────────────────────────────────────────────────
type Handler = (req: VercelRequest, res: VercelResponse) => Promise<unknown>;

function wrap(handler: Handler) {
  return (req: Request, res: Response) =>
    handler(req as unknown as VercelRequest, res as unknown as VercelResponse);
}

function wrapParams(handler: Handler, getParams: (req: Request) => Record<string, string>) {
  return (req: Request, res: Response) => {
    const extra = getParams(req);
    const fakeQuery = new Proxy(req.query as Record<string, unknown>, {
      get(target, key: string) { return extra[key] ?? target[key]; },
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
app.use(express.json());
app.use(express.urlencoded({ extended: true }));

// health check
app.get('/api/health', (_req, res) => {
  res.json({
    ok: true,
    db: !!process.env.DATABASE_URL,
    jwt: !!process.env.JWT_SECRET,
    pusher: !!process.env.PUSHER_KEY,
  });
});

// auth
app.all('/api/auth/signup',          wrap(signupHandler));
app.all('/api/auth/login',           wrap(loginHandler));
app.all('/api/auth/logout',          wrap(logoutHandler));
app.all('/api/auth/me',              wrap(meHandler));
app.all('/api/auth/forgot-password', wrap(forgotPasswordHandler));

// users
app.all('/api/users/search',  wrap(usersSearchHandler));
app.all('/api/users/profile', wrap(usersProfileHandler));

// friends
app.all('/api/friends/request',     wrap(friendsRequestHandler));
app.all('/api/friends/requests',    wrap(friendsRequestsHandler));
app.all('/api/friends/request/:id', wrapParams(friendsByIdHandler, (r) => ({ id: r.params.id })));
app.all('/api/friends',             wrap(friendsIndexHandler));
app.all('/api/friends/:id',         wrapParams(friendsByIdHandler, (r) => ({ id: r.params.id })));

// conversations
app.all('/api/conversations', wrap(convsIndexHandler));
app.all('/api/conversations/:convId/messages/:msgId/react', wrapParams(convsMsgReactHandler, (r) => ({ convId: r.params.convId, msgId: r.params.msgId })));
app.all('/api/conversations/:convId/messages/:msgId',       wrapParams(convsMsgByIdHandler,  (r) => ({ convId: r.params.convId, msgId: r.params.msgId })));
app.all('/api/conversations/:convId/messages',              wrapParams(convsMessagesHandler, (r) => ({ convId: r.params.convId })));
app.all('/api/conversations/:convId/seen',                  wrapParams(convsSeenHandler,     (r) => ({ convId: r.params.convId })));
app.all('/api/conversations/:convId/typing',                wrapParams(convsTypingHandler,   (r) => ({ convId: r.params.convId })));
app.all('/api/conversations/:convId/search',                wrapParams(convsSearchHandler,   (r) => ({ convId: r.params.convId })));

// groups
app.all('/api/groups', wrap(groupsIndexHandler));
app.all('/api/groups/:groupId/messages/:msgId/react', wrapParams(groupsMsgReactHandler,   (r) => ({ groupId: r.params.groupId, msgId: r.params.msgId })));
app.all('/api/groups/:groupId/messages/:msgId',       wrapParams(groupsMsgByIdHandler,    (r) => ({ groupId: r.params.groupId, msgId: r.params.msgId })));
app.all('/api/groups/:groupId/messages',              wrapParams(groupsMessagesHandler,   (r) => ({ groupId: r.params.groupId })));
app.all('/api/groups/:groupId/members/:userId',       wrapParams(groupsMemberByIdHandler, (r) => ({ groupId: r.params.groupId, userId: r.params.userId })));
app.all('/api/groups/:groupId/members',               wrapParams(groupsMembersHandler,    (r) => ({ groupId: r.params.groupId })));
app.all('/api/groups/:groupId/leave',                 wrapParams(groupsLeaveHandler,      (r) => ({ groupId: r.params.groupId })));
app.all('/api/groups/:groupId',                       wrapParams(groupsByIdHandler,        (r) => ({ groupId: r.params.groupId })));

// calls + pusher
app.all('/api/calls/signal', wrap(callSignalHandler));
app.all('/api/pusher/auth',  wrap(pusherAuthHandler));

// ── Export as Netlify function ────────────────────────────────────────────────
export const handler = serverless(app);
