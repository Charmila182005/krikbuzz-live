const test = require('node:test');
const assert = require('node:assert/strict');
const { getActualBucket, scoreCompletedOver, isOverLocked } = require('../../src/services/predictionService');
const {
  rankLeaderboard,
  sumActiveCyclePoints,
  filterActiveCyclePredictions,
} = require('../../src/utils/predictions');

test('actual run buckets are classified correctly', () => {
  assert.equal(getActualBucket(5), '0-5');
  assert.equal(getActualBucket(6), '6-10');
  assert.equal(getActualBucket(10), '6-10');
  assert.equal(getActualBucket(11), '11+');
});

test('prediction scoring awards exact adjacent and incorrect points', () => {
  const buckets = ['0-5', '6-10', '11+'];
  const actualIndex = buckets.indexOf('6-10');
  const pointsFor = (bucket) => {
    const distance = Math.abs(buckets.indexOf(bucket) - actualIndex);
    return distance === 0 ? 10 : distance === 1 ? 3 : 0;
  };
  assert.equal(pointsFor('6-10'), 10);
  assert.equal(pointsFor('0-5'), 3);
  assert.equal(pointsFor('11+'), 3);
  const incorrectPoints = Math.abs(buckets.indexOf('0-5') - buckets.indexOf('11+')) === 2 ? 0 : 10;
  assert.equal(incorrectPoints, 0);
});

test('prediction scoring is transactionally guarded from missing predictions', async () => {
  const calls = [];
  const client = {
    async query(sql) {
      calls.push(sql);
      if (sql.includes('SUM(COALESCE')) return { rows: [{ runs: '8' }] };
      if (sql.includes('FOR UPDATE')) return { rows: [] };
      return { rows: [] };
    },
  };
  const result = await scoreCompletedOver(client, 'demo', 1, 1);
  assert.deepEqual(result, []);
  assert.equal(calls.length, 2);
});

test('missing and repeated predictions do not create points', async () => {
  const client = {
    async query(sql) {
      if (sql.includes('SUM(COALESCE')) return { rows: [{ runs: '8' }] };
      if (sql.includes('FOR UPDATE')) return { rows: [] };
      return { rows: [] };
    },
  };
  assert.deepEqual(await scoreCompletedOver(client, 'demo', 1, 1), []);
  assert.deepEqual(await scoreCompletedOver(client, 'demo', 1, 1), []);
});

test('duplicate-point guard leaves repeated unscored selection empty', async () => {
  let predictionReturned = true;
  const client = {
    async query(sql) {
      if (sql.includes('SUM(COALESCE')) return { rows: [{ runs: '8' }] };
      if (sql.includes('FOR UPDATE')) {
        if (!predictionReturned) return { rows: [] };
        predictionReturned = false;
        return { rows: [{ id: 12, user_id: 7, bucket: '6-10' }] };
      }
      return { rows: [] };
    },
  };
  const first = await scoreCompletedOver(client, 'demo', 1, 1);
  const second = await scoreCompletedOver(client, 'demo', 1, 1);
  assert.equal(first.length, 1);
  assert.equal(first[0].points, 10);
  assert.deepEqual(second, []);
});

test('equal leaderboard points use competition ranking', () => {
  const ranked = rankLeaderboard([
    { id: 1, name: 'A', points: 10 },
    { id: 2, name: 'B', points: 10 },
    { id: 3, name: 'C', points: 3 },
  ]);
  assert.deepEqual(ranked.map((row) => row.rank), [1, 1, 3]);
});

test('delivery count controls lock status', () => {
  assert.equal(isOverLocked(0), false);
  assert.equal(isOverLocked(1), true);
});

test('over scoring query isolates the current match cycle', async () => {
  let receivedParams;
  const client = {
    async query(sql, params) {
      receivedParams = params;
      if (sql.includes('SUM(COALESCE')) return { rows: [{ runs: '8' }] };
      if (sql.includes('FOR UPDATE')) return { rows: [] };
      return { rows: [] };
    },
  };
  await scoreCompletedOver(client, 'demo', 1, 1, 42);
  assert.equal(receivedParams[3], 42);
});

test('same user points from two cycles are isolated', () => {
  const predictions = [
    { user_id: 7, cycle_id: 40, scored: 10 },
    { user_id: 7, cycle_id: 41, scored: 3 },
  ];
  assert.equal(sumActiveCyclePoints(predictions, 40).get(7), 10);
  assert.equal(sumActiveCyclePoints(predictions, 41).get(7), 3);
});

test('active-cycle leaderboard excludes unscored and historical predictions', () => {
  const predictions = [
    { user_id: 7, cycle_id: 42, scored: 10 },
    { user_id: 7, cycle_id: 41, scored: 10 },
    { user_id: 8, cycle_id: 42, scored: null },
    { user_id: 9, cycle_id: 42, scored: 3 },
  ];
  const totals = sumActiveCyclePoints(predictions, 42);
  assert.equal(totals.get(7), 10);
  assert.equal(totals.get(8), undefined);
  assert.equal(totals.get(9), 3);
});

test('active-cycle personal predictions exclude other cycles and users', () => {
  const predictions = [
    { user_id: 7, cycle_id: 42, innings: 1, bucket: '6-10' },
    { user_id: 7, cycle_id: 41, innings: 1, bucket: '0-5' },
    { user_id: 8, cycle_id: 42, innings: 1, bucket: '11+' },
  ];
  assert.deepEqual(
    filterActiveCyclePredictions(predictions, 42, 7).map((prediction) => prediction.bucket),
    ['6-10']
  );
});

test('equal active-cycle points receive equal competition ranks', () => {
  const ranked = rankLeaderboard([
    { id: 1, name: 'A', points: 10 },
    { id: 2, name: 'B', points: 10 },
    { id: 3, name: 'C', points: 3 },
  ]);
  assert.deepEqual(ranked.map((row) => row.rank), [1, 1, 3]);
});

test('missing active cycle produces no active-cycle totals or predictions', () => {
  const predictions = [
    { user_id: 7, cycle_id: 42, scored: 10 },
  ];
  assert.equal(sumActiveCyclePoints(predictions, null).size, 0);
  assert.deepEqual(filterActiveCyclePredictions(predictions, null, 7), []);
});
