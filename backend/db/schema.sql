-- PostgreSQL schema (mirrors db/models.py). Mounted by docker-compose into /docker-entrypoint-initdb.d.
-- The API also creates these tables automatically on start-up, so running this file is optional.
CREATE TABLE IF NOT EXISTS users (
  id SERIAL PRIMARY KEY, username VARCHAR(64) UNIQUE NOT NULL, full_name VARCHAR(120) DEFAULT '',
  password_hash VARCHAR(256) NOT NULL, role VARCHAR(20) DEFAULT 'analyst', created_at TIMESTAMPTZ DEFAULT now());
CREATE TABLE IF NOT EXISTS predictions (
  id SERIAL PRIMARY KEY, kind VARCHAR(10) NOT NULL, user_id INT REFERENCES users(id),
  inputs JSONB NOT NULL, probability DOUBLE PRECISION NOT NULL, raw_probability DOUBLE PRECISION NOT NULL,
  decision VARCHAR(12) NOT NULL, risk_level VARCHAR(16) NOT NULL, score INT, threshold DOUBLE PRECISION NOT NULL,
  model_version VARCHAR(20) NOT NULL, created_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS ix_pred_kind ON predictions(kind);
CREATE INDEX IF NOT EXISTS ix_pred_decision ON predictions(decision);
CREATE INDEX IF NOT EXISTS ix_pred_created ON predictions(created_at);
CREATE TABLE IF NOT EXISTS explanations (
  id SERIAL PRIMARY KEY, prediction_id INT NOT NULL REFERENCES predictions(id) ON DELETE CASCADE,
  method VARCHAR(20) NOT NULL, payload JSONB NOT NULL, created_at TIMESTAMPTZ DEFAULT now());
CREATE INDEX IF NOT EXISTS ix_expl_pred ON explanations(prediction_id);
CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY, ts TIMESTAMPTZ DEFAULT now(), user_id INT, username VARCHAR(64) DEFAULT 'anonymous',
  action VARCHAR(40) NOT NULL, entity VARCHAR(40), entity_id INT, detail JSONB, ip VARCHAR(64));
CREATE INDEX IF NOT EXISTS ix_audit_ts ON audit_logs(ts);
CREATE INDEX IF NOT EXISTS ix_audit_action ON audit_logs(action);
