-- radius_db: validity that starts at an account's first login.
-- The panel lists the accounts that wait for their first login in karty_first_use. The moment
-- FreeRADIUS records that login in radacct, this trigger stamps its start and end and writes the
-- exact Expiration, so the countdown never depends on the panel being open.
-- Loaded by install.sh; safe to load again.

CREATE TABLE IF NOT EXISTS karty_first_use (
  username      text PRIMARY KEY,
  valid_seconds integer NOT NULL CHECK (valid_seconds > 0),
  -- Clock FreeRADIUS reads Expiration in (the server's own time zone).
  tz            text NOT NULL DEFAULT 'UTC',
  -- The network's own end: an account never outlives it.
  not_after     timestamptz,
  started_at    timestamptz,
  ends_at       timestamptz
);

CREATE OR REPLACE FUNCTION karty_first_use_start() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  -- The router's clock stamps the session; when it is wrong (no NTP, a wrong zone) the
  -- validity would start hours off, so this server's own clock is used instead.
  first_login timestamptz := date_trunc('second',
    CASE WHEN NEW.acctstarttime IS NULL OR abs(extract(epoch FROM NEW.acctstarttime - now())) > 300
         THEN now() ELSE NEW.acctstarttime END);
  account karty_first_use%ROWTYPE;
BEGIN
  IF NEW.acctstarttime IS NULL THEN RETURN NEW; END IF;
  UPDATE karty_first_use
     SET started_at = first_login,
         ends_at = least(first_login + valid_seconds * interval '1 second', coalesce(not_after, first_login + valid_seconds * interval '1 second'))
   WHERE username = NEW.username AND started_at IS NULL
  RETURNING * INTO account;
  IF FOUND THEN
    DELETE FROM radcheck WHERE username = NEW.username AND attribute = 'Expiration';
    INSERT INTO radcheck (username, attribute, op, value)
    VALUES (NEW.username, 'Expiration', ':=',
            to_char(LEAST(account.ends_at, COALESCE(account.not_after, account.ends_at))
                    AT TIME ZONE account.tz, 'Mon DD YYYY HH24:MI:SS'));
    -- The first session got its length from this reply; later ones count down to Expiration.
    DELETE FROM radreply WHERE username = NEW.username AND attribute = 'Session-Timeout';
  END IF;
  RETURN NEW;
EXCEPTION WHEN OTHERS THEN
  -- Accounting must never fail because of this bookkeeping.
  RAISE WARNING 'karty_first_use_start: %', SQLERRM;
  RETURN NEW;
END $$;

DROP TRIGGER IF EXISTS karty_first_use_start ON radacct;
CREATE TRIGGER karty_first_use_start AFTER INSERT OR UPDATE OF acctstarttime ON radacct
  FOR EACH ROW EXECUTE FUNCTION karty_first_use_start();

-- The panel reads and clears sessions by username and by when they closed.
CREATE INDEX IF NOT EXISTS radacct_karty_username_idx ON radacct (username);
CREATE INDEX IF NOT EXISTS radacct_karty_stop_idx ON radacct (acctstoptime) WHERE acctstoptime IS NOT NULL;

-- Usernames per network. FreeRADIUS names an account "<scope>/<username>", the scope being the
-- network of the router that asks (karty_nas, kept by the panel). A router that is not listed
-- keeps the bare username, so nothing changes until the panel has renamed the accounts.
CREATE TABLE IF NOT EXISTS karty_nas (
  nasip text PRIMARY KEY,   -- the router's tunnel address, as it arrives in NAS-IP-Address
  scope text NOT NULL       -- the network's number in platform_db
);
-- 'radius' = 'scoped': karty-radius-setup taught FreeRADIUS to read karty_nas.
-- 'names'  = 'scoped': the panel renamed every account and filled karty_nas.
CREATE TABLE IF NOT EXISTS karty_meta (
  name  text PRIMARY KEY,
  value text NOT NULL
);
