# Krikbuzz Live API

Base URL: `http://localhost:4000`

All JSON responses use `application/json`. Protected routes require `Authorization: Bearer <jwt>`.

## Health

### GET `/api/health`

Authentication: none.

Success `200`:

```json
{"status":"ok","database":"connected"}
```

Database unavailable `503`:

```json
{"status":"degraded","database":"unavailable"}
```

## Authentication

### POST `/api/auth/signup`

Authentication: none.

Request:

```json
{"name":"Fan Name","email":"fan@example.com","password":"minimum-8-characters"}
```

Success `201`:

```json
{"token":"<jwt>","user":{"id":1,"name":"Fan Name","email":"fan@example.com","role":"fan"}}
```

Errors: `400` invalid fields, `409` duplicate email, `500` unable to create account.

### POST `/api/auth/login`

Authentication: none.

Request:

```json
{"email":"fan@example.com","password":"password"}
```

Success `200`:

```json
{"token":"<jwt>","user":{"id":1,"name":"Fan Name","email":"fan@example.com","role":"fan"}}
```

Errors: `400` missing fields, `401` invalid credentials, `500` unable to log in.

## Matches

### GET `/api/matches`

Authentication: none.

Success `200`: `{ "matches": [...] }`.

### GET `/api/matches/:id`

Authentication: none.

Success `200`:

```json
{
  "match": {"id":"demo","title":"India vs Australia - Live Demo","status":"live","match_data":{}},
  "cycle": {"id":1,"cycle_number":1,"status":"live"},
  "innings": [],
  "recentBalls": []
}
```

Error: `500 Unable to load match`.

### GET `/api/matches/:id/balls?since=<sequence>`

Authentication: none.

`since` must be a non-negative safe integer.

Success `200`: `{ "balls": [...] }`.

Errors: `400` invalid `since`, `503` database unavailable.

## Predictions

### POST `/api/matches/:id/predictions`

Authentication: required. Fan or admin JWT.

Request:

```json
{"innings":1,"over":1,"bucket":"6-10"}
```

Valid buckets: `0-5`, `6-10`, `11+`.

Success `201`:

```json
{"innings":1,"over":1,"bucket":"6-10"}
```

Errors:

- `400` Invalid prediction
- `401` Authentication required
- `409` Prediction already submitted or prediction round/over is closed
- `500` Unable to save prediction

Predictions lock after the first ball of the selected over. The unique `(cycle, user, innings, over)` constraint prevents duplicates. Completed overs award exact 10, adjacent 3, or incorrect 0 points.

### GET `/api/matches/:id/predictions/me`

Authentication: required.

Success `200`: `{ "predictions": [...] }`.

### GET `/api/matches/:id/leaderboard`

Authentication: none.

Success `200`: `{ "leaderboard": [...] }`, with `id`, `name`, `points`, and competition `rank`.

## Chat

### POST `/api/matches/:id/chat`

Authentication: required.

Required request body:

```json
{"text":"Great match"}
```

The backend also temporarily accepts `message` for backward compatibility, but new clients must use `text`.

Success `201`:

```json
{"message":{"id":1,"match_id":"demo","message":"Great match","created_at":"<timestamp>","user_id":1,"user_name":"Fan"}}
```

Errors:

- `400` missing, over-500-character or control-character message
- `401` Authentication required
- `404` Match not found
- `422` moderation rejected
- `429` five-message-per-ten-second limit exceeded
- `503` moderation provider unavailable or database unavailable

Normal chat is persisted only after moderation succeeds. Abusive local moderation returns `422`. Provider outage or missing provider configuration fails closed with `503`.

### GET `/api/matches/:id/chat`

Authentication: none.

Success `200`: `{ "messages": [...] }`.

## AI

### POST `/api/matches/:id/ask`

Authentication: required.

Request:

```json
{"question":"Who is the top scorer?"}
```

Success `200`: `{ "answer": "<grounded answer>" }`.

Unsupported questions receive a grounded refusal in the normal `200` response. Errors: `400` missing/too-long question, `401` authentication required, `404` match not found, `500` unable to answer.

## Commentary

### GET `/api/matches/:id/commentary`

Authentication: none.

Success `200`: `{ "commentary": [...] }`.

Commentary is inserted once per ball and broadcast asynchronously. Commentary generation never blocks ball delivery or score updates.

## Admin simulator control

### POST `/api/matches/:id/simulate`

Authentication: required, JWT role must be `admin`.

Request body: `{}`.

Success `200`:

```json
{"matchId":"demo","running":true}
```

Errors: `401` authentication required, `403` insufficient permissions, `500` unable to control simulator.

## WebSocket

Connect:

```text
ws://localhost:4000/ws?matchId=demo&since=<lastReceivedSequence>
```

`matchId` is required and valid. `since` must be a non-negative safe integer.

On connection, replayed balls are sent first, ordered by increasing `seq`, with `replay: true`. Future live balls are queued during replay and sent afterward with `replay: false`. Replayed and live deliveries use sequence deduplication. Invalid match IDs or sequences close with WebSocket policy code `1008`.
