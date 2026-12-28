-- ============================================================================
-- VELLIA 2.0 — MIGRAÇÃO REVERSÍVEL FASE 4 (UP)
-- Radar de Contratações Futuras (PCA, Contratos Vigentes, Atas e Aditivos)
-- Estritamente separado de editais efetivamente abertos (vellia_opportunities).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.vellia_future_radar (
    id TEXT PRIMARY KEY,
    record_type TEXT NOT NULL CHECK (record_type IN ('PCA', 'CONTRATO', 'ATA', 'ADITIVO')),
    external_id TEXT,
    pncp_control_number TEXT,
    buyer_name TEXT NOT NULL,
    buyer_cnpj TEXT,
    state_uf TEXT,
    object_summary TEXT NOT NULL,
    current_supplier TEXT,
    known_value NUMERIC,
    expected_date DATE,
    vigency_start DATE,
    vigency_end DATE,
    alert_bucket TEXT CHECK (alert_bucket IN ('30d', '60d', '90d', '120d', '180d', 'ACIMA_180d', 'VENCIDO')),
    recommended_company TEXT CHECK (recommended_company IN ('Excelência Ambiental', 'Veeluen Solutions', 'Ambas', 'Nenhuma')),
    compatible_services JSONB DEFAULT '[]'::jsonb,
    confidence_level TEXT DEFAULT 'MEDIA' CHECK (confidence_level IN ('ALTA', 'MEDIA', 'BAIXA')),
    official_source_url TEXT,
    next_action TEXT,
    is_prediction BOOLEAN NOT NULL DEFAULT TRUE,
    collected_at TIMESTAMPTZ DEFAULT NOW(),
    updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_future_radar_type ON public.vellia_future_radar(record_type);
CREATE INDEX IF NOT EXISTS idx_future_radar_vigency ON public.vellia_future_radar(vigency_end ASC);
CREATE INDEX IF NOT EXISTS idx_future_radar_company ON public.vellia_future_radar(recommended_company);
