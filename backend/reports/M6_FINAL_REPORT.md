# M6 Final AI Commentary and Ask Match Report

## Commentary

- One commentary insert is performed after a ball is persisted.
- The prompt includes only stored ball fields.
- Provider timeout is 8 seconds.
- Provider failures use deterministic ball-data fallbacks.
- Duplicate insertion is prevented by unique `commentary.ball_id`.
- Live ball broadcast occurs before commentary generation.
- Commentary GET and WebSocket coverage are active-cycle filtered.

## Ask Match

- Endpoint: `POST /api/matches/:id/ask`
- Request: `{ "question": "..." }`
- Response: `{ "answer": "..." }`
- Empty questions return HTTP 400.
- Invalid match IDs return HTTP 404.
- Unknown questions return HTTP 422.
- Request limit: 10 questions per user per 10 seconds.
- Known facts are resolved directly from active-cycle innings and balls.
- Supported: top scorer, total runs, wickets, overs and match status.
- Historical cycles are excluded.

## Tests

- Focused M6 tests: 19 passed.
- Complete backend suite: 62 passed, 0 failed.
- Frontend build: passed, 17 modules transformed.

## Live verification

- Known total score returned from active cycle.
- Top scorer returned from active-cycle ball records.
- Unknown question returned HTTP 422.
- Commentary endpoint returned active-cycle stored commentary.
- Mock provider and provider-failure tests passed.

## Changed files

- `backend/src/ai/provider.js`
- `backend/src/routes/matches.js`
- `backend/src/simulator/simulator.js`
- `backend/tests/unit/ai.test.js`

## Remaining limitations

- Real Gemini provider output was not tested without a real API key.
- A real provider can still be absent or unavailable; the app uses stored-data fallbacks and does not invent statistics.
