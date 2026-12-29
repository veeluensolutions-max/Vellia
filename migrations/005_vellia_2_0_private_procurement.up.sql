-- ============================================================================
-- VELLIA 2.0 — MIGRAÇÃO REVERSÍVEL FASE 5 (UP)
-- Módulo de Compras Privadas: separa Homologação de Oportunidade Comercial.
-- ============================================================================

-- 1. Controle de Homologação por Comprador, Unidade, Plataforma e Empresa
CREATE TABLE IF NOT EXISTS public.vellia_private_homologations (
    id TEXT PRIMARY KEY,
    buyer_id TEXT REFERENCES public.vellia_buyers(id) ON DELETE CASCADE,
    company TEXT NOT NULL CHECK (company IN ('Excelência Ambiental', 'Veeluen Solutions')),
    operational_unit TEXT,
    platform_name TEXT NOT NULL,
    homologation_stage TEXT NOT NULL DEFAULT 'Alvo identificado' CHECK (
        homologation_stage IN (
            'Alvo identificado',
            'Cadastro solicitado',
            'Documentação enviada',
            'Homologação pendente',
            'Homologado',
            'Reprovado / Pendência'
        )
    ),
    valid_until DATE,
    responsible_email TEXT,
    notes TEXT,
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- 2. Convites e Cotações Privadas (Fluxo Comercial separado da Homologação)
CREATE TABLE IF NOT EXISTS public.vellia_private_rfqs (
    id TEXT PRIMARY KEY,
    record_type TEXT NOT NULL DEFAULT 'COTACAO' CHECK (record_type IN ('COTACAO', 'CONVITE')),
    buyer_id TEXT REFERENCES public.vellia_buyers(id),
    buyer_name TEXT NOT NULL,
    operational_unit TEXT,
    platform_name TEXT NOT NULL,
    company TEXT NOT NULL CHECK (company IN ('Excelência Ambiental', 'Veeluen Solutions', 'Ambas')),
    object_summary TEXT NOT NULL,
    commercial_stage TEXT NOT NULL DEFAULT 'Convite recebido' CHECK (
        commercial_stage IN (
            'Convite recebido',
            'Análise da cotação',
            'Proposta',
            'Ganho',
            'Perdido',
            'Desistido'
        )
    ),
    estimated_value NUMERIC,
    deadline_at TIMESTAMPTZ,
    source_channel TEXT NOT NULL DEFAULT 'MANUAL' CHECK (source_channel IN ('MANUAL', 'EMAIL_IMPORT_AUTORIZADO')),
    responsible_email TEXT,
    notes TEXT,
    created_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_priv_homol_buyer ON public.vellia_private_homologations(buyer_id, company);
CREATE INDEX IF NOT EXISTS idx_priv_rfq_stage ON public.vellia_private_rfqs(commercial_stage);
