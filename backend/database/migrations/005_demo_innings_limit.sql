CREATE OR REPLACE FUNCTION enforce_demo_innings_limit()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.match_id = 'demo' AND NEW.innings_number > 2 THEN
    RAISE EXCEPTION 'Demo match is limited to two innings';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS demo_innings_limit_trigger ON innings;
CREATE TRIGGER demo_innings_limit_trigger
BEFORE INSERT OR UPDATE OF innings_number ON innings
FOR EACH ROW
EXECUTE FUNCTION enforce_demo_innings_limit();
