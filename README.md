# Full-Stack Meta API Project

Full-stack application with a React + Vite + Tailwind CSS frontend and a Node.js + Express backend for the Meta (Facebook/Instagram/WhatsApp) APIs.

## Structure

```
.
├── backend/   # Node.js + Express API
├── frontend/  # React + Vite + Tailwind CSS
└── package.json
```

## Prerequisites

- Node.js >= 20
- npm

## Setup

Install dependencies for both apps:

```bash
npm install          # root (runs all workspaces)
```

## Backend (Meta API)

The backend exposes REST endpoints for the Meta Graph API, WhatsApp Cloud API, and Instagram API.

```bash
cd backend
npm run dev          # start with nodemon on http://localhost:5001
```

Copy `.env.example` to `.env` and fill in your Meta credentials.

## Frontend

```bash
cd frontend
npm run dev          # start Vite dev server on http://localhost:5173
npm run build        # production build
```

## Scripts (from root)

```bash
npm run dev          # run frontend + backend concurrently
npm run build        # build frontend
```
