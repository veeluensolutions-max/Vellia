-- ============================================================================
-- VELLIA 2.0 — MIGRAÇÃO REVERSÍVEL FASE 7 (UP — SEGURANÇA & RLS)
-- Habilita Row Level Security (RLS) nas novas tabelas Vellia 2.0.
-- Não altera políticas das tabelas legadas.
-- ============================================================================

ALTER TABLE IF EXISTS public.vellia_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_buyers ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_service_taxonomy ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_source_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_opportunities ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_opportunity_sources ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_opportunity_matches ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_future_radar ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_private_homologations ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_private_rfqs ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_commercial_pipeline ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_alert_preferences ENABLE ROW LEVEL SECURITY;
