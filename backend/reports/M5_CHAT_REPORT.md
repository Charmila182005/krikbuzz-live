# M5 Fan Chat Report

## Implemented

- User-authenticated chat POST route.
- Match existence validation.
- Message length and control-character validation.
- PostgreSQL persistence after moderation success.
- Real-time WebSocket chat broadcast after insertion.
- Per-user 5-message-per-10-second rate limiting.
- Fail-closed moderation when no provider or provider network fails.
- Abusive local moderation returns HTTP 422.
- IPv6-safe rate-limit fallback key handling.

## Verification

Backend suite:

- 49 tests passed
- 0 failed

Focused live checks:

- Unauthenticated chat: HTTP 401
- Invalid match: HTTP 404
- Abusive message: HTTP 422
- Six rapid messages without provider: first five HTTP 503, sixth HTTP 429
- Valid chat with local mock moderation: persisted and returned a chat ID
- Persisted chat retrieved with GET: one matching stored record
- Two WebSocket clients: one chat event each
- Duplicate broadcast: none

Frontend build:

- Passed
- 17 modules transformed

## Provider limitation

The live application without `GEMINI_API_KEY` correctly rejects normal chat with HTTP 503 instead of silently allowing unmoderated messages. Valid real Gemini moderation was not tested against Google's service because no real API key was configured.

## Changed files

- `backend/src/routes/matches.js`
- `backend/src/ai/provider.js`
- `backend/tests/unit/chat.test.js`
- `backend/tests/integration/websocket.test.js`
