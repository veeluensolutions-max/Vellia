-- ============================================================================
-- VELLIA 2.0 — MIGRAÇÃO REVERSÍVEL FASE 3 (DOWN / ROLLBACK)
-- ============================================================================

DROP INDEX IF EXISTS public.idx_vellia_matches_review;
DROP INDEX IF EXISTS public.idx_vellia_matches_score;
DROP INDEX IF EXISTS public.idx_vellia_matches_opp;

DROP TABLE IF EXISTS public.vellia_opportunity_matches;
