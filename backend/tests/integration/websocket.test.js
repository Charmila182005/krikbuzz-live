const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('http');
const WebSocket = require('ws');
const {
  createWebSocketServer,
  parseWebSocketConnection,
  mergeReplayAndPending,
} = require('../../src/websocket/server');

function openServer(db) {
  const server = http.createServer();
  const wsServer = createWebSocketServer(server, db);
  return new Promise((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      resolve({ server, wsServer, port: server.address().port });
    });
  });
}

function connect(port, matchId = 'demo', since = 0) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?matchId=${encodeURIComponent(matchId)}&since=${since}`);
  return ws;
}

async function closeHarness(harness, sockets) {
  const closed = sockets
    .filter((ws) => ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)
    .map((ws) => new Promise((resolve) => {
      if (ws.readyState === WebSocket.CLOSED) return resolve();
      ws.once('close', resolve);
      ws.close();
    }));
  await Promise.all(closed);
  await new Promise((resolve) => harness.server.close(resolve));
}

test('WebSocket connection parameters reject invalid match and sequence values', () => {
  assert.equal(parseWebSocketConnection(new URL('http://localhost/ws?matchId=&since=0')).error, 'matchId is required and must be valid');
  assert.equal(parseWebSocketConnection(new URL('http://localhost/ws?matchId=demo&since=-1')).error, 'since must be a non-negative integer');
  assert.equal(parseWebSocketConnection(new URL('http://localhost/ws?matchId=demo&since=abc')).error, 'since must be a non-negative integer');
  assert.deepEqual(parseWebSocketConnection(new URL('http://localhost/ws?matchId=demo&since=10')), { matchId: 'demo', since: 10 });
});

test('replay rows and pending live balls merge once in sequence', () => {
  const replay = [
    { seq: 5, innings: 1, runs: 1 },
    { seq: 6, innings: 1, runs: 2 },
  ];
  const pending = [
    { type: 'ball', seq: 7, replay: false },
    { type: 'ball', seq: 6, replay: false },
  ];
  const merged = mergeReplayAndPending(replay, pending, 4);
  assert.deepEqual(merged.map((message) => message.seq), [5, 6, 7]);
  assert.equal(merged.filter((message) => message.seq === 6).length, 1);
});

test('initial connection replays missed balls and delivers later live balls', async () => {
  const db = {
    async query(sql, params) {
      if (sql.includes('SELECT id FROM matches')) {
        return { rows: params[0] === 'demo' ? [{ id: 'demo' }] : [] };
      }
      return {
        rows: [
          { seq: 5, innings: 1, runs: 1, extras: 0, legal: true, wicket: false },
          { seq: 6, innings: 1, runs: 2, extras: 0, legal: true, wicket: false },
        ],
      };
    },
  };
  const harness = await openServer(db);
  const ws = connect(harness.port, 'demo', 4);
  const messages = [];
  ws.on('message', (raw) => messages.push(JSON.parse(raw.toString())));
  await new Promise((resolve) => ws.once('open', resolve));
  await new Promise((resolve) => setTimeout(resolve, 50));
  harness.wsServer.broadcast('demo', { seq: 7, innings: 1, runs: 4, extras: 0, legal: true, wicket: false });
  await new Promise((resolve) => setTimeout(resolve, 50));
  const balls = messages.filter((message) => message.type === 'ball');
  assert.deepEqual(balls.map((message) => message.seq), [5, 6, 7]);
  assert.equal(new Set(balls.map((message) => message.seq)).size, balls.length);
  await closeHarness(harness, [ws]);
});

test('a live ball arriving during replay is delivered after replay once', async () => {
  let replayResolve;
  const replayPromise = new Promise((resolve) => { replayResolve = resolve; });
  const db = {
    async query(sql, params) {
      if (sql.includes('SELECT id FROM matches')) {
        return { rows: [{ id: params[0] }] };
      }
      return replayPromise;
    },
  };
  const harness = await openServer(db);
  const ws = connect(harness.port, 'demo', 4);
  const messages = [];
  ws.on('message', (raw) => messages.push(JSON.parse(raw.toString())));
  await new Promise((resolve) => ws.once('open', resolve));
  await new Promise((resolve) => setTimeout(resolve, 20));
  harness.wsServer.broadcast('demo', { seq: 7, innings: 1, runs: 6, extras: 0, legal: true, wicket: false });
  replayResolve({
    rows: [
      { seq: 5, innings: 1, runs: 1, extras: 0, legal: true, wicket: false },
      { seq: 6, innings: 1, runs: 2, extras: 0, legal: true, wicket: false },
    ],
  });
  await new Promise((resolve) => setTimeout(resolve, 80));
  const balls = messages.filter((message) => message.type === 'ball');
  assert.deepEqual(balls.map((message) => message.seq), [5, 6, 7]);
  await closeHarness(harness, [ws]);
});

test('multiple clients receive the same live ball once', async () => {
  const db = {
    async query(sql, params) {
      if (sql.includes('SELECT id FROM matches')) return { rows: [{ id: params[0] }] };
      return { rows: [] };
    },
  };
  const harness = await openServer(db);
  const sockets = [connect(harness.port), connect(harness.port), connect(harness.port)];
  const received = [[], [], []];
  for (let i = 0; i < sockets.length; i++) {
    sockets[i].on('message', (raw) => {
      const message = JSON.parse(raw.toString());
      if (message.type === 'ball') received[i].push(message.seq);
    });
  }
  await Promise.all(sockets.map((ws) => new Promise((resolve) => ws.once('open', resolve))));
  await new Promise((resolve) => setTimeout(resolve, 30));
  harness.wsServer.broadcast('demo', { seq: 41, innings: 2, runs: 4, extras: 0, legal: true, wicket: false });
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.deepEqual(received, [[41], [41], [41]]);
  await closeHarness(harness, sockets);
});

test('invalid match ID closes with policy violation', async () => {
  const db = {
    async query(sql) {
      if (sql.includes('SELECT id FROM matches')) return { rows: [] };
      return { rows: [] };
    },
  };
  const harness = await openServer(db);
  const ws = connect(harness.port, 'missing', 0);
  const closeResult = await new Promise((resolve) => {
    ws.once('close', (code, reason) => resolve({ code, reason: reason.toString() }));
  });
  assert.equal(closeResult.code, 1008);
  assert.equal(closeResult.reason, 'Invalid matchId');
  await closeHarness(harness, [ws]);
});

test('malformed sequence closes safely', async () => {
  const db = { async query() { return { rows: [{ id: 'demo' }] }; } };
  const harness = await openServer(db);
  const ws = new WebSocket(`ws://127.0.0.1:${harness.port}/ws?matchId=demo&since=bad`);
  const closeResult = await new Promise((resolve) => {
    ws.once('close', (code, reason) => resolve({ code, reason: reason.toString() }));
  });
  assert.equal(closeResult.code, 1008);
  await closeHarness(harness, [ws]);
});

test('accepted chat is broadcast once with the fan name to two clients', async () => {
  const db = {
    async query(sql, params) {
      if (sql.includes('SELECT id FROM matches')) return { rows: [{ id: params[0] }] };
      return { rows: [] };
    },
  };
  const harness = await openServer(db);
  const sockets = [connect(harness.port), connect(harness.port)];
  const received = [[], []];
  for (let i = 0; i < sockets.length; i++) {
    sockets[i].on('message', (raw) => {
      const message = JSON.parse(raw.toString());
      if (message.type === 'chat') received[i].push({ id: message.id, user_name: message.user_name });
    });
  }
  await Promise.all(sockets.map((ws) => new Promise((resolve) => ws.once('open', resolve))));
  await new Promise((resolve) => setTimeout(resolve, 30));
  harness.wsServer.broadcastChat('demo', { id: 501, matchId: 'demo', message: 'Great match', user_name: 'Verified Fan' });
  await new Promise((resolve) => setTimeout(resolve, 50));
  assert.deepEqual(received, [
    [{ id: 501, user_name: 'Verified Fan' }],
    [{ id: 501, user_name: 'Verified Fan' }],
  ]);
  await closeHarness(harness, sockets);
});
