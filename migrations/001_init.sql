-- 盆栽寄养：账号、会话、寄养单、盆栽、取回通知（编码计划第五节）

CREATE TABLE accounts (
  login text PRIMARY KEY,
  name text NOT NULL,
  role text NOT NULL CHECK (role IN ('frontdesk', 'supervisor')),
  password_hash text NOT NULL,
  source text NOT NULL CHECK (source IN ('config', 'test-setup')),
  disabled boolean NOT NULL DEFAULT false,
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE sessions (
  token_hash text PRIMARY KEY,
  login text NOT NULL REFERENCES accounts (login) ON DELETE CASCADE,
  created_at timestamptz NOT NULL,
  last_seen_at timestamptz NOT NULL
);
CREATE INDEX sessions_login_idx ON sessions (login);

CREATE TABLE orders (
  seq bigint GENERATED ALWAYS AS IDENTITY UNIQUE,
  id text PRIMARY KEY,
  nursery text NOT NULL,
  ordered_on date NOT NULL,
  check_in date NOT NULL,
  pickup_date date NOT NULL,
  created_at timestamptz NOT NULL,
  created_by text NOT NULL REFERENCES accounts (login),
  renewed_from text UNIQUE REFERENCES orders (id),
  renewed_to text UNIQUE REFERENCES orders (id) DEFERRABLE INITIALLY DEFERRED,
  renewed_on date,
  renewed_by text REFERENCES accounts (login),
  checked_out_on date,
  checked_out_by text REFERENCES accounts (login),
  transferred_on date,
  transferred_by text REFERENCES accounts (login),
  settlement jsonb,
  CONSTRAINT orders_pickup_after_check_in CHECK (pickup_date >= check_in),
  CONSTRAINT orders_renewal_complete CHECK ((renewed_to IS NULL) = (renewed_on IS NULL)),
  CONSTRAINT orders_settlement_with_checkout CHECK ((checked_out_on IS NULL) = (settlement IS NULL)),
  CONSTRAINT orders_not_both_closed CHECK (NOT (checked_out_on IS NOT NULL AND renewed_to IS NOT NULL))
);
CREATE INDEX orders_seq_desc_idx ON orders (seq DESC);
CREATE INDEX orders_nursery_idx ON orders (nursery);
CREATE INDEX orders_pickup_date_idx ON orders (pickup_date);

CREATE TABLE pots (
  order_id text NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  position integer NOT NULL,
  diameter_cm numeric NOT NULL CHECK (diameter_cm > 0 AND diameter_cm <> 'Infinity'),
  daily_price numeric NOT NULL CHECK (daily_price > 0 AND daily_price <> 'Infinity'),
  PRIMARY KEY (order_id, position)
);

CREATE TABLE notices (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id text NOT NULL REFERENCES orders (id) ON DELETE CASCADE,
  notice_date date NOT NULL,
  recorded_by text NOT NULL REFERENCES accounts (login),
  recorded_at timestamptz NOT NULL
);
CREATE INDEX notices_order_id_idx ON notices (order_id);
