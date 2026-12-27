CREATE TABLE IF NOT EXISTS match_cycles (
  id BIGSERIAL PRIMARY KEY,
  match_id VARCHAR(100) NOT NULL REFERENCES matches(id) ON DELETE CASCADE,
  cycle_number INTEGER NOT NULL CHECK (cycle_number > 0),
  status VARCHAR(20) NOT NULL DEFAULT 'live',
  legacy BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(match_id, cycle_number)
);

ALTER TABLE innings ADD COLUMN IF NOT EXISTS cycle_id BIGINT;
ALTER TABLE balls ADD COLUMN IF NOT EXISTS cycle_id BIGINT;
ALTER TABLE predictions ADD COLUMN IF NOT EXISTS cycle_id BIGINT;
ALTER TABLE simulator_state ADD COLUMN IF NOT EXISTS cycle_id BIGINT;

INSERT INTO match_cycles(match_id, cycle_number, status, legacy)
SELECT DISTINCT i.match_id, 1, 'complete', TRUE
FROM innings i
ON CONFLICT(match_id, cycle_number) DO NOTHING;

INSERT INTO match_cycles(match_id, cycle_number, status, legacy)
SELECT DISTINCT b.match_id, 1, 'complete', TRUE
FROM balls b
WHERE NOT EXISTS (
  SELECT 1 FROM match_cycles mc
  WHERE mc.match_id=b.match_id AND mc.cycle_number=1
)
ON CONFLICT(match_id, cycle_number) DO NOTHING;

UPDATE innings i
SET cycle_id=mc.id
FROM match_cycles mc
WHERE i.cycle_id IS NULL
  AND mc.match_id=i.match_id
  AND mc.cycle_number=1;

UPDATE balls b
SET cycle_id=mc.id
FROM match_cycles mc
WHERE b.cycle_id IS NULL
  AND mc.match_id=b.match_id
  AND mc.cycle_number=1;

UPDATE predictions p
SET cycle_id=mc.id
FROM match_cycles mc
WHERE p.cycle_id IS NULL
  AND mc.match_id=p.match_id
  AND mc.cycle_number=1;

INSERT INTO match_cycles(match_id, cycle_number, status, legacy)
SELECT 'demo', 2, 'live', FALSE
WHERE EXISTS (SELECT 1 FROM matches WHERE id='demo')
ON CONFLICT(match_id, cycle_number) DO NOTHING;

DO $$ BEGIN
  ALTER TABLE innings ADD CONSTRAINT innings_cycle_id_fkey FOREIGN KEY(cycle_id) REFERENCES match_cycles(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE balls ADD CONSTRAINT balls_cycle_id_fkey FOREIGN KEY(cycle_id) REFERENCES match_cycles(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE predictions ADD CONSTRAINT predictions_cycle_id_fkey FOREIGN KEY(cycle_id) REFERENCES match_cycles(id) ON DELETE CASCADE;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE simulator_state ADD CONSTRAINT simulator_state_cycle_id_fkey FOREIGN KEY(cycle_id) REFERENCES match_cycles(id) ON DELETE SET NULL;
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE innings DROP CONSTRAINT IF EXISTS innings_match_id_innings_number_key;
ALTER TABLE innings DROP CONSTRAINT IF EXISTS innings_cycle_innings_unique;
ALTER TABLE innings ADD CONSTRAINT innings_cycle_innings_unique UNIQUE(cycle_id, innings_number);

ALTER TABLE predictions DROP CONSTRAINT IF EXISTS predictions_match_id_user_id_innings_over_number_key;
ALTER TABLE predictions DROP CONSTRAINT IF EXISTS predictions_cycle_user_over_unique;
ALTER TABLE predictions ADD CONSTRAINT predictions_cycle_user_over_unique UNIQUE(cycle_id, user_id, innings, over_number);

CREATE INDEX IF NOT EXISTS balls_cycle_innings_over_idx
ON balls(match_id, cycle_id, innings, over_number, seq);
CREATE INDEX IF NOT EXISTS innings_cycle_status_idx
ON innings(match_id, cycle_id, innings_number, status);
CREATE INDEX IF NOT EXISTS predictions_cycle_over_idx
ON predictions(match_id, cycle_id, innings, over_number);

-- Recovery: preserve existing live/complete rows, but stop any legacy live row above
-- innings 2 from being used. Create a fresh active cycle for future demo deliveries.
UPDATE innings i
SET status='complete'
WHERE i.match_id='demo'
  AND i.status='live';

UPDATE match_cycles mc
SET status='live', legacy=FALSE, updated_at=NOW()
WHERE mc.match_id='demo' AND mc.cycle_number=2;

INSERT INTO innings(match_id, cycle_id, innings_number, runs,wickets,extras,legal_balls,status)
SELECT 'demo', mc.id, 1, 0,0,0,0,'live'
FROM match_cycles mc
WHERE mc.match_id='demo' AND mc.cycle_number=2
ON CONFLICT(cycle_id, innings_number) DO NOTHING;

UPDATE simulator_state s
SET cycle_id=mc.id,next_innings=1,updated_at=NOW()
FROM match_cycles mc
WHERE s.match_id='demo' AND mc.match_id='demo' AND mc.cycle_number=2;
