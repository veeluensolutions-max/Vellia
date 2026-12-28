import { analyzeContext } from "./ai.js";
import { Auth } from "./auth.js";
import { Store } from "./store.js";

export const Notifications = {
    panel: null,
    btn: null,
    badge: null,
    list: null,
    markAllBtn: null,
    items: [],
    activeTab: "all",

    init() {
        this.panel = document.getElementById("notifications-panel");
        this.btn = document.getElementById("btn-notifications");
        this.badge = document.getElementById("notif-badge");
        this.list = document.getElementById("notif-list");
        this.markAllBtn = document.getElementById("btn-mark-all-read");

        if (!this.panel || !this.btn) return;

        this.bindEvents();
        this.items = [];
        this.refreshSmartReminders();
        // Reexecutar após a sincronização inicial com o Supabase concluir
        setTimeout(() => this.refreshSmartReminders(), 2500);

        // Atualizar lembretes inteligentes automaticamente quando dados mudarem
        const syncReminders = () => this.refreshSmartReminders();
        window.addEventListener("vellia:leadUpdated", syncReminders);
        window.addEventListener("vellia:leadAdded", syncReminders);
        window.addEventListener("vellia:proposalUpdated", syncReminders);
        window.addEventListener("vellia:calendarEventsUpdated", syncReminders);
        if (this._reminderInterval) clearInterval(this._reminderInterval);
        this._reminderInterval = setInterval(syncReminders, 120000);

        // Ouvir novos comentários internos de outros usuários (apenas quando houver interação real de colegas)
        window.addEventListener("vellia:newComment", (e) => {
            const { company, commenter, commentId } = e.detail || {};
            if (!company) return;
            this.addItem({
                id: `cmt_notif_${commentId}`,
                title: `💬 Novo comentário em ${company}`,
                message: `${commenter} deixou um comentário interno neste lead.`,
                type: "info",
                read: false,
                timestamp: new Date()
            });
        });

        // Ouvir notificações de Leads recebidos do Meta Ads / Facebook / Messenger / Instagram Direct
        window.addEventListener("vellia:metaLeadReceived", (e) => {
            const detail = e.detail || {};
            const { contact, company, source } = detail;
            const leadTitle = source === "Instagram Direct"
                ? "📸 Nova Mensagem Direct no Instagram!"
                : (source === "Facebook Messenger" ? "💬 Nova Mensagem no Facebook Messenger" : "🚨 Novo Lead do Meta Ads (Facebook)");
            const leadMsg = `${contact || 'Novo Lead'} (${company || 'Empresa'}) deu entrada no CRM via ${source || 'Redes Sociais'}.`;
            
            this.addItem({
                id: `meta_notif_${Date.now()}`,
                title: leadTitle,
                message: leadMsg,
                type: "lead",
                read: false,
                timestamp: new Date()
            });
        });

        // Ouvir criação de novos leads manuais/web
        window.addEventListener("vellia:leadAdded", (e) => {
            // Notificações em tela desativadas para manter a interface limpa
        });

        // Ouvir notificacoes originadas pelos Agentes de IA
        window.addEventListener("vellia:aiNotification", (e) => {
            // Silenciado a pedido do usuário
        });

        // Ouvir alertas de inspecoes vencendo (gerados pelo InspectionScheduler)
        window.addEventListener("vellia:inspectionAlert", (e) => {
            // Silenciado a pedido do usuário
        });
    },

    requestNativePermission() {
        // Notificações nativas do navegador desativadas a pedido do usuário
        return;
    },

    sendNativeNotification(title, message) {
        // Notificações nativas do navegador desativadas a pedido do usuário
        return;
    },

    bindEvents() {
        this.btn.addEventListener("click", (e) => {
            e.stopPropagation();
            this.togglePanel();
        });

        document.addEventListener("click", (e) => {
            if (this.panel.style.display === "flex" && !this.panel.contains(e.target) && !this.btn.contains(e.target)) {
                this.closePanel();
            }
        });

        // Abas do painel de notificações
        const tabContainer = document.getElementById("notif-tabs");
        if (tabContainer) {
            tabContainer.addEventListener("click", (e) => {
                const tabBtn = e.target.closest(".notif-tab-btn");
                if (!tabBtn) return;
                tabContainer.querySelectorAll(".notif-tab-btn").forEach(b => {
                    b.classList.remove("active");
                    b.style.color = "var(--text-muted)";
                    b.style.borderBottom = "none";
                });
                tabBtn.classList.add("active");
                tabBtn.style.color = "var(--primary)";
                tabBtn.style.borderBottom = "2px solid var(--primary)";
                this.activeTab = tabBtn.getAttribute("data-tab") || "all";
                this.render();
            });
        }

        if (this.markAllBtn) {
            this.markAllBtn.addEventListener("click", () => {
                this.items.forEach(item => item.read = true);
                this.render();
            });
        }

        if (this.list) {
            this.list.addEventListener("click", (e) => {
                // Clique no botao de acao de inspecao
                const actionBtn = e.target.closest(".notif-inspection-action");
                if (actionBtn) {
                    e.stopPropagation();
                    const leadId       = actionBtn.dataset.leadId;
                    const inspectionId = actionBtn.dataset.inspectionId;
                    const phone        = actionBtn.dataset.phone;
                    const contact      = actionBtn.dataset.contact;
                    const service      = actionBtn.dataset.service;
                    const urgencyText  = actionBtn.dataset.urgencyText;
                    const expiryDate   = actionBtn.dataset.expiryDate;

                    // Abrir notificacao de WhatsApp
                    if (phone) {
                        const phoneClean = phone.replace(/\D/g, "");
                        const msg = encodeURIComponent(
                            `Ol\u00e1, ${contact}! \ud83d\udca1\n\nPassando para te lembrar que a inspec\u00e3o anual de *${service}* ${urgencyText}.\n\nGostaria de agendar a nova vistoria? Temos hor\u00e1rios dispon\u00edveis. \u00d0\u009f\u00d0\u00b8\u00d0\u00b6\u00d1\u0083 no aguardo! \ud83d\ude0a`
                        );
                        window.open(`https://wa.me/${phoneClean}?text=${msg}`, "_blank");
                    } else {
                        // Sem telefone — navegar para a central de inspecoes
                        window.location.hash = "#inspections";
                    }

                    // Marcar notificacao como lida
                    const itemEl = actionBtn.closest(".notif-item");
                    if (itemEl) {
                        const notifId = itemEl.getAttribute("data-id");
                        const item = this.items.find(i => i.id === notifId);
                        if (item) { item.read = true; }
                    }

                    // Marcar inspecao como notificada no Supabase
                    if (leadId && inspectionId) {
                        import("./inspection-scheduler.js").then(m => {
                            m.InspectionScheduler.markAsNotified(leadId, inspectionId);
                        }).catch(() => {});
                    }

                    this.closePanel();
                    this.render();
                    return;
                }

                // Clique normal em item de notificacao
                const itemEl = e.target.closest(".notif-item");
                if (itemEl) {
                    const id = itemEl.getAttribute("data-id");
                    const item = this.items.find(i => i.id === id);
                    if (item) {
                        item.read = true;
                        this.render();
                        this.closePanel();
                        
                        // Redirecionamento inteligente
                        if (item.targetHash) {
                            window.location.hash = item.targetHash;
                            if (item.leadId && item.targetHash === "#crm") {
                                setTimeout(() => {
                                    if (window.CRM && typeof window.CRM.openLeadDrawer === "function") {
                                        window.CRM.openLeadDrawer(item.leadId);
                                    }
                                }, 350);
                            }
                        } else if (id.startsWith("risk_") || id.startsWith("exp_")) {
                            const propId = id.split("_")[1];
                            window.location.hash = "#proposals";
                            setTimeout(() => {
                                const propEl = document.querySelector(`.proposal-row[data-id="${propId}"], .kanban-card[data-id="${propId}"]`);
                                if (propEl) propEl.click();
                            }, 300);
                        } else if (id === "cold_leads") {
                            window.location.hash = "#team";
                            setTimeout(() => {
                                const tabBtn = document.querySelector('.subtab-btn[data-subtab="team-metas"]');
                                if (tabBtn) tabBtn.click();
                            }, 100);
                        } else if (id.startsWith("insp_alert_")) {
                            // Navegar para a central de inspecoes ao clicar numa inspecao
                            window.location.hash = "#inspections";
                        }
                    }
                }
            });
        }
    },

    togglePanel() {
        const isHidden = !this.panel.style.display || this.panel.style.display === "none";
        this.panel.style.display = isHidden ? "flex" : "none";
    },

    closePanel() {
        this.panel.style.display = "none";
    },

    refreshSmartReminders() {
        try {
            const user = Auth.getCurrentUser();
            if (!user) return;

            const role = (user.role || "").toLowerCase().trim();
            const isSeller = role === "seller" || role === "vendedor";
            const userEmail = (user.email || "").toLowerCase().trim();
            const now = new Date();
            const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

            // Preservar estado "read" de lembretes já visualizados na sessão
            const readIds = new Set(this.items.filter(i => i.read).map(i => i.id));
            // Manter notificações manuais/realtime (comentários, Meta Ads)
            const preserved = this.items.filter(i => !String(i.id || "").startsWith("smart_"));
            const smartItems = [];

            // 1. PROPOSTAS VENCENDO NOS PRÓXIMOS 3 DIAS (ou vencidas abertas)
            const proposals = Store.getProposals ? Store.getProposals() : [];
            const closedStatuses = ["Ganho", "Perdido", "Aguardando Agendamento", "Agendada", "Concluída", "Fechado"];
            const expiringProps = proposals.filter(p => {
                if (!p || closedStatuses.includes(p.status)) return false;
                if (isSeller && (p.createdBy || "").toLowerCase().trim() !== userEmail) return false;
                if (!p.validUntil) return false;
                const expDate = new Date(p.validUntil);
                if (isNaN(expDate.getTime())) return false;
                const diffDays = Math.ceil((expDate.getTime() - now.getTime()) / 86400000);
                return diffDays <= 3;
            });

            expiringProps.slice(0, 5).forEach(p => {
                const expDate = new Date(p.validUntil);
                const diffDays = Math.ceil((expDate.getTime() - now.getTime()) / 86400000);
                const statusText = diffDays < 0
                    ? `venceu há ${Math.abs(diffDays)} dia(s)`
                    : (diffDays === 0 ? "vence HOJE" : `vence em ${diffDays} dia(s)`);
                const id = `smart_prop_${p.id}`;
                smartItems.push({
                    id,
                    title: `📄 Proposta ${statusText}: ${p.company || "Cliente"}`,
                    message: `${p.title || "Proposta Comercial"} (${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(p.value || 0)}). Clique para acompanhar.`,
                    type: "warning",
                    read: readIds.has(id),
                    timestamp: expDate,
                    targetHash: "#proposals"
                });
            });

            // 2. LEADS PARADOS HÁ MAIS DE 5 DIAS SEM INTERAÇÃO
            const leads = Store.getLeads ? Store.getLeads() : [];
            const stagnantLeads = leads.filter(l => {
                if (!l || l.deleted_at) return false;
                if (["Cliente Fechado", "Cliente Ganho", "Cliente Perdido"].includes(l.stage)) return false;
                if (isSeller && (l.owner || "").toLowerCase().trim() !== userEmail) return false;
                let lastTs = 0;
                if (Array.isArray(l.interactions) && l.interactions.length > 0) {
                    const lastInt = l.interactions[l.interactions.length - 1];
                    if (lastInt && lastInt.timestamp) lastTs = new Date(lastInt.timestamp).getTime();
                }
                if (!lastTs && l.createdAt) lastTs = new Date(l.createdAt).getTime();
                if (!lastTs) return false;
                const idleDays = Math.floor((now.getTime() - lastTs) / 86400000);
                return idleDays >= 5;
            });

            if (stagnantLeads.length > 0) {
                const topLead = stagnantLeads[0];
                const id = `smart_stagnant_summary_${stagnantLeads.length}`;
                smartItems.push({
                    id,
                    title: `⏳ ${stagnantLeads.length} lead(s) parado(s) há +5 dias`,
                    message: `Ex.: ${topLead.company || "Lead"} (${topLead.stage || "Contato"}). Clique para abrir e fazer follow-up em 1 clique.`,
                    type: "warning",
                    read: readIds.has(id),
                    timestamp: now,
                    targetHash: "#crm",
                    leadId: topLead.id
                });
            }

            // 3. VISTORIAS / EVENTOS DA AGENDA PARA HOJE
            const events = Store.getCalendarEvents ? Store.getCalendarEvents() : [];
            const todayEvents = events.filter(ev => {
                if (!ev || ev.status === "Concluído" || ev.status === "Cancelado") return false;
                const evDate = String(ev.date || "").substring(0, 10);
                return evDate === todayIso;
            });

            todayEvents.slice(0, 5).forEach(ev => {
                const id = `smart_cal_${ev.id}`;
                smartItems.push({
                    id,
                    title: `📅 Agenda Hoje${ev.time ? ` às ${ev.time}` : ""}: ${ev.title || "Compromisso"}`,
                    message: `${ev.company || "Cliente"} • ${ev.type || "Vistoria/Reunião"}. Clique para ver na Agenda.`,
                    type: "info",
                    read: readIds.has(id),
                    timestamp: now,
                    targetHash: "#calendar"
                });
            });

            this.items = [...smartItems, ...preserved];
            this.render();
        } catch (e) {
            console.warn("Erro ao atualizar lembretes inteligentes:", e);
        }
    },

    generateContextualNotifications() {
        // Desativado a pedido do usuário
        this.items = [];
        return;
        const currentUser = Auth.getCurrentUser();
        const sentNotifications = JSON.parse(sessionStorage.getItem("sent_native_notifications") || "[]");
        let updated = false;

        const addNotification = (item) => {
            this.items.push(item);
            if (!sentNotifications.includes(item.id)) {
                this.sendNativeNotification(item.title, item.message);
                sentNotifications.push(item.id);
                updated = true;
            }
        };

        // Filtrar contexto conforme permissão e responsabilidade do vendedor
        let relevantRiskProps = ctx.atRiskProps || [];
        let relevantExpiringProps = ctx.expiringProps || [];
        let relevantColdLeads = ctx.coldLeads || [];

        if (currentUser && currentUser.role === "seller") {
            relevantRiskProps = relevantRiskProps.filter(p => p.createdBy === currentUser.email || p.ownerEmail === currentUser.email);
            relevantExpiringProps = relevantExpiringProps.filter(p => p.createdBy === currentUser.email || p.ownerEmail === currentUser.email);
            relevantColdLeads = relevantColdLeads.filter(l => l.owner === currentUser.email);
        }

        if (relevantRiskProps.length > 0) {
            relevantRiskProps.forEach(p => {
                addNotification({
                    id: 'risk_' + p.id,
                    title: "Risco de Churn Elevado ⚠️",
                    message: `A proposta da ${p.company} apresenta alto risco de perda.`,
                    type: "danger",
                    read: false,
                    timestamp: new Date()
                });
            });
        }

        if (relevantExpiringProps.length > 0) {
            relevantExpiringProps.forEach(p => {
                if (!this.items.find(i => i.id === 'risk_' + p.id)) {
                    addNotification({
                        id: 'exp_' + p.id,
                        title: "Proposta Vencendo ⏳",
                        message: `A proposta para ${p.company} vencerá em menos de 7 dias.`,
                        type: "warning",
                        read: false,
                        timestamp: new Date()
                    });
                }
            });
        }

        if (relevantColdLeads.length > 0) {
            addNotification({
                id: 'cold_leads',
                title: "Leads Esfriando ❄️",
                message: currentUser && currentUser.role === "seller" 
                    ? `Você tem ${relevantColdLeads.length} leads sem contato há mais de 14 dias.`
                    : `Existem ${relevantColdLeads.length} leads esfriando na equipe comercial.`,
                type: "info",
                read: false,
                timestamp: new Date()
            });
        }

        if (updated) {
            sessionStorage.setItem("sent_native_notifications", JSON.stringify(sentNotifications));
        }
    },

    render() {
        if (!this.list || !this.badge) return;

        const unreadCount = this.items.filter(i => !i.read).length;

        if (unreadCount > 0) {
            this.badge.textContent = unreadCount;
            this.badge.style.display = "flex";
        } else {
            this.badge.style.display = "none";
        }

        // Atualizar contadores das abas
        const tabs = document.querySelectorAll(".notif-tab-btn");
        tabs.forEach(tab => {
            const t = tab.getAttribute("data-tab");
            if (t === "all") tab.textContent = `Todas (${this.items.length})`;
            if (t === "unread") tab.textContent = `Não Lidas (${unreadCount})`;
        });

        const displayedItems = this.activeTab === "unread" 
            ? this.items.filter(i => !i.read) 
            : this.items;

        if (displayedItems.length === 0) {
            this.list.innerHTML = `<div class="notif-empty" style="padding: 30px 20px; text-align: center; color: var(--text-muted); font-size: 13px;">${this.activeTab === 'unread' ? 'Nenhuma notificação não lida! 🎉' : 'Nenhum alerta inteligente no momento.'}</div>`;
            return;
        }

        const formatTime = (ts) => {
            if (!ts) return "Agora";
            const diff = Date.now() - new Date(ts).getTime();
            const mins = Math.floor(diff / 60000);
            if (mins < 1) return "Agora mesmo";
            if (mins < 60) return `Há ${mins} min`;
            const hours = Math.floor(mins / 60);
            if (hours < 24) return `Há ${hours} h`;
            return new Date(ts).toLocaleDateString("pt-BR");
        };

        this.list.innerHTML = displayedItems.map(item => {
            const actionHtml = item.action
                ? `<button
                        class="notif-inspection-action"
                        data-lead-id="${item.action.leadId || ''}"
                        data-inspection-id="${item.action.inspectionId || ''}"
                        data-phone="${item.action.phone || ''}"
                        data-contact="${item.action.contact || ''}"
                        data-service="${item.action.service || ''}"
                        data-urgency-text="${item.action.urgencyText || ''}"
                        data-expiry-date="${item.action.expiryDate || ''}"
                        style="
                            display: inline-flex; align-items: center; gap: 6px;
                            margin-top: 8px; padding: 6px 12px; border-radius: 8px;
                            background: ${item.type === 'danger' ? '#25d366' : 'rgba(37,211,102,0.12)'};
                            color: ${item.type === 'danger' ? '#fff' : '#25d366'};
                            border: 1px solid rgba(37,211,102,0.4);
                            font-size: 11.5px; font-weight: 700; cursor: pointer;
                            transition: all 0.2s; white-space: nowrap;
                        "
                        onmouseover="this.style.opacity='0.85'"
                        onmouseout="this.style.opacity='1'"
                    >${item.action.label}</button>`
                : "";

            return `
                <div class="notif-item ${item.read ? '' : 'unread'}" data-id="${item.id}" style="cursor: pointer;">
                    <div class="notif-icon ${item.type}">
                        ${this.getIcon(item.type)}
                    </div>
                    <div class="notif-content">
                        <div style="display: flex; justify-content: space-between; align-items: baseline; gap: 8px;">
                            <h4>${item.title}</h4>
                            <span class="notif-time">${formatTime(item.timestamp)}</span>
                        </div>
                        <p style="margin-top: 3px;">${item.message}</p>
                        ${actionHtml}
                    </div>
                </div>
            `;
        }).join("");
    },

    getIcon(type) {
        if (type === "danger") return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/></svg>';
        if (type === "warning") return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/></svg>';
        if (type === "lead") return '🎉';
        return '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="12" r="10"/><line x1="12" y1="16" x2="12" y2="12"/><line x1="12" y1="8" x2="12.01" y2="8"/></svg>';
    },

    showToastAlert(title, message, type) {
        // Desativado a pedido do usuário: toasts automáticos flutuantes na tela foram desligados
        // As notificações continuam salvas e organizadas no sino do topo para não poluir o CRM.
        const container = document.getElementById("toast-container");
        if (container) container.remove();
    },

    addItem(item) {
        if (this.items.find(i => i.id === item.id)) return;
        this.items.unshift({ ...item, read: false });
        this.render();
    },

    checkFollowupReminders() {
        // Desativado a pedido do usuário
        return;
    },

    checkOverdueTasks() {
        // Desativado a pedido do usuário
        return;

        const today = new Date().toLocaleDateString("pt-BR");
        const storageKey = `seller_tasks_${currentUser.email}`;
        const allTasks = JSON.parse(localStorage.getItem(storageKey) || "[]");
        const notifiedKey = "vellia_task_overdue_notified";
        const notified = JSON.parse(sessionStorage.getItem(notifiedKey) || "[]");

        const managerTasks = allTasks.filter(t =>
            t.date === today &&
            !t.done &&
            t.assignedBy &&
            t.assignedBy !== currentUser.email
        );

        if (managerTasks.length === 0) return;

        const notifId = `overdue_tasks_${today}`;
        if (notified.includes(notifId)) return;

        this.addItem({
            id: notifId,
            title: `🔔 ${managerTasks.length} tarefa${managerTasks.length > 1 ? "s" : ""} pendente${managerTasks.length > 1 ? "s" : ""} hoje`,
            message: `Você ainda tem ${managerTasks.length} tarefa${managerTasks.length > 1 ? "s" : ""} atribuída${managerTasks.length > 1 ? "s" : ""} pelo gestor para concluir hoje.`,
            type: "danger",
            read: false,
            timestamp: new Date()
        });

        this.sendNativeNotification(
            `🔔 Tarefas Pendentes`,
            `Você tem ${managerTasks.length} tarefa(s) do gestor para concluir hoje!`
        );

        notified.push(notifId);
        sessionStorage.setItem(notifiedKey, JSON.stringify(notified));
    },

    playLeadChime() {
        try {
            const AudioCtx = window.AudioContext || window.webkitAudioContext;
            if (!AudioCtx) return;
            const ctx = new AudioCtx();
            
            const notes = [523.25, 659.25, 783.99, 1046.50]; // C5, E5, G5, C6
            notes.forEach((freq, idx) => {
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                
                osc.type = "sine";
                osc.frequency.value = freq;
                
                const startTime = ctx.currentTime + (idx * 0.08);
                const duration = 0.25;
                
                gain.gain.setValueAtTime(0.15, startTime);
                gain.gain.exponentialRampToValueAtTime(0.001, startTime + duration);
                
                osc.connect(gain);
                gain.connect(ctx.destination);
                
                osc.start(startTime);
                osc.stop(startTime + duration);
            });
        } catch (e) {
            console.warn("Sintetizador de áudio não suportado ou bloqueado:", e);
        }
    },

    showNewLeadToast(detail = {}) {
        // Desativado a pedido do usuário: toasts e popups na tela desativados para não poluir o CRM
        const oldToast = document.getElementById("vellia-new-lead-toast");
        if (oldToast) oldToast.remove();
    }
};
