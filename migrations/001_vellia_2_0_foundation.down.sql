-- ============================================================================
-- VELLIA 2.0 — MIGRAÇÃO REVERSÍVEL FASE 1 (DOWN / ROLLBACK)
-- Remove exclusivamente as tabelas criadas na Fase 1, preservando 100% do legado.
-- ============================================================================

DROP INDEX IF EXISTS public.idx_vellia_runs_source;
DROP INDEX IF EXISTS public.idx_vellia_sources_status;
DROP INDEX IF EXISTS public.idx_vellia_buyers_segment;

DROP TABLE IF EXISTS public.vellia_source_runs;
DROP TABLE IF EXISTS public.vellia_service_taxonomy;
DROP TABLE IF EXISTS public.vellia_buyers;
DROP TABLE IF EXISTS public.vellia_sources;
