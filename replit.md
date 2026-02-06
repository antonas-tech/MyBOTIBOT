# replit.md

## Overview

This is a **SoundCloud Search Telegram Bot** with a web dashboard. The application consists of a Telegram bot that allows users to search for music on SoundCloud by sending track names, and a web-based status dashboard that shows bot statistics (uptime, total searches, total users, etc.). The UI text is primarily in Russian.

The project follows a monorepo structure with three main directories: `client/` (React frontend), `server/` (Express backend), and `shared/` (shared types and schemas).

## User Preferences

Preferred communication style: Simple, everyday language.

## System Architecture

### Directory Structure
- **`client/`** — React SPA frontend (Vite-powered)
- **`server/`** — Express.js backend API + Telegram bot
- **`shared/`** — Shared TypeScript types and Drizzle database schema
- **`migrations/`** — Drizzle-generated database migrations
- **`script/`** — Build scripts

### Frontend Architecture
- **Framework:** React with TypeScript (no SSR, `rsc: false`)
- **Bundler:** Vite with HMR support in development
- **Routing:** Wouter (lightweight client-side router)
- **State/Data Fetching:** TanStack React Query (v5) with a custom `apiRequest` helper and `getQueryFn` factory
- **UI Components:** shadcn/ui (new-york style) built on Radix UI primitives
- **Styling:** Tailwind CSS with CSS variables for theming, supports light and dark modes
- **Path Aliases:** `@/` maps to `client/src/`, `@shared/` maps to `shared/`

The frontend is a single-page dashboard showing bot status. It polls `/api/bot/status` every 5 seconds.

### Backend Architecture
- **Framework:** Express.js running on Node with `tsx` for TypeScript execution
- **HTTP Server:** Node's `createServer` wrapping Express (needed for Vite HMR WebSocket in dev)
- **Bot:** `node-telegram-bot-api` — starts automatically when the server boots via `startBot()` in route registration
- **SoundCloud Integration:** The bot scrapes SoundCloud's frontend JavaScript bundles to extract a client ID, then uses SoundCloud's API to search for tracks
- **API Endpoints:**
  - `GET /api/bot/status` — Returns bot runtime statistics (uptime, search count, user count, bot username)
- **Storage:** Currently uses in-memory storage (`MemStorage` class) with a `Map` for users. The `IStorage` interface is defined for future database-backed implementations.
- **Dev vs Prod:**
  - Development: Vite dev server middleware serves the frontend with HMR
  - Production: Static files served from `dist/public/`; server bundled to `dist/index.cjs` via esbuild

### Database Schema
- **ORM:** Drizzle ORM with PostgreSQL dialect
- **Schema Location:** `shared/schema.ts`
- **Tables:**
  - `users` — `id` (UUID, auto-generated), `username` (unique text), `password` (text)
- **Validation:** `drizzle-zod` generates Zod schemas from Drizzle tables (`insertUserSchema`)
- **Push command:** `npm run db:push` uses `drizzle-kit push` to sync schema to database
- **Note:** The database is configured but the current storage implementation is in-memory. The `DATABASE_URL` environment variable is required by Drizzle config.

### Build System
- **Development:** `tsx server/index.ts` with Vite middleware for frontend HMR
- **Production Build:** Custom `script/build.ts` that:
  1. Builds the client with Vite (outputs to `dist/public/`)
  2. Bundles the server with esbuild (outputs to `dist/index.cjs`), selectively bundling key dependencies to reduce cold start times

## External Dependencies

### Required Environment Variables
- **`DATABASE_URL`** — PostgreSQL connection string (required by Drizzle config)
- **`TELEGRAM_BOT_TOKEN`** — Telegram Bot API token (used by `node-telegram-bot-api` in `server/bot.ts`)

### Third-Party Services
- **Telegram Bot API** — Core bot functionality via `node-telegram-bot-api` for receiving messages and sending search results
- **SoundCloud** — Music search; the bot dynamically extracts a SoundCloud client ID by scraping their frontend assets (no official API key needed)
- **PostgreSQL** — Database (configured via Drizzle but not actively used yet; storage is in-memory)

### Key NPM Packages
- **Server:** `express`, `node-telegram-bot-api`, `drizzle-orm`, `drizzle-zod`, `connect-pg-simple`, `zod`
- **Client:** `react`, `wouter`, `@tanstack/react-query`, `react-icons`, `lucide-react`, full shadcn/ui component suite (Radix UI primitives)
- **Build:** `vite`, `esbuild`, `tsx`, `drizzle-kit`
- **Replit-specific:** `@replit/vite-plugin-runtime-error-modal`, `@replit/vite-plugin-cartographer`, `@replit/vite-plugin-dev-banner`