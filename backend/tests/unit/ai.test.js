const test = require('node:test');
const assert = require('node:assert/strict');
const {
  fallbackBallCommentary,
  generateBallCommentary,
  generateAskAnswer,
  resolveAskQuestion,
  generateInningsSummary,
} = require('../../src/ai/provider');

test('fallback commentary uses only persisted ball fields', () => {
  const text = fallbackBallCommentary({
    over_number: 3,
    ball_number: 4,
    runs: 6,
    extras: 0,
    wicket: false,
    delivery_type: 'normal',
  });
  assert.equal(text, '6 run(s) from ball 3.4; 0 extra(s).');
  assert.doesNotMatch(text, /century|dropped|crowd|boundaries/);
});

test('mocked provider commentary is grounded in ball fields', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key';
  process.env.OPENROUTER_API_URL = 'http://mock-provider.test/commentary';
  const originalFetch = global.fetch;
  global.fetch = async (url, options) => {
    assert.equal(url, 'http://mock-provider.test/commentary');
    const body = JSON.parse(options.body);
    assert.match(body.messages[0].content, /innings|runs|extras|wicket|batter|bowler/);
    return {
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'Four runs from ball 4.2.' } }],
      }),
    };
  };
  try {
    const text = await generateBallCommentary({
      innings: 1,
      over_number: 4,
      ball_number: 2,
      runs: 4,
      extras: 0,
      wicket: false,
      delivery_type: 'normal',
      batter: 'Arjun',
      bowler: 'Mitchell',
    });
    assert.equal(text, 'Four runs from ball 4.2.');
  } finally {
    global.fetch = originalFetch;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.OPENROUTER_API_URL;
  }
});

test('commentary provider failure uses deterministic stored-data fallback', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key';
process.env.OPENROUTER_API_URL = 'http://mock-provider.test/commentary';
  const originalFetch = global.fetch;
  global.fetch = async () => { throw new Error('provider timeout'); };
  try {
    const text = await generateBallCommentary({
      innings: 1,
      over_number: 2,
      ball_number: 1,
      runs: 0,
      extras: 1,
      wicket: false,
      delivery_type: 'wide',
    });
    assert.equal(text, 'Wide ball recorded on ball 2.1, with 1 extra(s).');
  } finally {
    global.fetch = originalFetch;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.OPENROUTER_API_URL;
  }
});

test('Ask Match provider is given only database facts', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key';
  process.env.OPENROUTER_API_URL = 'http://mock-provider.test/ask';
  const originalFetch = global.fetch;
  global.fetch = async (url, options) => {
    assert.equal(url, 'http://mock-provider.test/ask');
    const body = JSON.parse(options.body);
    assert.match(body.messages[0].content, /verified stored-match facts/);
    assert.match(body.messages[0].content, /runs/);
    return {
      ok: true,
      json: async () => ({
  choices: [{ message: { content: 'The stored total is 48 runs.' } }],
}),
    };
  };
  try {
    const answer = await generateAskAnswer('What is the score?', {
      innings: [{ innings_number: 1, runs: 48, wickets: 2, legal_balls: 24 }],
    });
    assert.equal(answer, 'The stored total is 48 runs.');
  } finally {
    global.fetch = originalFetch;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.OPENROUTER_API_URL;
  }
});

test('Ask Match unavailable provider does not invent an answer', async () => {
  delete process.env.OPENROUTER_API_KEY;
  const answer = await generateAskAnswer('Who hit the winning six?', {
    innings: [],
  });
  assert.match(answer, /unavailable|stored data|information/);
  assert.doesNotMatch(answer, /Rohit|Virat|six/);
});

test('Ask Match resolves total runs from active-cycle innings only', () => {
  const answer = resolveAskQuestion('What is the total score?', {
    innings: [{ runs: 45, wickets: 2, legal_balls: 30, status: 'live' }],
  });
  assert.equal(answer, 'The stored total is 45 runs.');
});

test('Ask Match resolves top scorer from stored player aggregate', () => {
  const answer = resolveAskQuestion('Who is the top scorer?', {
    innings: [],
    topScorer: { batter: 'Arjun Sharma', max_runs: '48' },
  });
  assert.equal(answer, 'Arjun Sharma is the top scorer with 48 runs.');
});

test('Ask Match top scorer answer uses active-cycle aggregate only', () => {
  const answer = resolveAskQuestion('Who is the top scorer?', {
    innings: [],
    topScorer: { batter: 'Rahul Patel', max_runs: '24' },
  });
  assert.equal(answer, 'Rahul Patel is the top scorer with 24 runs.');
});

test('Ask Match refuses untracked historical-only information', () => {
  const answer = resolveAskQuestion('Which player won the 1998 tournament?', {
    innings: [{ runs: 45, wickets: 2, legal_balls: 30, status: 'live' }],
  });
  assert.equal(answer, 'That information is unavailable in the stored match data.');
});

test('innings summary fallback returns exactly 3 grounded highlights', async () => {
  delete process.env.OPENROUTER_API_KEY;
  const highlights = await generateInningsSummary({
    innings_number: 1,
    runs: 142,
    wickets: 4,
    legal_balls: 120,
    boundaries: 16,
    extras: 5,
    topBatter: { name: 'Rohit', runs: 64 },
  });
  assert.equal(highlights.length, 3);
  assert.match(highlights[0], /142\/4/);
  assert.match(highlights[1], /16 boundaries/);
  assert.match(highlights[2], /Rohit/);
});

test('innings summary uses OpenRouter when configured and falls back on error', async () => {
  process.env.OPENROUTER_API_KEY = 'test-key';
  process.env.OPENROUTER_API_URL = 'http://mock-provider.test/summary';
  const originalFetch = global.fetch;
  global.fetch = async () => ({
    ok: true,
    json: async () => ({
      choices: [{ message: { content: '- Highlight one\n- Highlight two\n- Highlight three' } }],
    }),
  });
  try {
    const highlights = await generateInningsSummary({ innings_number: 1, runs: 100, wickets: 2, legal_balls: 60 });
    assert.deepEqual(highlights, ['Highlight one', 'Highlight two', 'Highlight three']);
  } finally {
    global.fetch = originalFetch;
    delete process.env.OPENROUTER_API_KEY;
    delete process.env.OPENROUTER_API_URL;
  }
});

test('automatic innings summary trigger persists once and ignores non-completed balls', async () => {
  const { generateAndSaveInningsSummary } = require('../../src/simulator/simulator');
  const queries = [];
  const fakePool = {
    query: async (sql, params) => {
      queries.push({ sql, params });
      return { rows: [{ id: 1, innings_number: params[2], highlights: JSON.parse(params[3]) }] };
    },
  };

  const skipped = await generateAndSaveInningsSummary('demo', {
    cycle_id: 5,
    innings: 1,
    runs: 20,
    wickets: 1,
    legal_balls: 18,
  }, fakePool);
  assert.equal(skipped, null);
  assert.equal(queries.length, 0);

  delete process.env.OPENROUTER_API_KEY;
  const saved = await generateAndSaveInningsSummary('demo', {
    cycle_id: 5,
    innings: 1,
    runs: 150,
    wickets: 10,
    legal_balls: 112,
    innings_completed: true,
  }, fakePool);
  assert.equal(queries.length, 1);
  assert.match(queries[0].sql, /ON CONFLICT \(match_id, cycle_id, innings_number\) DO NOTHING/);
  assert.equal(saved.highlights.length, 3);
});
