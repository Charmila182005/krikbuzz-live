const test = require('node:test');
const assert = require('node:assert/strict');
const { app } = require('../../src/server');

test('health route responds without starting the server', async () => {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const port = server.address().port;
  const response = await fetch(`http://127.0.0.1:${port}/api/health`);
  assert.ok([200, 503].includes(response.status));
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});

test('public matches route is mounted and includes database response shape', async () => {
  const server = app.listen(0);
  await new Promise((resolve) => server.once('listening', resolve));
  const port = server.address().port;
  const response = await fetch(`http://127.0.0.1:${port}/api/matches`);
  assert.ok([200, 503].includes(response.status));
  const body = await response.json();
  if (response.status === 200) {
    assert.ok(Array.isArray(body.matches));
  } else {
    assert.equal(body.database, 'unavailable');
  }
  await new Promise((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
});
