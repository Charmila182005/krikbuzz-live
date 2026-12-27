# Vercel live simulator update

## What changed
- Added `POST /api/matches/:id/tick` for the `demo` match.
- The endpoint checks that the simulator is enabled before advancing.
- `deliverBall()` accepts an optional minimum interval and checks the most recent persisted ball while holding the existing transaction-scoped advisory lock and simulator-state row lock. Concurrent viewers therefore cannot create multiple balls inside the same interval.
- The match page requests a tick every three seconds while it is visible and fetches persisted balls after each request. This database polling is the reliable synchronization path when HTTP and WebSocket requests land on different Vercel instances.

## Important limitation
This is request-driven, not a persistent background worker. The demo advances while at least one viewer keeps the match page visible and the simulator state is enabled. It does not generate balls continuously while nobody is viewing the page. Vercel Hobby cron schedules cannot provide a three-second persistent timer.

## Deployment
1. Keep production environment variables configured in Vercel; do not copy local `.env` files into this package.
2. Commit and push the updated source to the existing GitHub repository.
3. Deploy the `main` branch to the existing Vercel project.
4. Confirm `GET /api/health` returns database connected.
5. Open the match page and watch `GET /api/matches/demo/balls?since=<last-seq>`; the sequence should advance roughly every three seconds while the page is visible.
6. Open two match tabs and confirm the database sequence still advances no faster than one ball per minimum interval.

## Verification status
Source changes were made, but a full frontend build, backend test suite, and production deployment were not completed in this environment. Run the project tests and verify production before submission. Do not describe the live simulator as background-always-on.
