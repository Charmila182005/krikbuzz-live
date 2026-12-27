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
app.use(cors({ origin: process.env.FRONTEND_URL || 'http://localhost:5173' }));
app.use(express.json({ limit: '100kb' }));

app.get('/api/health', async (_req, res) => {
  try {
    await pool.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected' });
  } catch {
    res.status(503).json({ status: 'degraded', database: 'unavailable' });
  }
});

app.use('/api/auth', authRoutes);
const wsBroadcast = {};
app.use('/api/matches', createMatchRoutes(wsBroadcast));

async function migrate() {
  const migrationDir = path.join(__dirname, '..', 'database', 'migrations');
  const files = fs.readdirSync(migrationDir).filter((file) => file.endsWith('.sql')).sort();
  for (const file of files) {
    await pool.query(fs.readFileSync(path.join(migrationDir, file), 'utf8'));
  }
}

async function start() {
  try {
    await migrate();
  } catch (error) {
    console.error('Database migration failed:', error.message);
  }
  try {
    const adminPasswordHash = await bcrypt.hash(process.env.DEMO_ADMIN_PASSWORD || 'Admin@123', 12);
    await pool.query(
      `INSERT INTO users(name,email,password_hash,role)
       VALUES('Demo Admin','admin@krikbuzz.local',$1,'admin')
       ON CONFLICT(email) DO NOTHING`,
      [adminPasswordHash]
    );
  } catch (error) {
    console.error('Unable to seed demo admin:', error.message);
  }

  const server = http.createServer(app);
  const wsServer = createWebSocketServer(server);
  wsBroadcast.broadcast = wsServer.broadcast;
  wsBroadcast.broadcastChat = wsServer.broadcastChat;
  wsBroadcast.broadcastCommentary = wsServer.broadcastCommentary;
  wsBroadcast.broadcastLeaderboard = wsServer.broadcastLeaderboard;
  await startSimulator(wsServer);

  const port = Number(process.env.PORT || 4000);
  server.listen(port, () => console.log(`Krikbuzz Live backend listening on port ${port}`));
  return server;
}

if (require.main === module) start();

module.exports = { app, start };
