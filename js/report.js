import { Store, getLeadTimestamp } from "./store.js";

// ============================================================
// Vellia CRM — Gerador Completo de Relatórios por Usuário
// Coleta: Atividades, Interações, Leads, Propostas, Vendas e Acessos
// Exportação: PDF Profissional (jsPDF + AutoTable) e Excel (CSV)
// ============================================================

const SUPABASE_URL = "https://ogrbsonpkiamoytxjshg.supabase.co";
const SUPABASE_KEY = "sb_publishable_Wi3eKJi5uyEzqihEDF6Eaw_-i0zcHe7";

const BRAND_COLOR  = [37, 99, 235];   // Azul Vellia
const DARK_COLOR   = [15, 23, 42];    // Slate 900
const GRAY_COLOR   = [100, 116, 139]; // Slate 500
const LIGHT_BG     = [248, 250, 252]; // Slate 50
const WHITE        = [255, 255, 255];
const GREEN_COLOR  = [16, 185, 129];
const RED_COLOR    = [239, 68, 68];
const ORANGE_COLOR = [245, 158, 11];
const PURPLE_COLOR = [124, 58, 237];

function fmtCurrency(v) {
    return new Intl.NumberFormat("pt-BR", {
        style: "currency",
        currency: "BRL",
        maximumFractionDigits: 2
    }).format(Number(v) || 0);
}

function fmtDate(isoStr) {
    if (!isoStr) return "—";
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return String(isoStr);
    return d.toLocaleDateString("pt-BR");
}

function fmtDateTime(isoStr) {
    if (!isoStr) return "—";
    const d = new Date(isoStr);
    if (isNaN(d.getTime())) return String(isoStr);
    return `${d.toLocaleDateString("pt-BR")} ${d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}`;
}

function pct(part, total) {
    if (!total) return 0;
    return Math.min(100, Math.round((part / total) * 100));
}

function truncate(str, maxLen = 70) {
    if (!str) return "—";
    const clean = String(str).replace(/\s+/g, " ").trim();
    return clean.length > maxLen ? clean.substring(0, maxLen - 1) + "…" : clean;
}

export function getPeriodBounds(periodKey, customStart = null, customEnd = null) {
    const now = new Date();
    let start = null;
    let end = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59, 999);
    let label = "Todo o Período";

    if (periodKey === "today") {
        start = new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0, 0);
        label = `Hoje (${now.toLocaleDateString("pt-BR")})`;
    } else if (periodKey === "7days") {
        start = new Date(now.getTime() - 6 * 86400000);
        start.setHours(0, 0, 0, 0);
        label = "Últimos 7 dias";
    } else if (periodKey === "month") {
        start = new Date(now.getFullYear(), now.getMonth(), 1, 0, 0, 0, 0);
        label = `${now.toLocaleString("pt-BR", { month: "long" }).replace(/^\w/, c => c.toUpperCase())} de ${now.getFullYear()}`;
    } else if (periodKey === "30days") {
        start = new Date(now.getTime() - 29 * 86400000);
        start.setHours(0, 0, 0, 0);
        label = "Últimos 30 dias";
    } else if (periodKey === "quarter") {
        const q = Math.floor(now.getMonth() / 3);
        start = new Date(now.getFullYear(), q * 3, 1, 0, 0, 0, 0);
        label = `${q + 1}º Trimestre de ${now.getFullYear()}`;
    } else if (periodKey === "year") {
        start = new Date(now.getFullYear(), 0, 1, 0, 0, 0, 0);
        label = `Ano ${now.getFullYear()}`;
    } else if (periodKey === "custom" && customStart && customEnd) {
        start = new Date(`${customStart}T00:00:00`);
        end = new Date(`${customEnd}T23:59:59.999`);
        label = `${fmtDate(start)} até ${fmtDate(end)}`;
    } else {
        start = new Date(2020, 0, 1);
        label = "Todo o Período";
    }

    return { start, end, label };
}

function isInRange(dateVal, start, end) {
    if (!start || !end) return true;
    if (!dateVal) return false;
    const ts = typeof dateVal === "number" ? dateVal : new Date(dateVal).getTime();
    if (isNaN(ts)) return false;
    return ts >= start.getTime() && ts <= end.getTime();
}

/**
 * Busca TODOS os logs e acessos do usuário diretamente no Supabase (sem limite de 100 do cache local)
 */
export async function fetchAllUserLogsFromSupabase(userEmail) {
    const emailNorm = String(userEmail || "").toLowerCase().trim();
    const localLogs = (Store.getLogs ? Store.getLogs() : []).filter(
        lg => lg && lg.userEmail && String(lg.userEmail).toLowerCase().trim() === emailNorm
    );

    try {
        const res = await fetch(
            `${SUPABASE_URL}/rest/v1/comercial_logs?userEmail=ilike.${encodeURIComponent(emailNorm)}&order=timestamp.desc&limit=2000`,
            {
                headers: {
                    "apikey": SUPABASE_KEY,
                    "Authorization": `Bearer ${SUPABASE_KEY}`
                }
            }
        );
        if (res.ok) {
            const remoteLogs = await res.json();
            if (Array.isArray(remoteLogs)) {
                const map = new Map();
                remoteLogs.forEach(lg => {
                    const key = lg.id || `${lg.timestamp}_${lg.action}_${lg.details}`;
                    map.set(key, lg);
                });
                localLogs.forEach(lg => {
                    const key = lg.id || `${lg.timestamp}_${lg.action}_${lg.details}`;
                    if (!map.has(key)) map.set(key, lg);
                });
                return Array.from(map.values()).sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));
            }
        }
    } catch (e) {
        console.warn("Fallback para logs locais no relatório:", e);
    }
    return localLogs;
}

/**
 * Coleta todos os dados consolidados de um usuário no período especificado
 */
export function collectUserReportData(userEmail, options = {}) {
    const emailNorm = String(userEmail || "").toLowerCase().trim();
    const users = Store.getUsers();
    const user = users.find(u => u && u.email && u.email.toLowerCase().trim() === emailNorm) || Store.getUserByEmail(userEmail);

    if (!user) return null;

    const { start, end, label: periodLabel } = getPeriodBounds(
        options.period || "month",
        options.startDate,
        options.endDate
    );
    const workspaceFilter = options.workspace || "Todas";

    const matchUser = (val) => {
        if (!val) return false;
        const v = String(val).toLowerCase().trim();
        return v === emailNorm || (user.name && v === user.name.toLowerCase().trim());
    };

    const matchWorkspace = (ws) => {
        if (!workspaceFilter || workspaceFilter === "Todas") return true;
        return (ws || "Veeluen Solutions") === workspaceFilter;
    };

    // 1. LEADS (Todos os workspaces ou filtrado)
    const rawLeads = (typeof Store.getAllLeadsRaw === "function" ? Store.getAllLeadsRaw() : Store.getLeads())
        .filter(l => l && !l.deleted_at && matchWorkspace(l.workspace));

    const userAllLeads = rawLeads.filter(l => matchUser(l.owner) || matchUser(l.createdBy));
    const userLeadsInPeriod = userAllLeads.filter(l => {
        const ts = getLeadTimestamp(l);
        return ts > 0 ? isInRange(ts, start, end) : (options.period === "all");
    });

    const leadsByStage = {};
    userAllLeads.forEach(l => {
        const st = l.stage || "Contato";
        leadsByStage[st] = (leadsByStage[st] || 0) + 1;
    });

    // 2. INTERAÇÕES REALIZADAS PELO USUÁRIO (em qualquer lead)
    const interactions = [];
    rawLeads.forEach(lead => {
        if (Array.isArray(lead.interactions)) {
            lead.interactions.forEach(int => {
                if (!int) return;
                if (matchUser(int.userEmail) || matchUser(int.user)) {
                    if (isInRange(int.timestamp, start, end)) {
                        interactions.push({
                            timestamp: int.timestamp,
                            leadCompany: lead.company || "Lead sem empresa",
                            leadContact: lead.contact || "",
                            type: int.type || "Contato",
                            description: int.description || int.text || int.notes || "Interação registrada"
                        });
                    }
                }
            });
        }
    });
    interactions.sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));

    // 3. PROPOSTAS GERADAS & VENDAS
    const rawProposals = (typeof Store.getProposalsRaw === "function" ? Store.getProposalsRaw() : Store.getProposals())
        .filter(p => p && matchWorkspace(p.workspace));

    const userLeadIds = new Set(userAllLeads.map(l => String(l.id)));
    const userAllProposals = rawProposals.filter(p => matchUser(p.createdBy) || (p.leadId && userLeadIds.has(String(p.leadId))));
    const userProposalsInPeriod = userAllProposals.filter(p => {
        const refDate = p.closedAt || p.sentAt || p.createdAt;
        return refDate ? isInRange(refDate, start, end) : (options.period === "all");
    });

    const WON_STATUSES = ["Ganho", "Aguardando Agendamento", "Agendada", "Concluída", "Fechado"];
    const wonProposals = userProposalsInPeriod.filter(p => WON_STATUSES.includes(p.status));
    const lostProposals = userProposalsInPeriod.filter(p => p.status === "Perdido");
    const openProposals = userProposalsInPeriod.filter(p => !WON_STATUSES.includes(p.status) && p.status !== "Perdido");

    const totalRevenue = wonProposals.reduce((sum, p) => sum + (parseFloat(p.value) || 0), 0);
    const totalProposedValue = userProposalsInPeriod.reduce((sum, p) => sum + (parseFloat(p.value) || 0), 0);
    const conversionRate = pct(wonProposals.length, userProposalsInPeriod.length);

    // 4. ATIVIDADES / TAREFAS
    const rawTasks = Store.getTasks ? Store.getTasks(user.email) : [];
    const userTasks = rawTasks.filter(t => {
        if (!t) return false;
        if (t.date) return isInRange(t.date, start, end) || options.period === "all";
        return true;
    });
    const doneTasks = userTasks.filter(t => t.done);
    const pendingTasks = userTasks.filter(t => !t.done);

    // 5. ACESSOS E LOGS DE AUDITORIA (usa logs completos do Supabase se fornecidos)
    const rawLogs = Array.isArray(options.remoteLogs) ? options.remoteLogs : (Store.getLogs ? Store.getLogs() : []);
    const userLogs = rawLogs.filter(lg => lg && matchUser(lg.userEmail) && isInRange(lg.timestamp, start, end));
    userLogs.sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));

    const loginLogs = userLogs.filter(lg => {
        const act = String(lg.action || "").toUpperCase();
        return act.includes("LOGIN") && !act.includes("ATTEMPT");
    });

    // 6. METAS DO MÊS ATUAL
    const now = new Date();
    const currentPeriodKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
    const goalObj = Store.getGoalByUserAndPeriod ? Store.getGoalByUserAndPeriod(user.email, currentPeriodKey) : null;
    const targets = goalObj?.targets || { revenue: 0, proposals: 0, leadsQualified: 0 };

    const roleMap = {
        admin: "Administrador",
        manager: "Gerente Comercial",
        gerente: "Gerente Comercial",
        seller: "Vendedor",
        vendedor: "Vendedor",
        operacional: "Operacional"
    };

    return {
        user: {
            ...user,
            roleLabel: roleMap[user.role] || user.role || "Usuário"
        },
        period: {
            key: options.period || "month",
            label: periodLabel,
            start,
            end,
            workspace: workspaceFilter
        },
        kpis: {
            totalLeadsWallet: userAllLeads.length,
            leadsCreatedPeriod: userLeadsInPeriod.length,
            interactionsCount: interactions.length,
            proposalsCount: userProposalsInPeriod.length,
            wonCount: wonProposals.length,
            lostCount: lostProposals.length,
            openCount: openProposals.length,
            totalRevenue,
            totalProposedValue,
            conversionRate,
            tasksTotal: userTasks.length,
            tasksDone: doneTasks.length,
            tasksPending: pendingTasks.length,
            loginsCount: loginLogs.length,
            totalAuditActions: userLogs.length
        },
        targets,
        leadsByStage,
        leads: userLeadsInPeriod,
        allLeads: userAllLeads,
        interactions,
        proposals: userProposalsInPeriod,
        wonProposals,
        tasks: userTasks,
        logs: userLogs,
        loginLogs
    };
}

// ============================================================
// HELPERS DE DESENHO PDF
// ============================================================
function ensurePageSpace(doc, currentY, neededHeight) {
    const pageH = 297;
    if (currentY + neededHeight > pageH - 18) {
        doc.addPage();
        return 20;
    }
    return currentY;
}

function drawSectionTitle(doc, text, y, accentColor = BRAND_COLOR) {
    y = ensurePageSpace(doc, y, 16);
    doc.setFillColor(...accentColor);
    doc.rect(14, y, 3, 6.5, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(11);
    doc.setTextColor(...DARK_COLOR);
    doc.text(text, 20, y + 5);
    return y + 11;
}

function drawKpiCard(doc, x, y, w, h, title, value, subtitle, valueColor = DARK_COLOR) {
    doc.setFillColor(...LIGHT_BG);
    doc.setDrawColor(226, 232, 240);
    doc.roundedRect(x, y, w, h, 2.5, 2.5, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7);
    doc.setTextColor(...GRAY_COLOR);
    doc.text(title, x + 4, y + 6.5);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(...valueColor);
    doc.text(String(value), x + 4, y + 15.5);
    if (subtitle) {
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7);
        doc.setTextColor(...GRAY_COLOR);
        doc.text(truncate(subtitle, 28), x + 4, y + 22);
    }
}

function applyFooters(doc, userName) {
    const totalPages = doc.internal.getNumberOfPages();
    const pageW = 210;
    const pageH = 297;

    for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFillColor(...DARK_COLOR);
        doc.rect(0, pageH - 11, pageW, 11, "F");
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(148, 163, 184);
        doc.text(`Vellia CRM  •  Relatório Individual: ${userName}  •  Documento Confidencial`, 14, pageH - 4);
        doc.text(`Página ${i} de ${totalPages}`, pageW - 30, pageH - 4);
    }
}

/**
 * Gera o PDF completo do relatório individual por usuário
 */
export async function generateUserReportPDF(userEmail, options = {}) {
    if (!window.jspdf || !window.jspdf.jsPDF) {
        if (window.LazyLoader) {
            await window.LazyLoader.ensureJsPDF();
        }
    }
    const jsPDFLib = window.jspdf;
    if (!jsPDFLib || !jsPDFLib.jsPDF) {
        alert("Biblioteca PDF não carregada. Recarregue a página e tente novamente.");
        return false;
    }

    // Buscar 100% dos logs e acessos diretamente no Supabase
    const remoteLogs = options.remoteLogs || await fetchAllUserLogsFromSupabase(userEmail);
    const data = collectUserReportData(userEmail, { ...options, remoteLogs });
    if (!data) {
        alert("Usuário não encontrado para geração do relatório.");
        return false;
    }

    const sections = {
        summary: true,
        sales: true,
        leads: true,
        interactions: true,
        tasks: true,
        access: true,
        ...(options.sections || {})
    };

    const { jsPDF } = jsPDFLib;
    const doc = new jsPDF({ unit: "mm", format: "a4" });
    const pageW = 210;
    const now = new Date();

    // ========================================================
    // CABEÇALHO EXECUTIVO
    // ========================================================
    doc.setFillColor(...DARK_COLOR);
    doc.rect(0, 0, pageW, 44, "F");

    doc.setFillColor(...BRAND_COLOR);
    doc.roundedRect(14, 10, 28, 22, 3, 3, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.setTextColor(...WHITE);
    doc.text("Vellia", 17, 23);
    doc.setFontSize(6.5);
    doc.text("CRM", 33, 23);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(14);
    doc.setTextColor(...WHITE);
    doc.text("Relatório Completo de Atividades por Usuário", 48, 17);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`Período: ${data.period.label}   •   Empresa: ${data.period.workspace}`, 48, 24);
    doc.text(`Gerado em ${fmtDateTime(now.toISOString())}`, 48, 30);

    // Chip do Usuário
    const chipX = pageW - 68;
    doc.setFillColor(30, 41, 59);
    doc.roundedRect(chipX, 9, 54, 26, 3, 3, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...WHITE);
    doc.text(truncate(data.user.name, 22), chipX + 4, 17);
    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.5);
    doc.setTextColor(148, 163, 184);
    doc.text(truncate(data.user.roleLabel, 24), chipX + 4, 23);
    doc.text(truncate(data.user.companyAccess || "Ambas", 24), chipX + 4, 29);

    let y = 52;

    // ========================================================
    // 1. RESUMO EXECUTIVO & KPIs
    // ========================================================
    if (sections.summary) {
        y = drawSectionTitle(doc, "1. Resumo Executivo & Indicadores do Período", y, BRAND_COLOR);
        const cardW = (pageW - 28 - 8) / 3;
        const cardH = 26;

        // Linha 1 de KPIs
        drawKpiCard(doc, 14, y, cardW, cardH, "VENDAS FECHADAS", fmtCurrency(data.kpis.totalRevenue), `${data.kpis.wonCount} negócio(s) ganho(s)`, GREEN_COLOR);
        drawKpiCard(doc, 14 + cardW + 4, y, cardW, cardH, "PROPOSTAS GERADAS", data.kpis.proposalsCount, `Total: ${fmtCurrency(data.kpis.totalProposedValue)}`, BRAND_COLOR);
        drawKpiCard(doc, 14 + (cardW + 4) * 2, y, cardW, cardH, "TAXA DE CONVERSÃO", `${data.kpis.conversionRate}%`, `${data.kpis.openCount} abertas • ${data.kpis.lostCount} perdidas`, PURPLE_COLOR);
        y += cardH + 4;

        // Linha 2 de KPIs
        drawKpiCard(doc, 14, y, cardW, cardH, "CADASTROS DE LEADS", data.kpis.leadsCreatedPeriod, `Carteira total: ${data.kpis.totalLeadsWallet} leads`, DARK_COLOR);
        drawKpiCard(doc, 14 + cardW + 4, y, cardW, cardH, "INTERAÇÕES FEITAS", data.kpis.interactionsCount, "WhatsApp, ligações e notas", ORANGE_COLOR);
        drawKpiCard(doc, 14 + (cardW + 4) * 2, y, cardW, cardH, "ACESSOS & ATIVIDADES", `${data.kpis.loginsCount} logins`, `${data.kpis.tasksDone}/${data.kpis.tasksTotal} tarefas concluídas`, DARK_COLOR);
        y += cardH + 10;
    }

    // ========================================================
    // 2. PROPOSTAS GERADAS & VENDAS
    // ========================================================
    if (sections.sales) {
        y = drawSectionTitle(doc, `2. Propostas Geradas & Vendas (${data.proposals.length})`, y, GREEN_COLOR);
        const propRows = data.proposals.map(p => [
            fmtDate(p.closedAt || p.sentAt || p.createdAt),
            truncate(p.company, 28),
            truncate(p.title || "Proposta Comercial", 28),
            p.status || "Enviada",
            fmtCurrency(p.value)
        ]);

        if (propRows.length === 0) {
            propRows.push(["—", "Nenhuma proposta gerada neste período", "—", "—", "R$ 0,00"]);
        }

        doc.autoTable({
            startY: y,
            head: [["Data", "Empresa", "Proposta", "Status", "Valor"]],
            body: propRows,
            styles: { fontSize: 8, cellPadding: 2.8, textColor: DARK_COLOR },
            headStyles: { fillColor: GREEN_COLOR, textColor: WHITE, fontStyle: "bold" },
            alternateRowStyles: { fillColor: [240, 253, 244] },
            columnStyles: {
                0: { cellWidth: 22 },
                4: { halign: "right", fontStyle: "bold" }
            },
            margin: { left: 14, right: 14, bottom: 16 },
            theme: "grid"
        });
        y = doc.lastAutoTable.finalY + 10;
    }

    // ========================================================
    // 3. CADASTROS DE LEADS & CARTEIRA
    // ========================================================
    if (sections.leads) {
        y = drawSectionTitle(doc, `3. Cadastros de Leads no Período (${data.leads.length})`, y, BRAND_COLOR);
        const leadRows = data.leads.map(l => {
            const ts = getLeadTimestamp(l);
            return [
                ts ? fmtDate(new Date(ts).toISOString()) : "—",
                l.company || "—",
                l.contact || "—",
                l.stage || "Contato",
                l.workspace || "Veeluen Solutions"
            ];
        });

        if (leadRows.length === 0) {
            leadRows.push(["—", "Nenhum lead cadastrado neste período", "—", "—", "—"]);
        }

        doc.autoTable({
            startY: y,
            head: [["Data", "Empresa", "Contato", "Estágio", "Workspace"]],
            body: leadRows,
            styles: { fontSize: 7.8, cellPadding: 2.5, textColor: DARK_COLOR, overflow: "linebreak" },
            headStyles: { fillColor: BRAND_COLOR, textColor: WHITE, fontStyle: "bold" },
            alternateRowStyles: { fillColor: LIGHT_BG },
            columnStyles: { 0: { cellWidth: 21 } },
            margin: { left: 14, right: 14, bottom: 16 },
            theme: "grid"
        });
        y = doc.lastAutoTable.finalY + 10;
    }

    // ========================================================
    // 4. TODAS AS INTERAÇÕES REALIZADAS
    // ========================================================
    if (sections.interactions) {
        y = drawSectionTitle(doc, `4. Todas as Interações Realizadas (${data.interactions.length})`, y, ORANGE_COLOR);
        const intRows = data.interactions.map(i => [
            fmtDateTime(i.timestamp),
            i.leadCompany || "—",
            i.type || "Contato",
            i.description || "—"
        ]);

        if (intRows.length === 0) {
            intRows.push(["—", "Nenhuma interação registrada neste período", "—", "—"]);
        }

        doc.autoTable({
            startY: y,
            head: [["Data / Hora", "Empresa / Lead", "Tipo", "Descrição Completa da Interação"]],
            body: intRows,
            styles: { fontSize: 7.6, cellPadding: 2.5, textColor: DARK_COLOR, overflow: "linebreak" },
            headStyles: { fillColor: ORANGE_COLOR, textColor: WHITE, fontStyle: "bold" },
            alternateRowStyles: { fillColor: [255, 251, 235] },
            columnStyles: { 0: { cellWidth: 28 }, 1: { cellWidth: 38 }, 2: { cellWidth: 22 } },
            margin: { left: 14, right: 14, bottom: 16 },
            theme: "grid"
        });
        y = doc.lastAutoTable.finalY + 10;
    }

    // ========================================================
    // 5. ATIVIDADES & TAREFAS FEITAS
    // ========================================================
    if (sections.tasks) {
        y = drawSectionTitle(doc, `5. Atividades e Tarefas (${data.kpis.tasksDone} concluídas / ${data.kpis.tasksTotal} total)`, y, PURPLE_COLOR);
        const taskRows = data.tasks.map(t => [
            t.done ? "Concluída" : "Pendente",
            t.text || "—",
            t.priority || "Normal",
            t.date ? fmtDate(t.date) : "—"
        ]);

        if (taskRows.length === 0) {
            taskRows.push(["—", "Nenhuma tarefa registrada para este usuário", "—", "—"]);
        }

        doc.autoTable({
            startY: y,
            head: [["Status", "Descrição da Atividade", "Prioridade", "Data"]],
            body: taskRows,
            styles: { fontSize: 7.8, cellPadding: 2.5, textColor: DARK_COLOR, overflow: "linebreak" },
            headStyles: { fillColor: PURPLE_COLOR, textColor: WHITE, fontStyle: "bold" },
            alternateRowStyles: { fillColor: [245, 243, 255] },
            columnStyles: { 0: { cellWidth: 23, fontStyle: "bold" }, 2: { cellWidth: 20 }, 3: { cellWidth: 22 } },
            margin: { left: 14, right: 14, bottom: 16 },
            theme: "grid"
        });
        y = doc.lastAutoTable.finalY + 10;
    }

    // ========================================================
    // 6. TODOS OS ACESSOS REALIZADOS (LOGINS)
    // ========================================================
    if (sections.access) {
        y = drawSectionTitle(doc, `6. Todos os Acessos Realizados — Logins (${data.loginLogs.length})`, y, BRAND_COLOR);
        const loginRows = data.loginLogs.map(lg => {
            const d = lg.timestamp ? new Date(lg.timestamp) : null;
            const dayName = d && !isNaN(d.getTime())
                ? d.toLocaleDateString("pt-BR", { weekday: "long" }).replace(/^\w/, c => c.toUpperCase())
                : "—";
            return [
                d && !isNaN(d.getTime()) ? d.toLocaleDateString("pt-BR") : "—",
                d && !isNaN(d.getTime()) ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "—",
                dayName,
                lg.details || "Acesso efetuado ao sistema"
            ];
        });

        if (loginRows.length === 0) {
            loginRows.push(["—", "—", "—", "Nenhum login registrado neste período"]);
        }

        doc.autoTable({
            startY: y,
            head: [["Data", "Horário", "Dia da Semana", "Detalhes do Acesso"]],
            body: loginRows,
            styles: { fontSize: 7.8, cellPadding: 2.4, textColor: DARK_COLOR, overflow: "linebreak" },
            headStyles: { fillColor: BRAND_COLOR, textColor: WHITE, fontStyle: "bold" },
            alternateRowStyles: { fillColor: LIGHT_BG },
            columnStyles: { 0: { cellWidth: 22 }, 1: { cellWidth: 22 }, 2: { cellWidth: 32 } },
            margin: { left: 14, right: 14, bottom: 16 },
            theme: "grid"
        });
        y = doc.lastAutoTable.finalY + 10;

        // ========================================================
        // 7. HISTÓRICO COMPLETO DE AÇÕES NA FERRAMENTA (AUDITORIA)
        // ========================================================
        y = drawSectionTitle(doc, `7. Histórico Completo de Ações na Ferramenta (${data.logs.length})`, y, DARK_COLOR);
        const logRows = data.logs.map(lg => [
            fmtDateTime(lg.timestamp),
            lg.action || "AÇÃO",
            lg.details || "—",
            lg.status || "OK"
        ]);

        if (logRows.length === 0) {
            logRows.push(["—", "Nenhuma ação registrada neste período", "—", "—"]);
        }

        doc.autoTable({
            startY: y,
            head: [["Data / Hora", "Evento / Ação", "Detalhes Completos", "Status"]],
            body: logRows,
            styles: { fontSize: 7.4, cellPadding: 2.3, textColor: DARK_COLOR, overflow: "linebreak" },
            headStyles: { fillColor: DARK_COLOR, textColor: WHITE, fontStyle: "bold" },
            alternateRowStyles: { fillColor: LIGHT_BG },
            columnStyles: { 0: { cellWidth: 28 }, 1: { cellWidth: 34 }, 3: { cellWidth: 18 } },
            margin: { left: 14, right: 14, bottom: 16 },
            theme: "grid"
        });
    }

    applyFooters(doc, data.user.name);

    const safeName = data.user.name.replace(/\s+/g, "_").replace(/[^a-zA-Z0-9_]/g, "").substring(0, 24);
    const dateStr = now.toISOString().substring(0, 10);
    doc.save(`Relatorio_Usuario_${safeName}_${dateStr}.pdf`);
    return true;
}

/**
 * Exporta o relatório completo do usuário em CSV (compatível com Excel)
 */
export async function exportUserReportCSV(userEmail, options = {}) {
    const remoteLogs = options.remoteLogs || await fetchAllUserLogsFromSupabase(userEmail);
    const data = collectUserReportData(userEmail, { ...options, remoteLogs });
    if (!data) {
        alert("Usuário não encontrado.");
        return false;
    }

    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`;
    const lines = [];

    lines.push([esc("RELATÓRIO INDIVIDUAL DE ATIVIDADES - VELLIA CRM")].join(";"));
    lines.push([esc("Usuário"), esc(data.user.name), esc("E-mail"), esc(data.user.email)].join(";"));
    lines.push([esc("Cargo"), esc(data.user.roleLabel), esc("Período"), esc(data.period.label)].join(";"));
    lines.push("");

    // Resumo
    lines.push([esc("RESUMO DE INDICADORES")].join(";"));
    lines.push([esc("Vendas Fechadas (R$)"), esc(fmtCurrency(data.kpis.totalRevenue)), esc("Qtd. Vendas"), esc(data.kpis.wonCount)].join(";"));
    lines.push([esc("Propostas Geradas"), esc(data.kpis.proposalsCount), esc("Taxa de Conversão"), esc(`${data.kpis.conversionRate}%`)].join(";"));
    lines.push([esc("Leads Cadastrados (Período)"), esc(data.kpis.leadsCreatedPeriod), esc("Carteira Total de Leads"), esc(data.kpis.totalLeadsWallet)].join(";"));
    lines.push([esc("Interações Realizadas"), esc(data.kpis.interactionsCount), esc("Acessos (Logins)"), esc(data.kpis.loginsCount)].join(";"));
    lines.push([esc("Tarefas Concluídas"), esc(data.kpis.tasksDone), esc("Tarefas Pendentes"), esc(data.kpis.tasksPending)].join(";"));
    lines.push("");

    // Propostas & Vendas
    lines.push([esc("PROPOSTAS GERADAS E VENDAS")].join(";"));
    lines.push([esc("Data"), esc("Empresa"), esc("Proposta"), esc("Status"), esc("Valor")].join(";"));
    data.proposals.forEach(p => {
        lines.push([
            esc(fmtDate(p.closedAt || p.sentAt || p.createdAt)),
            esc(p.company),
            esc(p.title || "Proposta"),
            esc(p.status),
            esc(fmtCurrency(p.value))
        ].join(";"));
    });
    lines.push("");

    // Leads
    lines.push([esc("CADASTROS DE LEADS NO PERÍODO")].join(";"));
    lines.push([esc("Data"), esc("Empresa"), esc("Contato"), esc("Estágio"), esc("Workspace")].join(";"));
    data.leads.forEach(l => {
        const ts = getLeadTimestamp(l);
        lines.push([
            esc(ts ? fmtDate(new Date(ts).toISOString()) : ""),
            esc(l.company),
            esc(l.contact),
            esc(l.stage),
            esc(l.workspace || "Veeluen Solutions")
        ].join(";"));
    });
    lines.push("");

    // Interações
    lines.push([esc("INTERAÇÕES REALIZADAS")].join(";"));
    lines.push([esc("Data/Hora"), esc("Empresa"), esc("Tipo"), esc("Descrição")].join(";"));
    data.interactions.forEach(i => {
        lines.push([esc(fmtDateTime(i.timestamp)), esc(i.leadCompany), esc(i.type), esc(i.description)].join(";"));
    });
    lines.push("");

    // Tarefas
    lines.push([esc("ATIVIDADES E TAREFAS")].join(";"));
    lines.push([esc("Status"), esc("Descrição"), esc("Prioridade"), esc("Data")].join(";"));
    data.tasks.forEach(t => {
        lines.push([esc(t.done ? "Concluída" : "Pendente"), esc(t.text), esc(t.priority || "Normal"), esc(t.date || "")].join(";"));
    });
    lines.push("");

    // Acessos & Logs
    lines.push([esc("ACESSOS E LOGS DE AUDITORIA")].join(";"));
    lines.push([esc("Data/Hora"), esc("Ação"), esc("Detalhes"), esc("Status")].join(";"));
    data.logs.forEach(lg => {
        lines.push([esc(fmtDateTime(lg.timestamp)), esc(lg.action), esc(lg.details), esc(lg.status)].join(";"));
    });

    const csvContent = "\uFEFF" + lines.join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    const safeName = data.user.name.replace(/\s+/g, "_").replace(/[^a-zA-Z0-9_]/g, "").substring(0, 24);
    a.href = url;
    a.download = `Relatorio_Usuario_${safeName}_${new Date().toISOString().substring(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return true;
}

// Retrocompatibilidade com chamadas diretas existentes
export async function generatePerformancePDF(userEmail) {
    return await generateUserReportPDF(userEmail, { period: "month" });
}

// ============================================================
// RELATÓRIO COMPARATIVO DE EQUIPE (RANKING CONSOLIDADO)
// ============================================================

export async function fetchAllTeamLogsFromSupabase() {
    const localLogs = Store.getLogs ? Store.getLogs() : [];
    try {
        const res = await fetch(
            `${SUPABASE_URL}/rest/v1/comercial_logs?order=timestamp.desc&limit=3000`,
            {
                headers: {
                    "apikey": SUPABASE_KEY,
                    "Authorization": `Bearer ${SUPABASE_KEY}`
                }
            }
        );
        if (res.ok) {
            const remoteLogs = await res.json();
            if (Array.isArray(remoteLogs)) {
                const map = new Map();
                remoteLogs.forEach(lg => {
                    const key = lg.id || `${lg.timestamp}_${lg.userEmail}_${lg.action}`;
                    map.set(key, lg);
                });
                localLogs.forEach(lg => {
                    const key = lg.id || `${lg.timestamp}_${lg.userEmail}_${lg.action}`;
                    if (!map.has(key)) map.set(key, lg);
                });
                return Array.from(map.values()).sort((a, b) => new Date(b.timestamp || 0) - new Date(a.timestamp || 0));
            }
        }
    } catch (e) {
        console.warn("Fallback para logs locais no relatório de equipe:", e);
    }
    return localLogs;
}

export function collectTeamReportData(options = {}) {
    const users = Store.getUsers().filter(u =>
        u && u.email && u.role !== "system" && u.id !== "usr_meta_config" && !String(u.email).toLowerCase().includes("config@")
    );

    const { start, end, label: periodLabel } = getPeriodBounds(
        options.period || "month",
        options.startDate,
        options.endDate
    );

    const members = users.map(u => collectUserReportData(u.email, options)).filter(Boolean);

    // Ordenar ranking: Receita > Vendas > Propostas > Interações > Leads
    members.sort((a, b) => {
        if (b.kpis.totalRevenue !== a.kpis.totalRevenue) return b.kpis.totalRevenue - a.kpis.totalRevenue;
        if (b.kpis.wonCount !== a.kpis.wonCount) return b.kpis.wonCount - a.kpis.wonCount;
        if (b.kpis.proposalsCount !== a.kpis.proposalsCount) return b.kpis.proposalsCount - a.kpis.proposalsCount;
        if (b.kpis.interactionsCount !== a.kpis.interactionsCount) return b.kpis.interactionsCount - a.kpis.interactionsCount;
        return b.kpis.leadsCreatedPeriod - a.kpis.leadsCreatedPeriod;
    });

    const totals = {
        usersCount: members.length,
        totalRevenue: 0,
        totalProposedValue: 0,
        wonCount: 0,
        lostCount: 0,
        openCount: 0,
        proposalsCount: 0,
        leadsCreatedPeriod: 0,
        totalLeadsWallet: 0,
        interactionsCount: 0,
        tasksDone: 0,
        tasksTotal: 0,
        loginsCount: 0,
        totalAuditActions: 0
    };

    members.forEach(m => {
        totals.totalRevenue += m.kpis.totalRevenue;
        totals.totalProposedValue += m.kpis.totalProposedValue;
        totals.wonCount += m.kpis.wonCount;
        totals.lostCount += m.kpis.lostCount;
        totals.openCount += m.kpis.openCount;
        totals.proposalsCount += m.kpis.proposalsCount;
        totals.leadsCreatedPeriod += m.kpis.leadsCreatedPeriod;
        totals.totalLeadsWallet += m.kpis.totalLeadsWallet;
        totals.interactionsCount += m.kpis.interactionsCount;
        totals.tasksDone += m.kpis.tasksDone;
        totals.tasksTotal += m.kpis.tasksTotal;
        totals.loginsCount += m.kpis.loginsCount;
        totals.totalAuditActions += m.kpis.totalAuditActions;
    });

    totals.conversionRate = pct(totals.wonCount, totals.proposalsCount);

    // Destaques do Período
    const topBy = (fn) => members.length > 0 ? [...members].sort((a, b) => fn(b) - fn(a))[0] : null;
    const highlights = {
        topRevenue: topBy(m => m.kpis.totalRevenue),
        topInteractions: topBy(m => m.kpis.interactionsCount),
        topLeads: topBy(m => m.kpis.leadsCreatedPeriod),
        topLogins: topBy(m => m.kpis.loginsCount)
    };

    return {
        period: {
            key: options.period || "month",
            label: periodLabel,
            start,
            end,
            workspace: options.workspace || "Todas"
        },
        totals,
        members,
        highlights
    };
}

export async function generateTeamReportPDF(options = {}) {
    if (!window.jspdf || !window.jspdf.jsPDF) {
        if (window.LazyLoader) {
            await window.LazyLoader.ensureJsPDF();
        }
    }
    const jsPDFLib = window.jspdf;
    if (!jsPDFLib || !jsPDFLib.jsPDF) {
        alert("Biblioteca PDF não carregada. Recarregue a página e tente novamente.");
        return false;
    }

    const remoteLogs = options.remoteLogs || await fetchAllTeamLogsFromSupabase();
    const teamData = collectTeamReportData({ ...options, remoteLogs });

    const { jsPDF } = jsPDFLib;
    // Paisagem (A4 Landscape: 297 x 210mm) para caber todas as colunas comparativas confortavelmente
    const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
    const pageW = 297;
    const pageH = 210;
    const now = new Date();

    // CABEÇALHO EXECUTIVO
    doc.setFillColor(...DARK_COLOR);
    doc.rect(0, 0, pageW, 34, "F");

    doc.setFillColor(...BRAND_COLOR);
    doc.roundedRect(14, 7, 26, 20, 3, 3, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.setTextColor(...WHITE);
    doc.text("Vellia", 16.5, 19);
    doc.setFontSize(6);
    doc.text("CRM", 31.5, 19);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(15);
    doc.setTextColor(...WHITE);
    doc.text("Relatório Comparativo de Equipe & Ranking Comercial", 46, 15);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(148, 163, 184);
    doc.text(`Período: ${teamData.period.label}   •   Empresa: ${teamData.period.workspace}   •   ${teamData.totals.usersCount} colaboradores   •   Gerado em ${fmtDateTime(now.toISOString())}`, 46, 23);

    // 6 CARDS DE KPI CONSOLIDADO NO TOPO
    let y = 40;
    const gap = 3.5;
    const cardW = (pageW - 28 - gap * 5) / 6;
    const cardH = 23;

    const t = teamData.totals;
    drawKpiCard(doc, 14, y, cardW, cardH, "RECEITA TOTAL", fmtCurrency(t.totalRevenue), `${t.wonCount} venda(s) fechada(s)`, GREEN_COLOR);
    drawKpiCard(doc, 14 + (cardW + gap) * 1, y, cardW, cardH, "PROPOSTAS", t.proposalsCount, `Conversão: ${t.conversionRate}%`, BRAND_COLOR);
    drawKpiCard(doc, 14 + (cardW + gap) * 2, y, cardW, cardH, "CADASTROS LEADS", t.leadsCreatedPeriod, `Carteira: ${t.totalLeadsWallet}`, PURPLE_COLOR);
    drawKpiCard(doc, 14 + (cardW + gap) * 3, y, cardW, cardH, "INTERAÇÕES", t.interactionsCount, "WhatsApp / Ligações", ORANGE_COLOR);
    drawKpiCard(doc, 14 + (cardW + gap) * 4, y, cardW, cardH, "ATIVIDADES", `${t.tasksDone}/${t.tasksTotal}`, "Tarefas concluídas", DARK_COLOR);
    drawKpiCard(doc, 14 + (cardW + gap) * 5, y, cardW, cardH, "ACESSOS (LOGINS)", t.loginsCount, `${t.totalAuditActions} ações em log`, DARK_COLOR);

    y += cardH + 8;

    // TABELA RANKING COMPARATIVO
    doc.setFillColor(...BRAND_COLOR);
    doc.rect(14, y, 3, 6, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10.5);
    doc.setTextColor(...DARK_COLOR);
    doc.text("Ranking Comparativo por Colaborador", 20, y + 4.5);
    y += 9;

    const rows = teamData.members.map((m, idx) => [
        `${idx + 1}º`,
        m.user.name || "—",
        m.user.roleLabel || "—",
        m.user.companyAccess || "Ambas",
        m.kpis.loginsCount,
        m.kpis.leadsCreatedPeriod,
        m.kpis.interactionsCount,
        `${m.kpis.tasksDone}/${m.kpis.tasksTotal}`,
        m.kpis.proposalsCount,
        m.kpis.wonCount,
        `${m.kpis.conversionRate}%`,
        fmtCurrency(m.kpis.totalRevenue)
    ]);

    rows.push([
        "—",
        "TOTAL CONSOLIDADO DA EQUIPE",
        `${t.usersCount} usuários`,
        teamData.period.workspace,
        t.loginsCount,
        t.leadsCreatedPeriod,
        t.interactionsCount,
        `${t.tasksDone}/${t.tasksTotal}`,
        t.proposalsCount,
        t.wonCount,
        `${t.conversionRate}%`,
        fmtCurrency(t.totalRevenue)
    ]);

    doc.autoTable({
        startY: y,
        head: [["#", "Colaborador", "Cargo", "Empresa", "Acessos", "Leads", "Interações", "Tarefas", "Propostas", "Vendas", "Conv.", "Receita (R$)"]],
        body: rows,
        styles: { fontSize: 7.8, cellPadding: 2.6, textColor: DARK_COLOR, overflow: "linebreak" },
        headStyles: { fillColor: DARK_COLOR, textColor: WHITE, fontStyle: "bold" },
        alternateRowStyles: { fillColor: LIGHT_BG },
        columnStyles: {
            0: { halign: "center", cellWidth: 10, fontStyle: "bold" },
            4: { halign: "center" },
            5: { halign: "center" },
            6: { halign: "center" },
            7: { halign: "center" },
            8: { halign: "center" },
            9: { halign: "center", fontStyle: "bold" },
            10: { halign: "center" },
            11: { halign: "right", fontStyle: "bold" }
        },
        didParseCell: (hookData) => {
            if (hookData.section === "body" && hookData.row.index === rows.length - 1) {
                hookData.cell.styles.fillColor = [226, 232, 240];
                hookData.cell.styles.fontStyle = "bold";
                hookData.cell.styles.textColor = DARK_COLOR;
            }
        },
        margin: { left: 14, right: 14, bottom: 16 },
        theme: "grid"
    });

    y = doc.lastAutoTable.finalY + 8;

    // DESTAQUES DO PERÍODO
    if (y + 24 > pageH - 14) {
        doc.addPage();
        y = 18;
    }

    const h = teamData.highlights;
    doc.setFillColor(...GREEN_COLOR);
    doc.rect(14, y, 3, 6, "F");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.setTextColor(...DARK_COLOR);
    doc.text("Destaques do Período (Top Performers)", 20, y + 4.5);
    y += 9;

    const hCardW = (pageW - 28 - 12) / 4;
    drawKpiCard(doc, 14, y, hCardW, 21, "MAIOR FATURAMENTO", truncate(h.topRevenue?.user?.name || "—", 20), fmtCurrency(h.topRevenue?.kpis?.totalRevenue || 0), GREEN_COLOR);
    drawKpiCard(doc, 14 + (hCardW + 4) * 1, y, hCardW, 21, "MAIS INTERAÇÕES", truncate(h.topInteractions?.user?.name || "—", 20), `${h.topInteractions?.kpis?.interactionsCount || 0} interações`, ORANGE_COLOR);
    drawKpiCard(doc, 14 + (hCardW + 4) * 2, y, hCardW, 21, "MAIS LEADS CADASTRADOS", truncate(h.topLeads?.user?.name || "—", 20), `${h.topLeads?.kpis?.leadsCreatedPeriod || 0} leads no período`, PURPLE_COLOR);
    drawKpiCard(doc, 14 + (hCardW + 4) * 3, y, hCardW, 21, "MAIS ACESSOS (LOGINS)", truncate(h.topLogins?.user?.name || "—", 20), `${h.topLogins?.kpis?.loginsCount || 0} logins registrados`, BRAND_COLOR);

    // RODAPÉS EM TODAS AS PÁGINAS
    const totalPages = doc.internal.getNumberOfPages();
    for (let i = 1; i <= totalPages; i++) {
        doc.setPage(i);
        doc.setFillColor(...DARK_COLOR);
        doc.rect(0, pageH - 10, pageW, 10, "F");
        doc.setFont("helvetica", "normal");
        doc.setFontSize(7.5);
        doc.setTextColor(148, 163, 184);
        doc.text("Vellia CRM  •  Relatório Comparativo de Equipe  •  Documento Confidencial", 14, pageH - 3.5);
        doc.text(`Página ${i} de ${totalPages}`, pageW - 28, pageH - 3.5);
    }

    const dateStr = now.toISOString().substring(0, 10);
    doc.save(`Relatorio_Comparativo_Equipe_${dateStr}.pdf`);
    return true;
}

export async function exportTeamReportCSV(options = {}) {
    const remoteLogs = options.remoteLogs || await fetchAllTeamLogsFromSupabase();
    const teamData = collectTeamReportData({ ...options, remoteLogs });
    const esc = (v) => `"${String(v ?? "").replace(/"/g, '""').replace(/\r?\n/g, " ")}"`;
    const lines = [];

    lines.push([esc("RELATÓRIO COMPARATIVO DE EQUIPE - VELLIA CRM")].join(";"));
    lines.push([esc("Período"), esc(teamData.period.label), esc("Empresa"), esc(teamData.period.workspace)].join(";"));
    lines.push("");
    lines.push([
        esc("Posição"), esc("Colaborador"), esc("E-mail"), esc("Cargo"), esc("Empresa Acesso"),
        esc("Acessos (Logins)"), esc("Ações em Log"), esc("Leads Cadastrados"), esc("Carteira Total"),
        esc("Interações"), esc("Tarefas Concluídas"), esc("Tarefas Total"),
        esc("Propostas Geradas"), esc("Vendas Fechadas"), esc("Conversão (%)"), esc("Receita (R$)")
    ].join(";"));

    teamData.members.forEach((m, idx) => {
        lines.push([
            esc(`${idx + 1}º`), esc(m.user.name), esc(m.user.email), esc(m.user.roleLabel), esc(m.user.companyAccess || "Ambas"),
            esc(m.kpis.loginsCount), esc(m.kpis.totalAuditActions), esc(m.kpis.leadsCreatedPeriod), esc(m.kpis.totalLeadsWallet),
            esc(m.kpis.interactionsCount), esc(m.kpis.tasksDone), esc(m.kpis.tasksTotal),
            esc(m.kpis.proposalsCount), esc(m.kpis.wonCount), esc(`${m.kpis.conversionRate}%`), esc(fmtCurrency(m.kpis.totalRevenue))
        ].join(";"));
    });

    const t = teamData.totals;
    lines.push([
        esc("TOTAL"), esc("CONSOLIDADO DA EQUIPE"), esc(""), esc(`${t.usersCount} usuários`), esc(teamData.period.workspace),
        esc(t.loginsCount), esc(t.totalAuditActions), esc(t.leadsCreatedPeriod), esc(t.totalLeadsWallet),
        esc(t.interactionsCount), esc(t.tasksDone), esc(t.tasksTotal),
        esc(t.proposalsCount), esc(t.wonCount), esc(`${t.conversionRate}%`), esc(fmtCurrency(t.totalRevenue))
    ].join(";"));

    const csvContent = "\uFEFF" + lines.join("\r\n");
    const blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `Relatorio_Comparativo_Equipe_${new Date().toISOString().substring(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    return true;
}
