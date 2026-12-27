function getActualBucket(actualRuns) {
  const runs = Number(actualRuns) || 0;
  return runs <= 5 ? '0-5' : runs <= 10 ? '6-10' : '11+';
}

function isOverLocked(deliveryCount) {
  return Number(deliveryCount) > 0;
}

async function scoreCompletedOver(client, matchId, inningsNumber, completedOver, cycleId = null) {
  if (!completedOver || completedOver < 1) return [];

  const result = await client.query(
    `SELECT COALESCE(SUM(COALESCE(runs,0)+COALESCE(extras,0)),0) AS runs
     FROM balls
     WHERE match_id=$1 AND innings=$2 AND over_number=$3
       AND ($4::BIGINT IS NULL OR cycle_id=$4)`,
    [matchId, inningsNumber, completedOver, cycleId]
  );
  const actualRuns = Number(result.rows[0].runs);
  const actualBucket = getActualBucket(actualRuns);
  const predictions = await client.query(
    `SELECT id,user_id,bucket
     FROM predictions
     WHERE match_id=$1 AND innings=$2 AND over_number=$3 AND scored IS NULL
       AND ($4::BIGINT IS NULL OR cycle_id=$4)
     FOR UPDATE`,
    [matchId, inningsNumber, completedOver, cycleId]
  );

  const buckets = ['0-5', '6-10', '11+'];
  const scored = [];
  for (const prediction of predictions.rows) {
    const distance = Math.abs(buckets.indexOf(prediction.bucket) - buckets.indexOf(actualBucket));
    const points = distance === 0 ? 10 : distance === 1 ? 3 : 0;

    await client.query(
      'UPDATE predictions SET scored=$1,scored_at=NOW() WHERE id=$2 AND scored IS NULL',
      [points, prediction.id]
    );
    await client.query(
      `INSERT INTO prediction_scores(match_id,user_id,points)
       VALUES($1,$2,$3)
       ON CONFLICT(match_id,user_id)
       DO UPDATE SET points=prediction_scores.points+EXCLUDED.points,updated_at=NOW()`,
      [matchId, prediction.user_id, points]
    );
    scored.push({ predictionId: prediction.id, userId: prediction.user_id, actualBucket, actualRuns, points });
  }
  return scored;
}

module.exports = { getActualBucket, isOverLocked, scoreCompletedOver };
