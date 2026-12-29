-- ============================================================================
-- VELLIA 2.0 — MIGRAÇÃO REVERSÍVEL FASE 7 (DOWN / ROLLBACK RLS)
-- ============================================================================

ALTER TABLE IF EXISTS public.vellia_alert_preferences DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_commercial_pipeline DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_private_rfqs DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_private_homologations DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_future_radar DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_opportunity_matches DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_opportunity_sources DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_opportunities DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_source_runs DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_service_taxonomy DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_buyers DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS public.vellia_sources DISABLE ROW LEVEL SECURITY;
