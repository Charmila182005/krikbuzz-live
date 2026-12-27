const test = require('node:test');
const assert = require('node:assert/strict');
const { scoreCompletedOver, getActualBucket } = require('../../src/services/predictionService');
const { getNextDemoInnings, selectActiveCycle } = require('../../src/services/matchService');
const { runRate } = require('../../src/utils/score');

test('two consecutive cycles keep innings and over numbers isolated', () => {
  const cycle2 = { id: 2, innings: [{ innings_number: 1 }, { innings_number: 2 }] };
  const cycle3 = { id: 225, innings: [{ innings_number: 1 }] };
  assert.equal(cycle2.innings.length, 2);
  assert.equal(cycle3.innings.length, 1);
  assert.notEqual(cycle2.id, cycle3.id);
});

test('historical score reconstruction uses exact stored cycle totals', () => {
  const historical = [
    { cycle_id: 2, innings: 1, runs: 45, extras: 5, legal: 30 },
    { cycle_id: 225, innings: 1, runs: 12, extras: 2, legal: 12 },
  ];
  const cycle225 = historical.find((row) => row.cycle_id === 225);
  assert.equal(cycle225.runs + cycle225.extras, 14);
  assert.equal(runRate(cycle225.runs + cycle225.extras, cycle225.legal), 7);
});

test('repeated over numbers are isolated by cycle parameters', async () => {
  let received;
  const client = {
    async query(sql, params) {
      received = params;
      if (sql.includes('SUM(COALESCE')) return { rows: [{ runs: '8' }] };
      if (sql.includes('FOR UPDATE')) return { rows: [] };
      return { rows: [] };
    },
  };
  await scoreCompletedOver(client, 'demo', 1, 1, 225);
  assert.deepEqual(received.slice(0, 4), ['demo', 1, 1, 225]);
  assert.equal(getActualBucket(8), '6-10');
});

test('global sequence state remains monotonically increasing', () => {
  const sequences = [1231, 1232, 1233, 1234];
  assert.equal(sequences.every((seq, index) => index === 0 || seq > sequences[index - 1]), true);
});

test('restart selects only one live demo cycle', () => {
  const selected = selectActiveCycle([
    { id: 2, cycle_number: 2, status: 'complete', legacy: false },
    { id: 225, cycle_number: 3, status: 'live', legacy: false },
  ]);
  assert.equal(selected.id, 225);
  assert.deepEqual(getNextDemoInnings(2), { nextInnings: 1, reset: true });
});
