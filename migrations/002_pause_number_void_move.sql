-- 参展暂停、正式寄养单号、作废、转苗圃（002-v1 编码计划第 3.1 节）。
-- 只新增列、表和约束，不改动任何已有行的取值。

ALTER TABLE orders
  ADD COLUMN formal_id boolean NOT NULL DEFAULT false,
  ADD COLUMN custody_from date,
  ADD COLUMN voided_on date,
  ADD COLUMN voided_by text REFERENCES accounts (login),
  ADD COLUMN void_reason text;

ALTER TABLE orders
  ADD CONSTRAINT orders_void_complete CHECK ((voided_on IS NULL) = (voided_by IS NULL) AND (voided_on IS NULL) = (void_reason IS NULL)),
  ADD CONSTRAINT orders_void_reason_length CHECK (void_reason IS NULL OR char_length(void_reason) BETWEEN 1 AND 200),
  ADD CONSTRAINT orders_voided_not_closed CHECK (NOT (voided_on IS NOT NULL AND (checked_out_on IS NOT NULL OR renewed_to IS NOT NULL)));

-- 续寄单作废时，原单保留续寄关系，同时按续寄日出园结算（FR-046）
ALTER TABLE orders DROP CONSTRAINT orders_not_both_closed;
ALTER TABLE orders ADD CONSTRAINT orders_closed_once CHECK (checked_out_on IS NULL OR renewed_to IS NULL OR checked_out_on = renewed_on);

-- 转苗圃换号时直接改主键，引用它的外键随之级联更新
ALTER TABLE pots DROP CONSTRAINT pots_order_id_fkey;
ALTER TABLE pots ADD CONSTRAINT pots_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders (id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE notices DROP CONSTRAINT notices_order_id_fkey;
ALTER TABLE notices ADD CONSTRAINT notices_order_id_fkey FOREIGN KEY (order_id) REFERENCES orders (id) ON UPDATE CASCADE ON DELETE CASCADE;
ALTER TABLE orders DROP CONSTRAINT orders_renewed_from_fkey;
ALTER TABLE orders ADD CONSTRAINT orders_renewed_from_fkey FOREIGN KEY (renewed_from) REFERENCES orders (id) ON UPDATE CASCADE;
ALTER TABLE orders DROP CONSTRAINT orders_renewed_to_fkey;
ALTER TABLE orders ADD CONSTRAINT orders_renewed_to_fkey FOREIGN KEY (renewed_to) REFERENCES orders (id) ON UPDATE CASCADE DEFERRABLE INITIALLY DEFERRED;

CREATE INDEX orders_voided_on_idx ON orders (voided_on);

CREATE TABLE pauses (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id text NOT NULL REFERENCES orders (id) ON UPDATE CASCADE ON DELETE CASCADE,
  start_on date NOT NULL,
  end_on date NOT NULL,
  created_on date NOT NULL,
  created_by text NOT NULL REFERENCES accounts (login),
  created_at timestamptz NOT NULL,
  cancelled_on date,
  cancelled_by text REFERENCES accounts (login),
  cancelled_at timestamptz,
  CONSTRAINT pauses_end_after_start CHECK (end_on > start_on),
  CONSTRAINT pauses_at_most_14_days CHECK (end_on - start_on <= 13),
  CONSTRAINT pauses_cancel_complete CHECK ((cancelled_on IS NULL) = (cancelled_by IS NULL) AND (cancelled_on IS NULL) = (cancelled_at IS NULL))
);
CREATE INDEX pauses_order_id_idx ON pauses (order_id);

CREATE TABLE pause_edits (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  pause_id bigint NOT NULL REFERENCES pauses (id) ON DELETE CASCADE,
  from_end date NOT NULL,
  to_end date NOT NULL,
  edited_on date NOT NULL,
  edited_by text NOT NULL REFERENCES accounts (login),
  edited_at timestamptz NOT NULL
);
CREATE INDEX pause_edits_pause_id_idx ON pause_edits (pause_id);

CREATE TABLE order_moves (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id text NOT NULL REFERENCES orders (id) ON UPDATE CASCADE ON DELETE CASCADE,
  moved_on date NOT NULL,
  from_nursery text NOT NULL,
  to_nursery text NOT NULL,
  old_id text NOT NULL,
  new_id text NOT NULL,
  moved_by text NOT NULL REFERENCES accounts (login),
  moved_at timestamptz NOT NULL,
  CONSTRAINT order_moves_other_nursery CHECK (from_nursery <> to_nursery)
);
CREATE INDEX order_moves_order_id_idx ON order_moves (order_id);
CREATE UNIQUE INDEX order_moves_former_id_key ON order_moves (old_id) WHERE old_id <> new_id;

CREATE TABLE id_serials (
  prefix text PRIMARY KEY,
  last_serial integer NOT NULL
);
