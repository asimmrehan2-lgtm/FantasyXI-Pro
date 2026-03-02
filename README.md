# FantasyXI Pro

A modern fantasy cricket platform with real-time scoring, private tournaments, and live leaderboards.

## Quick Start

### Local Development

```bash
# 1. Clone and enter project
cd fantasyxi-pro

# 2. Copy env file
cp .env.example .env
# Fill in your API keys and secrets

# 3. Install all deps
cd apps/api && npm install && cd ../..
cd apps/web && npm install && cd ../..

# 4. Start DB + Redis
docker-compose up postgres redis -d

# 5. Run migrations
cd apps/api
npx prisma migrate dev --name init
npx prisma generate

# 6. Run tests
npm test

# 7. Start API (dev)
npm run dev

# 8. Start Web (new terminal)
cd apps/web
npm run dev
```

### Docker (Production)

```bash
# Run everything with Docker
docker-compose up --build
```

## Architecture

- **Frontend**: Next.js 14 with TypeScript, Tailwind CSS, Shadcn UI
- **Backend**: Express.js with TypeScript, Prisma ORM, Socket.io
- **Database**: PostgreSQL
- **Cache**: Redis
- **Real-time**: Socket.io for live updates

> ⚙️ **Data Providers**
>
> The API fetches live match data from an external source. You can choose which
> provider to use via the `DATA_PROVIDER` environment variable (`cricbuzz` by
> default). The service will automatically fall back to ESPN if the primary
> provider throws an error or returns no matches. This is handy when rate‑limits
> or API key issues occur:
>
> ```env
> DATA_PROVIDER=cricbuzz   # or "espn"
> ```
>
> **Important**: the default Cricbuzz key in `.env.example` is a shared free
> RapidAPI key which will quickly hit its daily quota and return 429 errors.
> Replace `CRICAPI_KEY` with your own RapidAPI subscription key (or switch to
> ESPN) to keep the client working. The code also now pauses for a minute after
> receiving a 429 to avoid hammering the provider.


## Features

- Real-time fantasy cricket scoring
- Private tournaments with friends
- Live leaderboards
- Ball-by-ball point updates
- Modern UI with animations
- Free to play (no real money)
