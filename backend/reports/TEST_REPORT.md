# Backend Test Report

Date: 2026-12-25

## Executed

- Frontend production build: passed
- Backend unit and health tests: 4 passed, 0 failed
- PostgreSQL migration 001: applied successfully inside the existing container
- PostgreSQL seed migration 002: applied successfully inside the existing container
- Migration 003 constraints: applied and made idempotent
- Functional backend suite: 12 tests passed, 0 failed
- Cycle-aware migration rerun: passed
- Cycle-aware backend suite: 38 tests passed, 0 failed
- M3 WebSocket suite: 45 backend tests passed, 0 failed
- Live 3-client replay test: ordered and duplicate-free
- Frontend production build: passed
- REST auth: fan signup/login, invalid login, unauthorized and fan/admin checks passed
- WebSocket: replay ordering, duplicate check and 50-client live test passed
- Chat: abusive 422, provider unavailable 503, 5/10-second limit observed
- Ask: database facts returned and unknown question refused
- Live scoreboard: cumulative runs, wickets, extras and legal balls verified
- Run rate: normal cricket values passed; impossible 170 runs/1 ball returns 0.00
- 50-client WebSocket: 50/50 connections ordered and duplicate-free
- Abusive chat: HTTP 422 passed
- Simulator lifecycle: 30 backend tests passed
- Demo innings 1 to innings 2 transition and innings 2 cycle-to-1 verified
- Restart reconciliation and duplicate-loop guards verified
- Database trigger rejects demo innings 3+
- Live scoring audit: cumulative runs, extras and legal balls passed
- Demo innings transitions preserve sequence history
- Commentary WebSocket events received by 50/50 test clients

## Test command

```powershell
cd backend
npm test
```

## Database limitation

The existing `krikbuzz-postgres` container uses credentials different from the Docker Compose example. The migrations were applied through its container shell. Set the actual `DATABASE_URL` in `backend/.env` before starting the backend against this container.
