-- 寄养单客户信息与客户信息记录（004-v1 编码计划第 3 节）。
-- 只新增列、约束和表，不改动任何已有行：本次上线时已有的寄养单都没有客户信息（BR-3）。

ALTER TABLE orders
  ADD COLUMN customer_name text,
  ADD COLUMN customer_phone text;

ALTER TABLE orders
  ADD CONSTRAINT orders_customer_complete CHECK ((customer_name IS NULL) = (customer_phone IS NULL)),
  ADD CONSTRAINT orders_customer_name_length CHECK (customer_name IS NULL OR char_length(customer_name) BETWEEN 1 AND 50),
  ADD CONSTRAINT orders_customer_phone_format CHECK (customer_phone IS NULL OR customer_phone ~ '^1[0-9]{10}$');

-- 记录只存类别、办理人与日期，不存姓名和电话（FR-008）
CREATE TABLE customer_records (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  order_id text NOT NULL REFERENCES orders (id) ON UPDATE CASCADE ON DELETE CASCADE,
  kind text NOT NULL CHECK (kind IN ('created', 'renewal', 'filled', 'edited')),
  recorded_on date NOT NULL,
  recorded_by text NOT NULL REFERENCES accounts (login),
  recorded_at timestamptz NOT NULL
);
CREATE INDEX customer_records_order_id_idx ON customer_records (order_id);
