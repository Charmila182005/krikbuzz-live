# Architecture

## System Overview

```mermaid
flowchart TD
  Client["React + Vite Frontend"] -->|REST API + JWT| API["Express 5 Server"]
  Client -->|WebSocket /ws?matchId=...&since=...| WS["WebSocket Server (ws)"]
  API --> Auth["JWT Auth & Role Middleware"]
  API --> Services["Match & Prediction Services"]
  Services --> DB["PostgreSQL"]
  Simulator["Bounded T20 Simulator"] -->|Advisory Lock + Insert| DB
  Simulator -->|Broadcast Ball| WS
  API -->|Moderation / Commentary / Ask Match| AI["OpenRouter API"]
  AI -.->|Fallback / Fail-Closed| API
```

## Component Responsibilities

- **Frontend (`frontend/src/`):** Renders the live scoreboard, ball-by-ball timeline, AI commentary feed, over predictions, active-cycle leaderboard, fan chat, Ask Match, and admin controls. Merges HTTP history and WebSocket deliveries by `seq` to prevent duplicates.
- **Backend (`backend/src/`):** Express 5 REST API with `express-rate-limit`, JWT authentication, role-based authorization (`fan`, `admin`), and transactional PostgreSQL queries.
- **Database (`PostgreSQL`):** Normalized schema with `users`, `matches`, `match_cycles`, `innings`, `players`, `balls`, `predictions`, `prediction_scores`, `chat_messages`, `commentary`, and `simulator_state`.
- **WebSocket (`backend/src/websocket/server.js`):** Replays missed balls (`seq > since`) in ascending order on connect, then broadcasts live deliveries and moderated chat messages.
- **AI Provider (`backend/src/ai/provider.js`):** Integrates with OpenRouter Chat Completions (`OPENROUTER_API_KEY`, `OPENROUTER_API_URL`, `OPENROUTER_MODEL`) with 8-second timeouts, secret redaction in error logs, and deterministic fallbacks.

## Authentication & Authorization Flow

1. `POST /api/auth/signup` hashes passwords with `bcryptjs` and stores the user.
2. `POST /api/auth/login` verifies credentials and returns a signed JWT containing user ID, name, email, and role.
3. Protected routes use `authenticate` (`401` on missing/invalid token) and `authorize('admin')` (`403` on insufficient role).

## Live Ball Ingestion & Scoring Flow

1. The simulator (or admin `/simulate` endpoint) acquires a PostgreSQL transaction advisory lock before generating the next delivery.
2. The delivery is inserted into `balls` with a monotonically increasing `seq` (`balls(match_id, seq)` uniqueness constraint).
3. `innings` totals (`runs`, `wickets`, `legal_balls`) are updated atomically; illegal deliveries (`wide`, `no-ball`) add extras without incrementing `legal_balls`.
4. The persisted ball is broadcast over WebSocket, and AI commentary is triggered asynchronously without blocking delivery.

## WebSocket Sequence & Reconnect Replay

- Clients connect to `/ws?matchId=<id>&since=<seq>`.
- Invalid match IDs or malformed `since` values are rejected safely.
- The server queries `balls` where `seq > since` ordered by `seq ASC`, sends the replay, and merges any concurrent live balls without duplicates.

## Prediction Locking & Scoring

- Fans may submit one prediction per over (`409` on duplicate).
- Predictions lock as soon as the first delivery of that over is recorded (`409` if locked or round closed).
- At over completion, `predictionService` scores predictions transactionally: `10` points for exact bucket, `3` for adjacent bucket, `0` otherwise.
- Leaderboards use competition ranking and are strictly isolated to the active `match_cycle`.

## Chat Moderation & Rate Limiting

- `POST /api/matches/:id/chat` enforces `express-rate-limit` (5 messages per 10 seconds).
- Messages pass through a local abuse filter and then OpenRouter moderation.
- Rejected messages return `422`; unavailable moderation fails closed with `503`. Accepted messages are persisted and broadcast over WebSocket.

## AI Commentary & Ask Match Data Flow

- **Commentary:** Uses persisted ball fields only; falls back to deterministic stored-ball text if OpenRouter is unavailable or rate-limited (`429`).
- **Ask Match:** Queries active-cycle innings and player aggregates from PostgreSQL, refuses unsupported/historical-only questions (`422`), and sends only verified facts to OpenRouter for explanation.

## Design Decisions & Trade-offs

- **PostgreSQL Advisory Locks:** Prevents duplicate `seq` generation across concurrent simulator/process runs without external locking services.
- **Fail-Closed Moderation vs. Fail-Open Commentary:** Chat moderation fails closed (`503`) to prevent unmoderated abuse, while commentary and Ask Match fall back to deterministic stored data so live match viewing is never interrupted.
- **Isolated WebSocket Broadcaster:** `createWebSocketServer` is decoupled from HTTP routes, allowing future replacement with Redis pub/sub for horizontal scaling.
