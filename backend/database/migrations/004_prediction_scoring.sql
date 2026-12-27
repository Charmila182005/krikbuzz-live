ALTER TABLE predictions ADD COLUMN IF NOT EXISTS scored_at TIMESTAMPTZ;

DO $$ BEGIN
  ALTER TABLE predictions ADD CONSTRAINT predictions_scored_check
  CHECK (scored IS NULL OR scored IN (0,3,10));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS predictions_unscored_idx
ON predictions(match_id, innings, over_number)
WHERE scored IS NULL;

CREATE INDEX IF NOT EXISTS prediction_scores_match_points_idx
ON prediction_scores(match_id, points DESC);
