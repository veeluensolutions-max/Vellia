-- ============================================================================
-- VELLIA 2.0 — MIGRAÇÃO REVERSÍVEL FASE 3 (UP)
-- Tabela de classificação inteligente, score 0-100 e revisão humana.
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.vellia_opportunity_matches (
    id TEXT PRIMARY KEY,
    opportunity_id TEXT NOT NULL REFERENCES public.vellia_opportunities(id) ON DELETE CASCADE,
    recommended_company TEXT CHECK (recommended_company IN ('Excelência Ambiental', 'Veeluen Solutions', 'Ambas', 'Nenhuma')),
    identified_services JSONB DEFAULT '[]'::jsonb,
    total_score INTEGER NOT NULL CHECK (total_score >= 0 AND total_score <= 100),
    score_breakdown JSONB NOT NULL,
    classification_band TEXT NOT NULL CHECK (classification_band IN ('PRIORIDADE_ALTA', 'ANALISE_COMERCIAL', 'REVISAO_NECESSARIA', 'BAIXA_ADERENCIA')),
    confidence_level TEXT NOT NULL CHECK (confidence_level IN ('ALTA', 'MEDIA', 'BAIXA')),
    justification TEXT,
    documentary_evidence JSONB DEFAULT '[]'::jsonb,
    mandatory_requirements JSONB DEFAULT '[]'::jsonb,
    identified_risks JSONB DEFAULT '[]'::jsonb,
    missing_information JSONB DEFAULT '[]'::jsonb,
    recommended_action TEXT NOT NULL,
    blocked BOOLEAN DEFAULT FALSE,
    needs_human_review BOOLEAN DEFAULT FALSE,
    human_review_status TEXT DEFAULT 'PENDENTE' CHECK (human_review_status IN ('PENDENTE', 'APROVADO', 'DESCARTADO')),
    reviewed_by TEXT,
    reviewed_at TIMESTAMPTZ,
    analysis_engine TEXT DEFAULT 'LEXICAL_FALLBACK',
    cache_hash TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_vellia_matches_opp ON public.vellia_opportunity_matches(opportunity_id);
CREATE INDEX IF NOT EXISTS idx_vellia_matches_score ON public.vellia_opportunity_matches(total_score DESC);
CREATE INDEX IF NOT EXISTS idx_vellia_matches_review ON public.vellia_opportunity_matches(human_review_status);
