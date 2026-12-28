// ============================================================================
// VELLIA 2.0 — FASE 2: ADAPTADOR OFICIAL COMPRAS.GOV.BR (Dados Abertos)
// Endpoint oficial: dadosabertos.compras.gov.br/modulo-contratacoes
// ============================================================================
import { fetchWithBackoff, createSourceRun } from "./base-collector.js";

function normalizeComprasGovItem(item) {
    const pncpId = item.numeroControlePNCP || null;
    const rawVal = item.valorTotalEstimado;
    const estimatedValue = (rawVal !== null && rawVal !== undefined && rawVal !== "" && !isNaN(Number(rawVal)))
        ? Number(rawVal)
        : null;

    const extId = item.idCompra || pncpId || `${item.orgaoEntidadeCnpj}_${item.anoCompraPncp}_${item.sequencialCompraPncp}`;
    const officialUrl = pncpId && item.orgaoEntidadeCnpj && item.anoCompraPncp && item.sequencialCompraPncp
        ? `https://pncp.gov.br/app/editais/${item.orgaoEntidadeCnpj}/${item.anoCompraPncp}/${item.sequencialCompraPncp}`
        : "https://www.gov.br/compras/";

    return {
        id: pncpId ? `opp_pncp_${pncpId.replace(/[^a-zA-Z0-9]/g, "_")}` : `opp_cg_${String(extId).replace(/[^a-zA-Z0-9]/g, "_")}`,
        recordType: Number(item.codigoModalidade) === 8 ? "DISPENSA" : "EDITAL",
        pncpControlNumber: pncpId,
        externalId: String(extId),
        primarySourceId: "src_comprasgov",
        buyerName: item.orgaoEntidadeRazaoSocial || "Órgão Federal / Compras.gov.br",
        buyerCnpj: item.orgaoEntidadeCnpj || null,
        stateUf: item.unidadeOrgaoUfSigla || null,
        city: item.unidadeOrgaoMunicipioNome || null,
        modality: item.modalidadeNome || null,
        objectSummary: item.objetoCompraPncp || item.objetoCompra || "Objeto não informado",
        estimatedValue,
        publishedAt: item.dataPublicacaoPncp || null,
        openingAt: item.dataAberturaPropostaPncp || null,
        closingAt: item.dataEncerramentoPropostaPncp || null,
        officialUrl,
        status: "ABERTA",
        collectedAt: new Date().toISOString()
    };
}

export async function collectComprasGov({ days = 3, modality = 6, pageSize = 20, maxPages = 2, executedBy = "sistema" } = {}) {
    const run = createSourceRun("src_comprasgov", executedBy);
    const items = [];

    try {
        const end = new Date();
        const start = new Date(end.getTime() - Math.max(1, days) * 86400000);
        const startStr = start.toISOString().slice(0, 10);
        const endStr = end.toISOString().slice(0, 10);

        for (let page = 1; page <= maxPages; page++) {
            const url = `https://dadosabertos.compras.gov.br/modulo-contratacoes/1_consultarContratacoes_PNCP_14133?pagina=${page}&tamanhoPagina=${pageSize}&dataPublicacaoPncpInicial=${startStr}&dataPublicacaoPncpFinal=${endStr}&codigoModalidade=${modality}`;
            const json = await fetchWithBackoff(url);
            const batch = Array.isArray(json?.resultado) ? json.resultado : (Array.isArray(json?.data) ? json.data : []);
            run.pagesProcessed = page;

            batch.forEach(raw => items.push(normalizeComprasGovItem(raw)));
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
