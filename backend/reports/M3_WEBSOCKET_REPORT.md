# M3 WebSocket Real-Time Delivery Report

Date: 2026-12-26

## API verification

Successful results:

- `GET /api/health` returned `{"status":"ok","database":"connected"}`
- `GET /api/matches` returned the demo match
- `GET /api/matches/demo` returned the demo match and recent sequences
- `GET /api/matches/demo/balls?since=0` returned ordered persisted ball records

Live demo verification:

- Match ID: `demo`
- Recent sequence: `1570`
- Replay test started at sequence `1564`
- Three clients received 8 ordered, duplicate-free ball messages each

## Replay synchronization

On connection:

1. The server validates `matchId` and a non-negative integer `since`.
2. It verifies that the match exists in PostgreSQL.
3. It marks the connection as replaying.
4. It queries `balls` for `seq > since`, ordered ascending.
5. It sends replay messages before live messages.
6. Any live ball broadcast during replay is retained in `pending`.
7. The pending list is deduplicated, sorted and sent only after replay completes.
8. The connection switches to live mode after replay and live flush finish.

The database transaction commits before the simulator calls `broadcast()`.

## Invalid connections

- Missing/invalid match ID closes with WebSocket code `1008` and `Invalid matchId`.
- Malformed or negative `since` closes with WebSocket code `1008`.
- Disconnect cleanup removes the client from the connection map.

## Tests

Backend:

- 45 tests passed
- 0 failed

WebSocket-specific tests:

- Initial replay
- Live delivery
- Replay/pending merge
- Multiple clients
- Invalid match
- Malformed sequence
- Duplicate-free sequence delivery

Frontend:

- `npm run build` succeeded
- 17 modules transformed

## Changed files

- `backend/src/websocket/server.js`
- `backend/src/routes/matches.js`
- `backend/tests/integration/websocket.test.js`

## Not verified

- Production deployment latency
- Redis pub/sub scaling
- Browser-level reconnect automation
