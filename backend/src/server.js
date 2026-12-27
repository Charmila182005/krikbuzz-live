
require('dotenv').config();

const http = require('http');
const express = require('express');
const cors = require('cors');
const fs = require('fs');
const path = require('path');
const bcrypt = require('bcryptjs');

const { pool } = require('./config/db');
const authRoutes = require('./routes/auth');
const createMatchRoutes = require('./routes/matches');
const { createWebSocketServer } = require('./websocket/server');
const { startSimulator } = require('./simulator/simulator');

const app = express();

app.use(
  cors({
    origin: process.env.FRONTEND_URL || 'http://localhost:5173',
  })
);

app.use(express.json({ limit: '100kb' }));

// Health check
app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');

    res.json({
      status: 'ok',
      database: 'connected',
    });
  } catch (error) {
    console.error('Health check failed:', error.message);

    res.status(503).json({
      status: 'degraded',
      database: 'unavailable',
    });
  }
});

// API routes
app.use('/api/auth', authRoutes);

const wsBroadcast = {};

app.use('/api/matches', createMatchRoutes(wsBroadcast));

// Run migrations only when explicitly enabled.
async function migrate() {
  const migrationDir = path.join(
    __dirname,
    '..',
    'database',
    'migrations'
  );

  const files = fs
    .readdirSync(migrationDir)
    .filter((file) => file.endsWith('.sql'))
    .sort();

  for (const file of files) {
    console.log(`Running migration: ${file}`);

    const sql = fs.readFileSync(
      path.join(migrationDir, file),
      'utf8'
    );

    await pool.query(sql);
  }
}

// Optional demo admin initialization.
async function seedDemoAdmin() {
  const password = process.env.DEMO_ADMIN_PASSWORD;

  if (!password) {
    console.log('Demo admin seeding skipped: no password configured.');
    return;
  }

  const passwordHash = await bcrypt.hash(password, 12);

  await pool.query(
    `INSERT INTO users(name, email, password_hash, role)
     VALUES('Demo Admin', 'admin@krikbuzz.local', $1, 'admin')
     ON CONFLICT(email) DO NOTHING`,
    [passwordHash]
  );

  console.log('Demo admin initialization checked.');
}

// Start backend
async function start() {
  // Verify database connectivity first.
  await pool.query('SELECT 1');
  console.log('Database connection successful.');

  // Migrations are disabled by default.
  if (process.env.RUN_MIGRATIONS === 'true') {
    console.log('Automatic migrations explicitly enabled.');

    await migrate();

    console.log('Database migrations completed.');
  } else {
    console.log('Automatic database migrations skipped.');
  }

  // Seed admin only when a password is configured.
  await seedDemoAdmin();

  const server = http.createServer(app);

  const wsServer = createWebSocketServer(server);

  wsBroadcast.broadcast = wsServer.broadcast;
  wsBroadcast.broadcastChat = wsServer.broadcastChat;
  wsBroadcast.broadcastCommentary = wsServer.broadcastCommentary;
  wsBroadcast.broadcastLeaderboard = wsServer.broadcastLeaderboard;

  // Start the cricket simulator.
  await startSimulator(wsServer);

  const port = Number(process.env.PORT || 4000);

  server.listen(port, () => {
    console.log(`Krikbuzz Live backend listening on port ${port}`);
  });

  return server;
}

if (require.main === module) {
  start().catch((error) => {
    console.error('Backend startup failed:', error.message);
    process.exit(1);
  });
}

module.exports = {
  app,
  start,
  wsBroadcast,
};
