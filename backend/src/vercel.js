
const http = require('http');
const { app, wsBroadcast } = require('./server');
const { createWebSocketServer } = require('./websocket/server');

const server = http.createServer(app);
const wsServer = createWebSocketServer(server);

// Connect WebSocket broadcasts to the existing API routes.
wsBroadcast.broadcast = wsServer.broadcast;
wsBroadcast.broadcastChat = wsServer.broadcastChat;
wsBroadcast.broadcastCommentary = wsServer.broadcastCommentary;
wsBroadcast.broadcastLeaderboard = wsServer.broadcastLeaderboard;

module.exports = server;
