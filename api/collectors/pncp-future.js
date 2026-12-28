// ============================================================================
// VELLIA 2.0 — FASE 4: COLETOR REAL DO RADAR DE CONTRATAÇÕES FUTURAS (PNCP)
// Monitora contratos vigentes e atas de registro de preços via API oficial PNCP
// Regra: Nunca misturar previsões/contratos vencendo com editais abertos.
// ============================================================================
import { fetchWithBackoff, createSourceRun } from "./base-collector.js";
import { classifyOpportunity } from "../intelligence/classifier.js";

function fmtPncpDate(dateObj) {
    return dateObj.toISOString().slice(0, 10).replace(/-/g, "");
}

export function computeExpiryBucket(vigencyEndIso) {
    if (!vigencyEndIso) return { daysToExpiry: null, alertBucket: null };
    const endTs = new Date(vigencyEndIso).getTime();
    if (isNaN(endTs)) return { daysToExpiry: null, alertBucket: null };
    const days = Math.ceil((endTs - Date.now()) / 86400000);
    if (days < 0) return { daysToExpiry: days, alertBucket: "VENCIDO" };
    if (days <= 30) return { daysToExpiry: days, alertBucket: "30d" };
    if (days <= 60) return { daysToExpiry: days, alertBucket: "60d" };
    if (days <= 90) return { daysToExpiry: days, alertBucket: "90d" };
    if (days <= 120) return { daysToExpiry: days, alertBucket: "120d" };
    if (days <= 180) return { daysToExpiry: days, alertBucket: "180d" };
    return { daysToExpiry: days, alertBucket: "ACIMA_180d" };
}

function normalizePncpContract(item) {
    const pncpId = item.numeroControlePNCP || null;
    const rawVal = item.valorGlobal ?? item.valorInicial;
    const knownValue = (rawVal !== null && rawVal !== undefined && rawVal !== "" && !isNaN(Number(rawVal)))
        ? Number(rawVal)
        : null; // Nunca preencher valor desconhecido com 0

    const vigencyStart = item.dataVigenciaInicio || null;
    const vigencyEnd = item.dataVigenciaFim || null;
    const { daysToExpiry, alertBucket } = computeExpiryBucket(vigencyEnd);

    const objText = item.objetoContrato || "Objeto não informado";
    const uf = item.unidadeOrgao?.ufSigla || null;
    const match = classifyOpportunity({
        id: pncpId || `ctr_${Date.now()}`,
        objectSummary: objText,
        stateUf: uf,
        estimatedValue: knownValue
    });

    const cnpj = item.orgaoEntidade?.cnpj || null;
    const ano = item.anoContrato || null;
    const seq = item.sequencialContrato || null;
    const officialSourceUrl = (cnpj && ano && seq)
        ? `https://pncp.gov.br/app/contratos/${cnpj}/${ano}/${seq}`
        : "https://pncp.gov.br/";

    return {
        id: pncpId ? `fut_ctr_${pncpId.replace(/[^a-zA-Z0-9]/g, "_")}` : `fut_ctr_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        recordType: "CONTRATO",
        isPrediction: true,
        pncpControlNumber: pncpId,
        buyerName: item.orgaoEntidade?.razaoSocial || "Órgão Público",
        buyerCnpj: cnpj,
        stateUf: uf,
        objectSummary: objText,
        currentSupplier: item.nomeRazaoSocialFornecedor || null,
        knownValue,
        expectedDate: vigencyEnd,
        vigencyStart,
        vigencyEnd,
        daysToExpiry,
        alertBucket,
        recommendedCompany: match.recommendedCompany,
        compatibleServices: match.identifiedServices,
        confidenceLevel: match.confidenceLevel,
        officialSourceUrl,
        nextAction: alertBucket && ["30d", "60d", "90d"].includes(alertBucket)
            ? "Iniciar contato preventivo de prospecção (contrato próximo do vencimento)"
            : "Monitorar vigência e eventuais aditivos",
        collectedAt: new Date().toISOString()
    };
}

export async function collectFutureContractsPNCP({ days = 5, pageSize = 20, maxPages = 2, executedBy = "sistema" } = {}) {
    const run = createSourceRun("src_pncp_contracts", executedBy);
    const items = [];

    try {
        const end = new Date();
        const start = new Date(end.getTime() - Math.max(1, days) * 86400000);
        const dataInicial = fmtPncpDate(start);
        const dataFinal = fmtPncpDate(end);

        for (let page = 1; page <= maxPages; page++) {
            const url = `https://pncp.gov.br/api/consulta/v1/contratos?dataInicial=${dataInicial}&dataFinal=${dataFinal}&pagina=${page}&tamanhoPagina=${pageSize}`;
            const json = await fetchWithBackoff(url);
            const batch = Array.isArray(json?.data) ? json.data : [];
            run.pagesProcessed = page;

            batch.forEach(raw => items.push(normalizePncpContract(raw)));
            if (batch.length < pageSize || (json?.paginasRestantes !== undefined && json.paginasRestantes <= 0)) {
                break;
            }
        }

        run.itemsFetched = items.length;
        run.itemsNew = items.length;
        run.status = "SUCCESS";
    } catch (err) {
        run.status = items.length > 0 ? "PARTIAL" : "ERROR";
        run.errorMessage = err.message || String(err);
    } finally {
        run.finishedAt = new Date().toISOString();
    }

    return { run, items };
}
