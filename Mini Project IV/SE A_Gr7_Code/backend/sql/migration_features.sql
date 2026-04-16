-- Migration to add missing features for production readiness
-- Run this after the initial schema.sql

-- ============================================
-- TAX & BILLING SETTINGS
-- ============================================

CREATE TABLE IF NOT EXISTS billing_settings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  setting_key TEXT NOT NULL UNIQUE,
  setting_value TEXT NOT NULL,
  description TEXT,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- Insert default tax and service charge settings
INSERT OR IGNORE INTO billing_settings (setting_key, setting_value, description) VALUES
('gst_rate', '0.18', 'GST rate as decimal (18% = 0.18)'),
('service_charge_rate', '0.10', 'Service charge rate as decimal (10% = 0.10)'),
('enable_service_charge', 'true', 'Whether to apply service charge'),
('enable_gst', 'true', 'Whether to apply GST');

-- ============================================
-- MENU ITEM ENHANCEMENTS
-- ============================================

ALTER TABLE menu_items ADD COLUMN prep_time_minutes INTEGER DEFAULT 15;
ALTER TABLE menu_items ADD COLUMN is_customizable INTEGER DEFAULT 0;
ALTER TABLE menu_items ADD COLUMN max_customizations INTEGER DEFAULT 3;

-- ============================================
-- ORDER ENHANCEMENTS
-- ============================================

ALTER TABLE orders ADD COLUMN special_instructions TEXT;
ALTER TABLE orders ADD COLUMN estimated_prep_time INTEGER;
ALTER TABLE orders ADD COLUMN discount_code TEXT;
ALTER TABLE orders ADD COLUMN discount_amount REAL DEFAULT 0;
ALTER TABLE orders ADD COLUMN tax_amount REAL DEFAULT 0;
ALTER TABLE orders ADD COLUMN service_charge REAL DEFAULT 0;
ALTER TABLE orders ADD COLUMN final_total REAL;

-- ============================================
-- ORDER ITEMS (Normalized)
-- ============================================

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  menu_item_id INTEGER NOT NULL,
  name TEXT NOT NULL,
  price REAL NOT NULL,
  quantity INTEGER NOT NULL,
  subtotal REAL NOT NULL,
  customizations TEXT, -- JSON array of customizations
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id) REFERENCES orders(id),
  FOREIGN KEY (menu_item_id) REFERENCES menu_items(id)
);

-- ============================================
-- DISCOUNT/PROMO SYSTEM
-- ============================================

CREATE TABLE IF NOT EXISTS promo_codes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  code TEXT NOT NULL UNIQUE,
  description TEXT,
  discount_type TEXT NOT NULL CHECK (discount_type IN ('percentage', 'fixed_amount')),
  discount_value REAL NOT NULL,
  min_order_amount REAL DEFAULT 0,
  max_discount_amount REAL DEFAULT NULL,
  usage_limit INTEGER DEFAULT NULL,
  used_count INTEGER DEFAULT 0,
  valid_from TEXT NOT NULL,
  valid_until TEXT NOT NULL,
  is_active INTEGER DEFAULT 1,
  applicable_categories TEXT, -- JSON array of categories, NULL for all
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- SPLIT BILL FUNCTIONALITY
-- ============================================

CREATE TABLE IF NOT EXISTS bill_splits (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL,
  split_type TEXT NOT NULL CHECK (split_type IN ('equal', 'custom', 'item_based')),
  total_amount REAL NOT NULL,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id) REFERENCES orders(id)
);

CREATE TABLE IF NOT EXISTS bill_split_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  bill_split_id INTEGER NOT NULL,
  order_item_id INTEGER,
  amount REAL NOT NULL,
  assigned_to TEXT NOT NULL, -- Customer name or identifier
  payment_status TEXT DEFAULT 'unpaid' CHECK (payment_status IN ('unpaid', 'paid')),
  paid_at TEXT,
  FOREIGN KEY (bill_split_id) REFERENCES bill_splits(id),
  FOREIGN KEY (order_item_id) REFERENCES order_items(id)
);

-- ============================================
-- CUSTOMER LOYALTY SYSTEM
-- ============================================

CREATE TABLE IF NOT EXISTS customer_profiles (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL UNIQUE,
  total_orders INTEGER DEFAULT 0,
  total_spent REAL DEFAULT 0,
  loyalty_points INTEGER DEFAULT 0,
  preferred_payment_method TEXT,
  dietary_preferences TEXT, -- JSON array
  favorite_items TEXT, -- JSON array of menu_item_ids
  last_visit TEXT,
  vip_status TEXT DEFAULT 'regular' CHECK (vip_status IN ('regular', 'silver', 'gold', 'platinum')),
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- ============================================
-- TABLE RESERVATIONS
-- ============================================

CREATE TABLE IF NOT EXISTS table_reservations (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  customer_email TEXT,
  table_id INTEGER NOT NULL,
  reservation_date TEXT NOT NULL,
  reservation_time TEXT NOT NULL,
  party_size INTEGER NOT NULL,
  special_requests TEXT,
  status TEXT DEFAULT 'confirmed' CHECK (status IN ('confirmed', 'arrived', 'cancelled', 'no_show')),
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (table_id) REFERENCES tables(id)
);

-- ============================================
-- DELIVERY/TAKEOUT ORDERS
-- ============================================

ALTER TABLE orders ADD COLUMN order_type TEXT DEFAULT 'dine_in' CHECK (order_type IN ('dine_in', 'takeout', 'delivery'));
ALTER TABLE orders ADD COLUMN delivery_address TEXT;
ALTER TABLE orders ADD COLUMN delivery_phone TEXT;
ALTER TABLE orders ADD COLUMN delivery_instructions TEXT;
ALTER TABLE orders ADD COLUMN estimated_delivery_time TEXT;

-- ============================================
-- ORDER TIMING TRACKING
-- ============================================

CREATE TABLE IF NOT EXISTS order_timings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL UNIQUE,
  order_placed_at TEXT NOT NULL,
  kitchen_received_at TEXT,
  preparation_started_at TEXT,
  ready_at TEXT,
  served_at TEXT,
  delivered_at TEXT,
  estimated_prep_time INTEGER,
  actual_prep_time INTEGER,
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (order_id) REFERENCES orders(id)
);

-- ============================================
-- NOTIFICATIONS SYSTEM
-- ============================================

CREATE TABLE IF NOT EXISTS notifications (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  type TEXT NOT NULL CHECK (type IN ('order_status', 'promotion', 'system', 'feedback_request')),
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  data TEXT, -- JSON data for the notification
  is_read INTEGER DEFAULT 0,
  sent_via TEXT, -- 'app', 'email', 'sms'
  created_at TEXT DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (user_id) REFERENCES users(id)
);

-- ============================================
-- ANALYTICS ENHANCEMENTS
-- ============================================

CREATE TABLE IF NOT EXISTS daily_analytics (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL UNIQUE,
  total_orders INTEGER DEFAULT 0,
  total_revenue REAL DEFAULT 0,
  avg_order_value REAL DEFAULT 0,
  peak_hour_orders INTEGER DEFAULT 0,
  customer_count INTEGER DEFAULT 0,
  table_turnover_rate REAL DEFAULT 0,
  popular_items TEXT, -- JSON array
  created_at TEXT DEFAULT CURRENT_TIMESTAMP
);

-- ============================================
-- INDEXES FOR PERFORMANCE
-- ============================================

CREATE INDEX IF NOT EXISTS idx_orders_customer_id ON orders(customer_id);
CREATE INDEX IF NOT EXISTS idx_orders_status ON orders(status);
CREATE INDEX IF NOT EXISTS idx_orders_created_at ON orders(created_at);
CREATE INDEX IF NOT EXISTS idx_order_items_order_id ON order_items(order_id);
CREATE INDEX IF NOT EXISTS idx_promo_codes_code ON promo_codes(code);
CREATE INDEX IF NOT EXISTS idx_customer_profiles_user_id ON customer_profiles(user_id);
CREATE INDEX IF NOT EXISTS idx_table_reservations_date ON table_reservations(reservation_date);
CREATE INDEX IF NOT EXISTS idx_notifications_user_id ON notifications(user_id);