-- platform_db: managers, plans, servers, packages, subscribers and settings of Karty Online.
-- radius_db is separate and uses the schema shipped with FreeRADIUS (see README).
-- Load with: sudo -u postgres psql -d platform_db -f platform_schema.sql

CREATE TABLE IF NOT EXISTS plans (
  id                     text PRIMARY KEY,
  name                   text NOT NULL,
  max_active_subscribers integer NOT NULL DEFAULT 0 CHECK (max_active_subscribers >= 0), -- 0 = unlimited
  max_servers            integer NOT NULL DEFAULT 0 CHECK (max_servers >= 0),            -- 0 = unlimited
  block_new_at_limit     boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS admins (
  id            bigserial PRIMARY KEY,
  username      text NOT NULL UNIQUE,
  password_hash text NOT NULL,              -- scrypt hash (karty-create-admin), never the password itself
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS managers (
  id            bigserial PRIMARY KEY,
  name          text NOT NULL,
  username      text NOT NULL UNIQUE,
  password_hash text,
  network       text NOT NULL,
  -- First label of the network's login address: "riyadh" -> riyadh.karty.tech
  subdomain     text NOT NULL UNIQUE
                CHECK (subdomain ~ '^[a-z0-9][a-z0-9-]{1,30}[a-z0-9]$'
                       AND subdomain NOT IN ('www','vpn','api','admin','app','panel','mail','radius','ns1','ns2')),
  plan_id       text NOT NULL REFERENCES plans(id),
  expires_at    date NOT NULL,              -- the account works through this day
  suspended     boolean NOT NULL DEFAULT false,
  created_at    timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS servers (
  id                bigint PRIMARY KEY,     -- 226600001, 226600002, ...
  manager_id        bigint NOT NULL REFERENCES managers(id) ON DELETE RESTRICT,
  name              text NOT NULL UNIQUE,
  tunnel_ip         inet NOT NULL UNIQUE,   -- fixed address inside 10.143.0.0/16
  routeros          text NOT NULL CHECK (routeros IN ('v6','v7')),
  tunnel            text NOT NULL CHECK (tunnel IN ('l2tp','sstp')),
  model             text NOT NULL DEFAULT 'MikroTik',
  api_port          integer NOT NULL CHECK (api_port BETWEEN 1 AND 65535),
  api_user          text NOT NULL DEFAULT 'karty-api',
  api_password_enc  bytea,                  -- encrypted by the platform API
  state             text NOT NULL DEFAULT 'pending' CHECK (state IN ('accepted','pending','stopped')),
  created_by        text NOT NULL DEFAULT 'admin',
  created_at        timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS servers_manager_idx ON servers (manager_id);

-- The secrets a router's MikroTik script and its VPS command share. Kept so both always
-- show the same values; only the administration reads them, and only when it opens the script.
CREATE TABLE IF NOT EXISTS server_credentials (
  server_id     bigint PRIMARY KEY,
  vpn_user      text NOT NULL,
  vpn_password  text NOT NULL,
  radius_secret text NOT NULL,
  api_user      text NOT NULL,
  api_password  text NOT NULL,
  updated_at    timestamptz NOT NULL DEFAULT now()
);

-- Speed packages a network sells to its own subscribers.
CREATE TABLE IF NOT EXISTS packages (
  id         bigserial PRIMARY KEY,
  manager_id bigint NOT NULL REFERENCES managers(id) ON DELETE CASCADE,
  name       text NOT NULL,
  down_mbps  numeric(10,3) NOT NULL DEFAULT 0 CHECK (down_mbps >= 0),   -- 0 = no speed limit
  up_mbps    numeric(10,3) NOT NULL DEFAULT 0 CHECK (up_mbps >= 0),
  days       integer NOT NULL CHECK (days BETWEEN 1 AND 3650),    -- one subscription period
  price      numeric(12,2) NOT NULL DEFAULT 0 CHECK (price >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (manager_id, name)
);

-- Hotspot and PPPoE subscribers. The panel writes each one to radius_db (radcheck/radreply),
-- which is what FreeRADIUS reads; this table stays the record the panel edits.
CREATE TABLE IF NOT EXISTS subscribers (
  id         bigserial PRIMARY KEY,
  manager_id bigint NOT NULL REFERENCES managers(id) ON DELETE CASCADE,
  package_id bigint NOT NULL REFERENCES packages(id) ON DELETE RESTRICT,
  server_id  bigint REFERENCES servers(id) ON DELETE SET NULL,     -- NULL = any router of the network
  service    text NOT NULL DEFAULT 'any' CHECK (service IN ('any','hotspot','pppoe')),
  -- Unique inside its network only (subscribers_manager_username_key below).
  username   text NOT NULL CHECK (username ~ '^[A-Za-z0-9._@-]{3,32}$'),
  password   text NOT NULL,                 -- RADIUS needs the password itself (CHAP), not a hash
  first_name text NOT NULL,
  last_name  text NOT NULL DEFAULT '',
  sessions   integer NOT NULL DEFAULT 1 CHECK (sessions BETWEEN 1 AND 50),
  mac        text NOT NULL DEFAULT '',      -- AA:BB:CC:DD:EE:FF when locked to one device
  expires_at date NOT NULL,                 -- the subscription works through this day
  suspended  boolean NOT NULL DEFAULT false,
  mobile     text NOT NULL DEFAULT '',
  address    text NOT NULL DEFAULT '',
  notes      text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS subscribers_manager_idx ON subscribers (manager_id);

-- Packages: connection time (hours, 0 = no limit) and the one router (NAS) a package works on.
ALTER TABLE packages ADD COLUMN IF NOT EXISTS hours integer NOT NULL DEFAULT 0 CHECK (hours >= 0);
ALTER TABLE packages ADD COLUMN IF NOT EXISTS server_id bigint REFERENCES servers(id) ON DELETE SET NULL;

-- Cards are generated in batches. Each card is a row of subscribers that points at its batch.
CREATE TABLE IF NOT EXISTS card_batches (
  id         bigserial PRIMARY KEY,
  manager_id bigint NOT NULL REFERENCES managers(id) ON DELETE CASCADE,
  name       text NOT NULL,
  package_id bigint NOT NULL REFERENCES packages(id) ON DELETE RESTRICT,
  price      numeric(12,2) NOT NULL DEFAULT 0 CHECK (price >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (manager_id, name)
);
ALTER TABLE subscribers ADD COLUMN IF NOT EXISTS batch_id bigint REFERENCES card_batches(id) ON DELETE CASCADE;
-- A card that locks itself to the first device that uses it.
ALTER TABLE subscribers ADD COLUMN IF NOT EXISTS lock_mac boolean NOT NULL DEFAULT false;
CREATE INDEX IF NOT EXISTS subscribers_batch_idx ON subscribers (batch_id);

-- Card designs: how a network's cards look when printed. `layout` holds the colours and where
-- each value sits; the background picture is served by the site, never sent with the lists.
CREATE TABLE IF NOT EXISTS card_designs (
  id         bigserial PRIMARY KEY,
  manager_id bigint NOT NULL REFERENCES managers(id) ON DELETE CASCADE,
  name       text NOT NULL,
  width_mm   integer NOT NULL CHECK (width_mm BETWEEN 30 AND 194),
  height_mm  integer NOT NULL CHECK (height_mm BETWEEN 20 AND 281),
  layout     jsonb NOT NULL,
  image      bytea,
  image_type text,
  created_by text NOT NULL DEFAULT 'admin',
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (manager_id, name)
);
CREATE INDEX IF NOT EXISTS card_designs_manager_idx ON card_designs (manager_id);

-- Sheets can lie on their long side and hold smaller cards.
ALTER TABLE card_designs DROP CONSTRAINT IF EXISTS card_designs_width_mm_check;
ALTER TABLE card_designs DROP CONSTRAINT IF EXISTS card_designs_height_mm_check;
ALTER TABLE card_designs ADD CONSTRAINT card_designs_width_mm_check CHECK (width_mm BETWEEN 20 AND 297);
ALTER TABLE card_designs ADD CONSTRAINT card_designs_height_mm_check CHECK (height_mm BETWEEN 12 AND 297);

-- Packages: time and validity in minutes (a month is 30 days). The old day and hour columns
-- stay so nothing is lost; their values are copied once.
ALTER TABLE packages ADD COLUMN IF NOT EXISTS valid_minutes integer;
ALTER TABLE packages ADD COLUMN IF NOT EXISTS time_minutes integer;
UPDATE packages SET valid_minutes = days * 1440 WHERE valid_minutes IS NULL;
UPDATE packages SET time_minutes = hours * 60 WHERE time_minutes IS NULL;
ALTER TABLE packages ALTER COLUMN valid_minutes SET NOT NULL;
ALTER TABLE packages ALTER COLUMN time_minutes SET NOT NULL;
ALTER TABLE packages ALTER COLUMN time_minutes SET DEFAULT 0;
ALTER TABLE packages ALTER COLUMN days SET DEFAULT 30;
ALTER TABLE packages DROP CONSTRAINT IF EXISTS packages_minutes_check;
ALTER TABLE packages ADD CONSTRAINT packages_minutes_check CHECK (valid_minutes >= 1 AND time_minutes >= 0);

-- Minutes without traffic after which the router closes the session (Idle-Timeout); 0 = never.
ALTER TABLE packages ADD COLUMN IF NOT EXISTS idle_minutes integer NOT NULL DEFAULT 0;
ALTER TABLE packages DROP CONSTRAINT IF EXISTS packages_idle_check;
ALTER TABLE packages ADD CONSTRAINT packages_idle_check CHECK (idle_minutes BETWEEN 0 AND 1440);

-- Network policy, no longer a package-specific setting. Existing package values stay archived.
ALTER TABLE managers ADD COLUMN IF NOT EXISTS idle_minutes integer NOT NULL DEFAULT 0;
ALTER TABLE managers DROP CONSTRAINT IF EXISTS managers_idle_check;
ALTER TABLE managers ADD CONSTRAINT managers_idle_check CHECK (idle_minutes BETWEEN 0 AND 1440);
-- More network policy: the hour subscriptions end at, and when ended cards are deleted.
ALTER TABLE managers ADD COLUMN IF NOT EXISTS end_hour smallint;
ALTER TABLE managers ADD COLUMN IF NOT EXISTS card_delete_days integer NOT NULL DEFAULT 0;
ALTER TABLE managers ADD COLUMN IF NOT EXISTS card_quota_delete_days integer NOT NULL DEFAULT 0;
ALTER TABLE managers DROP CONSTRAINT IF EXISTS managers_policy_check;
ALTER TABLE managers ADD CONSTRAINT managers_policy_check CHECK (
  (end_hour IS NULL OR end_hour BETWEEN 0 AND 23)
  AND card_delete_days BETWEEN 0 AND 365 AND card_quota_delete_days BETWEEN 0 AND 365);
-- Speeds under 1000k: a package speed may be a fraction of a megabit.
ALTER TABLE packages ALTER COLUMN down_mbps TYPE numeric(10,3), ALTER COLUMN up_mbps TYPE numeric(10,3);

-- A subscription ends on a day it works through ('2027-01-10') or at an exact UTC minute
-- ('2027-01-10T14:30'), so the column holds text.
DO $$
BEGIN
  IF (SELECT data_type FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'subscribers' AND column_name = 'expires_at') = 'date' THEN
    ALTER TABLE subscribers ALTER COLUMN expires_at TYPE text USING to_char(expires_at, 'YYYY-MM-DD');
  END IF;
END $$;
ALTER TABLE subscribers DROP CONSTRAINT IF EXISTS subscribers_expires_at_check;
ALTER TABLE subscribers ADD CONSTRAINT subscribers_expires_at_check
  CHECK (expires_at ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}(T[0-9]{2}:[0-9]{2}(:[0-9]{2})?)?$');
-- The address a router always gives the subscriber, '' for one from its pool.
ALTER TABLE subscribers ADD COLUMN IF NOT EXISTS static_ip text NOT NULL DEFAULT '';

-- A card whose validity starts at its first login. Until then expires_at is the last moment it
-- may be used for the first time; started_at is that login's exact UTC second, and from then on
-- expires_at is started_at plus the package's validity ('2027-01-10T14:30:45').
ALTER TABLE subscribers ADD COLUMN IF NOT EXISTS first_use boolean NOT NULL DEFAULT false;
ALTER TABLE subscribers ADD COLUMN IF NOT EXISTS started_at text
  CHECK (started_at ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}T[0-9]{2}:[0-9]{2}:[0-9]{2}$');

-- What a network's own manager may do in his panel: {"cards": false, ...}; a missing key allows.
ALTER TABLE plans ADD COLUMN IF NOT EXISTS permissions jsonb NOT NULL DEFAULT '{}';

-- Routers: optional API account and SNMP, and whether the VPS holds the router's account.
ALTER TABLE servers ADD COLUMN IF NOT EXISTS api_enabled boolean NOT NULL DEFAULT true;
ALTER TABLE servers ADD COLUMN IF NOT EXISTS snmp_enabled boolean NOT NULL DEFAULT false;
ALTER TABLE servers ADD COLUMN IF NOT EXISTS snmp_community text NOT NULL DEFAULT '';
ALTER TABLE servers ADD COLUMN IF NOT EXISTS synced_at timestamptz;
ALTER TABLE servers ADD COLUMN IF NOT EXISTS sync_error text NOT NULL DEFAULT '';

-- A deleted router leaves only this record; its row, keys and address are gone for good.
CREATE TABLE IF NOT EXISTS deleted_servers (
  record_id    bigserial PRIMARY KEY,
  id           bigint NOT NULL,          -- the number the router had; a new router may get it again
  name         text NOT NULL,
  tunnel_ip    text NOT NULL,
  manager_name text NOT NULL DEFAULT '',
  deleted_by   text NOT NULL DEFAULT 'admin',
  deleted_at   timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS settings (
  key   text PRIMARY KEY,
  value jsonb NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_log (
  id         bigserial PRIMARY KEY,
  at         timestamptz NOT NULL DEFAULT now(),
  actor      text NOT NULL,
  action     text NOT NULL,
  target     text,
  ip         inet,
  details    jsonb
);
CREATE INDEX IF NOT EXISTS audit_log_at_idx ON audit_log (at DESC);

-- Starting plans; the administration edits them from the panel.
INSERT INTO plans (id, name, max_active_subscribers, max_servers) VALUES
  ('basic', 'أساسية', 300, 2),
  ('pro', 'احترافية', 1000, 5),
  ('business', 'أعمال', 5000, 20)
ON CONFLICT (id) DO NOTHING;

-- Failed sign-ins are counted from here to lock an account for 15 minutes.
CREATE INDEX IF NOT EXISTS audit_log_login_idx ON audit_log (target, at) WHERE action = 'login_failed';

INSERT INTO settings (key, value) VALUES
  ('platform', '{"name":"كرتي اونلاين","domain":"karty.tech","timezone":"Asia/Hebron"}'),
  ('link', '{"vpnHost":"vpn.karty.tech","sstpPort":4443,"radiusIp":"10.143.0.1","coaPort":3799,"interim":"1m","defaultTunnel":"l2tp"}')
ON CONFLICT (key) DO NOTHING;

-- The activity log of a network reads its own rows by target.
CREATE INDEX IF NOT EXISTS audit_log_target_idx ON audit_log (target, id DESC);

-- A deleted account's sessions and first login leave FreeRADIUS with it unless the network keeps them.
ALTER TABLE managers ADD COLUMN IF NOT EXISTS purge_history boolean NOT NULL DEFAULT true;
-- A new network deletes its ended cards after 30 days until its owner chooses another period.
ALTER TABLE managers ALTER COLUMN card_delete_days SET DEFAULT 30;
ALTER TABLE managers ALTER COLUMN card_quota_delete_days SET DEFAULT 30;

-- Each network's licence number: drawn once, never changed.
ALTER TABLE managers ADD COLUMN IF NOT EXISTS license_no text;
UPDATE managers m
SET license_no = 'KRT-' || upper(substr(x.h, 1, 4)) || '-' || upper(substr(x.h, 5, 4)) || '-' || upper(substr(x.h, 9, 4))
FROM (SELECT id, md5(id::text || clock_timestamp()::text || random()::text) AS h
      FROM managers WHERE license_no IS NULL) x
WHERE m.id = x.id;
CREATE UNIQUE INDEX IF NOT EXISTS managers_license_no_key ON managers (license_no);

-- A username belongs to one network: two networks may hold the same name, one network never
-- holds it twice. FreeRADIUS tells them apart by the router that asks (karty_nas in radius_db).
ALTER TABLE subscribers DROP CONSTRAINT IF EXISTS subscribers_username_key;
CREATE UNIQUE INDEX IF NOT EXISTS subscribers_manager_username_key ON subscribers (manager_id, username);

-- The administration's port forwards: a port on the VPS's public address that leads to one
-- router's port behind the tunnel (Winbox from outside). Root's karty-port-forward reads the
-- rows and checks them again before it writes any rule.
CREATE TABLE IF NOT EXISTS port_forwards (
  id             bigserial PRIMARY KEY,
  server_id      bigint NOT NULL REFERENCES servers(id) ON DELETE CASCADE,
  protocol       text NOT NULL CHECK (protocol IN ('tcp','udp')),
  external_port  integer NOT NULL CHECK (external_port BETWEEN 20000 AND 21000),
  internal_port  integer NOT NULL CHECK (internal_port BETWEEN 1 AND 65535),
  enabled        boolean NOT NULL DEFAULT true,
  auto_minutes   integer NOT NULL DEFAULT 0 CHECK (auto_minutes >= 0),  -- 0 = stays open
  expires_at     timestamptz,                                         -- closes by itself then
  created_by     text NOT NULL DEFAULT 'admin',
  created_at     timestamptz NOT NULL DEFAULT now(),
  UNIQUE (protocol, external_port)
);

-- Prepared for later: the Telegram chat a network's owner links for his own backups.
-- Nothing reads or writes it yet.
CREATE TABLE IF NOT EXISTS manager_telegram (
  manager_id  bigint PRIMARY KEY REFERENCES managers(id) ON DELETE CASCADE,
  chat_id     text NOT NULL,
  backups     boolean NOT NULL DEFAULT false,
  linked_at   timestamptz NOT NULL DEFAULT now()
);
