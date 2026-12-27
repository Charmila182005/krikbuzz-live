# Live Scoring and WebSocket Update Audit

Date: 2026-12-25

## Scope

This audit covered the backend simulator, scoring service, demo seed, frontend scoreboard and WebSocket live/commentary delivery.

## Confirmed implementation

- Runs and extras are accumulated transactionally.
- Wickets are capped at 10.
- `legal_balls` counts only deliveries marked legal.
- Wides and no-balls are marked illegal and do not increment the innings legal-ball count.
- Overs use completed overs plus the remainder of legal balls.
- Run rate uses `runs * 6 / legalBalls`.
- Demo delivery storage uses an increasing `seq`.
- WebSocket replay and live broadcasts use the same ordered sequence.
- Commentary is broadcast asynchronously after a ball is stored.
- The frontend deduplicates ball sequences and sort them by sequence.

## Bugs found and fixed

1. Demo innings completion previously deleted all ball history and reset the sequence to 1.
   - Fix: ball history is preserved and demo cycles create a new increasing innings number.
   - Effect: sequence numbers remain monotonic and replay remains possible.

2. Backend startup could restart with `next_seq=1` while existing balls already had higher sequences.
   - Fix: `ensureMatch` reconciles `next_seq` with `MAX(seq)+1`.
   - Effect: deployment or server restart does not reuse or collide with existing sequences.

3. Startup could select a stale innings number.
   - Fix: reconciliation selects the highest currently live innings.

4. Commentary was stored asynchronously but not immediately broadcast.
   - Fix: fallback and provider commentary records are sent as `type: "commentary"` WebSocket messages.
   - Effect: connected clients append new commentary without waiting for a later REST refresh.

5. Frontend live ball updates could append out of order.
   - Fix: incoming balls are sorted by sequence and duplicate sequence values are ignored.

6. Live REST refresh replaced loading state on every ball.
   - Fix: WebSocket ball events use a silent match refresh.

## Delivery behavior

`deliverBall` uses a PostgreSQL transaction and advisory lock. It stores the ball, updates the innings, advances the sequence and commits before broadcasting. Wides and no-balls remain in the ball history but add no legal-ball count.

## Verification results

| Check | Result |
|---|---|
| Backend tests | 12 passed, 0 failed |
| Frontend production build | Passed |
| Backend health | Passed, database connected |
| Persistent sequences | 228 unique demo sequences observed |
| Wides/no-balls | Database recorded both types as illegal |
| Replay after reconnection | Ordered and duplicate-free |
| 50 WebSocket clients | 50/50 ordered, 50/50 duplicate-free |
| Automatic commentary | `commentary` events received by 50/50 clients |
| API scoreboard | 86 runs, 9 wickets, 16 extras, 42 legal balls, 7.0 overs, 12.29 run rate |

## Remaining limitations

- Real Gemini provider commentary was not tested without an API key.
- Full innings-to-match transition is implemented but requires a longer uninterrupted run for complete innings-cycle verification.
- Redis pub/sub remains a scaling feature rather than a current mandatory requirement.

## Files changed

- `backend/src/services/matchService.js`
- `backend/src/utils/score.js`
- `backend/src/websocket/server.js`
- `backend/src/simulator/simulator.js`
- `backend/src/server.js`
- `frontend/src/App.jsx`

## Next pending development task

Complete end-to-end verification and automation of prediction scoring after completed overs, including exact, adjacent and distant bucket results updating the leaderboard.
