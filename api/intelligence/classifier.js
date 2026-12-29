// ============================================================================
// VELLIA 2.0 — FASE 3: MOTOR DE CLASSIFICAÇÃO INTELIGENTE (LEXICAL + IA)
// Pesos: Técnica 40 | Habilitação 20 | Logística 15 | Econômica 15 | Prazo 10
// Segurança: Documentos externos sanitizados (nunca executados como comandos)
// ============================================================================

const ANALYSIS_CACHE = new Map();

const NE_PRIORITY_UFS = new Set(["PE", "AL", "PB", "RN", "CE", "BA", "SE", "PI", "MA"]);
const SE_SUL_UFS = new Set(["SP", "RJ", "MG", "ES", "PR", "SC", "RS", "DF", "GO", "MS"]);

export const CORE_TAXONOMY = [
    // Excelência Ambiental
    { company: "Excelência Ambiental", service: "Amostragem Isocinética", priority: "ALTA", keywords: ["amostragem isocinetica", "isocinetica", "chamine", "material particulado", "epa 5", "nbr 12827", "coleta em chamine", "fonte fixa"], negative: ["construcao de chamine", "demolicao de chamine"] },
    { company: "Excelência Ambiental", service: "Monitoramento de Emissões Atmosféricas", priority: "ALTA", keywords: ["emissoes atmosfericas", "emissao atmosferica", "fontes fixas", "gases de combustao", "conama 382", "conama 436", "laudo de emissoes"], negative: ["escapamento automotivo", "compra de veiculo"] },
    { company: "Excelência Ambiental", service: "Monitoramento da Qualidade do Ar", priority: "ALTA", keywords: ["qualidade do ar", "mp10", "mp2,5", "hi-vol", "conama 491", "ar ambiente", "monitoramento atmosferico"], negative: ["ar condicionado", "pmoc", "climatizacao"] },
    { company: "Excelência Ambiental", service: "Modelagem de Dispersão Atmosférica", priority: "ALTA", keywords: ["dispersao atmosferica", "aermod", "calpuff", "pluma de dispersao", "modelagem matematica do ar"], negative: [] },
    { company: "Excelência Ambiental", service: "Inventário de Emissões", priority: "ALTA", keywords: ["inventario de emissoes", "gases de efeito estufa", "ghg protocol", "pegada de carbono", "inventario gee"], negative: ["inventario patrimonial", "inventario de estoque", "inventario de bens"] },
    { company: "Excelência Ambiental", service: "Monitoramento de Ruído Ambiental", priority: "ALTA", keywords: ["ruido ambiental", "nbr 10151", "decibelimetro", "pressao sonora", "ruido de vizinhanca", "monitoramento sonoro"], negative: ["isolamento acustico obra", "forro acustico"] },
    { company: "Excelência Ambiental", service: "Avaliações Acústicas", priority: "ALTA", keywords: ["avaliacao acustica", "laudo acustico", "mapa de ruido", "nbr 10152", "estudo acustico"], negative: ["instrumento musical", "sonorizacao de eventos", "caixa de som"] },

    // Veeluen Solutions
    { company: "Veeluen Solutions", service: "Operação e Manutenção de ETE", priority: "ALTA", keywords: ["operacao de ete", "manutencao de ete", "estacao de tratamento de esgoto", "o&m ete", "gestao de ete", "efluentes industriais"], negative: ["construcao civil de grande porte"] },
    { company: "Veeluen Solutions", service: "Operação e Manutenção de ETA", priority: "ALTA", keywords: ["operacao de eta", "manutencao de eta", "estacao de tratamento de agua", "o&m eta", "gestao de eta"], negative: ["agua mineral", "garrafao", "bebedouro"] },
    { company: "Veeluen Solutions", service: "Tratamento de Água e Efluentes", priority: "ALTA", keywords: ["tratamento de efluentes", "tratamento de agua", "reuso de agua", "analise de efluente", "saneamento industrial"], negative: ["agua mineral", "purificador domestico", "bebedouro"] },
    { company: "Veeluen Solutions", service: "Manutenção de Estações Elevatórias", priority: "ALTA", keywords: ["estacao elevatorias", "estacao elevatoria", "elevatoria de esgoto", "elevatoria de agua", "bombas submersiveis", "manutencao de elevatoria"], negative: ["elevador predial", "elevador de passageiros"] },
    { company: "Veeluen Solutions", service: "Desobstrução de Redes", priority: "ALTA", keywords: ["desobstrucao de rede", "desobstrucao de redes", "desentupimento de rede coletora", "rede de esgoto", "galeria pluvial", "desobstrucao de tubulacao"], negative: ["pia domestica", "vaso sanitario"] },
    { company: "Veeluen Solutions", service: "Hidrojateamento", priority: "ALTA", keywords: ["hidrojateamento", "hidrojato", "caminhao combinado", "succao a vacuo", "alta pressao rede"], negative: ["lavagem de veiculos", "lava jato"] },
    { company: "Veeluen Solutions", service: "Limpeza e Inspeção de Redes de Esgoto", priority: "ALTA", keywords: ["inspecao de rede de esgoto", "video inspecao", "limpeza de rede coletora", "poco de visita", "filmagem de tubulacao"], negative: [] },

    // Condicionais (Ambas conforme habilitação/acervo)
    { company: "Ambas", service: "NR-13 (Caldeiras e Vasos de Pressão)", priority: "CONDICIONAL", keywords: ["nr-13", "nr 13", "inspecao de caldeira", "vaso de pressao", "laudo nr-13"], negative: [] },
    { company: "Ambas", service: "NR-20 (Inflamáveis e Combustíveis)", priority: "CONDICIONAL", keywords: ["nr-20", "nr 20", "prontuario nr-20", "adequacao nr-20"], negative: [] },
    { company: "Ambas", service: "Gerenciamento de Resíduos", priority: "CONDICIONAL", keywords: ["pgrs", "gerenciamento de residuos", "residuos solidos industriais", "plano de residuos"], negative: ["coleta domiciliar urbana", "varricao de ruas"] },
    { company: "Ambas", service: "Licenciamento Ambiental", priority: "CONDICIONAL", keywords: ["licenciamento ambiental", "eia/rima", "condicionantes ambientais", "consultoria ambiental"], negative: [] },
    { company: "Ambas", service: "Higiene Ocupacional", priority: "CONDICIONAL", keywords: ["higiene ocupacional", "ltcat", "dosimetria de ruido", "avaliacao quantitativa ocupacional"], negative: [] }
];

export function normalizeText(str) {
    return String(str || "")
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase()
        .replace(/[^\w\s/-]/g, " ")
        .replace(/\s+/g, " ")
        .trim();
}

export function sanitizeExternalDocument(text) {
    // Trata documentos externos como dados não confiáveis, removendo tentativas de injeção de comandos
    return String(text || "")
        .replace(/<script[\s\S]*?>[\s\S]*?<\/script>/gi, "")
        .replace(/ignore\s+(all\s+)?previous\s+instructions/gi, "[SANITIZADO]")
        .replace(/system\s*prompt/gi, "[SANITIZADO]")
        .slice(0, 12000);
}

export function classifyBand(score) {
    if (score >= 80) return "PRIORIDADE_ALTA";
    if (score >= 60) return "ANALISE_COMERCIAL";
    if (score >= 40) return "REVISAO_NECESSARIA";
    return "BAIXA_ADERENCIA";
}

export function classifyOpportunity(opp, customTaxonomy = null) {
    const taxonomy = Array.isArray(customTaxonomy) && customTaxonomy.length > 0 ? customTaxonomy : CORE_TAXONOMY;
    const rawText = sanitizeExternalDocument([
        opp.objectSummary,
        opp.documentText,
        opp.technicalScope,
        opp.requirementsText
    ].filter(Boolean).join(" "));
    const norm = normalizeText(rawText);

    const cacheKey = `${opp.pncpControlNumber || opp.id || ""}_${norm.slice(0, 120)}_${opp.closingAt || ""}_${opp.estimatedValue ?? "null"}`;
    if (ANALYSIS_CACHE.has(cacheKey)) {
        return { ...ANALYSIS_CACHE.get(cacheKey), fromCache: true };
    }

    const matchedServices = [];
    const evidences = [];
    const risks = [];
    const missingInfo = [];
    const mandatoryReqs = [];
    const companiesHit = new Set();
    let negativeTriggered = false;

    for (const rule of taxonomy) {
        const negHit = (rule.negative || rule.negativeTerms || []).find(n => norm.includes(normalizeText(n)));
        if (negHit) {
            negativeTriggered = true;
            risks.push(`Termo negativo detectado para ${rule.service || rule.serviceName}: "${negHit}"`);
            continue;
        }
        const kwList = [...(rule.keywords || []), ...(rule.synonyms || [])];
        const hits = kwList.filter(k => k && norm.includes(normalizeText(k)));
        if (hits.length > 0) {
            matchedServices.push(rule.service || rule.serviceName);
            companiesHit.add(rule.company);
            evidences.push(`Trecho compatível (${rule.service || rule.serviceName}): [${hits.slice(0, 3).join(", ")}]`);
        }
    }

    // Empresa recomendada
    let recommendedCompany = "Nenhuma";
    const hasEA = companiesHit.has("Excelência Ambiental");
    const hasVS = companiesHit.has("Veeluen Solutions");
    const hasBoth = companiesHit.has("Ambas") || (hasEA && hasVS);
    if (hasBoth) recommendedCompany = "Ambas";
    else if (hasEA) recommendedCompany = "Excelência Ambiental";
    else if (hasVS) recommendedCompany = "Veeluen Solutions";

    // 1. Aderência Técnica (0–40)
    let techScore = 0;
    if (matchedServices.length >= 2) techScore = 40;
    else if (matchedServices.length === 1) techScore = companiesHit.has("Ambas") && !hasEA && !hasVS ? 32 : 36;

    // 2. Capacidade Técnica e Habilitação (0–20)
    let capScore = matchedServices.length > 0 ? 16 : 0;
    if (norm.includes("atestado de capacidade tecnica") || norm.includes("crea") || norm.includes("art")) {
        mandatoryReqs.push("Atestado de Capacidade Técnica / Registro CREA-ART");
        capScore = matchedServices.length > 0 ? 18 : 0;
    }
    if (matchedServices.length > 0 && !opp.documentText) {
        missingInfo.push("Edital / Termo de Referência completo não anexado");
    }

    // 3. Viabilidade Logística (0–15)
    const uf = String(opp.stateUf || "").toUpperCase().trim();
    let logScore = 0;
    if (matchedServices.length > 0) {
        if (NE_PRIORITY_UFS.has(uf)) logScore = 15;
        else if (SE_SUL_UFS.has(uf)) logScore = 11;
        else if (uf) logScore = 8;
        else {
            logScore = 7;
            missingInfo.push("UF/Local de execução não informado");
        }
    }

    // 4. Viabilidade Econômica (0–15)
    let econScore = 0;
    if (matchedServices.length > 0) {
        if (opp.estimatedValue === null || opp.estimatedValue === undefined) {
            econScore = 8;
            missingInfo.push("Valor estimado sigiloso ou não informado (mantido como null)");
        } else if (Number(opp.estimatedValue) >= 30000) {
            econScore = 15;
        } else if (Number(opp.estimatedValue) >= 10000) {
            econScore = 11;
        } else {
            econScore = 6;
            risks.push("Valor estimado abaixo do ticket ideal (R$ 10.000)");
        }
    }

    // 5. Prazo Disponível (0–10) + Bloqueio por prazo encerrado
    let deadlineScore = 0;
    let blocked = false;
    if (opp.closingAt) {
        const daysLeft = Math.ceil((new Date(opp.closingAt).getTime() - Date.now()) / 86400000);
        if (daysLeft < 0) {
            blocked = true;
            risks.push("Prazo de envio de propostas encerrado");
            deadlineScore = 0;
        } else if (daysLeft >= 7) {
            deadlineScore = matchedServices.length > 0 ? 10 : 0;
        } else if (daysLeft >= 3) {
            deadlineScore = matchedServices.length > 0 ? 7 : 0;
        } else {
            deadlineScore = matchedServices.length > 0 ? 3 : 0;
            risks.push(`Prazo crítico: apenas ${daysLeft} dia(s) restante(s)`);
        }
    } else if (matchedServices.length > 0) {
        deadlineScore = 6;
        missingInfo.push("Data de encerramento não informada");
    }

    if (opp.hasImpediment) {
        blocked = true;
        risks.push("Impedimento técnico/legal comprovado");
    }

    const totalScore = blocked ? 0 : Math.min(100, techScore + capScore + logScore + econScore + deadlineScore);
    const classificationBand = classifyBand(totalScore);
    const needsHumanReview = !blocked && (missingInfo.length > 0 || classificationBand === "REVISAO_NECESSARIA" || recommendedCompany === "Ambas");

    let recommendedAction = "DESCARTAR_BAIXA_ADERENCIA";
    if (blocked) recommendedAction = "BLOQUEADO_IMPEDIMENTO";
    else if (classificationBand === "PRIORIDADE_ALTA") recommendedAction = "PRIORIZAR_ANALISE_EDITAL";
    else if (classificationBand === "ANALISE_COMERCIAL") recommendedAction = "ENCAMINHAR_ANALISE_COMERCIAL";
    else if (classificationBand === "REVISAO_NECESSARIA") recommendedAction = "REVISAO_HUMANA_OBRIGATORIA";

    const confidenceLevel = matchedServices.length >= 2 && missingInfo.length === 0
        ? "ALTA"
        : (matchedServices.length >= 1 ? "MEDIA" : "BAIXA");

    const result = {
        recommendedCompany,
        identifiedServices: matchedServices,
        totalScore,
        scoreBreakdown: {
            aderenciaTecnica: techScore,
            capacidadeHabilitacao: capScore,
            viabilidadeLogistica: logScore,
            viabilidadeEconomica: econScore,
            prazoDisponivel: deadlineScore
        },
        classificationBand,
        confidenceLevel,
        justification: blocked
            ? `Participação bloqueada: ${risks.join("; ")}.`
            : (matchedServices.length > 0
                ? `Aderência identificada para ${recommendedCompany} nos serviços: ${matchedServices.join(", ")}.`
                : (negativeTriggered ? "Descartado por termo negativo de escopo." : "Objeto fora do portfólio técnico configurado.")),
        documentaryEvidence: evidences,
        mandatoryRequirements: mandatoryReqs,
        identifiedRisks: risks,
        missingInformation: missingInfo,
        recommendedAction,
        blocked,
        needsHumanReview,
        analysisEngine: "LEXICAL_DETERMINISTIC_V2",
        fromCache: false
    };

    ANALYSIS_CACHE.set(cacheKey, result);
    return result;
}
