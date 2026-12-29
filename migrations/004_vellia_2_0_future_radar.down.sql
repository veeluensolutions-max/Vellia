-- ============================================================================
-- VELLIA 2.0 — MIGRAÇÃO REVERSÍVEL FASE 4 (DOWN / ROLLBACK)
-- ============================================================================

DROP INDEX IF EXISTS public.idx_future_radar_company;
DROP INDEX IF EXISTS public.idx_future_radar_vigency;
DROP INDEX IF EXISTS public.idx_future_radar_type;

DROP TABLE IF EXISTS public.vellia_future_radar;
