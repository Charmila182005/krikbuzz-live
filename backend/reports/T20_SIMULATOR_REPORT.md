# T20 Simulator and Premium Dashboard Report

## Simulator changes

- Added T20 delivery generation with dots, singles, doubles, triples, boundaries, sixes, wickets, wides, no-balls, byes and leg-byes.
- T20 innings are limited to 120 legal balls or 10 wickets.
- Wides and no-balls are stored as illegal deliveries with one extra.
- Added first-innings to second-innings transition.
- Added second-innings target chase, match completion and result calculation.
- Added fresh live cycle creation after a completed match.
- Preserved all existing ball records and global sequence numbers.

## Cycle and scoreboard changes

- Match API now loads innings and balls only for the active simulator cycle.
- Ball endpoint filters by active cycle.
- Ask Match already uses the active cycle.
- Prediction and scoring use cycle IDs.
- Frontend scoreboard shows live/completed status, team identity, innings, overs and run rate.

## Frontend changes

- Updated dark navy identity, premium scoreboard, ball badges and responsive panel presentation.

## Verification

- Backend tests: 59 passed, 0 failed.
- Frontend build: passed, 17 modules transformed.
- Active cycle verification: one live cycle, one live innings row.
- Active innings at final check: 66 runs, 4 wickets, 3 extras, 43 legal balls.
- Global sequences: 2762 balls, 2762 unique sequences, no missing sequence numbers.

## Remaining limitations

- A complete live 20-over and second-innings match was not allowed to run for the full duration in this verification pass.
- Match completion and new-cycle creation are implemented and covered by focused result/lifecycle unit tests.
