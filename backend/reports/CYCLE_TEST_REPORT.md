# Cycle-Aware Test Report

## Test suite

Command:

```powershell
cd backend
npm test
```

Result:

- Tests: 38
- Passed: 38
- Failed: 0

## Frontend build

Command:

```powershell
cd frontend
npm run build
```

Result:

- Built successfully
- 17 modules transformed

## Migration verification

All migrations reran successfully with the existing PostgreSQL credentials.

Current cycle verification:

- One live demo cycle
- 1274 balls
- 1274 unique sequences
- Minimum sequence: 1
- Maximum sequence: 1274
- Missing sequences: 0

## Root causes fixed

- Rerunning migration 002 used an old innings unique conflict target after migration 006 changed uniqueness.
- Cycle-aware startup could leave multiple live demo cycles.
- Active-cycle startup now selects one live non-legacy cycle and reconciles other cycle statuses.
