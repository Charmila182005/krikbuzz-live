# M6 AI Commentary and Ask Match Report

## Implemented

- Ball commentary is generated asynchronously after persistence.
- Live WebSocket delivery occurs before AI commentary generation.
- Commentary fallback and provider prompts use only stored ball fields:
  innings, over, ball, runs, extras, wicket, delivery, batter and bowler.
- Provider calls use an 8-second timeout and fall back safely.
- Commentary uses `ON CONFLICT(ball_id) DO UPDATE`, with the database `commentary.ball_id` unique constraint preventing duplicate ball commentary.
- Ask Match validates authentication, match existence, empty questions and length.
- Ask Match reads the active match cycle for innings, top batter and recent balls.
- Unknown questions are refused with HTTP 422.
- Provider-key unavailable Ask Match still returns verified database facts without invented statistics.

## Focused tests

16 focused AI/chat/WebSocket tests passed:

- Stored-data-only fallback commentary
- Mock provider grounded commentary
- Commentary provider failure fallback
- Mock provider Ask Match context
- No invented answer without provider
- Abusive chat moderation
- Provider unavailable chat fail-safe
- Replay and live WebSocket checks
- Duplicate chat broadcast check

## Complete backend suite

- 54 tests passed
- 0 failed

## Frontend

- `npm run build` succeeded
- 17 modules transformed

## Live API verification

- Empty Ask Match: HTTP 400
- Unknown Ask Match: HTTP 422
- Invalid match: HTTP 404
- Known Ask Match: HTTP 200
- Known Ask Match result came only from the active cycle innings and balls.
- Commentary endpoint returned 30 stored commentary records.

## Changed files

- `backend/src/ai/provider.js`
- `backend/src/simulator/simulator.js`
- `backend/src/routes/matches.js`
- `backend/tests/unit/ai.test.js`
