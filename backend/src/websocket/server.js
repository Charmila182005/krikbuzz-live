const WebSocket = require('ws');
const { pool } = require('../config/db');

function parseWebSocketConnection(url) {
  const matchId = url.searchParams.get('matchId');
  const sinceParam = url.searchParams.get('since');
  if (!matchId || matchId.trim() !== matchId || matchId.length > 100) {
    return { error: 'matchId is required and must be valid' };
  }
  if (sinceParam === null || !/^\d+$/.test(sinceParam)) {
    return { error: 'since must be a non-negative integer' };
  }
  const since = Number(sinceParam);
  if (!Number.isSafeInteger(since) || since < 0) {
    return { error: 'since must be a non-negative integer' };
  }
  return { matchId, since };
}

function mergeReplayAndPending(replayRows, pendingRows, lastSequence) {
  const messages = new Map();
  for (const ball of replayRows) {
    const seq = Number(ball.seq);
    if (seq > lastSequence) messages.set(seq, { type: 'ball', seq, replay: true, ...ball });
  }
  for (const message of pendingRows) {
    if (Number(message.seq) > lastSequence && !messages.has(Number(message.seq))) {
      messages.set(Number(message.seq), message);
    }
  }
  return [...messages.values()].sort((a, b) => Number(a.seq) - Number(b.seq));
}

function createWebSocketServer(server, db = pool) {
  const wss = new WebSocket.Server({ noServer: true });
  const clients = new Map();

  server.on('upgrade', (request, socket, head) => {
    const url = new URL(request.url, 'http://localhost');
    if (url.pathname !== '/ws') return socket.destroy();
    wss.handleUpgrade(request, socket, head, (ws) => wss.emit('connection', ws, request));
  });

  wss.on('connection', async (ws, request) => {
    const url = new URL(request.url, 'http://localhost');
    const parsed = parseWebSocketConnection(url);
    if (parsed.error) {
      ws.close(1008, parsed.error);
      return;
    }
    const matchId = parsed.matchId;
    let since = parsed.since;

    try {
      const matchResult = await db.query('SELECT id FROM matches WHERE id=$1', [matchId]);
      if (!matchResult.rows[0]) {
        ws.close(1008, 'Invalid matchId');
        return;
      }
    } catch {
      ws.close(1011, 'Unable to validate matchId');
      return;
    }

    clients.set(ws, { matchId, since, replaying: true, pending: [] });

    ws.on('message', (raw) => {
      try {
        const message = JSON.parse(raw.toString());
        if (message.type === 'ping') ws.send(JSON.stringify({ type: 'pong' }));
      } catch {}
    });
    ws.on('close', () => clients.delete(ws));
    ws.on('error', () => clients.delete(ws));

    try {
      let cycleId = null;
      const cycleState = await db.query(
        'SELECT cycle_id FROM simulator_state WHERE match_id=$1',
        [matchId]
      );
      cycleId = cycleState.rows[0]?.cycle_id || null;
      const result = await db.query(
        `SELECT seq, innings, over_number, ball_number, runs, extras, legal, wicket,
                delivery_type, batter, bowler, created_at
         FROM balls
         WHERE match_id=$1 AND seq>$2
           AND ($3::BIGINT IS NULL OR cycle_id=$3)
         ORDER BY seq ASC`,
        [matchId, since, cycleId]
      );
      const state = clients.get(ws);
      if (!state) return;
      const replayRows = result.rows.map((ball) => ({
        type: 'ball',
        seq: Number(ball.seq),
        replay: true,
        replayed_at: new Date().toISOString(),
        ...ball,
      }));
      const pendingBeforeReplay = state.pending.splice(0);
      const ordered = mergeReplayAndPending(replayRows, pendingBeforeReplay, since);
      for (const message of ordered) {
        if (ws.readyState !== WebSocket.OPEN) return;
        ws.send(JSON.stringify(message));
        state.since = Number(message.seq);
      }
      state.replaying = false;
      const remainingPending = state.pending.splice(0).sort((a, b) => Number(a.seq) - Number(b.seq));
      for (const pending of remainingPending) {
        if (pending.seq > state.since && ws.readyState === WebSocket.OPEN) {
          ws.send(JSON.stringify(pending));
          state.since = pending.seq;
        }
      }
    } catch (error) {
      ws.send(JSON.stringify({ type: 'error', message: 'Unable to replay missed balls' }));
    }
  });

  function broadcast(matchId, ball) {
    const payload = JSON.stringify({ type: 'ball', seq: Number(ball.seq), replay: false, emitted_at: new Date().toISOString(), ...ball });
    for (const [ws, state] of clients) {
      if (ws.readyState === WebSocket.OPEN && state.matchId === matchId) {
        if (state.replaying) {
          state.pending.push({ type: 'ball', seq: Number(ball.seq), replay: false, emitted_at: new Date().toISOString(), ...ball });
        } else if (Number(ball.seq) > state.since) {
          ws.send(payload);
          state.since = Number(ball.seq);
        }
      }
    }
  }

  function broadcastChat(matchId, message) {
    const payload = JSON.stringify({ type: 'chat', matchId, ...message });
    for (const [ws, state] of clients) {
      if (ws.readyState === WebSocket.OPEN && state.matchId === matchId && !state.replaying) {
        ws.send(payload);
      }
    }
  }

  function broadcastCommentary(matchId, message) {
    const payload = JSON.stringify({ type: 'commentary', matchId, ...message });
    for (const [ws, state] of clients) {
      if (ws.readyState === WebSocket.OPEN && state.matchId === matchId && !state.replaying) {
        ws.send(payload);
      }
    }
  }

  function broadcastLeaderboard(matchId) {
    const payload = JSON.stringify({ type: 'leaderboard', matchId });
    for (const [ws, state] of clients) {
      if (ws.readyState === WebSocket.OPEN && state.matchId === matchId && !state.replaying) {
        ws.send(payload);
      }
    }
  }

  return { wss, broadcast, broadcastChat, broadcastCommentary, broadcastLeaderboard };
}

module.exports = { createWebSocketServer, parseWebSocketConnection, mergeReplayAndPending };
