function applyDelivery(score, ball) {
  const next = { ...score };
  next.runs = Number(next.runs || 0) + Number(ball.runs || 0) + Number(ball.extras || 0);
  next.wickets = Math.min(10, Number(next.wickets || 0) + (ball.wicket ? 1 : 0));
  next.extras = Number(next.extras || 0) + Number(ball.extras || 0);
  next.legal_balls = Number(next.legal_balls || 0) + (ball.legal ? 1 : 0);
  next.balls = next.legal_balls;
  return next;
}

function formatOvers(legalBalls) {
  return `${Math.floor(legalBalls / 6)}.${legalBalls % 6}`;
}

function runRate(runs, legalBalls) {
  const safeRuns = Number(runs);
  const safeBalls = Number(legalBalls);
  if (!Number.isFinite(safeRuns) || !Number.isFinite(safeBalls) || safeRuns < 0 || safeBalls <= 0) return 0;
  return Number(((safeRuns * 6) / safeBalls).toFixed(2));
}

module.exports = { applyDelivery, formatOvers, runRate };
