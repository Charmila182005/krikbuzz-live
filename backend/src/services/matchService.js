const { pool } = require('../config/db');
const { applyDelivery, formatOvers, runRate } = require('../utils/score');
const { scoreCompletedOver } = require('./predictionService');

function getNextDemoInnings(currentInnings) {
  const current = Number(currentInnings) || 1;
  if (current <= 1) {
    return { nextInnings: 2, reset: false };
  }
  return { nextInnings: 1, reset: true };
}

function getRestartedDemoInnings(inningRows) {
  const liveRows = (Array.isArray(inningRows) ? inningRows : [])
    .filter((row) => row.status === 'live' && Number(row.innings_number) <= 2);
  if (!liveRows.length) return 1;
  return Math.max(...liveRows.map((row) => Number(row.innings_number)));
}

function getDemoLifecycleState(inningRows) {
  const innings = Array.isArray(inningRows) ? inningRows : [];
  const first = innings.find((row) => Number(row.innings_number) === 1);
  const second = innings.find((row) => Number(row.innings_number) === 2);
  const firstEnded = Boolean(first) && (
    first.status === 'complete'
    || Number(first.wickets) >= T20_MAX_WICKETS
    || Number(first.legal_balls) >= T20_LEGAL_BALLS
  );
  if (!firstEnded) {
    return { nextInnings: 1, innings1Status: 'live', innings2Status: 'complete', cycleComplete: false };
  }

  if (!second) {
    return { nextInnings: 2, innings1Status: 'complete', innings2Status: 'live', cycleComplete: false };
  }

  const secondEnded = second.status === 'complete'
    || Number(second.wickets) >= T20_MAX_WICKETS
    || Number(second.legal_balls) >= T20_LEGAL_BALLS
    || Number(second.runs) >= Number(first.runs || 0) + 1;
  if (secondEnded) {
    return { nextInnings: 1, innings1Status: 'complete', innings2Status: 'complete', cycleComplete: true };
  }

  return { nextInnings: 2, innings1Status: 'complete', innings2Status: 'live', cycleComplete: false };
}

const T20_LEGAL_BALLS = 120;
const T20_MAX_WICKETS = 10;

function generateT20Delivery(random = Math.random) {
  const roll = random();
  const batter = roll < 0.28 ? 'Arjun Sharma' : 'Rahul Patel';
  if (roll < 0.28) return { runs: 0, extras: 0, legal: true, wicket: false, deliveryType: 'dot', batter, bowler: 'Mitchell Starc' };
  if (roll < 0.54) return { runs: 1, extras: 0, legal: true, wicket: false, deliveryType: 'normal', batter, bowler: 'Mitchell Starc' };
  if (roll < 0.64) return { runs: 2, extras: 0, legal: true, wicket: false, deliveryType: 'normal', batter, bowler: 'Pat Cummins' };
  if (roll < 0.66) return { runs: 3, extras: 0, legal: true, wicket: false, deliveryType: 'normal', batter, bowler: 'Pat Cummins' };
  if (roll < 0.78) return { runs: 4, extras: 0, legal: true, wicket: false, deliveryType: 'boundary', batter, bowler: 'Mitchell Starc' };
  if (roll < 0.84) return { runs: 6, extras: 0, legal: true, wicket: false, deliveryType: 'six', batter, bowler: 'Pat Cummins' };
  if (roll < 0.92) return { runs: 0, extras: 0, legal: true, wicket: true, deliveryType: 'wicket', batter, bowler: 'Mitchell Starc' };
  if (roll < 0.955) return { runs: 0, extras: 1, legal: false, wicket: false, deliveryType: 'wide', batter, bowler: 'Mitchell Starc' };
  if (roll < 0.970) return { runs: 0, extras: 1, legal: false, wicket: false, deliveryType: 'no-ball', batter, bowler: 'Pat Cummins' };
  if (roll < 0.985) return { runs: 0, extras: 1, legal: true, wicket: false, deliveryType: 'bye', batter, bowler: 'Mitchell Starc' };
  return { runs: 0, extras: 1, legal: true, wicket: false, deliveryType: 'leg-bye', batter, bowler: 'Pat Cummins' };
}

function calculateMatchResult(firstInnings, secondInnings) {
  if (!secondInnings) return null;
  const firstRuns = Number(firstInnings.runs) || 0;
  const secondRuns = Number(secondInnings.runs) || 0;
  if (secondRuns > firstRuns) {
    const wicketsRemaining = Math.max(0, 10 - (Number(secondInnings.wickets) || 0));
    return `India won by ${wicketsRemaining} wicket${wicketsRemaining === 1 ? '' : 's'}`;
  }
  if (secondRuns === firstRuns) return 'Match tied';
  return `Australia won by ${firstRuns - secondRuns} run${firstRuns - secondRuns === 1 ? '' : 's'}`;
}

function selectActiveCycle(cycles) {
  const liveCycles = (Array.isArray(cycles) ? cycles : [])
    .filter((cycle) => cycle.status === 'live' && !cycle.legacy);
  if (!liveCycles.length) return null;
  return liveCycles.sort((a, b) => Number(b.cycle_number) - Number(a.cycle_number))[0];
}

async function ensureMatch(matchId) {
  await pool.query(
    `INSERT INTO matches(id,title,status) VALUES($1,$2,'live')
     ON CONFLICT(id) DO NOTHING`,
    [matchId, matchId === 'demo' ? 'India vs Australia - Live Demo' : `Match ${matchId}`]
  );
  await pool.query(
    `INSERT INTO match_cycles(match_id,cycle_number,status,legacy)
     VALUES($1,1,'complete',TRUE)
     ON CONFLICT(match_id,cycle_number) DO NOTHING`,
    [matchId]
  );
  let activeCycle;
  if (matchId === 'demo') {
    const stateAndCycle = await pool.query(
      `SELECT mc.id,mc.cycle_number,mc.status,mc.legacy
       FROM simulator_state s
       JOIN match_cycles mc ON mc.id=s.cycle_id
       WHERE s.match_id=$1`,
      [matchId]
    );
    const candidate = stateAndCycle.rows[0];
    let corrupted = false;
    if (candidate) {
      corrupted = candidate.status !== 'live';
    }
    if (candidate && !corrupted) {
      activeCycle = candidate;
    } else {
      if (candidate) {
        await pool.query(
          "UPDATE match_cycles SET status='complete',updated_at=NOW() WHERE id=$1",
          [candidate.id]
        );
      }
      const nextCycle = await pool.query(
        `INSERT INTO match_cycles(match_id,cycle_number,status,legacy)
         SELECT $1::varchar,COALESCE(MAX(cycle_number),0)+1,'live',FALSE
         FROM match_cycles WHERE match_id=$1::varchar
         GROUP BY match_id
         ON CONFLICT(match_id,cycle_number) DO UPDATE SET status='live',updated_at=NOW()
         RETURNING id,cycle_number`,
        [matchId]
      );
      activeCycle = nextCycle.rows[0];
    }
  } else {
    const cycleResult = await pool.query(
      `SELECT id,cycle_number FROM match_cycles
       WHERE match_id=$1 ORDER BY cycle_number DESC LIMIT 1`,
      [matchId]
    );
    activeCycle = cycleResult.rows[0];
  }

  await pool.query(
    `INSERT INTO innings(match_id,cycle_id,innings_number,status)
     VALUES($1,$2,1,'live')
     ON CONFLICT(cycle_id,innings_number) DO NOTHING`,
    [matchId, activeCycle.id]
  );
  await pool.query(
    `INSERT INTO simulator_state(match_id,running,next_seq,next_innings)
     VALUES($1,FALSE,1,1) ON CONFLICT(match_id) DO NOTHING`,
    [matchId]
  );
  await pool.query(
    `UPDATE simulator_state s
     SET cycle_id=$2,
         next_seq=GREATEST(1,COALESCE((SELECT MAX(seq)+1 FROM balls b WHERE b.match_id=s.match_id),1)),
         next_innings=$3,
         updated_at=NOW()
     WHERE s.match_id=$1`,
    [matchId, activeCycle.id, 1]
  );
  if (matchId === 'demo') {
    await pool.query(
      `UPDATE match_cycles SET status='complete',updated_at=NOW()
       WHERE match_id=$1 AND legacy=FALSE AND status='live' AND id<>$2`,
      [matchId, activeCycle.id]
    );
    const inningsRows = await pool.query(
      'SELECT innings_number,runs,wickets,legal_balls,status FROM innings WHERE match_id=$1 AND cycle_id=$2 ORDER BY innings_number',
      [matchId, activeCycle.id]
    );
    const lifecycle = getDemoLifecycleState(inningsRows.rows);

    if (lifecycle.cycleComplete) {
      await pool.query(
        "UPDATE match_cycles SET status='complete',updated_at=NOW() WHERE id=$1",
        [activeCycle.id]
      );
      const nextCycle = await pool.query(
        `INSERT INTO match_cycles(match_id,cycle_number,status,legacy)
         SELECT match_id,COALESCE(MAX(cycle_number),0)+1,'live',FALSE
         FROM match_cycles WHERE match_id=$1
         GROUP BY match_id
         ON CONFLICT(match_id,cycle_number) DO UPDATE SET status='live',updated_at=NOW()
         RETURNING id,cycle_number`,
        [matchId]
      );
      activeCycle = nextCycle.rows[0];
      await pool.query(
        `INSERT INTO innings(match_id,cycle_id,innings_number,runs,wickets,extras,legal_balls,status)
         VALUES($1,$2,1,0,0,0,0,'live')
         ON CONFLICT(cycle_id,innings_number) DO NOTHING`,
        [matchId, activeCycle.id]
      );
      await pool.query(
        'UPDATE simulator_state SET cycle_id=$1,next_innings=1,updated_at=NOW() WHERE match_id=$2',
        [activeCycle.id, matchId]
      );
    } else {
      await pool.query(
        'UPDATE innings SET status=$1 WHERE match_id=$2 AND cycle_id=$3 AND innings_number=1',
        [lifecycle.innings1Status, matchId, activeCycle.id]
      );
      if (lifecycle.innings1Status === 'live') {
        await pool.query(
          "UPDATE innings SET status='complete' WHERE match_id=$1 AND cycle_id=$2 AND innings_number=2",
          [matchId, activeCycle.id]
        );
      } else {
        await pool.query(
          `INSERT INTO innings(match_id,cycle_id,innings_number,status)
           VALUES($1,$2,2,'live')
           ON CONFLICT(cycle_id,innings_number) DO UPDATE SET status=$3`,
          [matchId, activeCycle.id, lifecycle.innings2Status]
        );
      }
    }
    await pool.query(
      'UPDATE simulator_state SET next_innings=$1,updated_at=NOW() WHERE match_id=$2',
      [lifecycle.cycleComplete ? 1 : lifecycle.nextInnings, matchId]
    );
  } else {
    await pool.query(
      `UPDATE simulator_state s
       SET next_innings=COALESCE((
         SELECT i.innings_number FROM innings i
         WHERE i.match_id=s.match_id AND i.status='live'
         ORDER BY i.innings_number LIMIT 1
       ),1),updated_at=NOW()
       WHERE s.match_id=$1`,
      [matchId]
    );
  }
}

async function deliverBall(matchId, generated = null, minIntervalMs = 0) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT pg_advisory_xact_lock(hashtext($1))', [matchId]);
    const stateResult = await client.query(
      'SELECT cycle_id,next_seq,next_innings FROM simulator_state WHERE match_id=$1 FOR UPDATE',
      [matchId]
    );
    if (!stateResult.rows[0]) throw new Error('Simulator state missing');
    const state = stateResult.rows[0];
    // Vercel request-driven ticks: serialize callers and allow at most one
    // generated delivery per interval across all function instances.
    if (minIntervalMs > 0) {
      const latest = await client.query(
        'SELECT created_at FROM balls WHERE match_id=$1 ORDER BY seq DESC LIMIT 1',
        [matchId]
      );
      const lastAt = latest.rows[0]?.created_at ? new Date(latest.rows[0].created_at).getTime() : 0;
      if (lastAt && Date.now() - lastAt < minIntervalMs) {
        await client.query('COMMIT');
        return null;
      }
    }
    const seq = Number(state.next_seq);
    const inningsNumber = Number(state.next_innings);
    const cycleId = state.cycle_id ? Number(state.cycle_id) : null;

    const inningResult = await client.query(
      'SELECT * FROM innings WHERE match_id=$1 AND cycle_id=$2 AND innings_number=$3 FOR UPDATE',
      [matchId, cycleId, inningsNumber]
    );
    if (!inningResult.rows[0]) throw new Error('Innings missing');
    const inning = inningResult.rows[0];

    let ball = generated || generateT20Delivery();

    const legalBalls = Number(inning.legal_balls) + (ball.legal ? 1 : 0);
    const overNumber = Math.floor(Number(inning.legal_balls) / 6) + 1;
    const ballNumber = ball.legal
      ? (legalBalls % 6 || 6)
      : ((Number(inning.legal_balls) % 6) + 1);
    const runs = Number(ball.runs || 0);
    const extras = Number(ball.extras || 0);
    const wicket = Boolean(ball.wicket);

    const insert = await client.query(
      `INSERT INTO balls(match_id,cycle_id,innings,seq,over_number,ball_number,runs,extras,legal,wicket,delivery_type,batter,bowler)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *`,
      [matchId, cycleId, inningsNumber, seq, overNumber, ballNumber, runs, extras, ball.legal, wicket, ball.deliveryType, ball.batter, ball.bowler]
    );

    const score = applyDelivery(inning, { runs, extras, legal: ball.legal, wicket });
    await client.query(
      'UPDATE innings SET runs=$1,wickets=$2,extras=$3,legal_balls=$4 WHERE id=$5',
      [score.runs, score.wickets, score.extras, score.legal_balls, inning.id]
    );

    const nextLegalBalls = score.legal_balls;
    let nextInnings = inningsNumber;
    let nextCycleId = cycleId;
    let inningsComplete = nextLegalBalls >= T20_LEGAL_BALLS || score.wickets >= T20_MAX_WICKETS;
    if (inningsNumber === 2 && inningsComplete === false) {
      const firstInnings = await client.query(
        'SELECT runs,wickets,extras,legal_balls,status FROM innings WHERE match_id=$1 AND cycle_id=$2 AND innings_number=1',
        [matchId, cycleId]
      );
      const target = Number(firstInnings.rows[0]?.runs || 0) + 1;
      if (score.runs >= target) inningsComplete = true;
    }
    if (inningsComplete) {
      await client.query("UPDATE innings SET status='complete' WHERE id=$1", [inning.id]);
      if (matchId === 'demo') {
        if (inningsNumber === 1) {
          await client.query(
            `INSERT INTO innings(match_id,cycle_id,innings_number,status)
             VALUES($1,$2,2,'live')
             ON CONFLICT(cycle_id,innings_number) DO NOTHING`,
            [matchId, cycleId]
          );
          nextInnings = 2;
        } else {
          const innings = await client.query(
            'SELECT innings_number,runs,wickets,extras,legal_balls,status FROM innings WHERE match_id=$1 AND cycle_id=$2 ORDER BY innings_number',
            [matchId, cycleId]
          );
          const result = calculateMatchResult(innings.rows[0], score);
          await client.query(
            `UPDATE matches SET status='complete',match_data=$2,updated_at=NOW() WHERE id=$1`,
            [matchId, JSON.stringify({ result, format: 'T20', innings: innings.rows })]
          );
          await client.query(
            "UPDATE match_cycles SET status='complete',updated_at=NOW() WHERE id=$1",
            [cycleId]
          );
          const nextCycle = await client.query(
            `INSERT INTO match_cycles(match_id,cycle_number,status,legacy)
             SELECT match_id,COALESCE(MAX(cycle_number),1)+1,'live',FALSE
             FROM match_cycles WHERE match_id=$1
             GROUP BY match_id
             ON CONFLICT(match_id,cycle_number) DO UPDATE SET status='live',updated_at=NOW()
             RETURNING id,cycle_number`,
            [matchId]
          );
          nextCycleId = nextCycle.rows[0].id;
          await client.query(
            `INSERT INTO innings(match_id,cycle_id,innings_number,runs,wickets,extras,legal_balls,status)
             VALUES($1,$2,1,0,0,0,0,'live')
             ON CONFLICT(cycle_id,innings_number) DO NOTHING`,
            [matchId, nextCycleId]
          );
          await client.query(
            `UPDATE matches SET status='live',match_data=$2,updated_at=NOW() WHERE id=$1`,
            [matchId, JSON.stringify({ result: null, previous_result: result, format: 'T20' })]
          );
          nextInnings = 1;
        }
      } else if (inningsNumber === 1) {
        nextInnings = 2;
        await client.query(
          `INSERT INTO innings(match_id,cycle_id,innings_number,status) VALUES($1,$2,2,'live')
           ON CONFLICT(cycle_id,innings_number)
           DO NOTHING`,
          [matchId, cycleId]
        );
      } else {
        await client.query("UPDATE matches SET status='complete',updated_at=NOW() WHERE id=$1", [matchId]);
      }
    }

    await client.query(
      'UPDATE simulator_state SET cycle_id=$1,next_seq=$2,next_innings=$3,updated_at=NOW() WHERE match_id=$4',
      [nextCycleId, seq + 1, nextInnings, matchId]
    );
    const completedOver = score.legal_balls > 0 && score.legal_balls % 6 === 0
      ? score.legal_balls / 6
      : 0;
    const scoredPredictions = completedOver
      ? await scoreCompletedOver(client, matchId, inningsNumber, completedOver, cycleId)
      : [];
    await client.query('COMMIT');

    const row = insert.rows[0];
    row.score = {
      runs: score.runs,
      wickets: score.wickets,
      extras: score.extras,
      overs: formatOvers(score.legal_balls),
      run_rate: runRate(score.runs, score.legal_balls),
    };
    row.scored_predictions = scoredPredictions;
    return row;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

module.exports = {
  ensureMatch,
  deliverBall,
  generateT20Delivery,
  calculateMatchResult,
  getNextDemoInnings,
  getRestartedDemoInnings,
  getDemoLifecycleState,
  selectActiveCycle,
};
