-- VID — schéma de base de données (PostgreSQL)

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- Comptes utilisateurs (entreprises / marketeurs)
CREATE TABLE IF NOT EXISTS users (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email         TEXT UNIQUE NOT NULL,
  password_hash TEXT,                        -- NULL if the account was created via Google or trial signup
  google_id     TEXT UNIQUE,                  -- Google token subject, NULL otherwise
  trial_started_at TIMESTAMPTZ,               -- set when the 7-day free trial begins
  trial_ends_at     TIMESTAMPTZ,              -- trial_started_at + 7 days
  company_name  TEXT,
  role          TEXT NOT NULL DEFAULT 'user', -- 'user' | 'admin'
  -- Charte graphique de l'entreprise, réutilisée dans l'éditeur
  brand_colors  JSONB DEFAULT '[]'::jsonb,     -- ex: ["#0A0A0A", "#D4FF3D"]
  brand_fonts   JSONB DEFAULT '[]'::jsonb,     -- ex: ["Inter", "Georgia"]
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Modèles (templates) uploadés par l'admin de la plateforme
-- Un template est une structure de calques (layers), pas une vidéo pré-rendue,
-- pour que l'utilisateur final puisse modifier texte/couleur/police.
CREATE TABLE IF NOT EXISTS templates (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name          TEXT NOT NULL,
  category      TEXT NOT NULL,              -- 'interview' | 'event' | 'tuto' | ...
  description   TEXT,
  thumbnail_url TEXT,
  -- Définition des calques par ratio, ex:
  -- { "1/1": [ {type:"text", key:"title", xPct:8, yPct:78, size:26, editable:true}, ... ],
  --   "9/16": [ ... ] }
  layers        JSONB NOT NULL,
  created_by    UUID REFERENCES users(id),
  is_published  BOOLEAN NOT NULL DEFAULT true,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Tâches d'export/rendu (upload brut -> conversion MP4 finale)
CREATE TABLE IF NOT EXISTS export_jobs (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id         UUID REFERENCES users(id),
  template_id     UUID REFERENCES templates(id),
  aspect_ratio    TEXT NOT NULL,             -- '9/16' | '16/9' | '4/5' | '1/1'
  source_path     TEXT NOT NULL,             -- fichier .webm reçu du navigateur
  output_path     TEXT,                      -- fichier .mp4 généré
  status          TEXT NOT NULL DEFAULT 'queued', -- queued | processing | done | failed
  error_message   TEXT,
  progress        INTEGER NOT NULL DEFAULT 0,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at    TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_templates_category ON templates(category);
CREATE INDEX IF NOT EXISTS idx_export_jobs_user ON export_jobs(user_id);
CREATE INDEX IF NOT EXISTS idx_export_jobs_status ON export_jobs(status);
