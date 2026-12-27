const test = require('node:test');
const assert = require('node:assert/strict');
const { applyDelivery, formatOvers, runRate } = require('../../src/utils/score');
const { scorePrediction, rankLeaderboard } = require('../../src/utils/predictions');
const { isOverLocked } = require('../../src/services/predictionService');

test('dot ball changes only sequence and over state', () => {
  const result = applyDelivery({ runs: 10, wickets: 0, extras: 0, balls: 5, legal_balls: 5 }, { runs: 0, extras: 0, legal: true, wicket: false });
  assert.equal(result.runs, 10);
  assert.equal(result.legal_balls, 6);
});

test('wide is illegal and adds extras', () => {
  const result = applyDelivery({ runs: 10, wickets: 0, extras: 1, balls: 6, legal_balls: 6 }, { runs: 0, extras: 1, legal: false, wicket: false });
  assert.equal(result.runs, 11);
  assert.equal(result.extras, 2);
  assert.equal(result.legal_balls, 6);
});

test('wicket and run scoring', () => {
  const result = applyDelivery({ runs: 20, wickets: 0, extras: 0, balls: 12, legal_balls: 12 }, { runs: 4, extras: 0, legal: true, wicket: true });
  assert.equal(result.runs, 24);
  assert.equal(result.wickets, 1);
  assert.equal(formatOvers(13), '2.1');
  assert.equal(runRate(24, 13), 11.08);
});

test('prediction exact match scores 10', () => {
  assert.equal(scorePrediction('6-10', 8), 10);
});

test('prediction adjacent bucket scores 3', () => {
  assert.equal(scorePrediction('0-5', 8), 3);
  assert.equal(scorePrediction('11+', 8), 3);
});

test('prediction distant bucket scores 0', () => {
  assert.equal(scorePrediction('0-5', 12), 0);
});

test('wickets never exceed ten', () => {
  const result = applyDelivery({ runs: 100, wickets: 10, extras: 0, balls: 60, legal_balls: 60 }, { runs: 0, extras: 0, legal: true, wicket: true });
  assert.equal(result.wickets, 10);
});

test('cumulative legal balls across deliveries', () => {
  let score = { runs: 0, wickets: 0, extras: 0, legal_balls: 5 };
  score = applyDelivery(score, { runs: 4, extras: 0, legal: true, wicket: false });
  assert.equal(score.runs, 4);
  assert.equal(score.legal_balls, 6);
  assert.equal(formatOvers(score.legal_balls), '1.0');
});

test('illegal delivery does not add legal ball', () => {
  const score = applyDelivery(
    { runs: 4, wickets: 0, extras: 1, legal_balls: 5 },
    { runs: 0, extras: 1, legal: false, wicket: false }
  );
  assert.equal(score.runs, 5);
  assert.equal(score.extras, 2);
  assert.equal(score.legal_balls, 5);
});

test('run rate uses legal balls without an arbitrary run limit', () => {
  assert.equal(runRate(170, 1), 1020);
});

test('normal cricket run rates use legal balls', () => {
  assert.equal(runRate(30, 6), 30);
  assert.equal(runRate(10, 6), 10);
  assert.equal(runRate(24, 13), 11.08);
});

test('prediction exact bucket uses established 10 points', () => {
  assert.equal(scorePrediction('0-5', 5), 10);
});

test('prediction adjacent bucket uses established 3 points', () => {
  assert.equal(scorePrediction('0-5', 8), 3);
  assert.equal(scorePrediction('11+', 8), 3);
});

test('prediction distant bucket scores 0', () => {
  assert.equal(scorePrediction('0-5', 12), 0);
});

test('leaderboard equal points receive equal rank', () => {
  const ranked = rankLeaderboard([
    { id: 1, name: 'Zara', points: 10 },
    { id: 2, name: 'Asha', points: 10 },
    { id: 3, name: 'Mira', points: 3 },
  ]);
  assert.equal(ranked[0].rank, 1);
  assert.equal(ranked[1].rank, 1);
  assert.equal(ranked[2].rank, 3);
});

test('prediction locks after one delivery starts the over', () => {
  assert.equal(isOverLocked(0), false);
  assert.equal(isOverLocked(1), true);
});

test('T20 20 overs is 120 legal balls', () => {
  assert.equal(formatOvers(120), '20.0');
});

test('illegal deliveries never reduce or add T20 overs', () => {
  let score = { runs: 12, wickets: 0, extras: 1, legal_balls: 119 };
  score = applyDelivery(score, { runs: 0, extras: 1, legal: false, wicket: false });
  assert.equal(score.legal_balls, 119);
  assert.equal(formatOvers(score.legal_balls), '19.5');
  score = applyDelivery(score, { runs: 1, extras: 0, legal: true, wicket: false });
  assert.equal(score.legal_balls, 120);
  assert.equal(formatOvers(score.legal_balls), '20.0');
});
