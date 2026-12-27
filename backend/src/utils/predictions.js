function scorePrediction(predictedBucket, actualRuns) {
  const actualBucket = actualRuns <= 5 ? '0-5' : actualRuns <= 10 ? '6-10' : '11+';
  const buckets = ['0-5', '6-10', '11+'];
  const distance = Math.abs(buckets.indexOf(predictedBucket) - buckets.indexOf(actualBucket));
  return distance === 0 ? 10 : distance === 1 ? 3 : 0;
}

function rankLeaderboard(rows) {
  const sorted = [...rows].sort((a, b) =>
    Number(b.points) - Number(a.points) || String(a.name).localeCompare(String(b.name))
  );
  let previousPoints = null;
  let currentRank = 0;
  return sorted.map((row, index) => {
    const points = Number(row.points) || 0;
    if (points !== previousPoints) currentRank = index + 1;
    previousPoints = points;
    return { ...row, points, rank: currentRank };
  });
}

function sumActiveCyclePoints(predictions, activeCycleId) {
  const totals = new Map();
  for (const prediction of Array.isArray(predictions) ? predictions : []) {
    if (prediction.scored === null || prediction.scored === undefined) continue;
    if (activeCycleId !== null && activeCycleId !== undefined
      && Number(prediction.cycle_id) !== Number(activeCycleId)) continue;
    if (activeCycleId === null || activeCycleId === undefined) continue;
    const userId = Number(prediction.user_id);
    totals.set(userId, (totals.get(userId) || 0) + (Number(prediction.scored) || 0));
  }
  return totals;
}

function filterActiveCyclePredictions(predictions, activeCycleId, userId = null) {
  if (activeCycleId === null || activeCycleId === undefined) return [];
  return (Array.isArray(predictions) ? predictions : []).filter((prediction) =>
    Number(prediction.cycle_id) === Number(activeCycleId)
    && (userId === null || Number(prediction.user_id) === Number(userId))
  );
}

module.exports = {
  scorePrediction,
  rankLeaderboard,
  sumActiveCyclePoints,
  filterActiveCyclePredictions,
};
