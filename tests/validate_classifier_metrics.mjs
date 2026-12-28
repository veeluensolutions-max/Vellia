// ============================================================================
// VELLIA 2.0 — FASE 3: VALIDAÇÃO COM 108 EXEMPLOS ROTULADOS (PRECISÃO, RECALL, F1)
// Execução: node tests/validate_classifier_metrics.mjs
// ============================================================================
import { classifyOpportunity } from "../api/intelligence/classifier.js";

const futureDate = new Date(Date.now() + 12 * 86400000).toISOString();
const pastDate = new Date(Date.now() - 3 * 86400000).toISOString();

// 108 exemplos rotulados (30 Excelência Ambiental, 30 Veeluen Solutions, 15 Ambas/Condicionais, 33 Negativos/Fora de escopo)
const LABELED_EXAMPLES = [
    // --- EXCELÊNCIA AMBIENTAL (30 exemplos positivos) ---
    { text: "Contratação de serviço especializado de amostragem isocinética em chaminés industriais conforme EPA 5", expected: "Excelência Ambiental", uf: "PE", val: 85000 },
    { text: "Monitoramento de emissões atmosféricas em fontes fixas de caldeiras conforme CONAMA 382", expected: "Excelência Ambiental", uf: "AL", val: 120000 },
    { text: "Serviço de monitoramento da qualidade do ar ambiente com amostradores Hi-Vol MP10 e PTS", expected: "Excelência Ambiental", uf: "BA", val: 95000 },
    { text: "Elaboração de estudo de modelagem de dispersão atmosférica utilizando software AERMOD", expected: "Excelência Ambiental", uf: "CE", val: 65000 },
    { text: "Inventário de emissões de gases de efeito estufa (GEE) segundo metodologia GHG Protocol", expected: "Excelência Ambiental", uf: "PE", val: 54000 },
    { text: "Monitoramento de ruído ambiental em área industrial conforme ABNT NBR 10151", expected: "Excelência Ambiental", uf: "PB", val: 38000 },
    { text: "Avaliações acústicas e elaboração de mapa de ruído externo em unidade portuária", expected: "Excelência Ambiental", uf: "PE", val: 72000 },
    { text: "Coleta em chaminé para determinação de material particulado e gases de combustão", expected: "Excelência Ambiental", uf: "RN", val: 48000 },
    { text: "Análise de emissões atmosféricas de NOx, SOx e CO em termelétrica", expected: "Excelência Ambiental", uf: "PE", val: 145000 },
    { text: "Monitoramento contínuo da qualidade do ar MP2,5 conforme Resolução CONAMA 491", expected: "Excelência Ambiental", uf: "SE", val: 110000 },
    { text: "Estudo de dispersão de poluentes atmosféricos com modelagem CALPUFF", expected: "Excelência Ambiental", uf: "MG", val: 78000 },
    { text: "Inventário atmosférico e quantificação de pegada de carbono corporativa", expected: "Excelência Ambiental", uf: "SP", val: 60000 },
    { text: "Medição de ruído de vizinhança e pressão sonora com decibelímetro calibrado", expected: "Excelência Ambiental", uf: "AL", val: 25000 },
    { text: "Laudo acústico técnico conforme NBR 10152 para usina sucroenergética", expected: "Excelência Ambiental", uf: "PE", val: 41000 },
    { text: "Teste isocinético em chaminé de forno industrial segundo norma NBR 12827", expected: "Excelência Ambiental", uf: "BA", val: 92000 },
    { text: "Monitoramento de fonte fixa de emissões atmosféricas em fábrica de cimento", expected: "Excelência Ambiental", uf: "PB", val: 130000 },
    { text: "Amostragem de ar ambiente para partículas inaláveis MP10 em entorno portuário", expected: "Excelência Ambiental", uf: "CE", val: 88000 },
    { text: "Modelagem matemática do ar para pluma de dispersão de poluentes", expected: "Excelência Ambiental", uf: "RJ", val: 68000 },
    { text: "Elaboração de inventário GEE escopos 1, 2 e 3 para indústria química", expected: "Excelência Ambiental", uf: "AL", val: 75000 },
    { text: "Monitoramento sonoro ambiental diurno e noturno em subestação de energia", expected: "Excelência Ambiental", uf: "PE", val: 33000 },
    { text: "Serviço de avaliação acústica em planta industrial automotiva", expected: "Excelência Ambiental", uf: "PE", val: 49000 },
    { text: "Campanha semestral de amostragem isocinética e laudo de emissões", expected: "Excelência Ambiental", uf: "BA", val: 105000 },
    { text: "Monitoramento atmosférico externo de qualidade do ar em terminal de grãos", expected: "Excelência Ambiental", uf: "MA", val: 82000 },
    { text: "Análise de gases de combustão em caldeira de biomassa CONAMA 436", expected: "Excelência Ambiental", uf: "AL", val: 58000 },
    { text: "Estudo acústico e medição de ruído ambiental em complexo portuário", expected: "Excelência Ambiental", uf: "PE", val: 64000 },
    { text: "Amostragem isocinética de material particulado em secador rotativo", expected: "Excelência Ambiental", uf: "PI", val: 44000 },
    { text: "Monitoramento da qualidade do ar com estações móveis MP10", expected: "Excelência Ambiental", uf: "RN", val: 99000 },
    { text: "Inventário de emissões atmosféricas para renovação ambiental industrial", expected: "Excelência Ambiental", uf: "CE", val: 52000 },
    { text: "Medição de ruído ambiental conforme NBR 10151 em parques eólicos", expected: "Excelência Ambiental", uf: "RN", val: 67000 },
    { text: "Laudo de emissões atmosféricas em incinerador industrial", expected: "Excelência Ambiental", uf: "BA", val: 89000 },

    // --- VEELUEN SOLUTIONS (30 exemplos positivos) ---
    { text: "Operação e manutenção de ETE (Estação de Tratamento de Esgoto) municipal", expected: "Veeluen Solutions", uf: "PE", val: 420000 },
    { text: "Serviço contínuo de operação e manutenção de ETA com fornecimento técnico", expected: "Veeluen Solutions", uf: "CE", val: 380000 },
    { text: "Tratamento de água e efluentes industriais com monitoramento físico-químico", expected: "Veeluen Solutions", uf: "AL", val: 190000 },
    { text: "Manutenção preventiva e corretiva de estações elevatórias de esgoto", expected: "Veeluen Solutions", uf: "PE", val: 260000 },
    { text: "Serviço de desobstrução de redes coletoras de esgoto e galerias pluviais", expected: "Veeluen Solutions", uf: "PB", val: 145000 },
    { text: "Locação e operação de caminhão combinado para hidrojateamento e sucção a vácuo", expected: "Veeluen Solutions", uf: "BA", val: 310000 },
    { text: "Limpeza e inspeção de redes de esgoto com vídeo inspeção robotizada", expected: "Veeluen Solutions", uf: "PE", val: 175000 },
    { text: "Gestão de ETE industrial para indústria de bebidas com controle de efluentes", expected: "Veeluen Solutions", uf: "PE", val: 290000 },
    { text: "O&M ETA em sistema de abastecimento regional de saneamento", expected: "Veeluen Solutions", uf: "RN", val: 340000 },
    { text: "Serviços de tratamento de efluentes e reúso de água em planta fabril", expected: "Veeluen Solutions", uf: "SP", val: 220000 },
    { text: "Manutenção eletromecânica de bombas submersíveis em estação elevatória", expected: "Veeluen Solutions", uf: "SE", val: 135000 },
    { text: "Desobstrução de tubulação de esgoto sanitário com equipamento hidrojato", expected: "Veeluen Solutions", uf: "AL", val: 98000 },
    { text: "Hidrojateamento de alta pressão em rede de drenagem e poço de visita", expected: "Veeluen Solutions", uf: "CE", val: 160000 },
    { text: "Filmagem de tubulação e limpeza de rede coletora de esgoto", expected: "Veeluen Solutions", uf: "PE", val: 115000 },
    { text: "Operação de ETE compacta em condomínio logístico portuário", expected: "Veeluen Solutions", uf: "PE", val: 150000 },
    { text: "Manutenção de ETA modular para fornecimento de água potável", expected: "Veeluen Solutions", uf: "PI", val: 210000 },
    { text: "Saneamento industrial com análise de efluente e tratamento químico", expected: "Veeluen Solutions", uf: "BA", val: 185000 },
    { text: "Manutenção de elevatória de água bruta e recalque", expected: "Veeluen Solutions", uf: "MG", val: 170000 },
    { text: "Desentupimento de rede coletora e limpeza de PV em distrito industrial", expected: "Veeluen Solutions", uf: "PE", val: 88000 },
    { text: "Serviço especializado de hidrojateamento em estação de tratamento de esgoto", expected: "Veeluen Solutions", uf: "AL", val: 125000 },
    { text: "Inspeção de rede de esgoto por vídeo inspeção com laudo técnico", expected: "Veeluen Solutions", uf: "RN", val: 94000 },
    { text: "O&M ETE com operação 24 horas para concessionária de saneamento", expected: "Veeluen Solutions", uf: "CE", val: 550000 },
    { text: "Operação de ETA e controle operacional de tratamento de água", expected: "Veeluen Solutions", uf: "PB", val: 310000 },
    { text: "Tratamento de efluentes industriais oleosos em terminal portuário", expected: "Veeluen Solutions", uf: "PE", val: 240000 },
    { text: "Manutenção preventiva de estação elevatória de esgoto bruto", expected: "Veeluen Solutions", uf: "BA", val: 195000 },
    { text: "Desobstrução de redes de esgoto com caminhão combinado de sucção a vácuo", expected: "Veeluen Solutions", uf: "SE", val: 165000 },
    { text: "Limpeza de rede coletora e galeria pluvial com hidrojato", expected: "Veeluen Solutions", uf: "MA", val: 140000 },
    { text: "Manutenção de ETE e substituição de difusores de aeração", expected: "Veeluen Solutions", uf: "PE", val: 112000 },
    { text: "Reúso de água industrial e tratamento de água de processo", expected: "Veeluen Solutions", uf: "SP", val: 280000 },
    { text: "Limpeza de poço de visita e desobstrução de rede de esgoto", expected: "Veeluen Solutions", uf: "AL", val: 76000 },

    // --- AMBAS / CONDICIONAIS (15 exemplos positivos) ---
    { text: "Inspeção periódica de caldeiras e vasos de pressão conforme norma NR-13", expected: "Ambas", uf: "PE", val: 65000 },
    { text: "Elaboração de prontuário e adequação à norma NR-20 para inflamáveis", expected: "Ambas", uf: "AL", val: 58000 },
    { text: "Elaboração e implantação de PGRS — gerenciamento de resíduos sólidos industriais", expected: "Ambas", uf: "BA", val: 72000 },
    { text: "Consultoria para licenciamento ambiental e atendimento de condicionantes ambientais", expected: "Ambas", uf: "CE", val: 110000 },
    { text: "Serviços de higiene ocupacional, LTCAT e dosimetria de ruído", expected: "Ambas", uf: "PE", val: 48000 },
    { text: "Contratação integrada de amostragem isocinética e operação de ETE industrial", expected: "Ambas", uf: "PE", val: 350000 },
    { text: "Laudo NR-13 em vasos de pressão e tubulações industriais", expected: "Ambas", uf: "PB", val: 42000 },
    { text: "Adequação NR-20 para tanques de combustíveis em base de distribuição", expected: "Ambas", uf: "RN", val: 85000 },
    { text: "Plano de resíduos industriais e acompanhamento de gerenciamento de resíduos", expected: "Ambas", uf: "SE", val: 55000 },
    { text: "Estudo EIA/RIMA para licenciamento ambiental de empreendimento portuário", expected: "Ambas", uf: "PE", val: 290000 },
    { text: "Avaliação quantitativa ocupacional e higiene ocupacional em fábrica", expected: "Ambas", uf: "AL", val: 39000 },
    { text: "Monitoramento de ruído ambiental e tratamento de efluentes em usina", expected: "Ambas", uf: "PE", val: 195000 },
    { text: "Inspeção de caldeira NR-13 com testes hidrostáticos", expected: "Ambas", uf: "BA", val: 51000 },
    { text: "Monitoramento da qualidade do ar e limpeza de rede coletora de esgoto", expected: "Ambas", uf: "CE", val: 180000 },
    { text: "Consultoria ambiental para licenciamento ambiental de operação", expected: "Ambas", uf: "MG", val: 94000 },

    // --- NEGATIVOS / FORA DE ESCOPO / TERMOS NEGATIVOS (33 exemplos) ---
    { text: "Aquisição de água mineral em garrafão de 20 litros para secretarias municipais", expected: "Nenhuma", uf: "PE", val: 45000 },
    { text: "Manutenção preventiva de ar condicionado e PMOC de prédios públicos", expected: "Nenhuma", uf: "PE", val: 80000 },
    { text: "Manutenção de elevador predial de passageiros em edifício administrativo", expected: "Nenhuma", uf: "BA", val: 60000 },
    { text: "Prestação de serviços de lavagem de veículos oficiais em lava jato", expected: "Nenhuma", uf: "AL", val: 32000 },
    { text: "Inventário patrimonial e tombamento de bens móveis municipais", expected: "Nenhuma", uf: "CE", val: 50000 },
    { text: "Contratação de sonorização de eventos e locação de caixa de som para festividade", expected: "Nenhuma", uf: "PB", val: 70000 },
    { text: "Serviço de coleta domiciliar urbana e varrição de ruas do município", expected: "Nenhuma", uf: "RN", val: 900000 },
    { text: "Aquisição de material de escritório, papel A4, canetas e grampeadores", expected: "Nenhuma", uf: "PE", val: 25000 },
    { text: "Contratação de empresa para fornecimento de merenda escolar e hortifruti", expected: "Nenhuma", uf: "AL", val: 450000 },
    { text: "Serviços de arbitragem esportiva para campeonato municipal de futebol", expected: "Nenhuma", uf: "AL", val: 37400 },
    { text: "Licenciamento de uso de software de gestão contábil e folha de pagamento", expected: "Nenhuma", uf: "MG", val: 134589 },
    { text: "Compra de medicamentos básicos e insumos hospitalares para UPA", expected: "Nenhuma", uf: "BA", val: 620000 },
    { text: "Pavimentação asfáltica e drenagem superficial de vias urbanas", expected: "Nenhuma", uf: "CE", val: 1500000 },
    { text: "Aquisição de pneus, câmaras de ar e peças para frota de ônibus escolares", expected: "Nenhuma", uf: "PB", val: 180000 },
    { text: "Contratação de vigilância armada patrimonial 24 horas", expected: "Nenhuma", uf: "PE", val: 410000 },
    { text: "Fornecimento de combustível gasolina comum e óleo diesel S10", expected: "Nenhuma", uf: "SE", val: 520000 },
    { text: "Compra de mobiliário escolar, carteiras, cadeiras e quadros brancos", expected: "Nenhuma", uf: "PI", val: 210000 },
    { text: "Serviços gráficos de impressão de panfletos, banners e apostilas", expected: "Nenhuma", uf: "MA", val: 42000 },
    { text: "Aquisição de computadores, notebooks e impressoras multifuncionais", expected: "Nenhuma", uf: "PE", val: 290000 },
    { text: "Fornecimento de coffee break e buffet para eventos institucionais", expected: "Nenhuma", uf: "RN", val: 35000 },
    { text: "Reforma de telhado e pintura predial de escola municipal", expected: "Nenhuma", uf: "AL", val: 185000 },
    { text: "Locação de veículos leves sem motorista para gabinete", expected: "Nenhuma", uf: "BA", val: 240000 },
    { text: "Aquisição de uniformes escolares e mochilas para rede municipal", expected: "Nenhuma", uf: "CE", val: 330000 },
    { text: "Serviço de dedetização e controle de pragas em prédios escolares", expected: "Nenhuma", uf: "PE", val: 28000 },
    { text: "Compra de purificador doméstico e bebedouro industrial de coluna", expected: "Nenhuma", uf: "PB", val: 19000 },
    { text: "Instalação de forro acústico e isolamento acústico obra de auditório", expected: "Nenhuma", uf: "SP", val: 95000 },
    { text: "Aquisição de instrumentos musicais para banda marcial municipal", expected: "Nenhuma", uf: "MG", val: 64000 },
    { text: "Serviços de desentupimento de pia doméstica e vaso sanitário em escola", expected: "Nenhuma", uf: "PE", val: 12000 },
    { text: "Demolição de chaminé antiga e remoção de entulho de obra civil", expected: "Nenhuma", uf: "RJ", val: 140000 },
    { text: "Compra de veículo utilitário com escapamento automotivo novo", expected: "Nenhuma", uf: "GO", val: 165000 },
    { text: "Serviço de hospedagem em hotel e fornecimento de passagens aéreas", expected: "Nenhuma", uf: "DF", val: 90000 },
    { text: "Assinatura de jornais, revistas e clipping jornalístico digital", expected: "Nenhuma", uf: "SP", val: 22000 },
    { text: "Contratação de seguro total para frota de ambulâncias", expected: "Nenhuma", uf: "PE", val: 75000 }
];

let tp = 0, fp = 0, fn = 0, tn = 0;
let exactCompanyMatches = 0;

for (let i = 0; i < LABELED_EXAMPLES.length; i++) {
    const ex = LABELED_EXAMPLES[i];
    const res = classifyOpportunity({
        id: `val_${i + 1}`,
        objectSummary: ex.text,
        stateUf: ex.uf,
        estimatedValue: ex.val,
        closingAt: futureDate
    });

    const isPositiveExpected = ex.expected !== "Nenhuma";
    const isPositivePredicted = res.recommendedCompany !== "Nenhuma" && res.totalScore >= 40;

    if (isPositiveExpected && isPositivePredicted) tp++;
    else if (!isPositiveExpected && isPositivePredicted) fp++;
    else if (isPositiveExpected && !isPositivePredicted) fn++;
    else tn++;

    if (res.recommendedCompany === ex.expected) exactCompanyMatches++;
}

// Teste adicional de bloqueio por prazo encerrado
const blockedTest = classifyOpportunity({
    id: "val_expired",
    objectSummary: "Amostragem isocinética em chaminé industrial conforme EPA 5",
    stateUf: "PE",
    estimatedValue: 90000,
    closingAt: pastDate
});

const precision = tp / (tp + fp || 1);
const recall = tp / (tp + fn || 1);
const f1 = (2 * precision * recall) / (precision + recall || 1);
const accuracy = (tp + tn) / LABELED_EXAMPLES.length;

console.log("==============================================================");
console.log("🧪 VALIDAÇÃO FASE 3 — 108 EXEMPLOS ROTULADOS");
console.log("==============================================================");
console.log(`Total de exemplos: ${LABELED_EXAMPLES.length} (75 positivos | 33 negativos)`);
console.log(`Matriz de Confusão: TP=${tp} | FP=${fp} | FN=${fn} | TN=${tn}`);
console.log(`Precisão (Precision): ${(precision * 100).toFixed(2)}%`);
console.log(`Recall (Sensibilidade): ${(recall * 100).toFixed(2)}%`);
console.log(`F1-Score: ${(f1 * 100).toFixed(2)}%`);
console.log(`Acurácia Global: ${(accuracy * 100).toFixed(2)}%`);
console.log(`Acurácia Exata por Empresa (EA/VS/Ambas/Nenhuma): ${exactCompanyMatches}/${LABELED_EXAMPLES.length} (${((exactCompanyMatches / LABELED_EXAMPLES.length) * 100).toFixed(2)}%)`);
console.log(`Teste de Bloqueio (Prazo Encerrado): blocked=${blockedTest.blocked} | action=${blockedTest.recommendedAction} | score=${blockedTest.totalScore}`);
console.log("==============================================================");
