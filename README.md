# Krikbuzz Live

Krikbuzz Live is a real-time cricket match centre built with React, Node.js, Express, PostgreSQL and WebSockets for the AccioJob Full Stack Developer assessment.

## Key Features

- JWT and `bcryptjs` authentication with `fan` and `admin` roles
- Persistent match, cycle, innings, player and delivery data in PostgreSQL
- Live scoreboard with WebSocket fanout and `seq`-based replay on reconnect
- One-prediction-per-fan-per-over with over locking and active-cycle leaderboard
- Real-time fan chat with rate limiting (5 messages / 10 seconds) and AI moderation
- Asynchronous AI ball commentary and grounded Ask the Match Q&A
- Always-live bounded T20 demo simulator with PostgreSQL advisory lock safety
- Responsive React broadcast UI with navy/charcoal, cricket-green and lime accents

## Technology Stack

- **Frontend:** React 19, Vite, CSS
- **Backend:** Node.js, Express 5 (CommonJS), `ws` WebSocket server
- **Database:** PostgreSQL (`pg`)
- **Authentication:** `jsonwebtoken` (JWT) and `bcryptjs`
- **Rate Limiting:** `express-rate-limit`
- **AI Provider:** OpenRouter Chat Completions API (with deterministic local fallbacks)
- **Testing & Linting:** Node.js built-in test runner (`node --test`), `oxlint`

## Project Structure

```text
AccioJob_Krikbuzz_Live/
├── backend/
│   ├── database/migrations/   # PostgreSQL schema and seed migrations
│   ├── src/
│   │   ├── ai/                # OpenRouter provider, moderation, commentary, Ask Match
│   │   ├── config/            # PostgreSQL pool configuration
│   │   ├── middleware/        # JWT authentication & role authorization
│   │   ├── routes/            # Auth and match REST endpoints
│   │   ├── services/          # Match, prediction and scoring services
│   │   ├── simulator/         # Bounded T20 demo simulator
│   │   ├── utils/             # Score and prediction helpers
│   │   └── websocket/         # WebSocket server with replay & broadcast
│   ├── tests/
│   │   ├── integration/       # HTTP and WebSocket integration tests
│   │   └── unit/              # Unit tests for scoring, AI, chat, simulator, cycles
│   └── .env.example
├── frontend/
│   ├── src/                   # React UI, broadcast CSS, score aggregation
│   └── tests/                 # Frontend unit tests
├── docs/                      # API documentation
├── ARCHITECTURE.md
├── docker-compose.yml
└── README.md
```

## Prerequisites

- Node.js 20+ and npm
- PostgreSQL 15+ (or Docker Desktop for `docker compose up -d postgres`)

## Local Setup

### 1. Database (Docker or local PostgreSQL)

```powershell
docker compose up -d postgres
```

### 2. Backend

```powershell
Copy-Item backend\.env.example backend\.env
# Edit backend/.env with your local DATABASE_URL, JWT_SECRET, and optional OPENROUTER_API_KEY
Set-Location backend
npm install
npm run migrate
npm run dev
```

### 3. Frontend

In a separate terminal:

```powershell
Set-Location frontend
npm install
npm run dev
```

Open `http://localhost:5173`.

## Environment Variables (`backend/.env`)

Copy `backend/.env.example` to `backend/.env` and configure:

- `PORT` — Backend HTTP/WS port (default `4000`)
- `DATABASE_URL` — PostgreSQL connection string
- `JWT_SECRET` — Secret key for signing JWTs
- `DB_SSL` — `true` or `false` (default `false` for local Postgres)
- `FRONTEND_URL` — Allowed CORS origin (default `http://localhost:5173`)
- `OPENROUTER_API_KEY` — API key for OpenRouter moderation, commentary, and Ask Match
- `OPENROUTER_API_URL` — Optional override (defaults to `https://openrouter.ai/api/v1/chat/completions`)
- `OPENROUTER_MODEL` — Optional model ID (defaults to `openrouter/free`)

Never commit `.env` or real credentials. `.gitignore` excludes all `.env` files while keeping `backend/.env.example` tracked.

## Running Tests & Build

### Backend Tests

```powershell
cd backend
npm test
```

### Frontend Tests, Lint & Production Build

```powershell
cd frontend
npm test -- --run
npm run lint
npm run build
```

## API Endpoints

- `GET /health` — Health check
- `POST /api/auth/signup` — Register a new user (`fan` or `admin` for local demo)
- `POST /api/auth/login` — Authenticate and receive JWT
- `GET /api/matches` — List public matches
- `GET /api/matches/:id` — Active match, cycle, innings, players, and recent balls
- `GET /api/matches/:id/balls` — Ball history
- `POST /api/matches/:id/predictions` — Submit over prediction (auth required)
- `GET /api/matches/:id/predictions/me` — Current user's active-cycle predictions (auth required)
- `GET /api/matches/:id/leaderboard` — Active-cycle competition-ranked leaderboard
- `POST /api/matches/:id/chat` — Send moderated chat message (auth required, 5 req / 10s)
- `GET /api/matches/:id/chat` — Recent chat messages
- `POST /api/matches/:id/ask` — Ask Match grounded Q&A
- `GET /api/matches/:id/commentary` — Recent ball commentary
- `POST /api/matches/:id/simulate` — Trigger simulation step (`admin` role required)
- `WebSocket /ws?matchId=<id>&since=<seq>` — Ordered ball replay and live broadcast

See [docs/API.md](docs/API.md) for full request/response contracts.

## Authentication & Test-User Guidance

- Use the **Join now** screen in the UI (or `POST /api/auth/signup`) to create a fan account.
- The signup role selector (`fan` / `admin`) is provided for local development and demo testing; production deployments should restrict `admin` creation server-side.

## Implementation Status (M1–M7)

| Milestone | Scope | Status |
| --- | --- | --- |
| M1 | Signup, login, JWT auth, fan/admin roles | Implemented; auth middleware & routes in place (live DB auth flow not end-to-end tested in this session) |
| M2 | Persistent ball history, monotonic `seq`, runs/wickets/overs/run rate | Implemented and verified via backend & frontend unit tests |
| M3 | WebSocket fanout, `since=<seq>` replay, deduplication | Implemented and verified via WebSocket integration tests |
| M4 | Over predictions, locking, scoring (10/3/0), active-cycle leaderboard | Implemented and verified via unit tests |
| M5 | Real-time fan chat, 5/10s rate limit, AI moderation (`422` / `503`) | Implemented and verified via unit & WS tests (rate-limit window not stress-tested live) |
| M6 | Grounded ball commentary, async generation, Ask Match, safe fallbacks | Implemented and verified via AI unit tests |
| M7 | Mobile responsiveness, loading/empty/error states, accessibility | Implemented in React/CSS and verified via lint/build (not visually inspected in a live browser in this session) |

## Known Limitations & Unverified Areas

- Live end-to-end execution against a running PostgreSQL + OpenRouter instance depends on local `.env` credentials and running services.
- Browser-level visual/keyboard inspection at desktop and mobile viewports was not executed in this session.

## AI Provider Configuration & Fallback Behavior

- **Commentary:** Generated asynchronously after ball persistence so delivery broadcast is never blocked. If `OPENROUTER_API_KEY` is missing, rate-limited (`429`), or fails, deterministic stored-ball fallback text is used.
- **Ask Match:** Executes structured SQL against active-cycle database records and passes only verified facts to OpenRouter for phrasing. Unsupported or historical-only questions are refused (`422`), and provider failures fall back to verified local answers.
- **Chat Moderation:** Checks a local profanity filter first, then calls OpenRouter. Missing/unavailable provider fails closed with HTTP `503`; rejected messages return HTTP `422`.

## AI Usage Disclosure

AI coding assistants were used during development and verification to audit requirements, align unit test mocks with the OpenRouter provider, refine broadcast CSS styling, and update documentation.
