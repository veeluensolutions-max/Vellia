-- ============================================================================
-- VELLIA 2.0 — MIGRAÇÃO REVERSÍVEL FASE 5 (DOWN / ROLLBACK)
-- ============================================================================

DROP INDEX IF EXISTS public.idx_priv_rfq_stage;
DROP INDEX IF EXISTS public.idx_priv_homol_buyer;

DROP TABLE IF EXISTS public.vellia_private_rfqs;
DROP TABLE IF EXISTS public.vellia_private_homologations;
