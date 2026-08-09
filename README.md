<<<<<<< HEAD
# GitForge 🔮

> A production-ready, full-stack GitHub clone built with React 19, TypeScript, Node.js, Express, and MongoDB.

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](https://opensource.org/licenses/MIT)
[![TypeScript](https://img.shields.io/badge/TypeScript-5.x-3178c6)](https://www.typescriptlang.org/)
[![React](https://img.shields.io/badge/React-19-61dafb)](https://react.dev/)
[![MongoDB](https://img.shields.io/badge/MongoDB-7.0-47a248)](https://www.mongodb.com/)

---

## ✨ Features

### Core
- **Authentication** — JWT-based auth with refresh tokens, email verification, forgot/reset password
- **Repositories** — Create, browse, star, fork, clone (HTTPS), file tree, README rendering
- **Issues** — Create issues, comment, label, assign, milestone, open/close
- **Pull Requests** — Create, review (approve/request-changes), merge (merge/squash/rebase), comment
- **Notifications** — Real-time via Socket.IO, mark read, delete, filter by type
- **Search** — Full-text search for repos, users, and issues
- **Profiles** — Contribution graph, pinned repos, followers/following
- **Organizations** — Team management with roles
- **Admin Panel** — User management, analytics, ban/unban, delete

### UI/UX
- GitHub-inspired dark theme with custom design system
- Framer Motion animations throughout
- Responsive layout (mobile-first)
- Skeleton loading states, empty states, error boundaries
- Toast notification system
- Monaco Editor for code editing

---

## 🛠️ Tech Stack

| Layer | Technology |
|-------|-----------|
| Frontend | React 19, TypeScript, Vite |
| Styling | Tailwind CSS 3 |
| State | Zustand + TanStack Query |
| Forms | React Hook Form + Zod |
| Animation | Framer Motion |
| Editor | Monaco Editor |
| Backend | Node.js + Express + TypeScript |
| Database | MongoDB + Mongoose |
| Auth | JWT (access + refresh tokens) + bcrypt |
| Real-time | Socket.IO |
| Email | Nodemailer |
| Logging | Winston |
| Container | Docker + Docker Compose |

---

## 🚀 Quick Start

### Prerequisites
- **Node.js** 20+
- **MongoDB** 7.0+ (local or Atlas)
- **Git**

### 1. Clone & Install

```bash
git clone https://github.com/yourname/gitforge.git
cd gitforge

# Install backend dependencies
cd server && npm install

# Install frontend dependencies
cd ../client && npm install --legacy-peer-deps
```

### 2. Configure Environment

```bash
# Backend
cd server
cp .env.example .env
# Edit .env with your MongoDB URI, SMTP credentials, and secrets
```

### 3. Run in Development

**Terminal 1 — Backend (port 5000):**
```bash
cd server
npm run dev
```

**Terminal 2 — Frontend (port 5173):**
```bash
cd client
npm run dev
```

Open **http://localhost:5173** 🎉

### 4. Run with Docker

```bash
# Copy and configure environment
cp server/.env.example .env
# Edit .env with your secrets

docker-compose up -d
```

Runs on: **http://localhost:3000**

---

## 📁 Project Structure

```
gitforge/
├── client/                  # React frontend
│   ├── src/
│   │   ├── components/      # Reusable UI components
│   │   │   ├── layout/      # Navbar, Footer, layouts
│   │   │   ├── repository/  # RepoCard, FileExplorer, DiffViewer
│   │   │   ├── profile/     # ContributionGraph
│   │   │   └── ui/          # Button, Input, Modal, Toast, Tabs...
│   │   ├── contexts/        # AuthContext, SocketContext
│   │   ├── layouts/         # MainLayout, AuthLayout
│   │   ├── pages/           # Route-level components
│   │   │   ├── auth/        # Login, Signup, ForgotPassword...
│   │   │   ├── dashboard/   # DashboardPage
│   │   │   ├── explore/     # ExplorePage
│   │   │   ├── profile/     # ProfilePage, EditProfilePage
│   │   │   ├── repository/  # RepoPage, IssuesPage, PRsPage...
│   │   │   ├── search/      # SearchPage
│   │   │   ├── notifications/ # NotificationsPage
│   │   │   └── admin/       # AdminDashboard
│   │   ├── services/        # api.ts — Axios service layer
│   │   ├── store/           # Zustand stores (auth, notifications)
│   │   ├── types/           # TypeScript interfaces
│   │   └── utils/           # index.ts — helpers & formatters
│   └── vite.config.ts
│
├── server/                  # Express backend
│   ├── src/
│   │   ├── controllers/     # Auth, Users, Repos, Issues, PRs...
│   │   ├── middleware/      # auth, errorHandler, rateLimit...
│   │   ├── models/          # Mongoose schemas
│   │   ├── routes/          # Express routers
│   │   ├── services/        # email, upload, etc.
│   │   ├── socket/          # Socket.IO event handlers
│   │   ├── utils/           # ApiError, logger, jwt helpers
│   │   └── server.ts        # Entry point
│   └── tsconfig.json
│
├── docker-compose.yml
└── README.md
```

---

## 🔐 Environment Variables

| Variable | Description |
|----------|-------------|
| `MONGODB_URI` | MongoDB connection string |
| `JWT_ACCESS_SECRET` | Access token secret (32+ chars) |
| `JWT_REFRESH_SECRET` | Refresh token secret (32+ chars) |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` / `SMTP_PASS` | Email credentials |
| `CLIENT_URL` | Frontend URL for CORS and email links |

See [`server/.env.example`](./server/.env.example) for all options.

---

## 📋 API Endpoints

| Resource | Base Path |
|----------|-----------|
| Auth | `POST /api/auth/register`, `/login`, `/refresh`, `/logout` |
| Users | `GET /api/users/:username`, `PUT /api/users/profile` |
| Repos | `GET /api/repos/:owner/:repo`, `POST /api/repos`, `GET /api/repos/trending` |
| Issues | `GET /api/repos/:owner/:repo/issues`, `POST`, `PATCH /state` |
| Pull Requests | `GET /api/repos/:owner/:repo/pulls`, `POST`, `PUT /merge` |
| Notifications | `GET /api/notifications`, `PATCH /:id/read` |
| Search | `GET /api/search?q=&type=` |
| Admin | `GET /api/admin/dashboard`, `GET /api/admin/users` |

---

## 🎨 Design System

GitForge uses a custom GitHub-inspired dark theme with Tailwind CSS tokens:

```css
/* Canvas */
bg-canvas           /* #0d1117 */
bg-canvas-subtle    /* #161b22 */
bg-canvas-overlay   /* #1c2128 */

/* Foreground */
text-fg             /* #e6edf3 */
text-fg-muted       /* #8b949e */
text-fg-subtle      /* #6e7681 */

/* Semantic */
bg-accent-*  bg-success-*  bg-danger-*  bg-warning-*  bg-done-*
```

---

## 📄 License

MIT © GitForge Contributors
=======
# gitforge
>>>>>>> a628b9813de3061200440a79a4a58531abe1a183
