-- ============================================================================
-- VELLIA 2.0 — MIGRAÇÃO REVERSÍVEL FASE 1 (UP)
-- 100% aditiva: não altera nem remove nenhuma tabela ou registro existente.
-- ============================================================================

-- 1. Catálogo de Fontes e Plataformas (Portais Públicos e Privados)
CREATE TABLE IF NOT EXISTS public.vellia_sources (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('PUBLICO_P1', 'PUBLICO_P2', 'PRIVADO')),
    official_url TEXT,
    integration_type TEXT NOT NULL DEFAULT 'MANUAL' CHECK (integration_type IN ('API_OFICIAL', 'RSS_FEED', 'MANUAL')),
    status TEXT NOT NULL DEFAULT 'A_VALIDAR' CHECK (status IN ('A_VALIDAR', 'ATIVO', 'EM_VALIDACAO', 'MANUAL', 'ERRO')),
    limitation_notes TEXT,
    schedule_hours INTEGER DEFAULT 6,
    last_run_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Cadastro de Compradores Estratégicos (Alvos de Prospecção)
CREATE TABLE IF NOT EXISTS public.vellia_buyers (
    id TEXT PRIMARY KEY,
    record_type TEXT NOT NULL DEFAULT 'ALVO' CHECK (record_type IN ('ALVO', 'CLIENTE_ATIVO')),
    trade_name TEXT NOT NULL,
    legal_name TEXT,
    cnpj TEXT,
    economic_group TEXT,
    operational_unit TEXT,
    segment TEXT NOT NULL,
    state_uf TEXT,
    city TEXT,
    official_site TEXT,
    procurement_platform TEXT,
    supplier_portal_url TEXT,
    homologation_excelencia TEXT DEFAULT 'Não Iniciada',
    homologation_veeluen TEXT DEFAULT 'Não Iniciada',
    compatible_services JSONB DEFAULT '[]'::jsonb,
    commercial_owner TEXT,
    contact_history JSONB DEFAULT '[]'::jsonb,
    next_action TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 3. Taxonomia Editável de Serviços por Empresa
CREATE TABLE IF NOT EXISTS public.vellia_service_taxonomy (
    id TEXT PRIMARY KEY,
    company TEXT NOT NULL CHECK (company IN ('Excelência Ambiental', 'Veeluen Solutions', 'Ambas')),
    service_name TEXT NOT NULL,
    priority_level TEXT NOT NULL DEFAULT 'ALTA' CHECK (priority_level IN ('ALTA', 'MEDIA', 'CONDICIONAL')),
    keywords JSONB DEFAULT '[]'::jsonb,
    synonyms JSONB DEFAULT '[]'::jsonb,
    negative_terms JSONB DEFAULT '[]'::jsonb,
    classification_criteria TEXT,
    is_active BOOLEAN DEFAULT TRUE,
    updated_by TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 4. Registros de Execução de Coleta (source_runs)
CREATE TABLE IF NOT EXISTS public.vellia_source_runs (
    id TEXT PRIMARY KEY,
    source_id TEXT REFERENCES public.vellia_sources(id) ON DELETE CASCADE,
    started_at TIMESTAMPTZ DEFAULT NOW(),
    finished_at TIMESTAMPTZ,
    status TEXT NOT NULL DEFAULT 'AGUARDANDO' CHECK (status IN ('AGUARDANDO', 'RUNNING', 'SUCCESS', 'PARTIAL', 'ERROR')),
    items_fetched INTEGER DEFAULT 0,
    items_new INTEGER DEFAULT 0,
    error_message TEXT,
    executed_by TEXT DEFAULT 'sistema'
);

CREATE INDEX IF NOT EXISTS idx_vellia_buyers_segment ON public.vellia_buyers(segment);
CREATE INDEX IF NOT EXISTS idx_vellia_sources_status ON public.vellia_sources(status);
CREATE INDEX IF NOT EXISTS idx_vellia_runs_source ON public.vellia_source_runs(source_id, started_at DESC);
