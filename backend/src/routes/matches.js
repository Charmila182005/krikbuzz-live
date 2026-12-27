const express = require('express');
const { ipKeyGenerator, rateLimit } = require('express-rate-limit');
const { pool } = require('../config/db');
const { authenticate, requireRole } = require('../middleware/auth');
const { ensureMatch, deliverBall } = require('../services/matchService');
const { moderateChat, generateAskAnswer } = require('../ai/provider');
const { formatOvers, runRate } = require('../utils/score');
const { rankLeaderboard } = require('../utils/predictions');
const { scoreCompletedOver } = require('../services/predictionService');
const { generateCommentary } = require('../simulator/simulator');

module.exports = function createMatchRoutes(broadcast) {
  const router = express.Router();
  const chatLimiter = rateLimit({
    windowMs: 10000,
    limit: 5,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.user ? `user:${req.user.id}` : ipKeyGenerator(req.ip),
  });
  const askLimiter = rateLimit({
    windowMs: 10000,
    limit: 10,
    standardHeaders: true,
    legacyHeaders: false,
    keyGenerator: (req) => req.user ? `ask:user:${req.user.id}` : ipKeyGenerator(req.ip),
  });

  router.get('/', async (_req, res) => {
    try {
      await ensureMatch('demo');
      const result = await pool.query(
        `SELECT id,title,status,match_data,created_at,updated_at
         FROM matches
         ORDER BY created_at DESC`
      );
      res.json({ matches: result.rows });
    } catch {
      res.status(503).json({ error: 'Unable to list matches', database: 'unavailable' });
    }
  });

  router.get('/:id', async (req, res) => {
    try {
      await ensureMatch(req.params.id);
      const state = await pool.query(
        `SELECT s.cycle_id,mc.cycle_number,mc.status AS cycle_status
         FROM simulator_state s
         LEFT JOIN match_cycles mc ON mc.id=s.cycle_id
         WHERE s.match_id=$1`,
        [req.params.id]
      );
      const cycleId = state.rows[0]?.cycle_id || null;
      const [match, innings, recent] = await Promise.all([
        pool.query('SELECT * FROM matches WHERE id=$1', [req.params.id]),
        pool.query(
          `SELECT i.*
           FROM innings i
           WHERE i.match_id=$1 AND ($2::BIGINT IS NULL OR i.cycle_id=$2)
           ORDER BY i.innings_number`,
          [req.params.id, cycleId]
        ),
        pool.query(
          `SELECT * FROM balls
           WHERE match_id=$1 AND ($2::BIGINT IS NULL OR cycle_id=$2)
           ORDER BY seq DESC LIMIT 20`,
          [req.params.id, cycleId]
        ),
      ]);
      res.json({
        match: match.rows[0],
        cycle: cycleId ? {
          id: cycleId,
          cycle_number: state.rows[0].cycle_number,
          status: state.rows[0].cycle_status,
        } : null,
        innings: innings.rows,
        recentBalls: recent.rows.reverse(),
      });
    } catch {
      res.status(500).json({ error: 'Unable to load match' });
    }
  });

  router.get('/:id/balls', async (req, res) => {
    const sinceParam = req.query.since;
    if (sinceParam !== undefined && !/^\d+$/.test(String(sinceParam))) {
      return res.status(400).json({ error: 'since must be a non-negative integer' });
    }
    const since = sinceParam === undefined ? 0 : Number(sinceParam);
    if (!Number.isSafeInteger(since) || since < 0) {
      return res.status(400).json({ error: 'since must be a non-negative integer' });
    }
    try {
      const state = await pool.query(
        'SELECT cycle_id FROM simulator_state WHERE match_id=$1',
        [req.params.id]
      );
      const cycleId = state.rows[0]?.cycle_id || null;
      const result = await pool.query(
        `SELECT seq,cycle_id,innings,over_number,ball_number,runs,extras,legal,wicket,
                delivery_type,batter,bowler,created_at
         FROM balls
         WHERE match_id=$1 AND seq>$2
           AND ($3::BIGINT IS NULL OR cycle_id=$3)
         ORDER BY seq ASC`,
        [req.params.id, since, cycleId]
      );
      res.json({ balls: result.rows });
    } catch {
      res.status(503).json({ error: 'Unable to load balls', database: 'unavailable' });
    }
  });

  // A viewer request advances the demo match on Vercel, where persistent
  // background timers are not available. The transaction enforces a global
  // 2.8-second minimum between balls, even with multiple viewers/instances.
  router.post('/:id/tick', async (req, res) => {
    if (req.params.id !== 'demo') return res.status(404).json({ error: 'Match not found' });
    try {
      await ensureMatch('demo');
      const state = await pool.query('SELECT running FROM simulator_state WHERE match_id=$1', ['demo']);
      if (state.rows[0]?.running !== true) return res.json({ advanced: false, reason: 'paused' });
      const ball = await deliverBall('demo', null, 2800);
      if (ball && typeof broadcast === 'object' && typeof broadcast.broadcast === 'function') {
        broadcast.broadcast('demo', ball);
      }
      if (ball) await generateCommentary(ball, broadcast);
      return res.json({ advanced: Boolean(ball), ball: ball || null });
    } catch (error) {
      console.error('Demo tick failed:', error.message);
      return res.status(503).json({ error: 'Unable to advance demo match' });
    }
  });

  router.post('/:id/simulate', authenticate, requireRole('admin'), async (req, res) => {
    try {
      await ensureMatch(req.params.id);
      await pool.query('UPDATE simulator_state SET running=CASE WHEN running THEN FALSE ELSE TRUE END,updated_at=NOW() WHERE match_id=$1', [req.params.id]);
      const state = await pool.query('SELECT running FROM simulator_state WHERE match_id=$1', [req.params.id]);
      res.json({ matchId: req.params.id, running: state.rows[0].running });
    } catch {
      res.status(500).json({ error: 'Unable to control simulator' });
    }
  });

  router.post('/:id/predictions', authenticate, async (req, res) => {
    const { innings, over, bucket } = req.body;
    if (!Number.isInteger(Number(innings)) || Number(innings) < 1 || !Number.isInteger(Number(over)) || Number(over) < 1 || !['0-5', '6-10', '11+'].includes(bucket)) {
      return res.status(400).json({ error: 'Invalid prediction' });
    }
    try {
      const stateResult = await pool.query(
        `SELECT s.cycle_id,i.id AS innings_id,i.legal_balls,i.status
         FROM simulator_state s
         LEFT JOIN innings i ON i.match_id=s.match_id
           AND i.cycle_id=s.cycle_id AND i.innings_number=$2
         WHERE s.match_id=$1`,
        [req.params.id, Number(innings)]
      );
      const current = stateResult.rows[0];
      if (!current || !current.innings_id) return res.status(409).json({ error: 'Prediction round is closed' });
      const inning = await pool.query(
        'SELECT legal_balls,status FROM innings WHERE match_id=$1 AND cycle_id=$2 AND innings_number=$3',
        [req.params.id, current.cycle_id, Number(innings)]
      );
      if (!inning.rows[0] || inning.rows[0].status !== 'live') return res.status(409).json({ error: 'Prediction round is closed' });
      const currentOver = Math.floor(Number(inning.rows[0].legal_balls) / 6) + 1;
      if (Number(over) !== currentOver) return res.status(409).json({ error: 'Predictions lock when the over begins' });
      const ballCount = await pool.query(
        'SELECT COUNT(*) AS count FROM balls WHERE match_id=$1 AND cycle_id=$2 AND innings=$3 AND over_number=$4',
        [req.params.id, current.cycle_id, Number(innings), Number(over)]
      );
      if (Number(ballCount.rows[0].count) > 0) {
        return res.status(409).json({ error: 'Prediction round is locked because the over has started' });
      }
      await pool.query(
        'INSERT INTO predictions(match_id,cycle_id,user_id,innings,over_number,bucket) VALUES($1,$2,$3,$4,$5,$6)',
        [req.params.id, current.cycle_id, req.user.id, Number(innings), Number(over), bucket]
      );
      res.status(201).json({ innings: Number(innings), over: Number(over), bucket });
    } catch (error) {
      if (error.code === '23505') return res.status(409).json({ error: 'Prediction already submitted' });
      res.status(500).json({ error: 'Unable to save prediction' });
    }
  });

  router.get('/:id/predictions/me', authenticate, async (req, res) => {
    const state = await pool.query(
      'SELECT cycle_id FROM simulator_state WHERE match_id=$1',
      [req.params.id]
    );
    const cycleId = state.rows[0]?.cycle_id || null;
    if (cycleId === null) return res.json({ predictions: [] });
    const result = await pool.query(
      'SELECT cycle_id,innings,over_number,bucket,scored,scored_at,created_at FROM predictions WHERE match_id=$1 AND cycle_id=$2 AND user_id=$3 ORDER BY created_at DESC',
      [req.params.id, cycleId, req.user.id]
    );
    res.json({ predictions: result.rows });
  });

  router.get('/:id/leaderboard', async (req, res) => {
    const state = await pool.query(
      'SELECT cycle_id FROM simulator_state WHERE match_id=$1',
      [req.params.id]
    );
    const cycleId = state.rows[0]?.cycle_id || null;
    if (cycleId === null) return res.json({ leaderboard: [] });
    const result = await pool.query(
      `WITH cycle_scores AS (
         SELECT user_id,COALESCE(SUM(scored),0) AS points
         FROM predictions
         WHERE match_id=$1 AND cycle_id=$2 AND scored IS NOT NULL
         GROUP BY user_id
       )
       SELECT u.id,u.name,u.email,COALESCE(cs.points,0) AS points
       FROM users u
       LEFT JOIN cycle_scores cs ON cs.user_id=u.id
       WHERE u.role='fan'`,
      [req.params.id, cycleId]
    );
    const leaderboard = rankLeaderboard(result.rows);
    res.json({ leaderboard });
  });

  router.post('/:id/chat', authenticate, chatLimiter, async (req, res) => {
    const message = typeof req.body.text === 'string'
      ? req.body.text.trim()
      : typeof req.body.message === 'string'
        ? req.body.message.trim()
        : '';
    if (!message || message.length > 500) return res.status(400).json({ error: 'Message must be between 1 and 500 characters' });
    if (/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/.test(message)) {
      return res.status(400).json({ error: 'Message contains invalid characters' });
    }
    try {
      const match = await pool.query('SELECT id FROM matches WHERE id=$1', [req.params.id]);
      if (!match.rows[0]) return res.status(404).json({ error: 'Match not found' });
    } catch {
      return res.status(503).json({ error: 'Unable to validate match', database: 'unavailable' });
    }
    const moderation = await moderateChat(message);
    if (moderation.unavailable) return res.status(503).json({ error: 'Chat moderation unavailable; please try again' });
    if (!moderation.allowed) return res.status(422).json({ error: 'Message rejected by moderation policy' });
    try {
      const result = await pool.query(
        'INSERT INTO chat_messages(match_id,user_id,message) VALUES($1,$2,$3) RETURNING id,match_id,message,created_at',
        [req.params.id, req.user.id, message]
      );
      const userResult = await pool.query('SELECT name FROM users WHERE id=$1', [req.user.id]).catch(() => null);
      const chatMessage = {
        ...result.rows[0],
        user_id: req.user.id,
        user_name: userResult?.rows[0]?.name || 'Fan',
      };
      if (typeof broadcast === 'object' && broadcast.broadcastChat) broadcast.broadcastChat(req.params.id, chatMessage);
      res.status(201).json({ message: chatMessage });
    } catch {
      res.status(500).json({ error: 'Unable to save chat message' });
    }
  });

  router.get('/:id/chat', async (req, res) => {
    const result = await pool.query(
      `SELECT c.id,c.message,c.created_at,u.id AS user_id,u.name AS user_name
       FROM chat_messages c JOIN users u ON u.id=c.user_id
       WHERE c.match_id=$1 ORDER BY c.created_at DESC LIMIT 50`,
      [req.params.id]
    );
    res.json({ messages: result.rows.reverse() });
  });

  router.get('/:id/commentary', async (req, res) => {
    const state = await pool.query(
      'SELECT cycle_id FROM simulator_state WHERE match_id=$1',
      [req.params.id]
    );
    const cycleId = state.rows[0]?.cycle_id || null;
    const result = await pool.query(
      `SELECT c.id,c.ball_id,c.text,c.created_at,b.seq,b.runs,b.extras,b.wicket,b.delivery_type,b.innings,b.over_number,b.ball_number
       FROM commentary c JOIN balls b ON b.id=c.ball_id
       WHERE b.match_id=$1 AND ($2::BIGINT IS NULL OR b.cycle_id=$2)
       ORDER BY b.seq DESC LIMIT 30`,
      [req.params.id, cycleId]
    );
    res.json({ commentary: result.rows });
  });

  router.get('/:id/summary', async (req, res) => {
    try {
      const state = await pool.query(
        'SELECT cycle_id FROM simulator_state WHERE match_id=$1',
        [req.params.id]
      );
      const cycleId = state.rows[0]?.cycle_id || null;
      const result = cycleId
        ? await pool.query(
            `SELECT id, innings_number, highlights, created_at
             FROM innings_summaries
             WHERE match_id=$1 AND cycle_id=$2
             ORDER BY innings_number ASC`,
            [req.params.id, cycleId]
          )
        : { rows: [] };
      res.json({ summaries: result.rows });
    } catch {
      res.json({ summaries: [] });
    }
  });

  router.post('/:id/ask', authenticate, askLimiter, async (req, res) => {
    const question = typeof req.body.question === 'string' ? req.body.question.trim() : '';
    if (!question) return res.status(400).json({ error: 'Question is required' });
    if (question.length > 500) return res.status(400).json({ error: 'Question must be 500 characters or fewer' });
    try {
      const match = await pool.query('SELECT id FROM matches WHERE id=$1', [req.params.id]);
      if (!match.rows[0]) return res.status(404).json({ error: 'Match not found' });
      const state = await pool.query(
        'SELECT cycle_id FROM simulator_state WHERE match_id=$1',
        [req.params.id]
      );
      const cycleId = state.rows[0]?.cycle_id || null;
      const [innings, topBall, players, recentBalls] = await Promise.all([
        pool.query(
          'SELECT innings_number,runs,wickets,extras,legal_balls,status FROM innings WHERE match_id=$1 AND ($2::BIGINT IS NULL OR cycle_id=$2) ORDER BY innings_number',
          [req.params.id, cycleId]
        ),
        pool.query(
          `SELECT COALESCE(SUM(runs)+SUM(extras),0) AS max_runs,batter
           FROM balls
           WHERE match_id=$1 AND batter IS NOT NULL
             AND ($2::BIGINT IS NULL OR cycle_id=$2)
           GROUP BY batter
           ORDER BY max_runs DESC,batter ASC LIMIT 1`,
          [req.params.id, cycleId]
        ),
        pool.query('SELECT name,role FROM players WHERE match_id=$1 ORDER BY name LIMIT 25', [req.params.id]),
        pool.query(
          'SELECT seq,innings,over_number,ball_number,runs,extras,wicket,delivery_type,batter,bowler FROM balls WHERE match_id=$1 AND ($2::BIGINT IS NULL OR cycle_id=$2) ORDER BY seq DESC LIMIT 20',
          [req.params.id, cycleId]
        ),
      ]);
      const facts = {
        innings: innings.rows.map((row) => ({ ...row, overs: formatOvers(row.legal_balls), runRate: runRate(row.runs, row.legal_balls) })),
        topScorer: topBall.rows[0] || null,
        players: players.rows,
        recentBalls: recentBalls.rows,
      };
      const questionLower = question.toLowerCase();
      const asksKnownFact = /(score|run|wicket|batter|batting|bowler|bowling|top scorer|overs|run rate|player|innings)/.test(questionLower);
      if (!asksKnownFact) return res.status(422).json({ answer: 'I can only answer questions grounded in the stored match score, innings, or player data.' });
      const answer = await generateAskAnswer(question, facts);
      res.json({ answer });
    } catch {
      res.status(500).json({ error: 'Unable to answer question' });
    }
  });

  router.post('/:id/score-predictions', authenticate, requireRole('admin'), async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const innings = await client.query(
        `SELECT i.cycle_id,i.innings_number,i.legal_balls
         FROM innings i
         WHERE i.match_id=$1
         ORDER BY i.cycle_id,i.innings_number`,
        [req.params.id]
      );
      let scoredCount = 0;
      for (const inning of innings.rows) {
        const completedOvers = Math.floor(Number(inning.legal_balls) / 6);
        for (let over = 1; over <= completedOvers; over++) {
          const scored = await scoreCompletedOver(
            client,
            req.params.id,
            Number(inning.innings_number),
            over,
            Number(inning.cycle_id)
          );
          scoredCount += scored.length;
        }
      }
      await client.query('COMMIT');
      if (typeof broadcast === 'object' && broadcast.broadcastLeaderboard) {
        broadcast.broadcastLeaderboard(req.params.id);
      }
      res.json({ scored: true, scoredPredictions: scoredCount });
    } catch {
      await client.query('ROLLBACK');
      res.status(500).json({ error: 'Unable to score predictions' });
    } finally {
      client.release();
    }
  });

  return router;
};
