-- 月度对账单、财务角色与几张单一起结账（005-v1 编码计划第 3 节）。
-- 只新增列、约束、表与索引，不改动任何已有行的取值。

-- 账号：财务角色；主管的所属苗圃（FR-001、FR-002、BR-5）
ALTER TABLE accounts DROP CONSTRAINT accounts_role_check;
ALTER TABLE accounts ADD CONSTRAINT accounts_role_check CHECK (role IN ('frontdesk', 'supervisor', 'finance'));
ALTER TABLE accounts ADD COLUMN nursery text;
ALTER TABLE accounts ADD CONSTRAINT accounts_nursery_supervisor CHECK (nursery IS NULL OR (role = 'supervisor' AND nursery <> ''));

-- 一起结账（FR-041、BR-2、BR-3、A-4）
CREATE TABLE joint_checkouts (
  id text PRIMARY KEY,                 -- HJ + 出园日年份两位 + 苗圃代码 + 流水（至少三位）
  nursery text NOT NULL,
  checkout_date date NOT NULL,         -- 几张单共同的出园日
  created_by text NOT NULL REFERENCES accounts (login),
  created_on date NOT NULL,            -- 办理日（苗圃所在地的今天）
  created_at timestamptz NOT NULL
);
CREATE TABLE joint_serials (
  prefix text PRIMARY KEY,             -- HJ + 年份两位 + 苗圃代码
  last_serial integer NOT NULL CHECK (last_serial >= 1)
);

-- 出园的办理日（补登标记，FR-017、A-3）与一起结账编号
ALTER TABLE orders
  ADD COLUMN checked_out_recorded_on date,
  ADD COLUMN joint_checkout_id text REFERENCES joint_checkouts (id);
ALTER TABLE orders
  ADD CONSTRAINT orders_recorded_on_needs_checkout CHECK (checked_out_recorded_on IS NULL OR checked_out_on IS NOT NULL),
  ADD CONSTRAINT orders_joint_needs_checkout CHECK (joint_checkout_id IS NULL OR checked_out_on IS NOT NULL);
CREATE INDEX orders_nursery_checked_out_idx ON orders (nursery, checked_out_on) WHERE checked_out_on IS NOT NULL;
CREATE INDEX orders_joint_checkout_idx ON orders (joint_checkout_id) WHERE joint_checkout_id IS NOT NULL;
