const { pool } = require('../config/db');
const { ensureMatch, deliverBall } = require('../services/matchService');
const { generateBallCommentary, generateInningsSummary } = require('../ai/provider');

let loopStarted = false;
let simulatorClient = null;

function canStartSimulator(alreadyStarted, advisoryLockAcquired) {
  return !alreadyStarted && advisoryLockAcquired;
}

function resetSimulatorLifecycleForTests() {
  loopStarted = false;
  if (simulatorClient) {
    simulatorClient.release();
    simulatorClient = null;
  }
}

async function startSimulator(wsServer) {
  const broadcast = typeof wsServer === 'function' ? wsServer : wsServer.broadcast;
  if (!canStartSimulator(loopStarted, true)) return;
  simulatorClient = await pool.connect();
  const lock = await simulatorClient.query("SELECT pg_try_advisory_lock(hashtext('krikbuzz-demo-simulator')) AS acquired");
  if (!lock.rows[0].acquired) {
    simulatorClient.release();
    simulatorClient = null;
    return;
  }
  loopStarted = true;
  await ensureMatch('demo');

  const tick = async () => {
    try {
      const result = await pool.query("SELECT running,status FROM simulator_state s JOIN matches m ON m.id=s.match_id WHERE s.match_id='demo'");
      if (result.rows[0]?.running !== true) return;
      const ball = await deliverBall('demo');
      broadcast('demo', ball);
      if (ball.scored_predictions?.length && wsServer?.broadcastLeaderboard) {
        wsServer.broadcastLeaderboard('demo');
      }
      queueMicrotask(() => generateCommentary(ball, wsServer));
      queueMicrotask(() => generateAndSaveInningsSummary('demo', ball, pool));
    } catch (error) {
      console.error('Simulator error:', error.message);
    }
  };
  setInterval(tick, 3000);
  await tick();
}

async function generateCommentary(ball, wsServer) {
  try {
    const text = await generateBallCommentary(ball);
    const inserted = await pool.query(
      'INSERT INTO commentary(ball_id,text) VALUES($1,$2) ON CONFLICT(ball_id) DO UPDATE SET text=EXCLUDED.text RETURNING id,ball_id,text',
      [ball.id, text]
    ).catch(() => null);
    if (inserted?.rows[0] && wsServer?.broadcastCommentary) {
      wsServer.broadcastCommentary('demo', { id: inserted.rows[0].id, ball_id: ball.id, seq: ball.seq, text: inserted.rows[0].text });
    }
  } catch {}
}

async function generateAndSaveInningsSummary(matchId, ball, dbPool = pool) {
  try {
    const completed = Boolean(
      ball?.innings_completed
      || ball?.cycle_completed
      || Number(ball?.wickets) >= 10
      || Number(ball?.legal_balls) >= 120
    );
    if (!completed || !ball?.cycle_id || !ball?.innings) return null;

    const highlights = await generateInningsSummary({
      innings_number: ball.innings,
      runs: ball.runs,
      wickets: ball.wickets,
      legal_balls: ball.legal_balls,
      boundaries: ball.boundaries || 0,
      extras: ball.extras || 0,
    });

    const inserted = await dbPool.query(
      `INSERT INTO innings_summaries (match_id, cycle_id, innings_number, highlights)
       VALUES ($1, $2, $3, $4::jsonb)
       ON CONFLICT (match_id, cycle_id, innings_number) DO NOTHING
       RETURNING id, innings_number, highlights`,
      [matchId, ball.cycle_id, ball.innings, JSON.stringify(highlights)]
    ).catch(() => null);

    return inserted?.rows?.[0] || null;
  } catch {
    return null;
  }
}

module.exports = { startSimulator, canStartSimulator, resetSimulatorLifecycleForTests, generateAndSaveInningsSummary, generateCommentary };
