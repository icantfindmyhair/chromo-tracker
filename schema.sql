-- DBS Chromo & Actual Spending Tracker Schema (Cloudflare D1 / SQLite)

CREATE TABLE IF NOT EXISTS transactions (
  id TEXT PRIMARY KEY,
  date TEXT NOT NULL,                 -- YYYY-MM-DD (local SGT)
  month TEXT NOT NULL,                -- YYYY-MM (calendar month for DBS Chromo)
  flow TEXT NOT NULL DEFAULT 'out',   -- 'out' = Money Out (expense), 'in' = Money In (income)
  amount REAL NOT NULL,               -- SGD amount (> 0)
  merchant TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Others',
  payment_method TEXT NOT NULL DEFAULT 'DBS Chromo',
  is_own_spend INTEGER NOT NULL DEFAULT 1,   -- 1 = My Own Spend (included in Actual Spend), 0 = Card Only
  notes TEXT NOT NULL DEFAULT '',
  source TEXT NOT NULL DEFAULT 'manual',     -- 'manual' | 'shortcut' | 'import'
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_tx_month ON transactions(month);
CREATE INDEX IF NOT EXISTS idx_tx_flow_month ON transactions(flow, month);
CREATE INDEX IF NOT EXISTS idx_tx_method_month ON transactions(payment_method, month);
CREATE INDEX IF NOT EXISTS idx_tx_own_month ON transactions(is_own_spend, month);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL
);

INSERT OR IGNORE INTO settings (key, value) VALUES
  ('card_name', 'DBS Chromo'),
  ('currency', 'S$'),
  ('monthly_target', '500'),
  ('bonus_cap_spend', '600');
