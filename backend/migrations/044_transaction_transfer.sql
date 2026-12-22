-- Transfer inside the household (A5): money one member sends to another. Each
-- side keeps its own row (expense at the sender, income at the receiver), so
-- both balances still move, but the row is left out of income, expenses,
-- budgets and the savings rate. One-off rows only, without category or tag.
-- Additive: the previous backend version ignores the column.
ALTER TABLE transactions ADD COLUMN IF NOT EXISTS is_transfer boolean NOT NULL DEFAULT false;
