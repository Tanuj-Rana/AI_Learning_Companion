# TRACE

TRACE is a two-part web application built with a React + TypeScript + Vite frontend (`client/`) and a Node.js + Express + TypeScript backend (`server/`).

## Architecture

- **`client/`** — React + TypeScript + Vite frontend (target: Vercel)
- **`server/`** — Node.js + Express + TypeScript API server (target: Render)

## Getting Started

### Prerequisites

- Node.js (v20+ recommended)
- npm

### Environment Variables

Copy the example environment files and configure as needed:

- `client/.env.example` -> `client/.env`
- `server/.env.example` -> `server/.env`

### Development

Run the backend:

```bash
cd server
npm install
npm run dev
```

Run the frontend:

```bash
cd client
npm install
npm run dev
```

### Production Builds

Build the backend:

```bash
cd server
npm run build
npm start
```

Build the frontend:

```bash
cd client
npm run build
```

## Health Check

The backend exposes `GET /api/health`, returning:

```json
{ "status": "ok" }
```
