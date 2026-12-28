// ============================================================================
// VELLIA 2.0 — FASE 2: ADAPTADOR OFICIAL PNCP (API Consulta v1)
// Documentação oficial: https://pncp.gov.br/api/consulta/swagger-ui/index.html
// ============================================================================
import { fetchWithBackoff, createSourceRun } from "./base-collector.js";

function fmtPncpDate(dateObj) {
    return dateObj.toISOString().slice(0, 10).replace(/-/g, "");
}

function normalizePncpItem(item) {
    const pncpId = item.numeroControlePNCP || null;
    const rawVal = item.valorTotalEstimado;
    const estimatedValue = (rawVal !== null && rawVal !== undefined && rawVal !== "" && !isNaN(Number(rawVal)))
        ? Number(rawVal)
        : null; // Nunca preencher valor desconhecido com 0

    const modalityCode = Number(item.modalidadeId || 0);
    const recordType = modalityCode === 8 ? "DISPENSA" : "EDITAL";

    const cnpj = item.orgaoEntidade?.cnpj || null;
    const ano = item.anoCompra || null;
    const seq = item.sequencialCompra || null;
    const officialUrl = (cnpj && ano && seq)
        ? `https://pncp.gov.br/app/editais/${cnpj}/${ano}/${seq}`
        : (item.linkSistemaOrigem || "https://pncp.gov.br/");

    return {
        id: pncpId ? `opp_pncp_${pncpId.replace(/[^a-zA-Z0-9]/g, "_")}` : `opp_pncp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        recordType,
        pncpControlNumber: pncpId,
        externalId: pncpId || `${cnpj}_${ano}_${seq}`,
        primarySourceId: "src_pncp",
        buyerName: item.orgaoEntidade?.razaoSocial || "Órgão Público",
        buyerCnpj: cnpj,
        stateUf: item.unidadeOrgao?.ufSigla || null,
        city: item.unidadeOrgao?.municipioNome || null,
        modality: item.modalidadeNome || null,
        objectSummary: item.objetoCompra || "Objeto não informado",
        estimatedValue,
        publishedAt: item.dataPublicacaoPncp || null,
        openingAt: item.dataAberturaProposta || null,
        closingAt: item.dataEncerramentoProposta || null,
        officialUrl,
        status: "ABERTA",
        collectedAt: new Date().toISOString()
    };
}

export async function collectPNCP({ days = 3, modality = 6, pageSize = 20, maxPages = 2, executedBy = "sistema" } = {}) {
    const run = createSourceRun("src_pncp", executedBy);
    const items = [];

    try {
        const end = new Date();
        const start = new Date(end.getTime() - Math.max(1, days) * 86400000);
        const dataInicial = fmtPncpDate(start);
        const dataFinal = fmtPncpDate(end);

        for (let page = 1; page <= maxPages; page++) {
            const url = `https://pncp.gov.br/api/consulta/v1/contratacoes/publicacao?dataInicial=${dataInicial}&dataFinal=${dataFinal}&codigoModalidadeContratacao=${modality}&pagina=${page}&tamanhoPagina=${pageSize}`;
            const json = await fetchWithBackoff(url);
            const batch = Array.isArray(json?.data) ? json.data : [];
            run.pagesProcessed = page;

            batch.forEach(raw => items.push(normalizePncpItem(raw)));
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
