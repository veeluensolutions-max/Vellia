// ============================================================================
// VELLIA 2.0 — FASE 2: ORQUESTRADOR DE COLETORES PÚBLICOS (Serverless / Cron)
// Rota: GET /api/collectors/run?source=pncp|comprasgov|all&days=3&maxPages=2
// ============================================================================
import { collectPNCP } from "./pncp.js";
import { collectComprasGov } from "./comprasgov.js";
import { dedupeIdempotent } from "./base-collector.js";

export default async function handler(req, res) {
    res.setHeader("Access-Control-Allow-Origin", "*");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization");
    if (req.method === "OPTIONS") return res.status(200).end();

    const source = String(req.query?.source || "all").toLowerCase();
    const days = Math.min(15, Math.max(1, parseInt(req.query?.days || "3", 10) || 3));
    const maxPages = Math.min(5, Math.max(1, parseInt(req.query?.maxPages || "2", 10) || 2));
    const pageSize = Math.min(50, Math.max(5, parseInt(req.query?.pageSize || "20", 10) || 20));
    const executedBy = String(req.query?.user || "cron_scheduler");

    const runs = [];
    let rawItems = [];

    if (source === "pncp" || source === "all") {
        const r = await collectPNCP({ days, maxPages, pageSize, executedBy });
        runs.push(r.run);
        rawItems = rawItems.concat(r.items);
    }

    if (source === "comprasgov" || source === "all") {
        const r = await collectComprasGov({ days, maxPages, pageSize, executedBy });
        runs.push(r.run);
        rawItems = rawItems.concat(r.items);
    }

    const deduplicated = dedupeIdempotent(rawItems);

    return res.status(200).json({
        ok: true,
        executedAt: new Date().toISOString(),
        params: { source, days, maxPages, pageSize },
        summary: {
            rawFetched: rawItems.length,
            uniqueOpportunities: deduplicated.length,
            duplicatesMergedByPncp: rawItems.length - deduplicated.length
        },
        runs,
        opportunities: deduplicated
    });
}
