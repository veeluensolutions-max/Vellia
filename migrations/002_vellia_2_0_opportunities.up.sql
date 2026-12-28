-- ============================================================================
-- VELLIA 2.0 — MIGRAÇÃO REVERSÍVEL FASE 2 (UP)
-- Cria tabelas normalizadas de oportunidades e proveniência multi-fonte.
-- Valores desconhecidos permanecem NULL (nunca preenchidos com 0).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.vellia_opportunities (
    id TEXT PRIMARY KEY,
    record_type TEXT NOT NULL DEFAULT 'EDITAL' CHECK (record_type IN ('EDITAL', 'DISPENSA', 'COTACAO', 'CONVITE', 'PCA', 'CONTRATO', 'ALVO')),
    pncp_control_number TEXT UNIQUE,
    external_id TEXT,
    primary_source_id TEXT REFERENCES public.vellia_sources(id),
    buyer_name TEXT NOT NULL,
    buyer_cnpj TEXT,
    state_uf TEXT,
    city TEXT,
    modality TEXT,
    object_summary TEXT NOT NULL,
    estimated_value NUMERIC,
    published_at TIMESTAMPTZ,
    opening_at TIMESTAMPTZ,
    closing_at TIMESTAMPTZ,
    official_url TEXT,
    status TEXT NOT NULL DEFAULT 'ABERTA',
    raw_payload JSONB,
    collected_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.vellia_opportunity_sources (
    id TEXT PRIMARY KEY,
    opportunity_id TEXT NOT NULL REFERENCES public.vellia_opportunities(id) ON DELETE CASCADE,
    source_id TEXT NOT NULL REFERENCES public.vellia_sources(id),
    external_id TEXT,
    official_url TEXT,
    first_seen_at TIMESTAMPTZ DEFAULT NOW(),
    last_seen_at TIMESTAMPTZ DEFAULT NOW(),
    UNIQUE (opportunity_id, source_id)
);

CREATE INDEX IF NOT EXISTS idx_vellia_opp_pncp ON public.vellia_opportunities(pncp_control_number);
CREATE INDEX IF NOT EXISTS idx_vellia_opp_uf ON public.vellia_opportunities(state_uf);
CREATE INDEX IF NOT EXISTS idx_vellia_opp_published ON public.vellia_opportunities(published_at DESC);
