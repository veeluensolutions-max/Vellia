-- ============================================================================
-- VELLIA 2.0 — MIGRAÇÃO REVERSÍVEL FASE 6 (UP)
-- Funil Comercial 2.0 e Preferências Configuráveis da Central de Alertas.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.vellia_commercial_pipeline (
    id TEXT PRIMARY KEY,
    opportunity_id TEXT REFERENCES public.vellia_opportunities(id) ON DELETE SET NULL,
    company TEXT NOT NULL CHECK (company IN ('Excelência Ambiental', 'Veeluen Solutions', 'Ambas')),
    analyst_email TEXT,
    stage TEXT NOT NULL DEFAULT 'Captada' CHECK (
        stage IN (
            'Captada', 'Em análise', 'Qualificada', 'Decisão de concorrer',
            'Proposta em preparação', 'Proposta enviada', 'Aguardando resultado',
            'Ganha', 'Perdida', 'Desistida'
        )
    ),
    estimated_value NUMERIC,
    estimated_cost NUMERIC,
    proposal_value NUMERIC,
    contracted_value NUMERIC,
    estimated_margin_pct NUMERIC,
    next_action TEXT,
    loss_reason TEXT,
    movement_history JSONB DEFAULT '[]'::jsonb,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.vellia_alert_preferences (
    user_email TEXT PRIMARY KEY,
    high_score_alert BOOLEAN DEFAULT TRUE,
    closing_7_3_1_days BOOLEAN DEFAULT TRUE,
    amendments_alert BOOLEAN DEFAULT TRUE,
    future_radar_expiry BOOLEAN DEFAULT TRUE,
    integration_failures BOOLEAN DEFAULT TRUE,
    daily_digest_enabled BOOLEAN DEFAULT FALSE,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_pipeline_v2_stage ON public.vellia_commercial_pipeline(stage, company);
