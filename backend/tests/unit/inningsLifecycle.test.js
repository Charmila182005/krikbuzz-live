const test = require('node:test');
const assert = require('node:assert/strict');
const {
  getNextDemoInnings,
  getRestartedDemoInnings,
  getDemoLifecycleState,
  selectActiveCycle,
  generateT20Delivery,
  calculateMatchResult,
} = require('../../src/services/matchService');
const { canStartSimulator } = require('../../src/simulator/simulator');

test('demo innings one advances to innings two', () => {
  assert.deepEqual(getNextDemoInnings(1), { nextInnings: 2, reset: false });
});

test('demo innings two cycles back to innings one instead of creating innings three', () => {
  assert.deepEqual(getNextDemoInnings(2), { nextInnings: 1, reset: true });
});

test('legacy demo innings above two do not create a third numbered lifecycle', () => {
  assert.deepEqual(getNextDemoInnings(7), { nextInnings: 1, reset: true });
  assert.deepEqual(getNextDemoInnings(8), { nextInnings: 1, reset: true });
});

test('simulator starts only once with one acquired advisory lock', () => {
  assert.equal(canStartSimulator(false, true), true);
  assert.equal(canStartSimulator(true, true), false);
  assert.equal(canStartSimulator(false, false), false);
});

test('backend restart ignores legacy innings above two', () => {
  assert.equal(getRestartedDemoInnings([
    { innings_number: 7, status: 'live' },
    { innings_number: 8, status: 'live' },
  ]), 1);
});

test('backend restart keeps the current bounded live innings', () => {
  assert.equal(getRestartedDemoInnings([
    { innings_number: 1, status: 'live' },
  ]), 1);
  assert.equal(getRestartedDemoInnings([
    { innings_number: 1, status: 'complete' },
    { innings_number: 2, status: 'live' },
  ]), 2);
});

test('exact live-state 10-wicket innings 1 transitions to live innings 2', () => {
  const lifecycle = getDemoLifecycleState([
    { innings_number: 1, runs: 157, wickets: 10, legal_balls: 107, status: 'live' },
    { innings_number: 2, runs: 0, wickets: 0, legal_balls: 0, status: 'live' },
  ]);
  assert.deepEqual(lifecycle, {
    nextInnings: 2,
    innings1Status: 'complete',
    innings2Status: 'live',
    cycleComplete: false,
  });
});

test('innings 1 at 120 legal balls ends before innings 2 is started', () => {
  const lifecycle = getDemoLifecycleState([
    { innings_number: 1, runs: 150, wickets: 4, legal_balls: 120, status: 'live' },
  ]);
  assert.equal(lifecycle.innings1Status, 'complete');
  assert.equal(lifecycle.innings2Status, 'live');
  assert.equal(lifecycle.nextInnings, 2);
  assert.equal(lifecycle.cycleComplete, false);
});

test('innings 2 cannot be live before innings 1 is complete', () => {
  const lifecycle = getDemoLifecycleState([
    { innings_number: 1, runs: 157, wickets: 3, legal_balls: 107, status: 'live' },
    { innings_number: 2, runs: 0, wickets: 0, legal_balls: 0, status: 'live' },
  ]);
  assert.equal(lifecycle.nextInnings, 1);
  assert.equal(lifecycle.innings1Status, 'live');
  assert.equal(lifecycle.innings2Status, 'complete');
  assert.equal(lifecycle.cycleComplete, false);
});

test('innings 2 10-wicket or 120-ball completion completes the cycle', () => {
  const tenWickets = getDemoLifecycleState([
    { innings_number: 1, runs: 157, wickets: 10, legal_balls: 107, status: 'complete' },
    { innings_number: 2, runs: 120, wickets: 10, legal_balls: 90, status: 'live' },
  ]);
  const legalBalls = getDemoLifecycleState([
    { innings_number: 1, runs: 157, wickets: 10, legal_balls: 107, status: 'complete' },
    { innings_number: 2, runs: 140, wickets: 4, legal_balls: 120, status: 'live' },
  ]);
  assert.equal(tenWickets.cycleComplete, true);
  assert.equal(legalBalls.cycleComplete, true);
  assert.equal(tenWickets.nextInnings, 1);
  assert.equal(legalBalls.nextInnings, 1);
});

test('only one highest-numbered live demo cycle is selected', () => {
  const selected = selectActiveCycle([
    { id: 2, cycle_number: 2, status: 'live', legacy: false },
    { id: 225, cycle_number: 3, status: 'live', legacy: false },
    { id: 1, cycle_number: 1, status: 'complete', legacy: true },
  ]);
  assert.equal(selected.cycle_number, 3);
});

test('completed demo cycles are not selected as active', () => {
  assert.equal(selectActiveCycle([
    { id: 2, cycle_number: 2, status: 'complete', legacy: false },
  ]), null);
});

test('T20 generator creates only legal delivery with normal cricket fields', () => {
  const ball = generateT20Delivery(() => 0.2);
  assert.equal(ball.runs, 0);
  assert.equal(ball.legal, true);
  assert.equal(ball.deliveryType, 'dot');
  assert.equal(typeof ball.batter, 'string');
  assert.equal(typeof ball.bowler, 'string');
});

test('T20 generator creates wides and no-balls as illegal extras', () => {
  const wide = generateT20Delivery(() => 0.94);
  const noBall = generateT20Delivery(() => 0.96);
  assert.equal(wide.deliveryType, 'wide');
  assert.equal(wide.legal, false);
  assert.equal(wide.extras, 1);
  assert.equal(noBall.deliveryType, 'no-ball');
  assert.equal(noBall.legal, false);
  assert.equal(noBall.extras, 1);
});

test('match result identifies win, loss and tie', () => {
  assert.equal(calculateMatchResult({ runs: 150 }, { runs: 151, wickets: 4 }), 'India won by 6 wickets');
  assert.equal(calculateMatchResult({ runs: 150 }, { runs: 140, wickets: 8 }), 'Australia won by 10 runs');
  assert.equal(calculateMatchResult({ runs: 150 }, { runs: 150, wickets: 8 }), 'Match tied');
});
