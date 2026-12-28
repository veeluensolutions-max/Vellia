-- ============================================================================
-- VELLIA 2.0 — MIGRAÇÃO REVERSÍVEL FASE 6 (DOWN / ROLLBACK)
-- ============================================================================

DROP INDEX IF EXISTS public.idx_pipeline_v2_stage;
DROP TABLE IF EXISTS public.vellia_alert_preferences;
DROP TABLE IF EXISTS public.vellia_commercial_pipeline;
