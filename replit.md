# replit.md

## Overview

This is a **Music Search Telegram Bot** with a web dashboard. The application consists of a Telegram bot that allows users to search for music across **SoundCloud**, **YouTube Music**, and **Apple Music**, and sends audio files directly in the Telegram chat. A web-based status dashboard shows bot statistics (uptime, total searches, total users, etc.). The UI text is primarily in Russian.

The project follows a monorepo structure with three main directories: `client/` (React frontend), `server/` (Express backend), and `shared/` (shared types and schemas).

## User Preferences

Preferred communication style: Simple, everyday language (Russian).

## System Architecture

### Directory Structure
- **`client/`** — React SPA frontend (Vite-powered)
- **`server/`** — Express.js backend API + Telegram bot
- **`shared/`** — Shared TypeScript types and Drizzle database schema
- **`script/`** — Build scripts

### Frontend Architecture
- **Framework:** React with TypeScript (no SSR, `rsc: false`)
- **Bundler:** Vite with HMR support in development
- **Routing:** Wouter (lightweight client-side router)
- **State/Data Fetching:** TanStack React Query (v5) with a custom `apiRequest` helper and `getQueryFn` factory
- **UI Components:** shadcn/ui (new-york style) built on Radix UI primitives
- **Styling:** Tailwind CSS with CSS variables for theming
- **Path Aliases:** `@/` maps to `client/src/`, `@shared/` maps to `shared/`

The frontend is a single-page dashboard showing bot status, supported services, and usage instructions. It polls `/api/bot/status` every 5 seconds.

### Backend Architecture
- **Framework:** Express.js running on Node with `tsx` for TypeScript execution
- **HTTP Server:** Node's `createServer` wrapping Express (needed for Vite HMR WebSocket in dev)
- **Bot:** `node-telegram-bot-api` — starts automatically when the server boots via `startBot()` in route registration
- **Music Services:**
  - **SoundCloud:** Scrapes client_id from SoundCloud frontend JS, uses API v2 to search and stream full tracks
  - **YouTube Music:** Uses `yt-dlp` system package to search YouTube and download audio as MP3
  - **Apple Music:** Uses iTunes Search API to find tracks (sends 30-second preview audio)
- **Bot Flow:** User selects a service → sends search query → gets list of results with inline buttons → taps a track → bot downloads and sends audio file directly in chat
- **API Endpoints:**
  - `GET /api/bot/status` — Returns bot runtime statistics (uptime, search count, user count, bot username)
- **Storage:** Currently uses in-memory storage (`MemStorage` class). Search results are cached in a Map with 10-minute TTL.
- **Dev vs Prod:**
  - Development: Vite dev server middleware serves the frontend with HMR
  - Production: Static files served from `dist/public/`; server bundled to `dist/index.cjs` via esbuild

### Build System
- **Development:** `tsx server/index.ts` with Vite middleware for frontend HMR
- **Production Build:** Custom `script/build.ts` that:
  1. Builds the client with Vite (outputs to `dist/public/`)
  2. Bundles the server with esbuild (outputs to `dist/index.cjs`)

## External Dependencies

### Required Environment Variables
- **`TELEGRAM_BOT_TOKEN`** — Telegram Bot API token (used by `node-telegram-bot-api` in `server/bot.ts`)

### System Packages
- **`yt-dlp`** — YouTube audio downloader (Nix package, used for YouTube Music search and download)
- **`ffmpeg`** — Audio conversion (pre-installed, used by yt-dlp for MP3 conversion)

### Third-Party Services
- **Telegram Bot API** — Core bot functionality via `node-telegram-bot-api`
- **SoundCloud API v2** — Music search and streaming (client_id extracted from frontend JS)
- **YouTube** — Music search and download via `yt-dlp`
- **iTunes Search API** — Apple Music track search (free, no key needed, 30-sec previews only)

### Key NPM Packages
- **Server:** `express`, `node-telegram-bot-api`, `@types/node-telegram-bot-api`, `drizzle-orm`, `drizzle-zod`, `zod`
- **Client:** `react`, `wouter`, `@tanstack/react-query`, `react-icons`, `lucide-react`, full shadcn/ui component suite
- **Build:** `vite`, `esbuild`, `tsx`, `drizzle-kit`
