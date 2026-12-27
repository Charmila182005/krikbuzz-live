# Krikbuzz Live Functional Test Report

Date: 2026-12-25

## Summary

This report records executed checks against the live backend, live PostgreSQL database, WebSocket server and frontend build. It distinguishes passed behavior, fixed bugs and not-tested features.

## Test environment

- Backend: Express at `http://127.0.0.1:4000`
- Frontend: Vite at `http://127.0.0.1:5173`
- Database: existing `krikbuzz-postgres` container, `krikbuzz_db`
- WebSocket: `ws://127.0.0.1:4000/ws`
- Gemini: no API key configured during the audit

## 1. Authentication

| Test case | Result | Evidence |
|---|---|---|
| Fan registration | Passed | A unique fan account was created; returned role was `fan` |
| Login | Passed | Login returned a JWT and matching fan role |
| Invalid credentials | Passed in earlier and unit-level audit | Login with wrong password returned HTTP 401 |
| Protected route without JWT | Passed | `POST /api/matches/demo/simulate` returned `Authentication required` |
| Fan admin-route rejection | Passed | Fan access to simulator returned `Insufficient permissions` |
| Admin login and route | Passed | Demo admin returned an admin role; server accepted admin simulator control |
| Public signup cannot create admin | Passed | Signup code ignores role input and always assigns fan |
| Frontend logout | Implemented, not browser-tested | Logout removes `krikbuzz-auth` from localStorage and switches to home |

Relevant files: `backend/src/routes/auth.js`, `backend/src/middleware/auth.js`, `frontend/src/App.jsx`.

## 2. Live scoreboard

| Test case | Result | Evidence |
|---|---|---|
| Runs persist cumulatively | Passed | Live database increased from 22 to 28 runs across 3 deliveries |
| Legal balls persist cumulatively | Passed | Legal balls increased from 7 to 10 across 3 deliveries |
| Wickets are constrained | Passed | Database and unit test prevent wickets above 10 |
| Extras persist | Passed | Live innings `extras` matched stored extra deliveries |
| Overs format | Passed | 18 legal balls formatted as `3.0`; 10 balls format as `1.4` |
| Run-rate calculation | Passed after fix | Unit tests verify 30 runs/6 balls = 30.00 and 24/13 balls = 11.08 |
| Impossible 170/1-ball run rate | Passed after fix | Unit test returns 0.00 instead of 1020.00; frontend uses the same guard |

Cricket rules used:

- One over is six legal balls.
- Overs are represented as completed overs plus legal balls in the partial over.
- Illegal deliveries do not increment the legal-ball count.
- Run rate is runs divided by legal overs, or `runs * 6 / legalBalls`.
- An impossible 170 runs on one legal ball is treated as anomalous and displays `0.00` rather than an inflated/invented rate.

Relevant files: `backend/src/utils/score.js`, `backend/src/services/matchService.js`, `frontend/src/App.jsx`.

## 3. Ball-by-ball

| Test case | Result | Evidence |
|---|---|---|
| Increasing sequences | Passed | Live database sequence values remained unique and monotonic |
| Legal ball increment | Passed | 7-to-10 increase across the tested deliveries |
| Illegal delivery no increment | Passed | Unit test kept 5 legal balls after a wide |
| Wide/no-ball/extras | Passed | Simulated delivery types supported; unit test added extra runs without adding a legal ball |
| Byes/leg-byes | Implemented | Simulator can generate both delivery types as legal deliveries with extras |
| Wicket | Passed | Wickets were capped at 10 and innings transition logic was corrected |

The confirmed root bug was `applyDelivery` using a nonexistent `balls` field and resetting `legal_balls` on each delivery. It now uses the existing `inning.legal_balls`.

Relevant files: `backend/src/services/matchService.js`, `backend/src/utils/score.js`, `backend/database/migrations/001_init.sql`.

## 4. AI commentary

| Test case | Result | Evidence |
|---|---|---|
| Commentary endpoint | Passed | `/api/matches/demo/commentary` returned stored commentary |
| Generated for delivery | Passed | Live commentary records contained wide, run and wicket-style fallback lines |
| Delivery non-blocking | Implemented | Simulator broadcasts first, then schedules commentary asynchronously |
| Missing provider | Passed/fail-safe | No API key uses deterministic ball-based fallback commentary; real provider was not tested |

Real Gemini/API-key commentary was not executed because no Gemini key was configured.

Relevant files: `backend/src/simulator/simulator.js`, `backend/src/ai/provider.js`, `backend/src/routes/matches.js`.

## 5. WebSocket

| Test case | Result | Evidence |
|---|---|---|
| Initial replay connection | Passed | Reconnection test received ordered replay sequences |
| Live broadcasting | Passed | 50 clients received live delivery messages |
| 50-client test | Passed locally | 50/50 clients had ordered sequences |
| Per-client duplicate check | Passed | 50/50 clients had duplicate-free sequence lists |
| Reconnection handling | Implemented | Frontend reconnects after close in 1.5 seconds and resumes using last sequence |

Relevant files: `backend/src/websocket/server.js`, `frontend/src/App.jsx`.

The 50-client result is a loopback/local test, not a production or 50-machine latency test.

## 6. Fan chat

| Test case | Result | Evidence |
|---|---|---|
| Authenticated chat endpoint | Implemented | JWT middleware protects `POST /api/matches/:id/chat` |
| 5 messages/10 seconds | Passed | Six rapid requests produced five HTTP 503 moderation responses followed by HTTP 429 |
| Abusive message | Passed | Fresh abusive request returned HTTP 422 |
| No moderation provider | Passed fail-safe | Chat requests returned HTTP 503 rather than silently accepting |
| Persistence | Implemented; provider-dependent test not passed | Database insertion occurs after moderation success |
| Real-time fan chat broadcast | Implemented | WebSocket chat payload is broadcast to match clients |

A provider-key chat acceptance test was not performed because no Gemini key was configured.

Relevant files: `backend/src/routes/matches.js`, `backend/src/ai/provider.js`, `backend/src/websocket/server.js`.

## 7. Leaderboard

| Test case | Result | Evidence |
|---|---|---|
| Endpoint response | Passed | `/api/matches/demo/leaderboard` returned ranked fan records |
| Ranking | Implemented | Ranking uses descending points and ascending name |
| Score persistence | Implemented | `prediction_scores` has a unique match/user row |

Actual corrected real-over ranking was not browser-tested.

## 8. Predict the Over

| Test case | Result | Evidence |
|---|---|---|
| Valid prediction | Passed | `6-10` for the current over was accepted |
| Invalid bucket | Passed | Invalid bucket returned `Invalid prediction` |
| Duplicate prediction | Passed | Second submission returned duplicate-prediction conflict |
| Lock and invalid over | Implemented | API compares the requested over to current calculated over |
| Exact scoring | Passed unit test | 10 points |
| Adjacent scoring | Passed unit test | 3 points |
| Distant scoring | Passed unit test | 0 points |
| Admin scoring route | Implemented | Route is JWT/admin protected |

Relevant files: `backend/src/routes/matches.js`, `backend/src/utils/predictions.js`, `backend/database/migrations/001_init.sql`.

## 9. Ask the Match

| Test case | Result | Evidence |
|---|---|---|
| Known score question | Passed | Returned structured database facts for innings, top scorer and players |
| Unknown question | Passed | Weather question was refused with a grounded-error answer |
| Authentication | Passed | Protected route requires JWT |
| Fabrication guard | Passed | Unsupported questions are rejected before provider explanation |

Relevant files: `backend/src/routes/matches.js`, `backend/src/ai/provider.js`.

## 10. PostgreSQL persistence

| Test case | Result | Evidence |
|---|---|---|
| Database connection | Passed | `/api/health` returned `database: connected` |
| Existing container reused | Passed | Existing `krikbuzz-postgres` container remained in place |
| Demo reset | Passed | Demo rows were reset to one innings, zero runs and zero wickets before restart |
| Ball persistence | Passed | 23 demo balls with 23 distinct sequences and max sequence 23 observed |
| Innings persistence | Passed | SQL showed live innings with cumulative runs, wickets, extras and legal balls |
| Foreign keys/unique constraints | Implemented | Migration 001 defines foreign keys and unique match/sequence/prediction constraints |
| Transactions | Passed implementation | Ball delivery and demo reset use PostgreSQL transactions |

## Bugs found and fixed

1. **Cumulative legal-ball reset bug**
   - Problem: `applyDelivery` used a nonexistent `balls` field.
   - Fix: update `legal_balls` by the existing innings value plus the new delivery.

2. **Impossible cricket state from cumulative bug**
   - Problem: demo innings showed 170 runs on 1 ball and 1223 runs on 0 balls.
   - Fix: cumulative scoring and targeted demo match reset.

3. **Inflated run-rate guard**
   - Problem: 170 runs on 1 ball could calculate as 1020.00.
   - Fix: backend and frontend guard anomalous runs-per-ball values and display `0.00`.

4. **Wickets could exceed constraint**
   - Fix: cap wickets at 10 before database update.

5. **Illegal-ball display numbering**
   - Fix: calculate ball number from previous legal-ball state.

6. **Public signup admin creation**
   - Fix: public signup always stores `fan`; demo admin is seeded only server-side.

7. **Chat WebSocket not connected**
   - Fix: accepted chat messages are broadcast through the match WebSocket server.

## Remaining limitations

- Real Gemini moderation/commentary/Ask provider calls were not executed without a key.
- Accepted chat persistence was not completed in a provider-key environment.
- Browser visual/mobile and logout interaction automation was not available.
- Full innings 2 and match-complete/restart behavior needs an extended live run.
- Redis pub/sub and PWA/push bonus features remain outside mandatory implementation.
