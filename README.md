# Naanga Naalu Peru 💬

> Private messaging for your inner circle.

A secure, real-time, single-page messaging application built with React + Vite + TypeScript, Node.js serverless functions, MongoDB Atlas, and Pusher.

---

## Features

- 🔐 Secure signup / login with JWT sessions (30-day persistent)
- 🪪 Unique, permanent User ID per account — find friends without exposing emails
- 👥 Friend requests: send, accept, reject, remove, block
- 💬 Real-time 1-to-1 private messaging via Pusher
- 🏘️ Group chats with admin controls
- ✏️ Edit, delete, reply to messages
- 😄 Emoji reactions
- 📎 Image & file attachments (via Cloudinary)
- ✅ Sent / Delivered / Seen message status
- ⌨️ Typing indicators
- 🔍 In-conversation message search
- 🌙 Light / Dark theme
- 📱 Fully responsive (mobile + desktop)

---

## Tech Stack

| Layer        | Technology                        |
|--------------|-----------------------------------|
| Frontend     | React 18, Vite, TypeScript        |
| Styling      | Tailwind CSS, Framer Motion       |
| State        | Zustand (with persistence)        |
| Real-time    | Pusher Channels                   |
| Backend      | Node.js serverless (Vercel)       |
| Database     | MongoDB Atlas (Mongoose)          |
| Auth         | JWT (Bearer tokens)               |
| File uploads | Cloudinary (optional)             |
| Deployment   | Vercel                            |

---

## Quick Start

### 1. Clone & install

```bash
git clone https://github.com/yourname/naanga-naalu-peru.git
cd naanga-naalu-peru
npm install
```

### 2. Configure environment

```bash
cp .env.example .env
```

Fill in `.env` with your credentials:

| Variable                    | Where to get it                                                                 |
|-----------------------------|---------------------------------------------------------------------------------|
| `SUPABASE_URL`              | [Supabase](https://supabase.com) → Project → Settings → API → Project URL      |
| `SUPABASE_SERVICE_ROLE_KEY` | Same page → **service_role** key (keep secret — server-side only)              |
| `JWT_SECRET`                | `node -e "console.log(require('crypto').randomBytes(64).toString('hex'))"`     |
| `PUSHER_APP_ID`             | [Pusher](https://pusher.com) → Create App → App Keys                           |
| `PUSHER_KEY`                | Same as above                                                                   |
| `PUSHER_SECRET`             | Same as above                                                                   |
| `PUSHER_CLUSTER`            | Same as above (e.g. `ap2`)                                                      |
| `VITE_PUSHER_KEY`           | Same as `PUSHER_KEY`                                                            |
| `VITE_PUSHER_CLUSTER`       | Same as `PUSHER_CLUSTER`                                                        |
| `CLOUDINARY_URL`            | [Cloudinary](https://cloudinary.com) → Dashboard (optional, for file uploads)  |

### 3. Run locally

```bash
npm run dev
```

> The frontend dev server proxies `/api/*` calls to `localhost:3001`.  
> For local API testing, use `vercel dev` (requires Vercel CLI: `npm i -g vercel`).

### 4. Build

```bash
npm run build
```

---

## Deployment to Vercel

### Option A — Vercel CLI

```bash
npm i -g vercel
vercel login
vercel --prod
```

### Option B — GitHub Import

1. Push to GitHub.
2. Go to [vercel.com](https://vercel.com) → **New Project** → import the repo.
3. Add all environment variables from `.env.example` in the Vercel dashboard.
4. Click **Deploy**.

---

## Supabase Setup

1. Create a free project at [supabase.com](https://supabase.com).
2. Go to **SQL Editor → New Query**, paste the full contents of `supabase/schema.sql`, and click **Run**.
3. Go to **Settings → API** and copy:
   - **Project URL** → `SUPABASE_URL`
   - **service_role** secret key → `SUPABASE_SERVICE_ROLE_KEY`

All 7 tables are created by the schema script:
`users`, `friend_requests`, `friendships`, `conversations`, `messages`, `groups`, `group_members`

> The `service_role` key is used **server-side only** (in Vercel serverless functions). It is never sent to the browser.

---

## Pusher Setup

1. Sign up at [pusher.com](https://pusher.com).
2. Create a new **Channels** app.
3. Choose your cluster (e.g. `ap2` for Asia Pacific).
4. Enable **Private channels** under App Settings.
5. Copy `app_id`, `key`, `secret`, and `cluster` into your `.env`.

---

## Project Structure

```
naanga-naalu-peru/
├── api/                        # Vercel serverless functions
│   ├── _lib/                   # Shared: DB, models, auth, Pusher
│   ├── auth/                   # signup, login, logout, me, forgot-password
│   ├── users/                  # search, profile
│   ├── friends/                # request, requests, [requestId], index, [friendId]
│   ├── conversations/          # index, [convId]/messages, seen, typing, search
│   ├── groups/                 # index, [groupId]/messages, members, leave
│   └── pusher/                 # auth (channel authorization)
├── src/
│   ├── components/
│   │   ├── auth/               # AuthPage (login/signup/forgot)
│   │   ├── chat/               # ConversationList, ChatWindow
│   │   ├── friends/            # FriendsList, AddFriend
│   │   ├── groups/             # GroupList, GroupChatWindow
│   │   ├── layout/             # Sidebar, MiddlePanel, Avatar, Modal, Spinner
│   │   └── profile/            # ProfilePanel, SettingsPanel
│   ├── hooks/
│   ├── lib/                    # api.ts, pusher.ts, utils.ts
│   ├── store/                  # useAppStore (Zustand)
│   ├── types/                  # TypeScript interfaces
│   ├── App.tsx
│   ├── main.tsx
│   └── index.css
├── public/
├── .env.example
├── .gitignore
├── vercel.json
├── vite.config.ts
├── tailwind.config.js
└── tsconfig.json
```

---

## Security Notes

- Passwords are hashed with **bcrypt** (12 rounds).
- JWT tokens expire after **30 days**.
- Every API route verifies the token and checks authorization before returning any data.
- Emails are **never exposed** to other users — only User IDs are shared.
- Friend lists and private messages are **never accessible** by other users.
- All environment secrets are stored in Vercel's encrypted environment variables.

---

## License

MIT
