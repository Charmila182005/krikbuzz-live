DO $$ BEGIN
  ALTER TABLE users ADD CONSTRAINT users_role_check CHECK (role IN ('fan','admin'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

ALTER TABLE predictions ADD COLUMN IF NOT EXISTS scored_at TIMESTAMPTZ;
DO $$ BEGIN
  ALTER TABLE balls ADD CONSTRAINT balls_seq_positive CHECK (seq > 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE balls ADD CONSTRAINT balls_runs_nonnegative CHECK (runs >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE balls ADD CONSTRAINT balls_extras_nonnegative CHECK (extras >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE balls ADD CONSTRAINT balls_over_positive CHECK (over_number > 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE balls ADD CONSTRAINT balls_innings_positive CHECK (innings > 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE innings ADD CONSTRAINT innings_runs_nonnegative CHECK (runs >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE innings ADD CONSTRAINT innings_wickets_valid CHECK (wickets BETWEEN 0 AND 10);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE innings ADD CONSTRAINT innings_extras_nonnegative CHECK (extras >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE innings ADD CONSTRAINT innings_balls_nonnegative CHECK (legal_balls >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE predictions ADD CONSTRAINT predictions_bucket_check CHECK (bucket IN ('0-5','6-10','11+'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE predictions ADD CONSTRAINT predictions_innings_positive CHECK (innings > 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE predictions ADD CONSTRAINT predictions_over_positive CHECK (over_number > 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE prediction_scores ADD CONSTRAINT prediction_points_nonnegative CHECK (points >= 0);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  ALTER TABLE chat_messages ADD CONSTRAINT chat_message_length_check CHECK (char_length(message) BETWEEN 1 AND 500);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE INDEX IF NOT EXISTS balls_match_innings_seq_idx ON balls(match_id, innings, seq);
CREATE INDEX IF NOT EXISTS predictions_match_over_idx ON predictions(match_id, innings, over_number);
CREATE INDEX IF NOT EXISTS chat_match_created_idx ON chat_messages(match_id, created_at DESC);
CREATE INDEX IF NOT EXISTS commentary_ball_idx ON commentary(ball_id);
