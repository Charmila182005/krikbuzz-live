INSERT INTO matches(id,title,status)
VALUES('demo','India vs Australia - Live Demo','live')
ON CONFLICT(id) DO NOTHING;

INSERT INTO innings(match_id,innings_number)
SELECT 'demo',1
WHERE NOT EXISTS (
  SELECT 1 FROM innings
  WHERE match_id='demo' AND innings_number=1
);

INSERT INTO simulator_state(match_id,running,next_seq,next_innings)
VALUES('demo',TRUE,1,1)
ON CONFLICT(match_id) DO UPDATE SET running=TRUE;

INSERT INTO players(match_id,name,role) VALUES
('demo','Arjun Sharma','batter'),
('demo','Rahul Patel','batter'),
('demo','Mitchell Starc','bowler'),
('demo','Pat Cummins','bowler')
ON CONFLICT(match_id,name) DO NOTHING;
