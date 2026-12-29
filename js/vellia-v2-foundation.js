import { Auth } from "./auth.js";
import { Store } from "./store.js";

// =========================================================================
// VELLIA 2.0 — FASE 1: FUNDAÇÃO, FEATURE FLAGS, FONTES, TAXONOMIA E COMPRADORES
// =========================================================================

export const VELLIA_FLAGS = {
    intelHub: true,              // Fase 1 — Catálogo de Fontes, Taxonomia e Compradores
    publicCollectors: true,      // Fase 2 — Coletores PNCP / Compras.gov.br (APIs Oficiais)
    aiScoring: true,             // Fase 3 — Score 0-100 e Deduplicação PNCP
    futureRadar: true,           // Fase 4 — Radar de Contratações Futuras (PCA/Contratos)
    privateProcurement: true,    // Fase 5 — Compras Privadas & Homologação
    commercialFunnelV2: true     // Fase 6 — Funil Comercial 2.0 & Alertas
};
window.VELLIA_FLAGS = VELLIA_FLAGS;

// ─── 1. CATÁLOGO ESTRUTURADO DE FONTES (NENHUMA MARCADA COMO ATIVA SEM EVIDÊNCIA) ───
export const DEFAULT_SOURCES = [
    // Prioridade 1 — Portais Públicos (PNCP e Compras.gov.br validados via API oficial na Fase 2)
    { id: "src_pncp", name: "PNCP (Portal Nacional de Contratações Públicas)", category: "PUBLICO_P1", officialUrl: "https://pncp.gov.br/", integrationType: "API_OFICIAL", status: "ATIVO", limitationNotes: "API oficial REST v1 validada (HTTP 200) com paginação, backoff e idempotência por numeroControlePNCP." },
    { id: "src_comprasgov", name: "Compras.gov.br", category: "PUBLICO_P1", officialUrl: "https://www.gov.br/compras/", integrationType: "API_OFICIAL", status: "ATIVO", limitationNotes: "API Dados Abertos oficial validada (HTTP 200) com paginação e backoff exponencial." },
    { id: "src_pe_integrado", name: "PE-Integrado (Pernambuco)", category: "PUBLICO_P1", officialUrl: "https://www.peintegrado.pe.gov.br/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "Sem API pública aberta confirmada; validar acesso manual." },
    { id: "src_pcp", name: "Portal de Compras Públicas", category: "PUBLICO_P1", officialUrl: "https://www.portaldecompraspublicas.com.br/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "Validar documentação/API na Fase 2." },
    { id: "src_bll", name: "BLL Compras", category: "PUBLICO_P1", officialUrl: "https://bll.org.br/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "A validar; respeitar termos de uso (sem automação de login)." },
    { id: "src_licitacoes_e", name: "Licitações-e (Banco do Brasil)", category: "PUBLICO_P1", officialUrl: "https://www.licitacoes-e.com.br/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "Portal com restrições de acesso; consulta manual a validar." },
    { id: "src_bnc", name: "BNC Compras", category: "PUBLICO_P1", officialUrl: "https://bnc.org.br/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "A validar na Fase 2." },
    { id: "src_licitanet", name: "Licitanet", category: "PUBLICO_P1", officialUrl: "https://licitanet.com.br/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "A validar na Fase 2." },
    { id: "src_licitar_digital", name: "Licitar Digital", category: "PUBLICO_P1", officialUrl: "https://licitardigital.com.br/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "A validar na Fase 2." },
    { id: "src_suape", name: "SUAPE — Portal de Licitações", category: "PUBLICO_P1", officialUrl: "https://www.suape.pe.gov.br/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "Consulta manual no portal oficial de SUAPE." },
    { id: "src_petronect", name: "Petronect (Petrobras / Transpetro)", category: "PUBLICO_P1", officialUrl: "https://www.petronect.com.br/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "Portal restrito; proibido automatizar login ou lances." },

    // Prioridade 2 — Avaliação em Segunda Etapa
    { id: "src_bbmnet", name: "BBMNET Licitações", category: "PUBLICO_P2", officialUrl: "https://novobbmnet.com.br/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "Avaliação prevista para segunda etapa." },
    { id: "src_comprasbr", name: "Compras BR", category: "PUBLICO_P2", officialUrl: "https://comprasbr.com.br/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "Avaliação prevista para segunda etapa." },
    { id: "src_licitamais", name: "Licita Mais Brasil", category: "PUBLICO_P2", officialUrl: "https://licitamaisbrasil.com.br/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "Avaliação prevista para segunda etapa." },
    { id: "src_caixa", name: "Licitações Caixa", category: "PUBLICO_P2", officialUrl: "https://www.licitacoes.caixa.gov.br/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "Avaliação prevista para segunda etapa." },
    { id: "src_sistema_s", name: "Sistema S (SENAI, SESI, SESC, SEBRAE)", category: "PUBLICO_P2", officialUrl: "https://licitacoes.sistemaindustria.org.br/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "Avaliação prevista para segunda etapa." },
    { id: "src_nordeste", name: "Portais Estaduais do Nordeste", category: "PUBLICO_P2", officialUrl: "", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "Mapeamento regional (BA, CE, AL, PB, RN, SE, PI, MA)." },
    { id: "src_m2a", name: "M2A Compras", category: "PUBLICO_P2", officialUrl: "https://www.m2acompras.com.br/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "Avaliação prevista para segunda etapa." },
    { id: "src_banrisul", name: "Pregão Banrisul", category: "PUBLICO_P2", officialUrl: "https://pregaobanrisul.com.br/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "Avaliação prevista para segunda etapa." },

    // Plataformas de Compras Privadas (Módulo Fase 5)
    { id: "priv_ariba", name: "SAP Business Network / Ariba", category: "PRIVADO", officialUrl: "https://supplier.ariba.com/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "Plataforma privada. Sem automação de login, lances ou envio de documentos." },
    { id: "priv_me", name: "Mercado Eletrônico", category: "PRIVADO", officialUrl: "https://www.me.com.br/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "Plataforma privada. Acompanhamento de homologação e convites." },
    { id: "priv_coupa", name: "Coupa Supplier Portal", category: "PRIVADO", officialUrl: "https://supplier.coupahost.com/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "Plataforma privada." },
    { id: "priv_websupply", name: "Websupply", category: "PRIVADO", officialUrl: "https://www.websupply.com.br/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "Plataforma privada." },
    { id: "priv_nimbi", name: "Nimbi", category: "PRIVADO", officialUrl: "https://www.nimbi.com.br/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "Plataforma privada." },
    { id: "priv_bionexo", name: "Bionexo", category: "PRIVADO", officialUrl: "https://www.bionexo.com/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "Plataforma privada." },
    { id: "priv_oracle", name: "Oracle Supplier Portal", category: "PRIVADO", officialUrl: "https://www.oracle.com/", integrationType: "MANUAL", status: "A_VALIDAR", limitationNotes: "Plataforma privada." }
];

// ─── 2. TAXONOMIA EDITÁVEL DE SERVIÇOS POR EMPRESA ─────────────────────────
export const DEFAULT_SERVICE_TAXONOMY = [
    // Excelência Ambiental
    { id: "tax_ea_1", company: "Excelência Ambiental", serviceName: "Amostragem Isocinética", priorityLevel: "ALTA", keywords: ["amostragem isocinética", "chaminé", "material particulado", "EPA 5", "NBR 12827"], synonyms: ["coleta em chaminé", "teste isocinético", "monitoramento de fonte fixa"], negativeTerms: ["construção de chaminé", "demolição"], criteria: "Exige equipe acreditada e equipamentos de coleta isocinética." },
    { id: "tax_ea_2", company: "Excelência Ambiental", serviceName: "Monitoramento de Emissões Atmosféricas", priorityLevel: "ALTA", keywords: ["emissões atmosféricas", "fontes fixas", "NOx", "SOx", "CO", "CONAMA 382", "CONAMA 436"], synonyms: ["análise de gases de combustão", "laudo de emissões"], negativeTerms: ["compra de veículo", "escapamento automotivo"], criteria: "Serviço técnico de medição em fontes estacionárias industriais." },
    { id: "tax_ea_3", company: "Excelência Ambiental", serviceName: "Monitoramento da Qualidade do Ar", priorityLevel: "ALTA", keywords: ["qualidade do ar", "MP10", "MP2,5", "PTS", "Hi-Vol", "CONAMA 491"], synonyms: ["monitoramento atmosférico", "amostragem de ar ambiente"], negativeTerms: ["ar condicionado", "PMOC"], criteria: "Monitoramento externo de qualidade do ar ambiente." },
    { id: "tax_ea_4", company: "Excelência Ambiental", serviceName: "Modelagem de Dispersão Atmosférica", priorityLevel: "ALTA", keywords: ["dispersão atmosférica", "AERMOD", "CALPUFF", "pluma de dispersão"], synonyms: ["estudo de dispersão de poluentes", "modelagem matemática do ar"], negativeTerms: [], criteria: "Estudo ambiental especializado com software de modelagem." },
    { id: "tax_ea_5", company: "Excelência Ambiental", serviceName: "Inventário de Emissões", priorityLevel: "ALTA", keywords: ["inventário de emissões", "GEE", "gases de efeito estufa", "GHG Protocol"], synonyms: ["pegada de carbono", "inventário atmosférico"], negativeTerms: ["inventário patrimonial", "inventário de estoque"], criteria: "Levantamento e quantificação de emissões industriais/GEE." },
    { id: "tax_ea_6", company: "Excelência Ambiental", serviceName: "Monitoramento de Ruído Ambiental", priorityLevel: "ALTA", keywords: ["ruído ambiental", "NBR 10151", "decibelímetro", "pressão sonora externa"], synonyms: ["medição de ruído de vizinhança", "monitoramento sonoro"], negativeTerms: ["isolamento acústico obra civil"], criteria: "Medição ambiental conforme ABNT NBR 10151." },
    { id: "tax_ea_7", company: "Excelência Ambiental", serviceName: "Avaliações Acústicas", priorityLevel: "ALTA", keywords: ["avaliação acústica", "laudo acústico", "mapa de ruído", "NBR 10152"], synonyms: ["estudo acústico", "monitoramento acústico"], negativeTerms: ["instrumento musical", "sonorização de eventos"], criteria: "Laudos e estudos acústicos industriais e ambientais." },

    // Veeluen Solutions
    { id: "tax_vs_1", company: "Veeluen Solutions", serviceName: "Operação e Manutenção de ETE", priorityLevel: "ALTA", keywords: ["operação de ETE", "manutenção de ETE", "estação de tratamento de esgoto", "efluentes industriais"], synonyms: ["O&M ETE", "gestão de ETE"], negativeTerms: ["construção civil de grande porte"], criteria: "Operação contínua ou manutenção eletromecânica de ETE." },
    { id: "tax_vs_2", company: "Veeluen Solutions", serviceName: "Operação e Manutenção de ETA", priorityLevel: "ALTA", keywords: ["operação de ETA", "manutenção de ETA", "estação de tratamento de água"], synonyms: ["O&M ETA", "gestão de ETA"], negativeTerms: ["água mineral garrafão"], criteria: "Operação e manutenção técnica de ETA." },
    { id: "tax_vs_3", company: "Veeluen Solutions", serviceName: "Tratamento de Água e Efluentes", priorityLevel: "ALTA", keywords: ["tratamento de efluentes", "tratamento de água", "reúso de água", "análise de efluente"], synonyms: ["saneamento industrial", "descarte de efluentes"], negativeTerms: ["bebedouro", "purificador doméstico"], criteria: "Serviços técnicos e químicos de tratamento de água/efluentes." },
    { id: "tax_vs_4", company: "Veeluen Solutions", serviceName: "Manutenção de Estações Elevatórias", priorityLevel: "ALTA", keywords: ["estação elevatória", "EEE", "EEA", "bombas submersíveis", "manutenção de elevatória"], synonyms: ["elevatória de esgoto", "elevatória de água"], negativeTerms: ["elevador predial"], criteria: "Manutenção preventiva/corretiva de estações elevatórias." },
    { id: "tax_vs_5", company: "Veeluen Solutions", serviceName: "Desobstrução de Redes", priorityLevel: "ALTA", keywords: ["desobstrução de rede", "desentupimento de rede coletora", "rede de esgoto", "galeria pluvial"], synonyms: ["desobstrução de tubulação", "limpeza de ramal"], negativeTerms: ["pia doméstica"], criteria: "Desobstrução mecanizada de redes de saneamento/industriais." },
    { id: "tax_vs_6", company: "Veeluen Solutions", serviceName: "Hidrojateamento", priorityLevel: "ALTA", keywords: ["hidrojateamento", "alta pressão", "caminhão combinado", "sucção a vácuo"], synonyms: ["hidrojato", "limpeza por jato de água"], negativeTerms: ["lavagem de veículos"], criteria: "Serviço com caminhão hidrojato / combinado." },
    { id: "tax_vs_7", company: "Veeluen Solutions", serviceName: "Limpeza e Inspeção de Redes de Esgoto", priorityLevel: "ALTA", keywords: ["inspeção de rede de esgoto", "vídeo inspeção", "limpeza de rede coletora", "poço de visita"], synonyms: ["filmagem de tubulação", "limpeza de PV"], negativeTerms: [], criteria: "Limpeza técnica e inspeção robotizada/vídeo de redes." },

    // Serviços Condicionais (associáveis conforme acervo e habilitação)
    { id: "tax_cond_1", company: "Ambas", serviceName: "NR-13 (Caldeiras e Vasos de Pressão)", priorityLevel: "CONDICIONAL", keywords: ["NR-13", "inspeção de caldeira", "vaso de pressão", "tubulação NR13"], synonyms: ["laudo NR-13", "integridade estrutural"], negativeTerms: [], criteria: "Associar conforme habilitação técnica e acervo comprovado." },
    { id: "tax_cond_2", company: "Ambas", serviceName: "NR-20 (Inflamáveis e Combustíveis)", priorityLevel: "CONDICIONAL", keywords: ["NR-20", "inflamáveis", "prontuário NR-20"], synonyms: ["adequação NR-20"], negativeTerms: [], criteria: "Associar conforme habilitação técnica e acervo comprovado." },
    { id: "tax_cond_3", company: "Ambas", serviceName: "Gerenciamento de Resíduos", priorityLevel: "CONDICIONAL", keywords: ["PGRS", "gerenciamento de resíduos", "resíduos sólidos", "MTR"], synonyms: ["plano de resíduos"], negativeTerms: ["coleta domiciliar urbana"], criteria: "Associar conforme habilitação técnica e acervo comprovado." },
    { id: "tax_cond_4", company: "Ambas", serviceName: "Licenciamento Ambiental", priorityLevel: "CONDICIONAL", keywords: ["licenciamento ambiental", "LP", "LI", "LO", "EIA/RIMA", "condicionantes"], synonyms: ["consultoria ambiental"], negativeTerms: [], criteria: "Associar conforme habilitação técnica e acervo comprovado." },
    { id: "tax_cond_5", company: "Ambas", serviceName: "Higiene Ocupacional", priorityLevel: "CONDICIONAL", keywords: ["higiene ocupacional", "LTCAT", "PGR", "dosimetria de ruído", "agentes químicos"], synonyms: ["avaliação quantitativa ocupacional"], negativeTerms: [], criteria: "Associar conforme habilitação técnica e acervo comprovado." }
];

// ─── 3. COMPRADORES ESTRATÉGICOS (ALVOS DE PROSPECÇÃO — NÃO OPORTUNIDADES) ─
function buildBuyer(id, tradeName, segment, stateUf, platform = "", services = []) {
    return {
        id,
        recordType: "ALVO",
        tradeName,
        legalName: "",
        cnpj: "",
        economicGroup: "",
        operationalUnit: "",
        segment,
        stateUf,
        city: "",
        officialSite: "",
        procurementPlatform: platform,
        supplierPortalUrl: "",
        homologationExcelencia: "Não Iniciada",
        homologationVeeluen: "Não Iniciada",
        compatibleServices: services,
        commercialOwner: "",
        contactHistory: [],
        nextAction: "",
        notes: "Alvo estratégico de prospecção catalogado na Fase 1."
    };
}

export const DEFAULT_STRATEGIC_BUYERS = [
    // Saneamento (30)
    ...["COMPESA|PE", "Cagece|CE", "CASAL|AL", "CAERN|RN", "CAGEPA|PB", "EMBASA|BA", "DESO|SE", "AGESPISA|PI", "CAEMA|MA",
        "COPASA|MG", "SANEPAR|PR", "SABESP|SP", "CEDAE|RJ", "SANESUL|MS", "SANEAGO|GO", "CASAN|SC", "CORSAN|RS", "CAESB|DF",
        "COSANPA|PA", "Aegea|BR", "BRK|BR", "Iguá|BR", "GS Inima|BR", "Águas do Brasil|BR", "Águas de Manaus|AM",
        "Águas do Rio|RJ", "Águas de Teresina|PI", "Ambiental Ceará|CE", "Águas do Sertão|AL", "Verde Alagoas|AL"
    ].map((item, idx) => {
        const [name, uf] = item.split("|");
        return buildBuyer(`buy_san_${idx + 1}`, name, "Saneamento", uf, "", ["Operação e Manutenção de ETE", "Operação e Manutenção de ETA", "Hidrojateamento", "Desobstrução de Redes"]);
    }),

    // Energia e Gás (11)
    ...["Transpetro|BR|Petronect", "Neoenergia|BR|SAP Ariba", "AXIA Energia|BR|", "TAG|BR|", "NTS|BR|", "TBG|BR|",
        "ENGIE|BR|SAP Ariba", "Termopernambuco|PE|", "Copergás|PE|", "Equatorial|BR|", "Energisa|BR|"
    ].map((item, idx) => {
        const [name, uf, plat] = item.split("|");
        return buildBuyer(`buy_eng_${idx + 1}`, name, "Energia e Gás", uf, plat, ["Amostragem Isocinética", "Monitoramento de Emissões Atmosféricas", "Monitoramento de Ruído Ambiental"]);
    }),

    // Indústrias (12)
    ...["Vale|BR|SAP Ariba", "Gerdau|BR|SAP Ariba", "Braskem|BR|SAP Ariba", "Stellantis|PE|SAP Ariba", "Votorantim Cimentos|BR|Mercado Eletrônico",
        "Cimento Nacional|BR|", "Dexco|BR|", "PepsiCo|BR|", "Ambev|BR|SAP Ariba", "Heineken|BR|", "Grupo Petrópolis|BR|", "Suzano|BR|SAP Ariba"
    ].map((item, idx) => {
        const [name, uf, plat] = item.split("|");
        return buildBuyer(`buy_ind_${idx + 1}`, name, "Indústrias", uf, plat, ["Amostragem Isocinética", "Monitoramento de Emissões Atmosféricas", "Tratamento de Água e Efluentes", "Hidrojateamento"]);
    }),

    // Portos e Infraestrutura (11)
    ...["SUAPE|PE|SUAPE", "Porto do Recife|PE|", "DNIT|BR|Compras.gov.br", "Tecon Suape|PE|", "Wilson Sons|BR|",
        "Infraero|BR|Compras.gov.br", "Aena Brasil|BR|", "Porto de Maceió|AL|", "Porto de Cabedelo|PB|", "Porto de Pecém|CE|", "Portos da Bahia|BA|"
    ].map((item, idx) => {
        const [name, uf, plat] = item.split("|");
        return buildBuyer(`buy_prt_${idx + 1}`, name, "Portos e Infraestrutura", uf, plat, ["Monitoramento da Qualidade do Ar", "Monitoramento de Ruído Ambiental", "Limpeza e Inspeção de Redes de Esgoto"]);
    }),

    // Sucroenergia (8)
    ...["São Martinho|SP|", "Raízen|BR|SAP Ariba", "Coruripe|AL|", "Tércio Wanderley|AL|", "Caeté|AL|", "Trapiche|PE|", "Petribu|PE|", "Usina São José|PE|"
    ].map((item, idx) => {
        const [name, uf, plat] = item.split("|");
        return buildBuyer(`buy_suc_${idx + 1}`, name, "Sucroenergia", uf, plat, ["Amostragem Isocinética", "Monitoramento de Emissões Atmosféricas", "Tratamento de Água e Efluentes"]);
    })
];

// ─── MÓDULO PRINCIPAL INTEL HUB (FASE 1) ───────────────────────────────────
export const IntelHub = {
    activeTab: "buyers",
    segmentFilter: "Todos",
    searchQuery: "",

    getSources() {
        try {
            const saved = JSON.parse(localStorage.getItem("vellia_v2_sources") || "null");
            return Array.isArray(saved) && saved.length > 0 ? saved : DEFAULT_SOURCES;
        } catch (e) { return DEFAULT_SOURCES; }
    },

    getTaxonomy() {
        try {
            const saved = JSON.parse(localStorage.getItem("vellia_v2_taxonomy") || "null");
            return Array.isArray(saved) && saved.length > 0 ? saved : DEFAULT_SERVICE_TAXONOMY;
        } catch (e) { return DEFAULT_SERVICE_TAXONOMY; }
    },

    saveTaxonomy(list) {
        localStorage.setItem("vellia_v2_taxonomy", JSON.stringify(list));
    },

    getBuyers() {
        try {
            const saved = JSON.parse(localStorage.getItem("vellia_v2_buyers") || "null");
            return Array.isArray(saved) && saved.length > 0 ? saved : DEFAULT_STRATEGIC_BUYERS;
        } catch (e) { return DEFAULT_STRATEGIC_BUYERS; }
    },

    saveBuyers(list) {
        localStorage.setItem("vellia_v2_buyers", JSON.stringify(list));
    },

    getSourceRuns() {
        try {
            const saved = JSON.parse(localStorage.getItem("vellia_v2_source_runs") || "[]");
            return Array.isArray(saved) ? saved : [];
        } catch (e) { return []; }
    },

    getFutureRadarItems() {
        try {
            const saved = JSON.parse(localStorage.getItem("vellia_v2_future_radar") || "[]");
            return Array.isArray(saved) ? saved : [];
        } catch (e) { return []; }
    },

    getPrivateRfqs() {
        try {
            const saved = JSON.parse(localStorage.getItem("vellia_v2_private_rfqs") || "[]");
            return Array.isArray(saved) ? saved : [];
        } catch (e) { return []; }
    },

    savePrivateRfqs(list) {
        localStorage.setItem("vellia_v2_private_rfqs", JSON.stringify(list));
    },

    getAlertPrefs() {
        const cur = Auth.getCurrentUser();
        const key = `vellia_v2_alert_prefs_${cur?.email || "default"}`;
        const defaults = {
            highScore: true,
            closing731: true,
            futureExpiry: true,
            integrationFailures: true,
            dailyDigest: false
        };
        try {
            return { ...defaults, ...JSON.parse(localStorage.getItem(key) || "{}") };
        } catch (e) { return defaults; }
    },

    saveAlertPrefs(prefs) {
        const cur = Auth.getCurrentUser();
        const key = `vellia_v2_alert_prefs_${cur?.email || "default"}`;
        localStorage.setItem(key, JSON.stringify(prefs));
    },

    init() {
        this.render();
    },

    render() {
        const root = document.getElementById("intel-hub-root");
        if (!root) return;

        const buyers = this.getBuyers();
        const sources = this.getSources();
        const taxonomy = this.getTaxonomy();
        const runs = this.getSourceRuns();
        const futureItems = this.getFutureRadarItems();
        const privateRfqs = this.getPrivateRfqs();

        const tabBtn = (id, label, count) => {
            const active = this.activeTab === id;
            return `<button type="button" class="intel-tab-btn" data-tab="${id}" style="
                padding: 9px 16px; border-radius: 10px; font-size: 13px; font-weight: 700; cursor: pointer;
                border: 1px solid ${active ? "var(--primary)" : "var(--border-color)"};
                background: ${active ? "var(--primary)" : "var(--bg-surface)"};
                color: ${active ? "#fff" : "var(--text-secondary)"};
                display: inline-flex; align-items: center; gap: 8px;
            ">${label} <span style="font-size: 11px; padding: 1px 7px; border-radius: 999px; background: ${active ? "rgba(255,255,255,0.2)" : "var(--bg-app)"};">${count}</span></button>`;
        };

        root.innerHTML = `
            <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; margin-bottom: 18px;">
                <div>
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <h2 style="margin: 0; font-size: 20px; font-weight: 800; color: var(--text-primary);">🎯 Inteligência Comercial 2.0</h2>
                        <span style="font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: rgba(16,185,129,0.12); color: #059669; border: 1px solid rgba(16,185,129,0.3);">Fase 1 • Fundação</span>
                    </div>
                    <p style="margin: 4px 0 0 0; font-size: 13px; color: var(--text-muted);">Compradores estratégicos (alvos de prospecção), catálogo real de portais e taxonomia editável por empresa.</p>
                </div>
                <div style="display: flex; gap: 8px; flex-wrap: wrap;">
                    ${tabBtn("kpis", "📊 Indicadores & Alertas", "2.0")}
                    ${tabBtn("buyers", "🏢 Compradores Estratégicos", buyers.length)}
                    ${tabBtn("private", "🏭 Compras Privadas", privateRfqs.length)}
                    ${tabBtn("sources", "🌐 Fontes & Plataformas", sources.length)}
                    ${tabBtn("taxonomy", "🏷️ Taxonomia de Serviços", taxonomy.length)}
                    ${tabBtn("future", "🔭 Radar Futuro (PCA/Contratos)", futureItems.length)}
                    ${tabBtn("runs", "📜 Execuções (source_runs)", runs.length)}
                </div>
            </div>
            <div id="intel-hub-tab-content"></div>
        `;

        root.querySelectorAll(".intel-tab-btn").forEach(btn => {
            btn.addEventListener("click", () => {
                this.activeTab = btn.dataset.tab;
                this.render();
            });
        });

        const content = document.getElementById("intel-hub-tab-content");
        if (this.activeTab === "kpis") this.renderKpisAndAlertsTab(content);
        else if (this.activeTab === "buyers") this.renderBuyersTab(content, buyers);
        else if (this.activeTab === "private") this.renderPrivateProcurementTab(content, privateRfqs);
        else if (this.activeTab === "sources") this.renderSourcesTab(content, sources);
        else if (this.activeTab === "future") this.renderFutureRadarTab(content, futureItems);
        else if (this.activeTab === "runs") this.renderSourceRunsTab(content, runs);
        else this.renderTaxonomyTab(content, taxonomy);
    },

    renderBuyersTab(container, buyers) {
        const segments = ["Todos", "Saneamento", "Energia e Gás", "Indústrias", "Portos e Infraestrutura", "Sucroenergia"];
        const q = this.searchQuery.toLowerCase().trim();
        const filtered = buyers.filter(b => {
            const matchSeg = this.segmentFilter === "Todos" || b.segment === this.segmentFilter;
            const matchQ = !q || b.tradeName.toLowerCase().includes(q) || (b.stateUf || "").toLowerCase().includes(q) || (b.procurementPlatform || "").toLowerCase().includes(q);
            return matchSeg && matchQ;
        });

        container.innerHTML = `
            <div class="vellia-card" style="padding: 16px;">
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 14px;">
                    <div style="display: flex; gap: 8px; flex-wrap: wrap; align-items: center;">
                        <input type="text" id="intel-buyer-search" class="form-control" value="${this.searchQuery}" placeholder="Buscar comprador, UF ou plataforma..." style="width: 240px; height: 36px; font-size: 13px;">
                        <select id="intel-buyer-segment" class="form-control" style="width: 190px; height: 36px; font-size: 13px;">
                            ${segments.map(s => `<option value="${s}" ${this.segmentFilter === s ? "selected" : ""}>${s}</option>`).join("")}
                        </select>
                    </div>
                    <span style="font-size: 11.5px; color: var(--text-muted); background: var(--bg-app); padding: 6px 10px; border-radius: 8px; border: 1px solid var(--border-color);">
                        ℹ️ Registros classificados como <strong>ALVO</strong> (prospecção, não oportunidade confirmada) • Exibindo ${filtered.length} de ${buyers.length}
                    </span>
                </div>
                <div style="overflow: auto; max-height: calc(100vh - 340px);">
                    <table class="custom-table" style="width: 100%; min-width: 860px;">
                        <thead>
                            <tr>
                                <th>Comprador (Alvo)</th>
                                <th>Segmento</th>
                                <th>UF</th>
                                <th>Plataforma</th>
                                <th>Homol. Excelência</th>
                                <th>Homol. Veeluen</th>
                                <th>Próxima Ação</th>
                                <th style="text-align: right;">Editar</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${filtered.map(b => `
                                <tr>
                                    <td><strong>${b.tradeName}</strong>${b.cnpj ? `<div style="font-size:11px;color:var(--text-muted);">${b.cnpj}</div>` : ""}</td>
                                    <td><span style="font-size:11.5px;padding:2px 8px;border-radius:6px;background:var(--bg-app);border:1px solid var(--border-color);">${b.segment}</span></td>
                                    <td>${b.stateUf || "—"}</td>
                                    <td>${b.procurementPlatform || "<span style='color:var(--text-muted);'>A validar</span>"}</td>
                                    <td><span style="font-size:11.5px;color:#15803d;font-weight:600;">${b.homologationExcelencia || "Não Iniciada"}</span></td>
                                    <td><span style="font-size:11.5px;color:#2563eb;font-weight:600;">${b.homologationVeeluen || "Não Iniciada"}</span></td>
                                    <td style="font-size:12px;color:var(--text-secondary);">${b.nextAction || "—"}</td>
                                    <td style="text-align:right;">
                                        <button type="button" class="btn btn-sm btn-outline btn-edit-buyer" data-id="${b.id}" style="padding:4px 10px;font-size:12px;">Editar</button>
                                    </td>
                                </tr>
                            `).join("")}
                        </tbody>
                    </table>
                </div>
            </div>
        `;

        container.querySelector("#intel-buyer-search")?.addEventListener("input", (e) => {
            this.searchQuery = e.target.value;
            this.renderBuyersTab(container, buyers);
        });
        container.querySelector("#intel-buyer-segment")?.addEventListener("change", (e) => {
            this.segmentFilter = e.target.value;
            this.renderBuyersTab(container, buyers);
        });
        container.querySelectorAll(".btn-edit-buyer").forEach(btn => {
            btn.addEventListener("click", () => this.openEditBuyerModal(btn.dataset.id));
        });
    },

    renderSourcesTab(container, sources) {
        const badgeStatus = (st) => {
            if (st === "ATIVO") return `<span style="background:#dcfce7;color:#15803d;padding:2px 8px;border-radius:6px;font-size:11px;font-weight:700;">Ativo (API)</span>`;
            if (st === "A_VALIDAR") return `<span style="background:#fef3c7;color:#b45309;padding:2px 8px;border-radius:6px;font-size:11px;font-weight:700;">A Validar</span>`;
            if (st === "ERRO") return `<span style="background:#fee2e2;color:#dc2626;padding:2px 8px;border-radius:6px;font-size:11px;font-weight:700;">Erro</span>`;
            return `<span style="background:#f1f5f9;color:#475569;padding:2px 8px;border-radius:6px;font-size:11px;font-weight:700;">Acesso Manual</span>`;
        };
        const catLabel = { PUBLICO_P1: "Público • Prioridade 1", PUBLICO_P2: "Público • 2ª Etapa", PRIVADO: "Plataforma Privada" };

        container.innerHTML = `
            <div class="vellia-card" style="padding: 16px;">
                <div style="margin-bottom: 12px; font-size: 12.5px; color: var(--text-secondary); background: rgba(37,99,235,0.06); padding: 10px 14px; border-radius: 10px; border: 1px solid rgba(37,99,235,0.2);">
                    <strong>Transparência de Integração:</strong> Nenhum portal é exibido como conectado sem integração funcional real. Coletores de APIs oficiais (PNCP e Compras.gov.br) serão ativados na <strong>Fase 2</strong>.
                </div>
                <div style="overflow: auto; max-height: calc(100vh - 340px);">
                    <table class="custom-table" style="width: 100%; min-width: 820px;">
                        <thead>
                            <tr>
                                <th>Fonte / Portal</th>
                                <th>Categoria</th>
                                <th>Tipo</th>
                                <th>Status Real</th>
                                <th>Observações / Limitações</th>
                                <th style="text-align: right;">Acesso</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${sources.map(s => `
                                <tr>
                                    <td><strong>${s.name}</strong></td>
                                    <td style="font-size:12px;">${catLabel[s.category] || s.category}</td>
                                    <td style="font-size:12px;">${s.integrationType}</td>
                                    <td>${badgeStatus(s.status)}</td>
                                    <td style="font-size:12px;color:var(--text-secondary);">${s.limitationNotes || "—"}</td>
                                    <td style="text-align:right;">
                                        ${s.officialUrl ? `<a href="${s.officialUrl}" target="_blank" rel="noopener noreferrer" class="btn btn-sm btn-outline" style="padding:4px 10px;font-size:11.5px;text-decoration:none;">Abrir Portal ↗</a>` : "—"}
                                    </td>
                                </tr>
                            `).join("")}
                        </tbody>
                    </table>
                </div>
            </div>
        `;
    },

    renderTaxonomyTab(container, taxonomy) {
        const companyBadge = (c) => {
            if (c === "Excelência Ambiental") return `<span style="background:rgba(22,163,74,0.12);color:#15803d;padding:2px 8px;border-radius:6px;font-size:11px;font-weight:700;">Excelência Ambiental</span>`;
            if (c === "Veeluen Solutions") return `<span style="background:rgba(37,99,235,0.12);color:#1d4ed8;padding:2px 8px;border-radius:6px;font-size:11px;font-weight:700;">Veeluen Solutions</span>`;
            return `<span style="background:rgba(124,58,237,0.12);color:#6d28d9;padding:2px 8px;border-radius:6px;font-size:11px;font-weight:700;">Ambas (Condicional)</span>`;
        };

        container.innerHTML = `
            <div class="vellia-card" style="padding: 16px;">
                <div style="overflow: auto; max-height: calc(100vh - 320px);">
                    <table class="custom-table" style="width: 100%; min-width: 860px;">
                        <thead>
                            <tr>
                                <th>Empresa</th>
                                <th>Serviço</th>
                                <th>Palavras-chave</th>
                                <th>Termos Negativos</th>
                                <th>Critério</th>
                                <th style="text-align: right;">Editar</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${taxonomy.map(t => `
                                <tr>
                                    <td>${companyBadge(t.company)}</td>
                                    <td><strong>${t.serviceName}</strong></td>
                                    <td style="font-size:11.5px;color:var(--text-secondary);">${(t.keywords || []).join(", ")}</td>
                                    <td style="font-size:11.5px;color:#dc2626;">${(t.negativeTerms || []).join(", ") || "—"}</td>
                                    <td style="font-size:11.5px;color:var(--text-muted);">${t.criteria || "—"}</td>
                                    <td style="text-align:right;">
                                        <button type="button" class="btn btn-sm btn-outline btn-edit-tax" data-id="${t.id}" style="padding:4px 10px;font-size:12px;">Editar</button>
                                    </td>
                                </tr>
                            `).join("")}
                        </tbody>
                    </table>
                </div>
            </div>
        `;

        container.querySelectorAll(".btn-edit-tax").forEach(btn => {
            btn.addEventListener("click", () => this.openEditTaxonomyModal(btn.dataset.id));
        });
    },

    renderKpisAndAlertsTab(container) {
        const companyFilter = this.kpiCompanyFilter || "Todas";
        const matchWs = (ws) => companyFilter === "Todas" || (ws || "Veeluen Solutions") === companyFilter;

        const allProps = (Store.getProposalsRaw ? Store.getProposalsRaw() : Store.getProposals()).filter(p => p && matchWs(p.workspace));
        const allLeads = (Store.getAllLeadsRaw ? Store.getAllLeadsRaw() : Store.getLeads()).filter(l => l && !l.deleted_at && matchWs(l.workspace));
        const privRfqs = this.getPrivateRfqs().filter(r => companyFilter === "Todas" || r.company === companyFilter || r.company === "Ambas");
        const futureItems = this.getFutureRadarItems().filter(f => companyFilter === "Todas" || f.recommendedCompany === companyFilter);
        const runs = this.getSourceRuns();

        const WON = ["Ganho", "Aguardando Agendamento", "Agendada", "Concluída", "Fechado"];
        const wonProps = allProps.filter(p => WON.includes(p.status));
        const lostProps = allProps.filter(p => p.status === "Perdido");
        const openProps = allProps.filter(p => !WON.includes(p.status) && p.status !== "Perdido");

        const contractedRevenue = wonProps.reduce((s, p) => s + (Number(p.value) || 0), 0);
        const openValue = openProps.reduce((s, p) => s + (Number(p.value) || 0), 0);
        const convDenom = allProps.length;
        const winDenom = wonProps.length + lostProps.length;
        const conversionRate = convDenom > 0 ? ((wonProps.length / convDenom) * 100).toFixed(1) : "0.0";
        const winRate = winDenom > 0 ? ((wonProps.length / winDenom) * 100).toFixed(1) : "0.0";

        const fmtBRL = (v) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 0 }).format(v || 0);
        const prefs = this.getAlertPrefs();

        const kpiCard = (label, value, denom, color) => `
            <div style="background: var(--bg-surface); border: 1px solid var(--border-color); border-radius: 12px; padding: 14px;">
                <div style="font-size: 11px; font-weight: 700; color: var(--text-muted); text-transform: uppercase;">${label}</div>
                <div style="font-size: 20px; font-weight: 800; color: ${color}; margin: 4px 0;">${value}</div>
                <div style="font-size: 11px; color: var(--text-secondary);">${denom}</div>
            </div>
        `;

        container.innerHTML = `
            <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 14px;">
                <div style="display: flex; gap: 8px; align-items: center;">
                    <select id="kpi-v2-company-filter" class="form-control" style="width: 210px; height: 36px; font-size: 12.5px;">
                        ${["Todas", "Veeluen Solutions", "Excelência Ambiental"].map(c => `<option value="${c}" ${companyFilter === c ? "selected" : ""}>Empresa: ${c}</option>`).join("")}
                    </select>
                    <span style="font-size: 11.5px; color: var(--text-muted);">100% dados reais • Denominadores explícitos</span>
                </div>
                <button type="button" id="btn-export-v2-kpis-csv" class="btn btn-secondary" style="height: 36px; padding: 0 14px; font-size: 12px; font-weight: 700; color: #15803d; border-color: rgba(22,163,74,0.35);">
                    📥 Exportar Indicadores (Excel CSV)
                </button>
            </div>

            <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(190px, 1fr)); gap: 10px; margin-bottom: 16px;">
                ${kpiCard("Receita Contratada", fmtBRL(contractedRevenue), `${wonProps.length} ganhas (carteira aberta: ${fmtBRL(openValue)})`, "#10b981")}
                ${kpiCard("Taxa de Conversão", `${conversionRate}%`, `Denominador: ${wonProps.length} ganhas / ${convDenom} propostas`, "#2563eb")}
                ${kpiCard("Taxa de Vitória", `${winRate}%`, `Denominador: ${wonProps.length} ganhas / ${winDenom} decididas`, "#7c3aed")}
                ${kpiCard("Leads & Compras Privadas", `${allLeads.length} / ${privRfqs.length}`, `Leads ativos / Cotações privadas`, "#0284c7")}
                ${kpiCard("Radar Futuro & Fontes", `${futureItems.length} / ${runs.length}`, `Contratos futuros / Execuções coletadas`, "#d97706")}
            </div>

            <div class="vellia-card" style="padding: 16px;">
                <h4 style="margin: 0 0 10px 0; font-size: 14px; font-weight: 800; color: var(--text-primary);">🔔 Central de Alertas Configuráveis</h4>
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 10px; font-size: 12.5px; color: var(--text-secondary);">
                    <label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" class="v2-alert-chk" data-key="highScore" ${prefs.highScore ? "checked" : ""}> Novas oportunidades de alta aderência (≥ 80)</label>
                    <label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" class="v2-alert-chk" data-key="closing731" ${prefs.closing731 ? "checked" : ""}> Editais encerrando em 7, 3 e 1 dia</label>
                    <label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" class="v2-alert-chk" data-key="futureExpiry" ${prefs.futureExpiry ? "checked" : ""}> Contratos futuros vencendo (180 a 30d)</label>
                    <label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" class="v2-alert-chk" data-key="integrationFailures" ${prefs.integrationFailures ? "checked" : ""}> Falhas persistentes de integração</label>
                    <label style="display:flex;align-items:center;gap:8px;cursor:pointer;"><input type="checkbox" class="v2-alert-chk" data-key="dailyDigest" ${prefs.dailyDigest ? "checked" : ""}> Resumo diário consolidado</label>
                </div>
            </div>
        `;

        container.querySelector("#kpi-v2-company-filter")?.addEventListener("change", (e) => {
            this.kpiCompanyFilter = e.target.value;
            this.renderKpisAndAlertsTab(container);
        });

        container.querySelectorAll(".v2-alert-chk").forEach(chk => {
            chk.addEventListener("change", () => {
                const updated = this.getAlertPrefs();
                updated[chk.dataset.key] = chk.checked;
                this.saveAlertPrefs(updated);
            });
        });

        container.querySelector("#btn-export-v2-kpis-csv")?.addEventListener("click", () => {
            const rows = [
                ["Indicador", "Valor", "Denominador / Detalhe"],
                ["Empresa Filtrada", companyFilter, "Dados reais"],
                ["Receita Contratada", fmtBRL(contractedRevenue), `${wonProps.length} propostas ganhas`],
                ["Pipeline Aberto", fmtBRL(openValue), `${openProps.length} propostas abertas`],
                ["Taxa de Conversao", `${conversionRate}%`, `${wonProps.length} / ${convDenom}`],
                ["Taxa de Vitoria", `${winRate}%`, `${wonProps.length} / ${winDenom}`],
                ["Leads Ativos", allLeads.length, "Base CRM"],
                ["Compras Privadas", privRfqs.length, "Convites/Cotacoes"],
                ["Radar Futuro", futureItems.length, "PCA/Contratos"]
            ];
            const csv = "\uFEFF" + rows.map(r => r.map(v => `"${String(v).replace(/"/g, '""')}"`).join(";")).join("\r\n");
            const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
            const url = URL.createObjectURL(blob);
            const a = document.createElement("a");
            a.href = url;
            a.download = `Vellia_2_0_Indicadores_${new Date().toISOString().slice(0, 10)}.csv`;
            a.click();
            URL.revokeObjectURL(url);
        });
    },

    renderPrivateProcurementTab(container, rfqs) {
        const stages = ["Convite recebido", "Análise da cotação", "Proposta", "Ganho", "Perdido", "Desistido"];
        const fmtVal = (v) => v === null || v === undefined || v === ""
            ? "Não informado"
            : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(Number(v));

        container.innerHTML = `
            <div class="vellia-card" style="padding: 16px;">
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 12px;">
                    <div style="font-size: 12px; color: var(--text-secondary); background: rgba(37,99,235,0.06); padding: 8px 12px; border-radius: 8px; border: 1px solid rgba(37,99,235,0.2); flex: 1;">
                        <strong>Governança Compras Privadas:</strong> Homologação (aba Compradores) separada da Oportunidade Comercial. <strong>Sem automação</strong> de logins restritos, lances ou envio de documentos.
                    </div>
                    <div style="display: flex; gap: 8px;">
                        <button type="button" id="btn-import-priv-email" class="btn btn-secondary" style="height: 36px; padding: 0 12px; font-size: 12px; font-weight: 700;">📧 Importar E-mail Autorizado</button>
                        <button type="button" id="btn-new-priv-rfq" class="btn btn-primary" style="height: 36px; padding: 0 14px; font-size: 12px; font-weight: 700;">+ Registrar Convite / Cotação</button>
                    </div>
                </div>
                ${rfqs.length === 0 ? `
                    <div style="text-align: center; padding: 34px 16px; color: var(--text-muted); font-size: 13px;">
                        Nenhum convite ou cotação privada registrada ainda.<br>
                        <span style="font-size: 11.5px;">Fluxo comercial: <strong>Convite recebido → Análise da cotação → Proposta → Resultado</strong>.</span>
                    </div>
                ` : `
                    <div style="overflow: auto; max-height: calc(100vh - 360px);">
                        <table class="custom-table" style="width: 100%; min-width: 860px;">
                            <thead>
                                <tr><th>Comprador / Unidade</th><th>Plataforma</th><th>Empresa</th><th>Objeto</th><th>Valor Est.</th><th>Estágio Comercial</th><th>Origem</th></tr>
                            </thead>
                            <tbody>
                                ${rfqs.map(r => `
                                    <tr>
                                        <td><strong>${r.buyerName}</strong>${r.operationalUnit ? `<div style="font-size:11px;color:var(--text-muted);">${r.operationalUnit}</div>` : ""}</td>
                                        <td style="font-size:12px;">${r.platformName}</td>
                                        <td style="font-size:12px;font-weight:700;">${r.company}</td>
                                        <td style="font-size:12px;max-width:240px;">${r.objectSummary}</td>
                                        <td style="font-size:12px;font-weight:700;">${fmtVal(r.estimatedValue)}</td>
                                        <td>
                                            <select class="form-control priv-rfq-stage-sel" data-id="${r.id}" style="height:30px;font-size:11.5px;padding:0 6px;">
                                                ${stages.map(st => `<option value="${st}" ${r.commercialStage === st ? "selected" : ""}>${st}</option>`).join("")}
                                            </select>
                                        </td>
                                        <td style="font-size:11px;color:var(--text-muted);">${r.sourceChannel === "EMAIL_IMPORT_AUTORIZADO" ? "📧 E-mail" : "✍️ Manual"}</td>
                                    </tr>
                                `).join("")}
                            </tbody>
                        </table>
                    </div>
                `}
            </div>
        `;

        container.querySelector("#btn-new-priv-rfq")?.addEventListener("click", () => this.openNewPrivateRfq("MANUAL"));
        container.querySelector("#btn-import-priv-email")?.addEventListener("click", () => this.openAuthorizedEmailImport());
        container.querySelectorAll(".priv-rfq-stage-sel").forEach(sel => {
            sel.addEventListener("change", () => {
                const list = this.getPrivateRfqs();
                const idx = list.findIndex(x => x.id === sel.dataset.id);
                if (idx !== -1) {
                    list[idx].commercialStage = sel.value;
                    list[idx].updatedAt = new Date().toISOString();
                    this.savePrivateRfqs(list);
                    const cur = Auth.getCurrentUser();
                    if (Store.addLog) Store.addLog(cur?.email || "admin@vellia.com", "PRIVATE_RFQ_UPDATED", `Cotação privada ${list[idx].buyerName} movida para ${sel.value}.`, "SUCCESS");
                }
            });
        });
    },

    openNewPrivateRfq(sourceChannel = "MANUAL", prefill = {}) {
        const buyerName = prompt("Nome do Comprador (ex: Braskem, Vale, Ambev):", prefill.buyerName || "");
        if (!buyerName || !buyerName.trim()) return;
        const operationalUnit = prompt("Unidade Operacional / Planta (opcional):", prefill.operationalUnit || "") || "";
        const platformName = prompt("Plataforma de Compras (ex: SAP Ariba, Mercado Eletrônico, Coupa, Nimbi, Bionexo, Websupply, Oracle):", prefill.platformName || "SAP Business Network / Ariba") || "SAP Business Network / Ariba";
        const company = prompt("Empresa responsável (Excelência Ambiental, Veeluen Solutions ou Ambas):", prefill.company || "Veeluen Solutions") || "Veeluen Solutions";
        const objectSummary = prompt("Objeto / Escopo do Convite ou Cotação:", prefill.objectSummary || "");
        if (!objectSummary || !objectSummary.trim()) return;
        const rawVal = prompt("Valor estimado em R$ (deixe vazio se desconhecido):", "");
        const estimatedValue = rawVal && !isNaN(Number(rawVal.replace(",", "."))) ? Number(rawVal.replace(",", ".")) : null;

        const cur = Auth.getCurrentUser();
        const rfqs = this.getPrivateRfqs();
        rfqs.unshift({
            id: `rfq_${Date.now()}`,
            recordType: "COTACAO",
            buyerName: buyerName.trim(),
            operationalUnit: operationalUnit.trim(),
            platformName: platformName.trim(),
            company: ["Excelência Ambiental", "Veeluen Solutions", "Ambas"].includes(company.trim()) ? company.trim() : "Ambas",
            objectSummary: objectSummary.trim(),
            commercialStage: "Convite recebido",
            estimatedValue,
            sourceChannel,
            responsibleEmail: cur?.email || "admin@vellia.com",
            createdAt: new Date().toISOString()
        });
        this.savePrivateRfqs(rfqs);
        if (Store.addLog) Store.addLog(cur?.email || "admin@vellia.com", "PRIVATE_RFQ_CREATED", `Convite privado registrado: ${buyerName.trim()} (${platformName.trim()}).`, "SUCCESS");
        this.render();
    },

    openAuthorizedEmailImport() {
        const ok = confirm("Importação Autorizada de E-mail: confirme que você possui autorização para importar o conteúdo deste convite/cotação para o CRM.");
        if (!ok) return;
        const emailText = prompt("Cole o conteúdo (Assunto / Corpo) do e-mail de convite ou cotação:");
        if (!emailText || !emailText.trim()) return;
        const lower = emailText.toLowerCase();
        let detectedPlatform = "SAP Business Network / Ariba";
        if (lower.includes("mercado eletronico") || lower.includes("mercado eletrônico")) detectedPlatform = "Mercado Eletrônico";
        else if (lower.includes("coupa")) detectedPlatform = "Coupa";
        else if (lower.includes("nimbi")) detectedPlatform = "Nimbi";
        else if (lower.includes("bionexo")) detectedPlatform = "Bionexo";
        else if (lower.includes("websupply")) detectedPlatform = "Websupply";
        else if (lower.includes("oracle")) detectedPlatform = "Oracle Supplier Portal";

        this.openNewPrivateRfq("EMAIL_IMPORT_AUTORIZADO", {
            platformName: detectedPlatform,
            objectSummary: emailText.trim().slice(0, 180)
        });
    },

    renderFutureRadarTab(container, items) {
        const bucketFilter = this.futureBucketFilter || "Todos";
        const companyFilter = this.futureCompanyFilter || "Todas";
        const filtered = items.filter(it => {
            const matchB = bucketFilter === "Todos" || it.alertBucket === bucketFilter;
            const matchC = companyFilter === "Todas" || it.recommendedCompany === companyFilter;
            return matchB && matchC;
        });

        const fmtVal = (v) => v === null || v === undefined
            ? "Não informado"
            : new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);

        container.innerHTML = `
            <div class="vellia-card" style="padding: 16px;">
                <div style="margin-bottom: 12px; font-size: 12px; color: #92400e; background: #fffbeb; padding: 10px 14px; border-radius: 10px; border: 1px solid #fde68a;">
                    <strong>Aviso de Inteligência Preditiva:</strong> Este painel monitora exclusivamente <strong>PCAs, contratos vigentes, atas e aditivos</strong> (sinais de contratações futuras — <strong>não</strong> são editais abertos nem garantia de nova licitação).
                </div>
                <div style="display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 12px; align-items: center;">
                    <select id="future-bucket-filter" class="form-control" style="width: 170px; height: 36px; font-size: 12.5px;">
                        ${["Todos", "30d", "60d", "90d", "120d", "180d"].map(b => `<option value="${b}" ${bucketFilter === b ? "selected" : ""}>Vencimento: ${b === "Todos" ? "Todos" : "até " + b}</option>`).join("")}
                    </select>
                    <select id="future-company-filter" class="form-control" style="width: 200px; height: 36px; font-size: 12.5px;">
                        ${["Todas", "Excelência Ambiental", "Veeluen Solutions", "Ambas"].map(c => `<option value="${c}" ${companyFilter === c ? "selected" : ""}>Empresa: ${c}</option>`).join("")}
                    </select>
                </div>
                ${filtered.length === 0 ? `
                    <div style="text-align: center; padding: 32px 16px; color: var(--text-muted); font-size: 13px;">
                        Nenhuma previsão/contrato carregado para os filtros selecionados.<br>
                        <span style="font-size: 11.5px;">Os sinais serão alimentados automaticamente pelo coletor oficial PNCP Contratos/PCAs.</span>
                    </div>
                ` : `
                    <div style="overflow: auto; max-height: calc(100vh - 360px);">
                        <table class="custom-table" style="width: 100%; min-width: 900px;">
                            <thead>
                                <tr><th>Tipo</th><th>Comprador</th><th>Objeto</th><th>Fornecedor Atual</th><th>Valor</th><th>Vigência / Alerta</th><th>Empresa</th><th>Fonte</th></tr>
                            </thead>
                            <tbody>
                                ${filtered.map(it => `
                                    <tr>
                                        <td><span style="font-size:11px;font-weight:700;padding:2px 6px;border-radius:4px;background:var(--bg-app);">${it.recordType}</span></td>
                                        <td><strong>${it.buyerName}</strong><div style="font-size:11px;color:var(--text-muted);">${it.stateUf || "—"}</div></td>
                                        <td style="font-size:12px;max-width:260px;">${(it.objectSummary || "").slice(0, 110)}</td>
                                        <td style="font-size:12px;">${it.currentSupplier || "—"}</td>
                                        <td style="font-size:12px;font-weight:700;">${fmtVal(it.knownValue)}</td>
                                        <td style="font-size:12px;">${it.vigencyEnd ? new Date(it.vigencyEnd).toLocaleDateString("pt-BR") : "—"} ${it.alertBucket ? `<span style="font-size:10.5px;font-weight:700;color:#b45309;">(${it.alertBucket})</span>` : ""}</td>
                                        <td style="font-size:11.5px;font-weight:700;">${it.recommendedCompany || "Nenhuma"}</td>
                                        <td>${it.officialSourceUrl ? `<a href="${it.officialSourceUrl}" target="_blank" rel="noopener noreferrer" style="font-size:11.5px;">PNCP ↗</a>` : "—"}</td>
                                    </tr>
                                `).join("")}
                            </tbody>
                        </table>
                    </div>
                `}
            </div>
        `;

        container.querySelector("#future-bucket-filter")?.addEventListener("change", (e) => {
            this.futureBucketFilter = e.target.value;
            this.renderFutureRadarTab(container, items);
        });
        container.querySelector("#future-company-filter")?.addEventListener("change", (e) => {
            this.futureCompanyFilter = e.target.value;
            this.renderFutureRadarTab(container, items);
        });
    },

    renderSourceRunsTab(container, runs) {
        container.innerHTML = `
            <div class="vellia-card" style="padding: 16px;">
                <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px; margin-bottom: 12px;">
                    <div style="font-size: 12.5px; color: var(--text-secondary);">
                        <strong>Registros de Execução (source_runs):</strong> Histórico auditável de coletas reais nas APIs oficiais (PNCP e Compras.gov.br).
                    </div>
                    <button type="button" id="btn-run-public-collectors" class="btn btn-primary" style="height: 36px; padding: 0 14px; font-size: 12.5px; font-weight: 700;">
                        🔄 Executar Coleta Real (PNCP + Compras.gov)
                    </button>
                </div>
                ${runs.length === 0 ? `
                    <div style="text-align: center; padding: 36px 16px; color: var(--text-muted); font-size: 13px;">
                        Nenhuma execução registrada nesta sessão.<br>
                        <span style="font-size: 11.5px;">Clique em <strong>Executar Coleta Real</strong> para consultar as APIs oficiais do PNCP e Compras.gov.br.</span>
                    </div>
                ` : `
                    <table class="custom-table" style="width: 100%;">
                        <thead>
                            <tr><th>Fonte</th><th>Início</th><th>Fim</th><th>Status</th><th>Páginas</th><th>Coletados</th><th>Erro</th></tr>
                        </thead>
                        <tbody>
                            ${runs.map(r => `<tr><td><strong>${r.sourceId}</strong></td><td>${r.startedAt ? new Date(r.startedAt).toLocaleString("pt-BR") : "—"}</td><td>${r.finishedAt ? new Date(r.finishedAt).toLocaleTimeString("pt-BR") : "—"}</td><td><strong>${r.status}</strong></td><td>${r.pagesProcessed || 0}</td><td>${r.itemsFetched || 0}</td><td style="color:#dc2626;font-size:11.5px;">${r.errorMessage || "—"}</td></tr>`).join("")}
                        </tbody>
                    </table>
                `}
            </div>
        `;

        const btnRun = container.querySelector("#btn-run-public-collectors");
        if (btnRun) {
            btnRun.addEventListener("click", async () => {
                btnRun.disabled = true;
                btnRun.textContent = "⏳ Coletando APIs oficiais...";
                try {
                    const cur = Auth.getCurrentUser();
                    const res = await fetch(`/api/collectors/run?source=all&days=3&maxPages=2&user=${encodeURIComponent(cur?.email || "admin")}`);
                    if (!res.ok) throw new Error(`HTTP ${res.status}`);
                    const data = await res.json();
                    const updatedRuns = [...(data.runs || []), ...this.getSourceRuns()].slice(0, 50);
                    localStorage.setItem("vellia_v2_source_runs", JSON.stringify(updatedRuns));
                    if (Array.isArray(data.opportunities)) {
                        localStorage.setItem("vellia_v2_opportunities", JSON.stringify(data.opportunities));
                    }
                    this.render();
                } catch (err) {
                    alert("Erro ao executar coleta real: " + (err.message || err));
                } finally {
                    btnRun.disabled = false;
                }
            });
        }
    },

    openEditBuyerModal(id) {
        const buyers = this.getBuyers();
        const idx = buyers.findIndex(b => b.id === id);
        if (idx === -1) return;
        const b = buyers[idx];
        const nextAction = prompt(`Próxima ação comercial para ${b.tradeName}:`, b.nextAction || "");
        if (nextAction === null) return;
        const platform = prompt(`Plataforma de compras de ${b.tradeName} (ex: SAP Ariba, Mercado Eletrônico, Petronect):`, b.procurementPlatform || "");
        if (platform === null) return;
        const cnpj = prompt(`CNPJ confirmado de ${b.tradeName} (deixe vazio se não confirmado):`, b.cnpj || "");
        if (cnpj === null) return;

        buyers[idx] = { ...b, nextAction: nextAction.trim(), procurementPlatform: platform.trim(), cnpj: cnpj.trim() };
        this.saveBuyers(buyers);
        const cur = Auth.getCurrentUser();
        if (Store.addLog) Store.addLog(cur?.email || "admin@vellia.com", "BUYER_UPDATED", `Comprador estratégico ${b.tradeName} atualizado.`, "SUCCESS");
        this.render();
    },

    openEditTaxonomyModal(id) {
        const list = this.getTaxonomy();
        const idx = list.findIndex(t => t.id === id);
        if (idx === -1) return;
        const item = list[idx];
        const kw = prompt(`Palavras-chave para "${item.serviceName}" (separadas por vírgula):`, (item.keywords || []).join(", "));
        if (kw === null) return;
        const neg = prompt(`Termos negativos para "${item.serviceName}" (separados por vírgula):`, (item.negativeTerms || []).join(", "));
        if (neg === null) return;

        list[idx] = {
            ...item,
            keywords: kw.split(",").map(s => s.trim()).filter(Boolean),
            negativeTerms: neg.split(",").map(s => s.trim()).filter(Boolean)
        };
        this.saveTaxonomy(list);
        const cur = Auth.getCurrentUser();
        if (Store.addLog) Store.addLog(cur?.email || "admin@vellia.com", "TAXONOMY_UPDATED", `Taxonomia do serviço ${item.serviceName} atualizada.`, "SUCCESS");
        this.render();
    }
};

window.IntelHub = IntelHub;
