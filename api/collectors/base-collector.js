// ============================================================================
// VELLIA 2.0 — FASE 2: BASE COLLECTOR (SSRF Allowlist, Backoff, Idempotência)
// ============================================================================

const ALLOWED_HOSTS = new Set([
    "pncp.gov.br",
    "dadosabertos.compras.gov.br"
]);

export function assertAllowedUrl(urlStr) {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== "https:") {
        throw new Error(`Protocolo não permitido (anti-SSRF): ${parsed.protocol}`);
    }
    if (!ALLOWED_HOSTS.has(parsed.hostname)) {
        throw new Error(`Host não autorizado na allowlist (anti-SSRF): ${parsed.hostname}`);
    }
    return parsed.toString();
}

export async function fetchWithBackoff(urlStr, options = {}, maxRetries = 3) {
    const safeUrl = assertAllowedUrl(urlStr);
    let lastErr = null;

    for (let attempt = 0; attempt <= maxRetries; attempt++) {
        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), options.timeoutMs || 15000);
        try {
            const res = await fetch(safeUrl, {
                method: "GET",
                headers: {
                    "Accept": "application/json",
                    "User-Agent": "Vellia-CRM-Collector/2.0 (Inteligencia Comercial)",
                    ...(options.headers || {})
                },
                signal: controller.signal
            });
            clearTimeout(timeoutId);

            if (res.ok) {
                return await res.json();
            }
            // Retry apenas em 429 ou 5xx
            if ((res.status === 429 || res.status >= 500) && attempt < maxRetries) {
                const delayMs = 500 * Math.pow(2.5, attempt);
                await new Promise(r => setTimeout(r, delayMs));
                continue;
            }
            throw new Error(`HTTP ${res.status} ${res.statusText}`);
        } catch (err) {
            clearTimeout(timeoutId);
            lastErr = err;
            if (attempt < maxRetries) {
                const delayMs = 500 * Math.pow(2.5, attempt);
                await new Promise(r => setTimeout(r, delayMs));
            }
        }
    }
    throw lastErr || new Error("Falha desconhecida ao consultar API externa.");
}

/**
 * Deduplicação conservadora e idempotente:
 * - Usa pncpControlNumber como chave prioritária quando disponível
 * - Caso contrário usa sourceId::externalId
 * - NUNCA funde registros apenas por semelhança textual
 */
export function dedupeIdempotent(records) {
    const map = new Map();
    for (const rec of records) {
        if (!rec) continue;
        const key = rec.pncpControlNumber
            ? `pncp:${rec.pncpControlNumber}`
            : `ext:${rec.primarySourceId}::${rec.externalId}`;

        if (!map.has(key)) {
            map.set(key, {
                ...rec,
                sources: [{
                    sourceId: rec.primarySourceId,
                    externalId: rec.externalId,
                    officialUrl: rec.officialUrl,
                    seenAt: rec.collectedAt
                }]
            });
        } else {
            const existing = map.get(key);
            const alreadyLinked = existing.sources.some(s => s.sourceId === rec.primarySourceId);
            if (!alreadyLinked) {
                existing.sources.push({
                    sourceId: rec.primarySourceId,
                    externalId: rec.externalId,
                    officialUrl: rec.officialUrl,
                    seenAt: rec.collectedAt
                });
            }
            // Completar campos nulos sem sobrescrever dados já confirmados
            if (existing.estimatedValue === null && rec.estimatedValue !== null) {
                existing.estimatedValue = rec.estimatedValue;
            }
            if (!existing.officialUrl && rec.officialUrl) {
                existing.officialUrl = rec.officialUrl;
            }
        }
    }
    return Array.from(map.values());
}

export function createSourceRun(sourceId, executedBy = "sistema") {
    return {
        id: `run_${sourceId}_${Date.now()}`,
        sourceId,
        startedAt: new Date().toISOString(),
        finishedAt: null,
        status: "RUNNING",
        itemsFetched: 0,
        itemsNew: 0,
        pagesProcessed: 0,
        errorMessage: null,
        executedBy
    };
}
