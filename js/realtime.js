/**
 * Vellia Realtime — Supabase WebSocket Integration
 * Substitui o polling de 15s por eventos instantâneos via WebSocket.
 * Fallback automático: se o WS cair, o polling continua como seguro de rede.
 */
import { Store } from "./store.js";

const SUPABASE_URL     = "https://ogrbsonpkiamoytxjshg.supabase.co";
const SUPABASE_KEY     = "sb_publishable_Wi3eKJi5uyEzqihEDF6Eaw_-i0zcHe7";
const REALTIME_WS_BASE = "wss://ogrbsonpkiamoytxjshg.supabase.co/realtime/v1/websocket";

let ws         = null;
let wsActive   = false;
let reconnectDelay = 3000;
let heartbeatTimer = null;
let joinRef    = 1;
let msgRef     = 1;
let pingStartTimes = {};

// ─── Toast de notificação ──────────────────────────────────────────────
function showRealtimeToast(lead) {
    // Remover toast anterior se existir
    const old = document.getElementById("vellia-realtime-toast");
    if (old) old.remove();

    const toast = document.createElement("div");
    toast.id = "vellia-realtime-toast";
    toast.style.cssText = `
        position: fixed; bottom: 24px; right: 24px; z-index: 9999;
        background: var(--bg-card, #1e293b);
        border: 1px solid rgba(24,119,242,0.4);
        border-left: 4px solid #1877F2;
        border-radius: 12px;
        padding: 14px 18px;
        min-width: 300px; max-width: 380px;
        box-shadow: 0 12px 40px rgba(0,0,0,0.35);
        display: flex; align-items: flex-start; gap: 12px;
        animation: vellia-slide-in 0.4s cubic-bezier(0.4,0,0.2,1);
        font-family: 'Inter', sans-serif;
    `;

    const icon = document.createElement("div");
    icon.style.cssText = `
        width: 36px; height: 36px; border-radius: 8px;
        background: #1877F2; flex-shrink: 0;
        display: flex; align-items: center; justify-content: center; font-size: 18px;
    `;
    icon.textContent = "📥";

    const body = document.createElement("div");
    body.style.flex = "1";

    const title = document.createElement("div");
    title.style.cssText = "font-weight: 700; font-size: 13px; color: var(--text-primary, #f1f5f9); margin-bottom: 3px;";
    title.textContent = "🟢 Novo Lead Meta Ads";

    const sub = document.createElement("div");
    sub.style.cssText = "font-size: 12px; color: var(--text-muted, #64748b); line-height: 1.4;";
    sub.textContent = `${lead.company || lead.name || "Lead sem nome"} · ${lead.segment || lead.source || "Meta Ads"}`;

    const time = document.createElement("div");
    time.style.cssText = "font-size: 10px; color: var(--text-muted, #64748b); margin-top: 4px;";
    time.textContent = "Agora · via Supabase Realtime ⚡";

    body.appendChild(title);
    body.appendChild(sub);
    body.appendChild(time);
    toast.appendChild(icon);
    toast.appendChild(body);

    // Injetar CSS de animação apenas uma vez
    if (!document.getElementById("vellia-realtime-style")) {
        const style = document.createElement("style");
        style.id = "vellia-realtime-style";
        style.textContent = `
            @keyframes vellia-slide-in {
                from { opacity: 0; transform: translateX(60px) scale(0.95); }
                to   { opacity: 1; transform: translateX(0) scale(1); }
            }
            @keyframes vellia-slide-out {
                from { opacity: 1; transform: translateX(0) scale(1); }
                to   { opacity: 0; transform: translateX(60px) scale(0.95); }
            }
            #vellia-realtime-badge {
                animation: vellia-pulse 2s ease-in-out infinite;
            }
            @keyframes vellia-pulse {
                0%, 100% { opacity: 1; }
                50% { opacity: 0.5; }
            }
        `;
        document.head.appendChild(style);
    }

    document.body.appendChild(toast);

    // Auto-fechar após 6 segundos
    setTimeout(() => {
        toast.style.animation = "vellia-slide-out 0.35s cubic-bezier(0.4,0,0.2,1) forwards";
        setTimeout(() => toast.remove(), 350);
    }, 6000);
}

// ─── Atualizar badge de status na UI ─────────────────────────────────
function updateStatusBadge(connected) {
    const badge = document.getElementById("realtime-status-badge");
    if (!badge) return;
    if (connected) {
        badge.style.background = "rgba(16,185,129,0.15)";
        badge.style.color = "#10b981";
        badge.style.borderColor = "rgba(16,185,129,0.3)";
        badge.textContent = "⚡ Realtime Ativo";
    } else {
        badge.style.background = "rgba(245,158,11,0.15)";
        badge.style.color = "#f59e0b";
        badge.style.borderColor = "rgba(245,158,11,0.3)";
        badge.textContent = "🔄 Reconectando...";
    }
}

// ─── Processar novo lead recebido via WS (INSERT) ─────────────────────
function processIncomingLead(rawLead) {
    if (!rawLead || !rawLead.id) return;
    if (Store && Store.isTestArtifactRecord && Store.isTestArtifactRecord(rawLead)) return;

    const lead = (Store && Store.decodeLead) ? Store.decodeLead(rawLead) : rawLead;
    if (Store && Store.isTestArtifactRecord && Store.isTestArtifactRecord(lead)) return;

    let localLeads = [];
    try {
        localLeads = (Store && Store.getAllLeadsRaw) ? [...Store.getAllLeadsRaw()] : (JSON.parse(localStorage.getItem("comercial_leads")) || []);
    } catch (e) {
        localLeads = [];
    }
    const existingIdx = localLeads.findIndex(l => l && l.id === lead.id);
    if (existingIdx !== -1) {
        processLeadUpdate(rawLead);
        return;
    }

    console.log("⚡ [Realtime] Novo lead recebido:", lead.company, lead.id);

    // Salvar localmente no MemoryCache e localStorage (no topo da lista)
    localLeads.unshift(lead);
    if (Store && Store.cache) {
        Store.cache.set("comercial_leads", localLeads);
    } else {
        localStorage.setItem("comercial_leads", JSON.stringify(localLeads));
    }

    // Disparar eventos de app
    window.dispatchEvent(new CustomEvent("vellia:leadAdded", { detail: lead }));
    window.dispatchEvent(new CustomEvent("vellia:leadUpdated", { detail: lead }));
    window.dispatchEvent(new CustomEvent("vellia:cloudSynced", { detail: { timestamp: Date.now() } }));
    window.dispatchEvent(new CustomEvent("vellia:waSent"));
    window.dispatchEvent(new Event("storage"));

    // Toast visual
    showRealtimeToast(lead);

    // SDR AI automático
    const waConfig = JSON.parse(localStorage.getItem("comercial_wa_api_config")) || { sdrActive: true };
    if (lead.source === "Meta Ads" && waConfig.sdrActive !== false) {
        setTimeout(() => {
            import("./sdr.js").then(m => m.SDR.runTriage(lead.id));
        }, 1500);
    }
}

// ─── Processar atualização de lead existente via WS (UPDATE) ─────────────
function processLeadUpdate(rawLead) {
    if (!rawLead || !rawLead.id) return;
    if (Store && Store.isTestArtifactRecord && Store.isTestArtifactRecord(rawLead)) return;

    const lead = (Store && Store.decodeLead) ? Store.decodeLead(rawLead) : rawLead;
    if (Store && Store.isTestArtifactRecord && Store.isTestArtifactRecord(lead)) return;

    let localLeads = [];
    try {
        localLeads = (Store && Store.getAllLeadsRaw) ? [...Store.getAllLeadsRaw()] : (JSON.parse(localStorage.getItem("comercial_leads")) || []);
    } catch (e) {
        localLeads = [];
    }

    const existingIdx = localLeads.findIndex(l => l && l.id === lead.id);
    if (existingIdx === -1) {
        // Lead não existe localmente ainda — adicionar
        localLeads.unshift(lead);
    } else {
        const localLead = localLeads[existingIdx];
        const isRecentlyModifiedLocally = localLead._lastModified && (Date.now() - localLead._lastModified < 8000);
        
        if (isRecentlyModifiedLocally && localLead.stage !== lead.stage) {
            // O usuário acabou de mover este card localmente (< 8s)! Ignorar eco antigo do WebSocket
            console.log("🛡️ [Realtime] Ignorando eco antigo do WebSocket para preservar movimentação recente:", lead.company, "Etapa mantida:", localLead.stage);
            localLeads[existingIdx] = { ...lead, ...localLead, stage: localLead.stage, stageHistory: localLead.stageHistory };
        } else {
            // Mesclar lead remoto com dados locais
            localLeads[existingIdx] = { ...localLead, ...lead };
        }
    }

    if (Store && Store.cache) {
        Store.cache.set("comercial_leads", localLeads);
    } else {
        localStorage.setItem("comercial_leads", JSON.stringify(localLeads));
    }
    console.log("🔄 [Realtime] Lead atualizado localmente:", lead.company, lead.id, "Stage:", localLeads[existingIdx]?.stage || lead.stage);

    // Disparar sincronização geral para atualizar CRM, Kanban, Central de Inspeções e Painel do Gerente
    window.dispatchEvent(new CustomEvent("vellia:stageChanged", { detail: { leadId: lead.id, stage: localLeads[existingIdx]?.stage || lead.stage } }));
    window.dispatchEvent(new CustomEvent("vellia:leadUpdated", { detail: localLeads[existingIdx] || lead }));
    window.dispatchEvent(new CustomEvent("vellia:cloudSynced", { detail: { timestamp: Date.now() } }));
    window.dispatchEvent(new CustomEvent("vellia:waSent"));
    window.dispatchEvent(new Event("storage"));
}

// ─── Processar exclusão de lead via WS (DELETE) ──────────────────────────
function processLeadDelete(oldRecord) {
    const leadId = oldRecord?.id;
    if (!leadId) return;

    let localLeads = [];
    try {
        localLeads = (Store && Store.getAllLeadsRaw) ? [...Store.getAllLeadsRaw()] : (JSON.parse(localStorage.getItem("comercial_leads")) || []);
    } catch (e) {
        localLeads = [];
    }

    const filtered = localLeads.filter(l => l && l.id !== leadId);
    if (filtered.length === localLeads.length) return;

    if (Store && Store.cache) {
        Store.cache.set("comercial_leads", filtered);
    } else {
        localStorage.setItem("comercial_leads", JSON.stringify(filtered));
    }
    console.log("🗑️ [Realtime] Lead excluído sincronizado via WebSocket:", leadId);

    window.dispatchEvent(new CustomEvent("vellia:leadUpdated"));
    window.dispatchEvent(new CustomEvent("vellia:cloudSynced", { detail: { timestamp: Date.now() } }));
    window.dispatchEvent(new Event("storage"));
}

// ─── Processar propostas recebidas via WS (INSERT / UPDATE / DELETE) ─────
function processIncomingProposal(type, record, oldRecord) {
    const rawProp = record || oldRecord;
    if (!rawProp || !rawProp.id) return;
    if (Store && Store.isTestArtifactRecord && Store.isTestArtifactRecord(rawProp)) return;

    let localProps = [];
    try {
        localProps = (Store && Store.getProposalsRaw) ? [...Store.getProposalsRaw()] : (JSON.parse(localStorage.getItem("comercial_proposals")) || []);
    } catch (e) {
        localProps = [];
    }

    if (type === "DELETE" || type === "DELETE_ROW") {
        const filtered = localProps.filter(p => p && p.id !== rawProp.id);
        if (filtered.length === localProps.length) return;
        if (Store && Store.cache) {
            Store.cache.set("comercial_proposals", filtered);
        } else {
            localStorage.setItem("comercial_proposals", JSON.stringify(filtered));
        }
        window.dispatchEvent(new CustomEvent("vellia:proposalUpdated"));
        window.dispatchEvent(new CustomEvent("vellia:cloudSynced", { detail: { timestamp: Date.now() } }));
        window.dispatchEvent(new Event("storage"));
        return;
    }

    if (type === "INSERT" || type === "UPDATE") {
        const prop = (Store && Store.decodeProposal) ? Store.decodeProposal(rawProp) : rawProp;
        if (Store && Store.isTestArtifactRecord && Store.isTestArtifactRecord(prop)) return;

        const idx = localProps.findIndex(p => p && p.id === prop.id);
        if (idx !== -1) {
            localProps[idx] = { ...localProps[idx], ...prop };
        } else {
            localProps.push(prop);
        }

        if (Store && Store.cache) {
            Store.cache.set("comercial_proposals", localProps);
        } else {
            localStorage.setItem("comercial_proposals", JSON.stringify(localProps));
        }
        console.log("⚡ [Realtime] Proposta sincronizada em tempo real:", prop.company, prop.id);

        window.dispatchEvent(new CustomEvent("vellia:proposalUpdated", { detail: prop }));
        window.dispatchEvent(new CustomEvent("vellia:cloudSynced", { detail: { timestamp: Date.now() } }));
        window.dispatchEvent(new CustomEvent("vellia:waSent"));
        window.dispatchEvent(new Event("storage"));
    }
}

// ─── Processar nova tarefa ou alteração de tarefa recebida via WS ──────
function processIncomingTask(type, record, oldRecord) {
    const task = record || oldRecord;
    if (!task || !task.owner) return;

    const ownerEmail = task.owner;
    const localKey = `seller_tasks_${ownerEmail}`;
    let localTasks = [];
    try {
        localTasks = JSON.parse(localStorage.getItem(localKey)) || [];
    } catch (e) {
        localTasks = [];
    }

    const taskId = task.id;
    const taskText = task.text;

    // Localizar a tarefa local correspondente
    const existingIndex = localTasks.findIndex(t => t.id === taskId || (t.text === taskText && t.date === task.date));

    if (type === "INSERT" || type === "UPDATE") {
        const formattedTask = {
            id: task.id,
            text: task.text,
            done: task.done === true || task.done === "true" || task.done === 1 || task.done === "1",
            date: task.date,
            priority: task.priority || "normal",
            assignedBy: task.assignedBy
        };

        if (existingIndex !== -1) {
            // Verificar se houve alteração real para evitar loops/re-renderizações desnecessárias
            const existing = localTasks[existingIndex];
            if (
                existing.done === formattedTask.done &&
                existing.text === formattedTask.text &&
                existing.priority === formattedTask.priority
            ) {
                return; // Nenhuma mudança real
            }
            localTasks[existingIndex] = formattedTask;
        } else {
            localTasks.push(formattedTask);
        }
    } else if (type === "DELETE" || type === "DELETE_ROW") {
        if (existingIndex === -1) return; // Não encontrada localmente, nada a fazer
        localTasks.splice(existingIndex, 1);
    } else {
        return; // Evento desconhecido
    }

    // Salvar localmente
    localStorage.setItem(localKey, JSON.stringify(localTasks));

    // Obter o usuário logado atualmente para decidir se notifica
    let currentUser = null;
    try {
        currentUser = JSON.parse(sessionStorage.getItem("comercial_session") || localStorage.getItem("comercial_session") || "null");
    } catch (e) {}

    // Notificar visualmente o vendedor se for uma nova tarefa atribuída por outra pessoa
    if (currentUser && ownerEmail.toLowerCase() === currentUser.email.toLowerCase()) {
        if (type === "INSERT" && task.assignedBy && task.assignedBy.toLowerCase() !== currentUser.email.toLowerCase()) {
            window.dispatchEvent(new CustomEvent("vellia:aiNotification", {
                detail: {
                    id: `task_assigned_${task.id || Date.now()}`,
                    title: `📋 Nova Tarefa Atribuída!`,
                    message: `O gestor atribuiu a você a tarefa: "${task.text}" (Prioridade: ${task.priority || "normal"})`,
                    type: task.priority === "high" ? "danger" : "info"
                }
            }));
        }
    }

    // Disparar eventos para atualizar a UI
    window.dispatchEvent(new CustomEvent("vellia:tasksChanged", {
        detail: { owner: ownerEmail, type, task }
    }));

    // Sincronização em tempo real do Monitor de Atividades Extras (Visão ADM e Vendedor)
    if (task && task.text && task.text.includes("[ATIVIDADE_EXTRA]")) {
        window.dispatchEvent(new CustomEvent("vellia:liveTasksChanged", {
            detail: { owner: ownerEmail, type, task }
        }));
        if (window.Dashboard && typeof window.Dashboard.handleIncomingRealtimeTask === "function") {
            window.Dashboard.handleIncomingRealtimeTask(task, type);
        }
    }

    window.dispatchEvent(new Event("storage"));
}

// ─── Heartbeat para manter WS vivo ───────────────────────────────────
function startHeartbeat() {
    clearInterval(heartbeatTimer);
    heartbeatTimer = setInterval(() => {
        if (ws && ws.readyState === WebSocket.OPEN) {
            const ref = String(msgRef++);
            pingStartTimes[ref] = Date.now();
            ws.send(JSON.stringify({
                topic: "phoenix",
                event: "heartbeat",
                payload: {},
                ref: ref
            }));
        }
    }, 25000);
}

// ─── Processar alterações em tempo real na tabela comercial_users ───
function processIncomingUserChange(type, record, oldRecord) {
    const user = record || oldRecord;
    if (!user) return;

    let localUsers = [];
    try {
        localUsers = JSON.parse(localStorage.getItem("comercial_users")) || [];
    } catch(e) {
        localUsers = [];
    }

    const userId = user.id;
    const userEmail = (user.email || "").toLowerCase().trim();

    if (type === "DELETE" || type === "DELETE_ROW") {
        console.log("🗑️ [Realtime] Usuário excluído recebido via WebSocket:", userEmail, userId);
        // 1. Guardar nos tombstones persistentes
        try {
            const deletedIds = JSON.parse(localStorage.getItem("comercial_deleted_user_ids") || "[]");
            if (userId && !deletedIds.includes(userId)) {
                deletedIds.push(userId);
                localStorage.setItem("comercial_deleted_user_ids", JSON.stringify(deletedIds));
            }
            if (userEmail) {
                const deletedEmails = JSON.parse(localStorage.getItem("comercial_deleted_user_emails") || "[]");
                if (!deletedEmails.includes(userEmail)) {
                    deletedEmails.push(userEmail);
                    localStorage.setItem("comercial_deleted_user_emails", JSON.stringify(deletedEmails));
                }
            }
        } catch(e) {}

        // 2. Remover do localStorage
        const filtered = localUsers.filter(u => u && u.id !== userId && (!userEmail || (u.email || "").toLowerCase().trim() !== userEmail));
        localStorage.setItem("comercial_users", JSON.stringify(filtered));

        // 3. Atualizar módulos da UI em tempo real
        window.dispatchEvent(new CustomEvent("vellia:userDeleted", { detail: { id: userId, email: userEmail } }));
        window.dispatchEvent(new Event("storage"));

        if (window.Users && typeof window.Users.renderUsers === "function") {
            window.Users.renderUsers();
        }
        if (window.Leaderboard && typeof window.Leaderboard.render === "function") {
            window.Leaderboard.render();
        }
        if (window.Team && typeof window.Team.renderAll === "function") {
            window.Team.renderAll();
        }
        return;
    }

    if (type === "INSERT" || type === "UPDATE") {
        // Verificar se não é um usuário deletado
        const deletedEmails = new Set((JSON.parse(localStorage.getItem("comercial_deleted_user_emails")) || []).map(e => e.toLowerCase().trim()));
        const deletedIds = new Set(JSON.parse(localStorage.getItem("comercial_deleted_user_ids")) || []);

        if (deletedEmails.has(userEmail) || deletedIds.has(userId)) {
            return;
        }

        const idx = localUsers.findIndex(u => u && (u.id === userId || (userEmail && (u.email || "").toLowerCase().trim() === userEmail)));
        if (idx !== -1) {
            localUsers[idx] = { ...localUsers[idx], ...user };
        } else {
            localUsers.push(user);
        }

        localStorage.setItem("comercial_users", JSON.stringify(localUsers));
        console.log("🔄 [Realtime] Usuário sincronizado via WebSocket:", userEmail);

        window.dispatchEvent(new CustomEvent("vellia:userUpdated", { detail: user }));
        window.dispatchEvent(new Event("storage"));

        if (window.Users && typeof window.Users.renderUsers === "function") {
            window.Users.renderUsers();
        }
        if (window.Leaderboard && typeof window.Leaderboard.render === "function") {
            window.Leaderboard.render();
        }
        if (window.Team && typeof window.Team.renderAll === "function") {
            window.Team.renderAll();
        }
    }
}

// ─── Conectar ao canal Realtime ───────────────────────────────────────
// ─── Processar novo log recebido via WS (INSERT em comercial_logs) ──────
function processIncomingLog(log) {
    if (!log || !log.id) return;
    if (log.action === "TEAM_CHAT") {
        window.dispatchEvent(new CustomEvent("vellia:chatMessage", { detail: log }));
        return;
    }
    if (Store && Store.isTestArtifactRecord && Store.isTestArtifactRecord(log)) return;

    let localLogs = [];
    try {
        localLogs = (Store && Store.getLogs) ? [...Store.getLogs()] : (JSON.parse(localStorage.getItem("comercial_logs")) || []);
    } catch(e) {
        localLogs = [];
    }

    // Evitar duplicidade caso já esteja no histórico local
    if (localLogs.some(l => l.id === log.id)) return;

    localLogs.unshift(log);
    // Manter tamanho razoável no storage (últimos 300 logs)
    if (localLogs.length > 300) localLogs = localLogs.slice(0, 300);

    if (Store && Store.cache) {
        Store.cache.set("comercial_logs", localLogs);
    } else {
        localStorage.setItem("comercial_logs", JSON.stringify(localLogs));
    }
    console.log("⚡ [Realtime] Novo log de auditoria recebido em tempo real:", log.action, log.userEmail);

    try {
        window.dispatchEvent(new CustomEvent("vellia:logAdded", { detail: log }));
        window.dispatchEvent(new CustomEvent("vellia:logsUpdated", { detail: localLogs }));
        window.dispatchEvent(new CustomEvent("vellia:cloudSynced", { detail: { timestamp: Date.now() } }));
        window.dispatchEvent(new Event("storage"));
    } catch(evErr) {}
}

export function connectRealtime() {
    if (ws && (ws.readyState === WebSocket.OPEN || ws.readyState === WebSocket.CONNECTING)) return;

    const wsUrl = `${REALTIME_WS_BASE}?apikey=${SUPABASE_KEY}&vsn=1.0.0`;

    try {
        ws = new WebSocket(wsUrl);
    } catch (e) {
        console.warn("[Realtime] Falha ao criar WebSocket:", e.message);
        scheduleReconnect();
        return;
    }

    ws.onopen = () => {
        wsActive = true;
        reconnectDelay = 3000; // Resetar backoff
        console.log("✅ [Realtime] WebSocket conectado ao Supabase.");
        updateStatusBadge(true);
        startHeartbeat();

        // Configurar popover interativo ao clicar no badge
        const badge = document.getElementById("realtime-status-badge");
        if (badge && !badge.dataset.listenerBound) {
            badge.dataset.listenerBound = "true";
            badge.style.cursor = "pointer";
            badge.title = "Clique para ver detalhes da conexão";
            badge.addEventListener("click", (e) => {
                e.stopPropagation();
                toggleRealtimePopover(badge);
            });
        }

        // Entrar no canal da tabela comercial_leads
        ws.send(JSON.stringify({
            topic: "realtime:public:comercial_leads",
            event: "phx_join",
            payload: {
                config: {
                    broadcast: { self: false },
                    presence: { key: "" }
                }
            },
            ref: String(joinRef++),
            join_ref: String(joinRef)
        }));

        // Entrar no canal da tabela comercial_proposals
        ws.send(JSON.stringify({
            topic: "realtime:public:comercial_proposals",
            event: "phx_join",
            payload: {
                config: {
                    broadcast: { self: false },
                    presence: { key: "" }
                }
            },
            ref: String(joinRef++),
            join_ref: String(joinRef)
        }));

        // Entrar no canal da tabela comercial_tasks
        ws.send(JSON.stringify({
            topic: "realtime:public:comercial_tasks",
            event: "phx_join",
            payload: {
                config: {
                    broadcast: { self: false },
                    presence: { key: "" }
                }
            },
            ref: String(joinRef++),
            join_ref: String(joinRef)
        }));

        // Entrar no canal da tabela comercial_users (Controle de Usuários em Tempo Real)
        ws.send(JSON.stringify({
            topic: "realtime:public:comercial_users",
            event: "phx_join",
            payload: {
                config: {
                    broadcast: { self: false },
                    presence: { key: "" }
                }
            },
            ref: String(joinRef++),
            join_ref: String(joinRef)
        }));

        // Entrar no canal da tabela comercial_logs
        ws.send(JSON.stringify({
            topic: "realtime:public:comercial_logs",
            event: "phx_join",
            payload: { config: { broadcast: { self: false }, presence: { key: "" } } },
            ref: String(joinRef++),
            join_ref: String(joinRef)
        }));
    };

    ws.onmessage = (event) => {
        try {
            const msg = JSON.parse(event.data);

            // Resposta de heartbeat/ping ou confirmação de join
            if (msg.event === "phx_reply") {
                if (pingStartTimes[msg.ref]) {
                    const latency = Date.now() - pingStartTimes[msg.ref];
                    window.realtimeLatency = latency;
                    delete pingStartTimes[msg.ref];
                    const pingEl = document.getElementById("realtime-ping");
                    if (pingEl) pingEl.textContent = `${latency} ms`;
                }
                if (msg.payload?.status === "ok") {
                    console.log("📡 [Realtime] Canal inscrito:", msg.topic);
                    return;
                }
            }

            // Evento de INSERT na tabela comercial_leads
            if (
                msg.topic === "realtime:public:comercial_leads" &&
                msg.event === "INSERT"
            ) {
                const lead = msg.payload?.record;
                if (lead) processIncomingLead(lead);
            }

            // Evento de UPDATE na tabela comercial_leads (inclui mudanças em interactions/inspeções)
            if (
                msg.topic === "realtime:public:comercial_leads" &&
                msg.event === "UPDATE"
            ) {
                const lead = msg.payload?.record || msg.payload?.new_record;
                if (lead) processLeadUpdate(lead);
            }

            // Evento de DELETE na tabela comercial_leads
            if (
                msg.topic === "realtime:public:comercial_leads" &&
                (msg.event === "DELETE" || msg.event === "DELETE_ROW")
            ) {
                const oldRecord = msg.payload?.old_record || msg.payload?.data?.old_record;
                if (oldRecord) processLeadDelete(oldRecord);
            }

            // Evento na tabela comercial_proposals
            if (msg.topic === "realtime:public:comercial_proposals") {
                const type = msg.event; // "INSERT", "UPDATE", "DELETE"
                const record = msg.payload?.record || msg.payload?.new_record || msg.payload?.data?.record;
                const oldRecord = msg.payload?.old_record || msg.payload?.data?.old_record;
                processIncomingProposal(type, record, oldRecord);
            }

            // Evento na tabela comercial_tasks
            if (msg.topic === "realtime:public:comercial_tasks") {
                const type = msg.event; // "INSERT", "UPDATE", "DELETE"
                const record = msg.payload?.record || msg.payload?.new_record || msg.payload?.data?.record;
                const oldRecord = msg.payload?.old_record || msg.payload?.data?.old_record;
                processIncomingTask(type, record, oldRecord);
            }

            // Evento na tabela comercial_users
            if (msg.topic === "realtime:public:comercial_users") {
                const type = msg.event; // "INSERT", "UPDATE", "DELETE"
                const record = msg.payload?.record || msg.payload?.new_record || msg.payload?.data?.record;
                const oldRecord = msg.payload?.old_record || msg.payload?.data?.old_record;
                processIncomingUserChange(type, record, oldRecord);
            }

            // Evento na tabela comercial_logs
            if (msg.topic === "realtime:public:comercial_logs") {
                const log = msg.payload?.record || msg.payload?.new_record || msg.payload?.data?.record;
                if (log) processIncomingLog(log);
            }

            // Supabase Realtime v2: eventos aninhados em postgres_changes ou broadcast
            if (msg.event === "broadcast" || msg.event === "postgres_changes") {
                const changes = msg.payload?.data || msg.payload;
                if (changes) {
                    if (changes.event === "tasks_changed" || (msg.payload && msg.payload.event === "tasks_changed")) {
                        const payloadData = changes.payload || msg.payload.payload;
                        const ownerEmail = payloadData?.owner;
                        if (ownerEmail) {
                            console.log("⚡ [Realtime] Broadcast de tarefas recebido para:", ownerEmail);
                            Store.syncTasksForUser(ownerEmail);
                        }
                    } else if (changes.table === "comercial_leads") {
                        const lead = changes.record || changes.new_record;
                        const oldLead = changes.old_record;
                        if (changes.type === "INSERT" && lead) processIncomingLead(lead);
                        else if (changes.type === "UPDATE" && lead) processLeadUpdate(lead);
                        else if ((changes.type === "DELETE" || changes.type === "DELETE_ROW") && oldLead) processLeadDelete(oldLead);
                    } else if (changes.table === "comercial_proposals") {
                        const type = changes.type;
                        const record = changes.record || changes.new_record;
                        const oldRecord = changes.old_record;
                        processIncomingProposal(type, record, oldRecord);
                    } else if (changes.table === "comercial_tasks") {
                        const type = changes.type;
                        const record = changes.record || changes.new_record;
                        const oldRecord = changes.old_record;
                        processIncomingTask(type, record, oldRecord);
                    } else if (changes.table === "comercial_users") {
                        const type = changes.type;
                        const record = changes.record || changes.new_record;
                        const oldRecord = changes.old_record;
                        processIncomingUserChange(type, record, oldRecord);
                    } else if (changes.table === "comercial_logs") {
                        const log = changes.record || changes.new_record;
                        if (log) processIncomingLog(log);
                    }
                }
            }

        } catch (e) {
            // Ignorar mensagens malformadas
        }
    };

    ws.onerror = (e) => {
        console.warn("[Realtime] Erro no WebSocket:", e.type);
    };

    ws.onclose = (e) => {
        wsActive = false;
        clearInterval(heartbeatTimer);
        console.warn(`[Realtime] WebSocket fechado (code: ${e.code}). Reconectando em ${reconnectDelay / 1000}s...`);
        updateStatusBadge(false);
        scheduleReconnect();
    };
}

// ─── Backoff exponencial para reconexão ──────────────────────────────
function scheduleReconnect() {
    setTimeout(() => {
        connectRealtime();
        reconnectDelay = Math.min(reconnectDelay * 1.5, 30000); // Máx 30s
    }, reconnectDelay);
}

// ─── Desconectar (útil ao sair da sessão) ────────────────────────────
export function disconnectRealtime() {
    clearInterval(heartbeatTimer);
    if (ws) {
        ws.onclose = null; // Evitar reconexão automática
        ws.close();
        ws = null;
    }
    wsActive = false;
    updateStatusBadge(false);
}

export const isRealtimeActive = () => wsActive;

export function broadcastTaskChange(ownerEmail) {
    if (ws && ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({
            topic: "realtime:public:comercial_tasks",
            event: "broadcast",
            payload: {
                type: "broadcast",
                event: "tasks_changed",
                payload: { owner: ownerEmail }
            },
            ref: String(msgRef++)
        }));
        console.log("⚡ [Realtime] Enviou broadcast de alteração de tarefas para:", ownerEmail);
    }
}

// Escutar alterações locais de tarefas para realizar o broadcast
window.addEventListener("vellia:localTasksMutated", (e) => {
    const { owner } = e.detail || {};
    if (owner) {
        broadcastTaskChange(owner);
    }
});

// Popover interativo com estatísticas da conexão realtime
function toggleRealtimePopover(badge) {
    const existing = document.getElementById("realtime-status-popover");
    if (existing) {
        existing.remove();
        return;
    }

    const rect = badge.getBoundingClientRect();
    const popover = document.createElement("div");
    popover.id = "realtime-status-popover";
    popover.style.cssText = `
        position: fixed;
        top: ${rect.bottom + window.scrollY + 8}px;
        right: ${window.innerWidth - rect.right}px;
        width: 290px;
        background: var(--bg-card, #1e293b);
        border: 1px solid var(--border-color, rgba(255, 255, 255, 0.1));
        border-radius: 14px;
        box-shadow: 0 12px 30px rgba(0, 0, 0, 0.35);
        padding: 16px;
        z-index: 99999;
        font-family: inherit;
        animation: slideDownFade 0.2s ease;
        backdrop-filter: blur(8px);
        -webkit-backdrop-filter: blur(8px);
        color: var(--text-primary, #f1f5f9);
    `;

    // Obter estatísticas locais de leads e tasks
    let leadsCount = 0;
    let tasksCount = 0;
    try {
        leadsCount = (JSON.parse(localStorage.getItem("comercial_leads")) || []).length;
    } catch(e){}
    try {
        for (let i = 0; i < localStorage.length; i++) {
            const key = localStorage.key(i);
            if (key.startsWith("seller_tasks_")) {
                tasksCount += (JSON.parse(localStorage.getItem(key)) || []).length;
            }
        }
    } catch(e){}

    const latency = window.realtimeLatency ? `${window.realtimeLatency} ms` : "Calculando...";

    popover.innerHTML = `
        <div style="display: flex; align-items: center; gap: 8px; margin-bottom: 12px; border-bottom: 1px solid var(--border-color, rgba(255, 255, 255, 0.1)); padding-bottom: 8px;">
            <span style="font-size: 14px;">⚡</span>
            <strong style="font-size: 13.5px; font-weight: 700; color: var(--text-primary);">Conexão Supabase Realtime</strong>
        </div>
        <div style="display: flex; flex-direction: column; gap: 8px; font-size: 12px; color: var(--text-secondary, #94a3b8); margin-bottom: 16px;">
            <div style="display: flex; justify-content: space-between;">
                <span>Status da Sessão:</span>
                <strong style="color: #10b981;">Ativa</strong>
            </div>
            <div style="display: flex; justify-content: space-between;">
                <span>Latência (Ping):</span>
                <strong id="realtime-ping" style="color: var(--text-primary);">${latency}</strong>
            </div>
            <div style="display: flex; justify-content: space-between;">
                <span>Leads na Cache:</span>
                <strong style="color: var(--text-primary);">${leadsCount} registros</strong>
            </div>
            <div style="display: flex; justify-content: space-between;">
                <span>Tarefas na Cache:</span>
                <strong style="color: var(--text-primary);">${tasksCount} registradas</strong>
            </div>
            <div style="display: flex; flex-direction: column; gap: 2px; margin-top: 4px;">
                <span style="font-size: 10px; color: var(--text-muted);">Canais WebSocket Inscritos:</span>
                <code style="font-size: 9.5px; background: rgba(0,0,0,0.2); padding: 2px 4px; border-radius: 4px; color: var(--primary); font-family: monospace;">comercial_leads (Replication)</code>
                <code style="font-size: 9.5px; background: rgba(0,0,0,0.2); padding: 2px 4px; border-radius: 4px; color: var(--primary); font-family: monospace;">comercial_tasks (Hybrid Sync)</code>
            </div>
        </div>
        <button id="btn-simulate-realtime-lead" style="
            width: 100%; padding: 8px 12px; border-radius: 8px; margin-bottom: 8px;
            background: linear-gradient(135deg, #10b981, #059669); color: #fff;
            border: none; font-size: 12px; font-weight: 700;
            cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;
            transition: all 0.2s; box-shadow: 0 4px 10px rgba(16, 185, 129, 0.2);
        ">
            <span>⚡ Disparar Lead Simulado Realtime</span>
        </button>
        <button id="btn-force-sync-realtime" style="
            width: 100%; padding: 8px 12px; border-radius: 8px;
            background: var(--primary, #6366f1); color: #fff;
            border: none; font-size: 12px; font-weight: 700;
            cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;
            transition: all 0.2s; box-shadow: 0 4px 10px rgba(99, 102, 241, 0.2);
        ">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5" class="sync-icon" style="transition: transform 1s ease;"><path d="M21.5 2v6h-6M21.34 15.57a10 10 0 1 1-.57-8.38l5.67-5.67"/></svg>
            <span>Forçar Sincronização</span>
        </button>
    `;

    document.body.appendChild(popover);

    if (!document.getElementById("style-popover-animation")) {
        const style = document.createElement("style");
        style.id = "style-popover-animation";
        style.textContent = `
            @keyframes slideDownFade {
                from { opacity: 0; transform: translateY(-8px); }
                to { opacity: 1; transform: translateY(0); }
            }
            @keyframes spin {
                100% { transform: rotate(360deg); }
            }
        `;
        document.head.appendChild(style);
    }

    const simBtn = popover.querySelector("#btn-simulate-realtime-lead");
    if (simBtn) {
        simBtn.addEventListener("click", () => {
            const id = `lead_sim_${Date.now()}`;
            const names = ["Carlos Eduardo", "Ana Paula Souza", "Roberto Mendes", "Mariana Oliveira", "Lucas Ferreira"];
            const companies = ["TechCorp Solutions", "Indústria Vanguarda", "Grupo Soluções A", "BioEnergia Brasil", "Construtora Horizonte"];
            const randomName = names[Math.floor(Math.random() * names.length)];
            const randomComp = companies[Math.floor(Math.random() * companies.length)];
            
            const simLead = {
                id,
                company: randomComp,
                contact: randomName,
                email: `contato@${randomComp.toLowerCase().replace(/[^a-z]/g, '')}.com.br`,
                whatsapp: "(11) 98888-7766",
                segment: "Tecnologia / Engenharia",
                source: "Meta Ads (Simulação Realtime)",
                stage: "Lead Gerado",
                owner: "admin@vellia.com",
                aiScore: 85,
                createdAt: new Date().toISOString()
            };

            processIncomingLead(simLead);
            
            simBtn.textContent = "✅ Lead Disparado em Tempo Real!";
            simBtn.style.background = "#10b981";
            setTimeout(() => {
                popover.remove();
            }, 1000);
        });
    }

    const syncBtn = popover.querySelector("#btn-force-sync-realtime");
    syncBtn.addEventListener("click", async () => {
        syncBtn.disabled = true;
        syncBtn.style.opacity = "0.7";
        syncBtn.style.cursor = "not-allowed";
        const icon = syncBtn.querySelector(".sync-icon");
        if (icon) icon.style.animation = "spin 1s linear infinite";
        syncBtn.querySelector("span").textContent = "Sincronizando...";

        try {
            await Store.syncFromSupabase();
            
            syncBtn.querySelector("span").textContent = "Sincronizado! 🎉";
            if (icon) icon.style.animation = "";
            syncBtn.style.background = "#10b981";
            syncBtn.style.boxShadow = "0 4px 10px rgba(16, 185, 129, 0.2)";
            
            if (window.dispatchEvent) {
                window.dispatchEvent(new Event("storage"));
            }

            setTimeout(() => {
                popover.remove();
            }, 1200);
        } catch(err) {
            syncBtn.querySelector("span").textContent = "Erro na sincronização";
            if (icon) icon.style.animation = "";
            syncBtn.style.background = "#dc2626";
            setTimeout(() => {
                syncBtn.disabled = false;
                syncBtn.style.opacity = "1";
                syncBtn.style.cursor = "pointer";
                syncBtn.querySelector("span").textContent = "Forçar Sincronização";
                syncBtn.style.background = "var(--primary, #6366f1)";
            }, 2000);
        }
    });

    const clickOutside = (event) => {
        if (!popover.contains(event.target) && event.target !== badge) {
            popover.remove();
            document.removeEventListener("click", clickOutside);
        }
    };
    document.addEventListener("click", clickOutside);
}
