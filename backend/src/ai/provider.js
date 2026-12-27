let openRouterRateLimited = false;

async function openRouterRequest(prompt) {
  if (openRouterRateLimited) {
    const error = new Error('OpenRouter daily rate limit reached');
    error.code = 'OPENROUTER_RATE_LIMITED';
    throw error;
  }

  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new Error('OPENROUTER_API_KEY is not configured');

  const url = process.env.OPENROUTER_API_URL
    || 'https://openrouter.ai/api/v1/chat/completions';

  const model = process.env.OPENROUTER_MODEL || 'openrouter/free';

  const response = await fetchWithTimeout(url, {
    method: 'POST',
    headers: {
      'Authorization': `Bearer ${key}`,
      'Content-Type': 'application/json',
      'HTTP-Referer': 'http://localhost:5173',
      'X-Title': 'Krikbuzz Live',
    },
    body: JSON.stringify({
      model,
      messages: [{ role: 'user', content: prompt }],
      temperature: 0.2,
    }),
  });

  if (!response.ok) {
    let body = '';
    try {
      body = await response.text();
    } catch {}

    if (response.status === 429) {
      openRouterRateLimited = true;
      console.warn(
        'OpenRouter daily quota exhausted. Using deterministic fallbacks.'
      );

      const error = new Error('OpenRouter daily rate limit reached');
      error.code = 'OPENROUTER_RATE_LIMITED';
      throw error;
    }

    console.error('OpenRouter HTTP error', {
      status: response.status,
      body: sanitizeProviderErrorBody(body),
    });

    throw new Error(`OpenRouter HTTP ${response.status}`);
  }

  const data = await response.json();
  const answer = data?.choices?.[0]?.message?.content;

  if (typeof answer !== 'string' || !answer.trim()) {
    throw new Error('OpenRouter returned an empty response');
  }

  return answer.trim();
}

async function moderateChat(text) {
  const abusive = /\b(abuse|idiot|stupid|hate|kill|moron|dumb)\b/i.test(text);

  if (abusive) return { allowed: false, unavailable: false };

  try {
    const answer = await openRouterRequest(
      `You are a strict chat moderation classifier.
Return exactly one word: allow or reject.
Reject abusive, hateful, threatening or harassing messages.
Message: ${String(text)}`
    );

    const normalized = answer.toLowerCase().replace(/["'.]/g, '').trim();

    if (normalized === 'allow') {
      return { allowed: true, unavailable: false };
    }

    if (normalized === 'reject') {
      return { allowed: false, unavailable: false };
    }

    return { allowed: false, unavailable: true };
  } catch (error) {
    console.error('OpenRouter moderation unavailable', {
      code: error?.code || error?.name || 'UNKNOWN',
    });

    return { allowed: false, unavailable: true };
  }
}

async function explainVerifiedData(question, facts) {
  try {
    return await openRouterRequest(
      `Explain only these verified facts. Do not invent numbers, names or events.
Question: ${question}
Verified facts: ${JSON.stringify(facts)}`
    );
  } catch {
    return JSON.stringify(facts);
  }
}

async function fetchWithTimeout(url, options, timeoutMs = 8000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function sanitizeProviderErrorBody(body) {
  const text = String(body || '')
    .replace(/OPENROUTER_API_KEY=[^\s&]+/gi, '[REDACTED]')
    .replace(/Bearer\s+\S+/gi, 'Bearer [REDACTED]')
    .replace(/sk-or-v1-[A-Za-z0-9_-]+/g, '[REDACTED]')
    .replace(/key=[^&\s]+/gi, 'key=[REDACTED]')
    .replace(/\s+/g, ' ')
    .trim();

  return text.length > 500
    ? `${text.slice(0, 500)}...`
    : text;
}

function fallbackBallCommentary(ball) {
  if (ball.wicket) {
    return `Wicket on ball ${ball.over_number}.${ball.ball_number}; ${ball.runs || 0} run(s), ${ball.extras || 0} extra(s).`;
  }

  if (ball.delivery_type === 'wide') {
    return `Wide ball recorded on ball ${ball.over_number}.${ball.ball_number}, with ${ball.extras || 0} extra(s).`;
  }

  if (ball.delivery_type === 'no-ball') {
    return `No-ball recorded on ball ${ball.over_number}.${ball.ball_number}, with ${ball.extras || 0} extra(s).`;
  }

  if (ball.delivery_type === 'bye' || ball.delivery_type === 'leg-bye') {
    return `${ball.extras || 0} ${ball.delivery_type}(s) recorded on ball ${ball.over_number}.${ball.ball_number}.`;
  }

  return `${ball.runs || 0} run(s) from ball ${ball.over_number}.${ball.ball_number}; ${ball.extras || 0} extra(s).`;
}

async function generateBallCommentary(ball) {
  const verified = {
    innings: ball.innings,
    over: ball.over_number,
    ball: ball.ball_number,
    runs: ball.runs,
    extras: ball.extras,
    wicket: ball.wicket,
    delivery: ball.delivery_type,
    batter: ball.batter,
    bowler: ball.bowler,
  };

  if (!process.env.OPENROUTER_API_KEY) {
    return fallbackBallCommentary(ball);
  }

  try {
    return await openRouterRequest(
      `Write one short cricket commentary line using only these verified fields.
Never add an event or player action not present.
Verified ball: ${JSON.stringify(verified)}`
    );
  } catch (error) {
    console.error('OpenRouter commentary unavailable', {
      code: error?.code || error?.name || 'UNKNOWN',
    });

    return fallbackBallCommentary(ball);
  }
}

async function generateAskAnswer(question, facts) {
  if (!process.env.OPENROUTER_API_KEY) {
    return resolveAskQuestion(question, facts);
  }

  try {
    return await openRouterRequest(
      `Answer only from these verified stored-match facts.
If the facts do not contain the answer, say that the information is unavailable.
Never invent names or statistics.
Question: ${question}
Verified facts: ${JSON.stringify(facts)}`
    );
  } catch {
    return resolveAskQuestion(question, facts);
  }
}

function resolveAskQuestion(question, facts) {
  const text = String(question || '').toLowerCase();
  const innings = Array.isArray(facts.innings) ? facts.innings : [];

  if (/top scorer/.test(text)) {
    return facts.topScorer?.batter
      ? `${facts.topScorer.batter} is the top scorer with ${facts.topScorer.max_runs} runs.`
      : 'The top scorer is unavailable in the stored data.';
  }

  if (!innings.length) {
    return 'The match information is unavailable in the stored data.';
  }

  const totalRuns = innings.reduce((sum, inning) => sum + Number(inning.runs || 0), 0);
  const totalWickets = innings.reduce((sum, inning) => sum + Number(inning.wickets || 0), 0);
  const totalBalls = innings.reduce((sum, inning) => sum + Number(inning.legal_balls || 0), 0);

  if (/total runs?|score|runs/.test(text)) {
    return `The stored total is ${totalRuns} runs.`;
  }

  if (/wicket/.test(text)) {
    return `The stored innings contain ${totalWickets} wickets.`;
  }

  if (/over|overs/.test(text)) {
    const completed = Math.floor(totalBalls / 6);
    const balls = totalBalls % 6;
    return `The stored data has ${completed}.${balls} overs across the active cycle.`;
  }

  if (/status|match status|live|completed/.test(text)) {
    const live = innings.some((inning) => inning.status === 'live');
    return live
      ? 'The active cycle is live.'
      : 'The active cycle is completed.';
  }

  return 'That information is unavailable in the stored match data.';
}

function deterministicInningsSummary(stats) {
  const runs = Number(stats?.runs) || 0;
  const wickets = Number(stats?.wickets) || 0;
  const legalBalls = Number(stats?.legal_balls) || 0;
  const overs = `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
  const boundaries = Number(stats?.boundaries) || 0;
  const extras = Number(stats?.extras) || 0;
  const topBatter = stats?.topBatter;
  const topBowler = stats?.topBowler;

  const h1 = `Innings ${stats?.innings_number || 1} finished at ${runs}/${wickets} in ${overs} overs.`;
  const h2 = `Recorded ${boundaries} boundaries and ${extras} extras.`;
  const h3 = topBatter
    ? `Top batter: ${topBatter.name} with ${topBatter.runs} runs.`
    : topBowler
      ? `Top bowler: ${topBowler.name} with ${topBowler.wickets} wicket(s).`
      : `Team total of ${runs} runs recorded.`;

  return [h1, h2, h3];
}

async function generateInningsSummary(stats) {
  const fallback = deterministicInningsSummary(stats);
  if (!process.env.OPENROUTER_API_KEY) return fallback;

  try {
    const answer = await openRouterRequest(
      `Summarize this completed cricket innings in exactly 3 short bullet points using ONLY these verified facts. Do not invent numbers or names.
Facts: ${JSON.stringify(stats)}`
    );
    const lines = answer
      .split(/\r?\n/)
      .map((line) => line.replace(/^[-*•\d.)\s]+/, '').trim())
      .filter(Boolean);
    if (lines.length >= 3) return lines.slice(0, 3);
    return fallback;
  } catch {
    return fallback;
  }
}

module.exports = {
  moderateChat,
  explainVerifiedData,
  generateBallCommentary,
  generateAskAnswer,
  resolveAskQuestion,
  fallbackBallCommentary,
  sanitizeProviderErrorBody,
  deterministicInningsSummary,
  generateInningsSummary,
};
