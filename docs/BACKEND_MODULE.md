# Backend module guide

## What it does

The backend provides authentication, match APIs, PostgreSQL persistence, WebSocket delivery, prediction scoring, chat moderation and the live simulator.

## Request flow

1. Express receives the REST request.
2. JSON validation and authentication middleware run where required.
3. Route handlers query PostgreSQL.
4. Atomic operations use transactions or row locks.
5. The response contains JSON; WebSocket events contain `{ "type": "ball", "seq": ... }`.

## Important modules

- `src/server.js`: configuration, migrations, routes and server startup
- `src/routes/auth.js`: signup and login
- `src/routes/matches.js`: match, prediction, chat and Ask APIs
- `src/services/matchService.js`: atomic ball delivery
- `src/websocket/server.js`: replay and live broadcast
- `src/simulator/simulator.js`: three-second demo delivery loop
- `src/ai/provider.js`: moderation and grounded AI explanations
- `src/utils/score.js`: score calculations

## Database interactions

The `pg` pool manages connections. Delivery uses `BEGIN`, an advisory lock, a `FOR UPDATE` innings lock and `COMMIT`. Predictions use unique database constraints. Chat and commentary are inserted as separate records.

## Security

- Passwords are bcrypt hashes; plain passwords are never stored.
- JWTs are verified by middleware.
- Admin routes require `role=admin`.
- JSON input is size-limited and content is validated.
- AI keys come from environment variables.

## Possible errors

- `23505`: duplicate email or prediction
- `401`: missing or invalid JWT
- `403`: insufficient role
- `503`: moderation provider unavailable or database unavailable
- `422`: abusive or unsupported chat/question content

## Interview concepts

**Why transactions?** They ensure delivery storage and score updates complete together.

**Why sequence numbers?** Clients use `seq` to replay missed data and prevent duplicates.

**Why unique constraints?** Application checks can race; database constraints provide the final guarantee.

**Why asynchronous commentary?** Scoring and broadcast must not wait for an external provider.
