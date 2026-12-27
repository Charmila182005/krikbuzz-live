# Demo Simulator Innings Lifecycle Fix

## Root cause

The demo branch in `matchService.js` created a new innings after every completion once the innings number was above 1:

- Innings 1 completed -> innings 2 was created.
- Innings 2 completed -> innings 3 was created.
- Innings 3 completed -> innings 4 was created.

This logic had no maximum innings limit. The existing database therefore accumulated innings 1 through 8.

The advisory lock and `loopStarted` guard prevented normal duplicate processes, but they did not constrain the match lifecycle.

## Fix

- Innings 1 advances to innings 2.
- Innings 2 and all later legacy completions cycle back to innings 1 instead of creating another innings.
- Backend startup reconciles the demo to live innings 1 or 2 and ignores live innings above 2.
- Existing ball sequence numbers continue to increase; no balls or existing innings are deleted.
- PostgreSQL trigger migration `005_demo_innings_limit.sql` rejects inserts or updates that assign the demo match innings number 3 or higher.

## Verification

- Backend tests: 30 passed, 0 failed.
- Frontend production build: passed.
- Restart sequence test: 2 deliveries in 7 seconds, consistent with one loop.
- Database trigger test: insertion of demo innings 9 was rejected.
- Live API: demo currently cycles between bounded innings 1 and 2.
- Existing rows were not deleted or recreated.

## Files modified

- `backend/src/services/matchService.js`
- `backend/src/simulator/simulator.js`
- `backend/tests/unit/inningsLifecycle.test.js`
- `backend/database/migrations/005_demo_innings_limit.sql`
