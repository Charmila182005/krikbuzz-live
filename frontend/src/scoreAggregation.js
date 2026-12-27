export function mergeDeliveryHistory(existing, incoming) {
  const deliveries = new Map();
  for (const ball of [...(existing || []), ...(incoming || [])]) {
    if (!ball || ball.seq === undefined || ball.seq === null) continue;
    const seq = Number(ball.seq);
    if (!Number.isFinite(seq)) continue;
    deliveries.set(seq, { ...deliveries.get(seq), ...ball, seq });
  }
  return [...deliveries.values()].sort((a, b) => Number(a.seq) - Number(b.seq));
}

export function filterActiveInningsHistory(deliveries, cycleId, inningsNumber) {
  return (deliveries || []).filter((ball) => {
    if (cycleId !== null && cycleId !== undefined && ball.cycle_id !== undefined && Number(ball.cycle_id) !== Number(cycleId)) {
      return false;
    }
    return Number(ball.innings) === Number(inningsNumber);
  });
}

export function aggregatePlayerScorecard(deliveries, cycleId, inningsNumber) {
  const activeBalls = filterActiveInningsHistory(deliveries, cycleId, inningsNumber);
  const batting = [];
  const bowling = [];

  for (const ball of activeBalls) {
    if (ball.batter) {
      let player = batting.find((item) => item.name === ball.batter);
      if (!player) {
        player = { name: ball.batter, runs: 0, balls: 0, fours: 0, sixes: 0 };
        batting.push(player);
      }
      player.runs += Number(ball.runs || 0);
      if (ball.legal) player.balls += 1;
      if (Number(ball.runs) === 4) player.fours += 1;
      if (Number(ball.runs) === 6) player.sixes += 1;
    }

    if (ball.bowler) {
      let player = bowling.find((item) => item.name === ball.bowler);
      if (!player) {
        player = { name: ball.bowler, balls: 0, runs: 0, wickets: 0 };
        bowling.push(player);
      }
      player.runs += Number(ball.runs || 0);
      const type = ball.delivery_type;
      if (type === 'wide' || type === 'no-ball') {
        player.runs += Number(ball.extras || 0);
      }
      player.wickets += ball.wicket ? 1 : 0;
      if (ball.legal) player.balls += 1;
    }
  }

  return { batting, bowling };
}
