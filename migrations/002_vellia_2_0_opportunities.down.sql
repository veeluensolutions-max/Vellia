-- ============================================================================
-- VELLIA 2.0 — MIGRAÇÃO REVERSÍVEL FASE 2 (DOWN / ROLLBACK)
-- ============================================================================

DROP INDEX IF EXISTS public.idx_vellia_opp_published;
DROP INDEX IF EXISTS public.idx_vellia_opp_uf;
DROP INDEX IF EXISTS public.idx_vellia_opp_pncp;

DROP TABLE IF EXISTS public.vellia_opportunity_sources;
DROP TABLE IF EXISTS public.vellia_opportunities;
