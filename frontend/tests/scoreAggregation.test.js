import test from 'node:test'
import assert from 'node:assert/strict'
import {
  aggregatePlayerScorecard,
  mergeDeliveryHistory,
  filterActiveInningsHistory,
} from '../src/scoreAggregation.js'

test('full active-innings history produces complete batting and bowling totals', () => {
  const deliveries = [
    { seq: 1, cycle_id: 42, innings: 1, runs: 4, extras: 0, legal: true, wicket: false, batter: 'Arjun', bowler: 'Mitchell', delivery_type: 'boundary' },
    { seq: 2, cycle_id: 42, innings: 1, runs: 1, extras: 0, legal: true, wicket: false, batter: 'Rahul', bowler: 'Mitchell', delivery_type: 'normal' },
    { seq: 3, cycle_id: 42, innings: 1, runs: 0, extras: 1, legal: false, wicket: false, batter: 'Rahul', bowler: 'Pat', delivery_type: 'wide' },
  ]
  const result = aggregatePlayerScorecard(deliveries, 42, 1)
  assert.deepEqual(result.batting.find((row) => row.name === 'Arjun'), {
    name: 'Arjun', runs: 4, balls: 1, fours: 1, sixes: 0,
  })
  assert.equal(result.bowling.find((row) => row.name === 'Mitchell').runs, 5)
  assert.equal(result.bowling.find((row) => row.name === 'Pat').runs, 1)
})

test('duplicate HTTP and WebSocket deliveries merge once by sequence', () => {
  const httpHistory = [
    { seq: 10, runs: 1 },
    { seq: 11, runs: 2 },
  ]
  const websocketOverlap = [
    { seq: 11, runs: 2, wicket: false },
    { seq: 12, runs: 4, wicket: false },
  ]
  const merged = mergeDeliveryHistory(httpHistory, websocketOverlap)
  assert.deepEqual(merged.map((ball) => ball.seq), [10, 11, 12])
  assert.equal(new Set(merged.map((ball) => ball.seq)).size, 3)
})

test('wide and no-ball extras are bowler-conceded but bye extras are not', () => {
  const deliveries = [
    { seq: 1, cycle_id: 42, innings: 1, runs: 0, extras: 1, legal: false, wicket: false, batter: 'A', bowler: 'Wider', delivery_type: 'wide' },
    { seq: 2, cycle_id: 42, innings: 1, runs: 0, extras: 1, legal: false, wicket: false, batter: 'A', bowler: 'NoBall', delivery_type: 'no-ball' },
    { seq: 3, cycle_id: 42, innings: 1, runs: 0, extras: 1, legal: true, wicket: false, batter: 'A', bowler: 'ByeBowler', delivery_type: 'bye' },
    { seq: 4, cycle_id: 42, innings: 1, runs: 0, extras: 1, legal: true, wicket: false, batter: 'A', bowler: 'LegByeBowler', delivery_type: 'leg-bye' },
  ]
  const result = aggregatePlayerScorecard(deliveries, 42, 1)
  assert.equal(result.bowling.find((row) => row.name === 'Wider').runs, 1)
  assert.equal(result.bowling.find((row) => row.name === 'NoBall').runs, 1)
  assert.equal(result.bowling.find((row) => row.name === 'ByeBowler').runs, 0)
  assert.equal(result.bowling.find((row) => row.name === 'LegByeBowler').runs, 0)
})

test('cycle and innings filtering prevents old-cycle mixing', () => {
  const deliveries = [
    { seq: 1, cycle_id: 41, innings: 1, batter: 'Old', bowler: 'OldBowler', runs: 20 },
    { seq: 2, cycle_id: 42, innings: 1, batter: 'Current', bowler: 'CurrentBowler', runs: 4 },
    { seq: 3, cycle_id: 42, innings: 2, batter: 'Second', bowler: 'SecondBowler', runs: 6 },
  ]
  const active = filterActiveInningsHistory(deliveries, 42, 1)
  assert.deepEqual(active.map((ball) => ball.seq), [2])
})
