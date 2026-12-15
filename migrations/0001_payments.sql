-- One row per successful payment. The id is the provider's payment id, so a webhook
-- delivered twice is counted once.
CREATE TABLE IF NOT EXISTS payments (
  id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,          -- 'razorpay' or 'dodo'
  amount_minor INTEGER NOT NULL,   -- amount in the smallest unit of `currency` (paise, cents)
  currency TEXT NOT NULL,
  amount_inr INTEGER NOT NULL,     -- whole rupees counted toward the goal
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
