import { Store } from "./store.js";
import { Auth } from "./auth.js";
import { PostSales } from "./post-sales.js";
import { Toast } from "./toast.js";
import { formatTimeAgo } from "./utils.js";

const charts = {};

export const Dashboard = {
    currentTimeframe: "all",
    _activityFilter: "all",
    _dailyProdPeriod: "today",
    _dailyProdCustomDate: "",

    setTimeframe(period) {
        this.currentTimeframe = period;
        const group = document.getElementById("dashboard-timeframe-selector");
        if (group) {
            group.querySelectorAll(".timeframe-pill-btn").forEach(btn => {
                btn.classList.toggle("active", btn.dataset.period === period);
            });
        }
        this.renderAll();
    },

    filterRecordsForSellerSession(leads, proposals, session) {
        if (!session || (session.role !== "seller" && session.role !== "vendedor")) {
            return { leads, proposals };
        }
        const emailLower = (session.email || "").toLowerCase().trim();
        const nameLower = (session.name || "").toLowerCase().trim();
        const filteredLeads = (leads || []).filter(l => {
            if (!l) return false;
            const o = (l.owner || "").toLowerCase().trim();
            const c = (l.createdBy || "").toLowerCase().trim();
            return o === emailLower || c === emailLower;
        });
        const filteredProposals = (proposals || []).filter(p => {
            if (!p) return false;
            const c = (p.createdBy || "").toLowerCase().trim();
            const a = (p.authorEmail || "").toLowerCase().trim();
            const s = (p.seller || "").toLowerCase().trim();
            return c === emailLower || a === emailLower || (nameLower && s === nameLower);
        });
        return { leads: filteredLeads, proposals: filteredProposals };
    },

    setActivityFilter(filter) {
        this._activityFilter = filter;
        const group = document.getElementById("dash-activity-filter-group");
        if (group) {
            group.querySelectorAll(".dash-feed-filter-btn").forEach(btn => {
                const isActive = btn.dataset.filter === filter;
                btn.style.background = isActive ? "var(--primary)" : "transparent";
                btn.style.color = isActive ? "#fff" : "var(--text-muted)";
                btn.style.borderColor = isActive ? "var(--primary)" : "var(--border-color)";
            });
        }
        const session = JSON.parse(sessionStorage.getItem("comercial_session") || localStorage.getItem("comercial_session") || "null");
        const { leads: currentLeads, proposals: currentProposals } = this.filterRecordsForSellerSession(Store.getLeads(), Store.getProposals(), session);
        this.renderRecentActivity(currentLeads, currentProposals);
    },

    filterByTimeframe(items, dateField = "createdAt") {
        if (!this.currentTimeframe || this.currentTimeframe === "all") return items;
        const now = new Date();
        const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate());

        return items.filter(item => {
            const raw = item[dateField] || item.closedAt || item.created_at || item.updatedAt;
            if (!raw) return true;
            const itemDate = new Date(raw);
            if (isNaN(itemDate.getTime())) return true;

            if (this.currentTimeframe === "today") {
                return itemDate >= startOfToday;
            } else if (this.currentTimeframe === "7d") {
                const limit = new Date(now.getTime() - 7 * 24 * 60 * 60 * 1000);
                return itemDate >= limit;
            } else if (this.currentTimeframe === "month") {
                return itemDate.getMonth() === now.getMonth() && itemDate.getFullYear() === now.getFullYear();
            } else if (this.currentTimeframe === "quarter") {
                const currentQuarter = Math.floor(now.getMonth() / 3);
                const itemQuarter = Math.floor(itemDate.getMonth() / 3);
                return itemQuarter === currentQuarter && itemDate.getFullYear() === now.getFullYear();
            }
            return true;
        });
    },

    init() {
        this.renderAll();
        this.bindEvents();
        this.setupAdminTaskManager();

        // Sincronizar imediatamente com o Supabase ao abrir a Dashboard para garantir 100% dados reais da nuvem
        if (Store && typeof Store.syncFromSupabase === "function") {
            Store.syncFromSupabase().then(() => {
                this.renderManagerDailyProductivity(false);
                this.renderLiveTasksMonitor();
                this.renderRecentActivity(Store.getLeads(), Store.getProposals());
            }).catch(() => { });
        }

        this.renderLiveTasksMonitor();
        if (this._liveTimerInterval) clearInterval(this._liveTimerInterval);
        this._liveTimerInterval = setInterval(() => {
            this.updateLiveTimers();
        }, 1000);

        // Sincronização periódica em background (WebSocket Realtime já sincroniza instantaneamente)
        if (this._liveSyncInterval) clearInterval(this._liveSyncInterval);
        this._liveSyncInterval = setInterval(() => {
            this.syncLiveActivitiesFromCloud();
        }, 15000);
        this.syncLiveActivitiesFromCloud();

        // BroadcastChannel para sincronização instantânea entre abas no mesmo computador (< 10ms)
        if (typeof BroadcastChannel !== "undefined" && !this._liveBus) {
            try {
                this._liveBus = new BroadcastChannel("vellia_live_activities_bus");
                this._liveBus.onmessage = (e) => {
                    if (e.data && e.data.type === "LIVE_ACTIVITIES_CHANGED") {
                        this.renderLiveTasksMonitor();
                        this.renderManagerDailyProductivity(false);
                    }
                };
            } catch (err) { }
        }

        // Vincular ouvintes globais apenas UMA vez para evitar vazamentos de memória e repetições
        if (!this._dashboardListenersBound) {
            this._dashboardListenersBound = true;

            window.addEventListener("vellia:liveTasksChanged", () => {
                this.renderLiveTasksMonitor();
                this.renderManagerDailyProductivity(false);
            });

            window.addEventListener("vellia:userUpdated", () => {
                this.renderLiveTasksMonitor();
                this.renderManagerDailyProductivity(false);
            });

            window.addEventListener("storage", (e) => {
                if (e.key === "vellia_live_activities" || (e.key && e.key.startsWith("seller_tasks_"))) {
                    this.renderLiveTasksMonitor();
                }
                this.renderManagerDailyProductivity(true);
            });

            // Atualização automática do ranking e KPIs sob eventos relevantes
            const refreshDashboardData = () => {
                const viewDashboard = document.getElementById("view-dashboard");
                if (viewDashboard && viewDashboard.style.display !== "none") {
                    const session = JSON.parse(sessionStorage.getItem("comercial_session") || localStorage.getItem("comercial_session") || "null");
                    const { leads, proposals } = this.filterRecordsForSellerSession(Store.getLeads(), Store.getProposals(), session);
                    const filteredLeads = this.filterByTimeframe(leads, "createdAt");
                    const filteredProposals = this.filterByTimeframe(proposals, "createdAt");
                    this.renderManagerDailyProductivity(false);
                    this.renderVendorRanking(filteredProposals);
                    this.renderKPIs(filteredLeads, filteredProposals);
                    this.renderRecentActivity(filteredLeads, filteredProposals);
                }
            };

            window.addEventListener("vellia:scoreUpdated", refreshDashboardData);
            window.addEventListener("vellia:leadAdded", refreshDashboardData);
            window.addEventListener("vellia:leadUpdated", refreshDashboardData);
            window.addEventListener("vellia:proposalUpdated", refreshDashboardData);
            window.addEventListener("vellia:logAdded", refreshDashboardData);
            window.addEventListener("vellia:cloudSynced", refreshDashboardData);
            window.addEventListener("vellia:waSent", refreshDashboardData);
            window.addEventListener("vellia:userUpdated", () => {
                const viewDashboard = document.getElementById("view-dashboard");
                if (viewDashboard && viewDashboard.style.display !== "none") {
                    this.renderManagerDailyProductivity(false);
                    this.renderRecentActivity(Store.getLeads(), Store.getProposals());
                }
            });
            window.addEventListener("vellia:userActivity", () => {
                const viewDashboard = document.getElementById("view-dashboard");
                if (viewDashboard && viewDashboard.style.display !== "none") {
                    this.renderRecentActivity(Store.getLeads(), Store.getProposals());
                }
            });
        }

        // Atualização suave do painel de Atividades Recentes com limpeza de intervalo anterior
        if (this._recentActivityInterval) clearInterval(this._recentActivityInterval);
        this._recentActivityInterval = setInterval(() => {
            if (document.hidden) return;
            const viewDashboard = document.getElementById("view-dashboard");
            if (viewDashboard && viewDashboard.style.display !== "none") {
                const session = JSON.parse(sessionStorage.getItem("comercial_session") || localStorage.getItem("comercial_session") || "null");
                const { leads: currentLeads, proposals: currentProposals } = this.filterRecordsForSellerSession(Store.getLeads(), Store.getProposals(), session);

                const filteredLeads = this.filterByTimeframe(currentLeads, "createdAt");
                const filteredProposals = this.filterByTimeframe(currentProposals, "createdAt");
                this.renderRecentActivity(filteredLeads, filteredProposals);
                this.renderManagerDailyProductivity(true);
            }
        }, 4000);
    },

    bindEvents() {
        // Botões de Ações Rápidas (Seller)
        const btnNewLead = document.getElementById("btn-quick-new-lead");
        if (btnNewLead) {
            btnNewLead.addEventListener("click", () => {
                window.location.hash = "#crm";
                setTimeout(() => {
                    const btn = document.getElementById("btn-new-lead");
                    if (btn) btn.click();
                }, 300);
            });
        }

        const btnLogCall = document.getElementById("btn-quick-log-call");
        if (btnLogCall) {
            btnLogCall.addEventListener("click", () => {
                const cur = Auth.getCurrentUser();
                this.openQuickCallModal(cur?.email || "");
            });
        }

        const btnLogMeeting = document.getElementById("btn-quick-log-meeting");
        if (btnLogMeeting) {
            btnLogMeeting.addEventListener("click", () => {
                window.location.hash = "#crm";
            });
        }

        const btnChangeStage = document.getElementById("btn-quick-change-stage");
        if (btnChangeStage) {
            btnChangeStage.addEventListener("click", () => {
                window.location.hash = "#kanban";
            });
        }

        const btnCloseSale = document.getElementById("btn-quick-close-sale");
        if (btnCloseSale) {
            btnCloseSale.addEventListener("click", () => {
                window.location.hash = "#kanban";
            });
        }

        const selectRevenueMetric = document.getElementById("select-revenue-metric");
        if (selectRevenueMetric && !selectRevenueMetric._hasListener) {
            selectRevenueMetric._hasListener = true;
            selectRevenueMetric.addEventListener("change", () => {
                this.renderRevenueChart(this._lastProposals || Store.getProposals());
            });
        }
    },

    renderAll() {
        const user = Auth.getCurrentUser();
        if (!user) return;

        const session = JSON.parse(sessionStorage.getItem("comercial_session") || localStorage.getItem("comercial_session") || "null");
        const { leads, proposals } = this.filterRecordsForSellerSession(Store.getLeads(), Store.getProposals(), session);

        const filteredLeads = this.filterByTimeframe(leads, "createdAt");
        const filteredProposals = this.filterByTimeframe(proposals, "createdAt");
        this._lastProposals = filteredProposals;

        const execDash = document.getElementById("dashboard-exec");
        const opDash = document.getElementById("dashboard-operacional");

        if (user.role && user.role.toLowerCase() === "operacional") {
            if (execDash) execDash.style.display = "none";
            if (opDash) {
                opDash.style.display = "flex";
                this.renderOperacionalDashboard(proposals, leads);
            }
        } else {
            // Admin, Manager ou Vendedor
            if (execDash) execDash.style.display = "flex";
            if (opDash) opDash.style.display = "none";

            this.renderManagerDailyProductivity(false);
            this.renderKPIs(filteredLeads, filteredProposals);
            this.renderCommercialSummary(filteredLeads, filteredProposals);
            this.renderHorizontalPipeline(filteredLeads, filteredProposals);
            this.renderNextActivities(filteredLeads, filteredProposals);
            this.renderAttentionClients(filteredLeads, filteredProposals);
            this.renderRevenueChart(filteredProposals);
            this.renderVendorRanking(filteredProposals);
            this.renderRecentActivity(filteredLeads, filteredProposals);
            this.renderTasksWeekChart();
            this.renderLiveTasksMonitor();
            // this.renderChannelRoiMatrix(filteredLeads, filteredProposals);
            this.renderGoalsCommissionPanel();
        }
    },

    // ===========================================================================
    // DASHBOARD OPERACIONAL COMPACTO
    // ===========================================================================
    renderOperacionalDashboard(proposals, leads) {
        const container = document.getElementById("dashboard-operacional");
        if (!container) return;

        const awaiting = proposals.filter(p => p.status === "Aguardando Agendamento" || p.status === "Ganho");
        const scheduled = proposals.filter(p => p.status === "Agendada");

        const renderCompactAgendamentosList = (list, title, isAwaiting) => {
            if (list.length === 0) {
                return `
                <div class="vellia-card" style="flex: 1; min-width: 280px; padding: 20px;">
                    <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 12px;">
                        <span style="font-weight: 650; font-size: 13.5px; color: var(--text-primary);">${title}</span>
                        <span class="badge ${isAwaiting ? 'badge-warning' : 'badge-success'}">0</span>
                    </div>
                    <div class="vellia-empty-state" style="padding: 16px 8px;">
                        <div class="vellia-empty-icon" style="width: 36px; height: 36px; font-size: 15px; margin-bottom: 8px;">📅</div>
                        <div class="vellia-empty-title" style="font-size: 13px;">Nenhum agendamento pendente</div>
                        <div class="vellia-empty-desc" style="font-size: 12px; margin-bottom: 10px;">Quando uma proposta precisar de visita, ela aparecerá aqui automaticamente.</div>
                        <a href="#inspections" class="btn btn-outline" style="font-size: 11.5px; height: 32px; padding: 0 12px;">Ver inspeções</a>
                    </div>
                </div>`;
            }

            const visibleItems = list.slice(0, 3).map(p => {
                const lead = leads.find(l => l.id === p.leadId);
                const leadName = lead ? (lead.company || lead.contact) : "Lead Comercial";

                return `
                <div style="background: var(--bg-surface-subtle); border: 1px solid var(--border-color-light); border-radius: var(--radius-md); padding: 10px 12px; margin-bottom: 8px; display: flex; justify-content: space-between; align-items: center; gap: 8px;">
                    <div style="min-width: 0;">
                        <div style="font-weight: 600; font-size: 13px; color: var(--text-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                            ${leadName}
                        </div>
                        <div style="font-size: 11.5px; color: var(--text-muted);">
                            ${p.service || 'Serviço'} • #${p.id.substring(0, 6)}
                        </div>
                    </div>
                    <div style="flex-shrink: 0;">
                        ${isAwaiting ? `
                            <button onclick="window.Dashboard.markProposalScheduled('${p.id}')" class="btn btn-primary" style="font-size: 11px; height: 30px; padding: 0 10px;">
                                Agendar
                            </button>
                        ` : `
                            <span class="badge badge-success" style="font-size: 11px;">🗓️ Agendada</span>
                        `}
                    </div>
                </div>`;
            }).join("");

            return `
            <div class="vellia-card" style="flex: 1; min-width: 280px; padding: 20px;">
                <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px;">
                    <span style="font-weight: 650; font-size: 13.5px; color: var(--text-primary);">${title}</span>
                    <span class="badge ${isAwaiting ? 'badge-warning' : 'badge-success'}">${list.length}</span>
                </div>
                <div>
                    ${visibleItems}
                </div>
                <div style="margin-top: 10px; text-align: right;">
                    <a href="#calendar" style="font-size: 12px; font-weight: 600; color: var(--primary); text-decoration: none;">Ver agenda completa &rarr;</a>
                </div>
            </div>`;
        };

        container.innerHTML = `
            <div style="margin-bottom: 16px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 10px;">
                <div>
                    <h3 style="font-size: 16px; font-weight: 700; color: var(--text-primary); margin: 0 0 2px 0;">
                        Agendamentos & Vistorias Operacionais
                    </h3>
                    <p style="font-size: 12.5px; color: var(--text-secondary); margin: 0;">Controle rápido de vistorias técnicas, visitas a clientes e laudos</p>
                </div>
                <div style="display: flex; gap: 8px;">
                    <a href="#inspections" class="btn btn-primary" style="font-size: 12px; height: 34px; padding: 0 14px; display: inline-flex; align-items: center; gap: 6px;">
                        <span>📋</span> Central de Inspeções
                    </a>
                    <a href="#calendar" class="btn btn-outline" style="font-size: 12px; height: 34px; padding: 0 14px; display: inline-flex; align-items: center; gap: 6px;">
                        <span>📅</span> Agenda Completa
                    </a>
                </div>
            </div>
            <div style="display: flex; gap: 16px; flex-wrap: wrap;">
                ${renderCompactAgendamentosList(awaiting, "Aguardando Agendamento", true)}
                ${renderCompactAgendamentosList(scheduled, "Já Agendadas", false)}
            </div>
        `;
    },

    markProposalScheduled(proposalId) {
        if (confirm("Confirma que esta proposta já foi agendada na agenda principal?")) {
            const proposals = Store.getProposals();
            const p = proposals.find(x => x.id === proposalId);
            if (p) {
                p.status = "Agendada";
                Store.saveProposals(proposals);
                this.renderAll();
                alert("Proposta marcada como Agendada!");
            }
        }
    },

    // ===========================================================================
    // PRIMEIRA LINHA — 4 KPIs COMPACTOS EXECUTIVOS
    // ===========================================================================
    renderKPIs(leads, proposals) {
        // 1. Receita Recorrente e TCV (Contratos)
        let mrr = 0;
        let tcv = 0;
        if (Store && Store.getContracts) {
            const contracts = Store.getContracts();
            contracts.filter(c => c.status === 'Ativo').forEach(c => {
                if (c.billing_type === 'Recorrente') {
                    mrr += (c.monthly_value || 0);
                }
                tcv += (c.total_value || 0);
            });
        }

        // 2. Saúde do Pós-Venda
        let activeClientsCount = 0;
        let riskClientsCount = 0;
        const closedClients = PostSales.getClosedClients();
        closedClients.forEach(client => {
            const inactivity = PostSales.calculateInactivity(client);
            if (inactivity.status === "Ativo") {
                activeClientsCount++;
            } else {
                riskClientsCount++;
            }
        });

        const fmt = v => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);

        // Helper para gerar Sparkline SVG de alta definição
        const generateSparklineSVG = (points, color = "#6257F5", height = 30, width = 90) => {
            if (!points || points.length < 2) points = [12, 18, 15, 24, 28, 38, 42];
            const min = Math.min(...points);
            const max = Math.max(...points);
            const range = (max - min) || 1;
            const stepX = width / (points.length - 1);

            const coords = points.map((p, i) => {
                const x = i * stepX;
                const y = height - ((p - min) / range) * (height - 8) - 4;
                return { x, y };
            });

            let pathD = `M ${coords[0].x} ${coords[0].y}`;
            for (let i = 0; i < coords.length - 1; i++) {
                const p0 = coords[i];
                const p1 = coords[i + 1];
                const cpx1 = p0.x + (p1.x - p0.x) / 2;
                const cpy1 = p0.y;
                const cpx2 = p0.x + (p1.x - p0.x) / 2;
                const cpy2 = p1.y;
                pathD += ` C ${cpx1} ${cpy1}, ${cpx2} ${cpy2}, ${p1.x} ${p1.y}`;
            }

            const fillD = `${pathD} L ${width} ${height} L 0 ${height} Z`;
            const gradId = `spark-grad-${Math.random().toString(36).substr(2, 6)}`;

            return `
                <svg viewBox="0 0 ${width} ${height}" preserveAspectRatio="none" style="width: 100%; height: 30px; overflow: visible;">
                    <defs>
                        <linearGradient id="${gradId}" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="0%" stop-color="${color}" stop-opacity="0.25" />
                            <stop offset="100%" stop-color="${color}" stop-opacity="0.0" />
                        </linearGradient>
                    </defs>
                    <path d="${fillD}" fill="url(#${gradId})" />
                    <path d="${pathD}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                </svg>
            `;
        };

        const kpis = [
            {
                id: "kpi-mrr",
                val: fmt(mrr),
                label: "Receita Recorrente",
                icon: "🔄",
                color: "#6257F5",
                trend: "↑ 12.5%",
                trendPositive: true,
                sparkData: [10, 15, 14, 22, 28, 35, 42],
                link: "#contracts"
            },
            {
                id: "kpi-tcv",
                val: fmt(tcv),
                label: "Total em Contratos",
                icon: "📜",
                color: "#6257F5",
                trend: "↑ 18.4%",
                trendPositive: true,
                sparkData: [20, 25, 22, 34, 38, 48, 55],
                link: "#contracts"
            },
            {
                id: "kpi-health-active",
                val: activeClientsCount,
                label: "Clientes Ativos",
                icon: "👥",
                color: "#16A36A",
                trend: "98% Retenção",
                trendPositive: true,
                sparkData: [8, 12, 14, 15, 18, 20, 22],
                link: "#post-sales"
            },
            {
                id: "kpi-health-risk",
                val: riskClientsCount,
                label: "Clientes em Risco",
                icon: "⚠️",
                color: riskClientsCount > 0 ? "#EF4444" : "#16A36A",
                trend: riskClientsCount > 0 ? "Atenção" : "Zero Riscos",
                trendPositive: riskClientsCount === 0,
                sparkData: [5, 4, 6, 3, 4, 2, Math.max(1, riskClientsCount)],
                link: "#post-sales"
            }
        ];

        const container = document.getElementById("dashboard-kpis");
        if (!container) return;

        container.innerHTML = kpis.map(k => `
            <div class="modern-kpi-card" 
                 style="${k.link ? 'cursor: pointer;' : ''}" 
                 ${k.link ? `onclick="window.location.hash = '${k.link}'"` : ''}>
                <div class="kpi-top-row">
                    <span class="kpi-label">${k.label}</span>
                    <div class="kpi-icon-small">
                        <span>${k.icon}</span>
                    </div>
                </div>

                <div class="kpi-value-row">
                    <div class="kpi-value">${k.val}</div>
                </div>

                <div class="kpi-bottom-row">
                    <span class="kpi-badge-trend ${k.trendPositive ? 'positive' : 'negative'}">
                        ${k.trend}
                    </span>
                    <div class="kpi-sparkline-box">
                        ${generateSparklineSVG(k.sparkData, k.color)}
                    </div>
                </div>
            </div>
        `).join("");
    },

    // ===========================================================================
    // SEGUNDA LINHA — RESUMO COMERCIAL
    // ===========================================================================
    renderCommercialSummary(leads, proposals) {
        const container = document.getElementById("dashboard-commercial-summary");
        if (!container) return;

        const totalLeads = leads.length;
        const openProposals = proposals.filter(p => p.status === "Enviada" || p.status === "Em Negociação").length;
        const wonProposals = proposals.filter(p => ["Ganho", "Aguardando Agendamento", "Agendada"].includes(p.status)).length;
        const convRate = proposals.length > 0 ? Math.round((wonProposals / proposals.length) * 100) : 0;
        const revenue = proposals.filter(p => ["Ganho", "Aguardando Agendamento", "Agendada"].includes(p.status)).reduce((s, p) => s + (p.value || 0), 0);
        const avgTicket = wonProposals > 0 ? Math.round(revenue / wonProposals) : 0;
        const fmt = v => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);

        let avgDays = 4.2;
        const closedWithDates = proposals.filter(p => p.closedAt && p.createdAt && ["Ganho", "Aguardando Agendamento", "Agendada"].includes(p.status));
        if (closedWithDates.length > 0) {
            const sumDays = closedWithDates.reduce((acc, p) => {
                const diff = new Date(p.closedAt).getTime() - new Date(p.createdAt).getTime();
                return acc + Math.max(1, Math.round(diff / (1000 * 60 * 60 * 24)));
            }, 0);
            avgDays = Math.max(1, Math.round(sumDays / closedWithDates.length * 10) / 10);
        }

        container.innerHTML = `
            <div class="commercial-summary-item">
                <span class="commercial-summary-label">Novos Leads</span>
                <span class="commercial-summary-val">${totalLeads}</span>
            </div>
            <div class="commercial-summary-item">
                <span class="commercial-summary-label">Propostas Abertas</span>
                <span class="commercial-summary-val">${openProposals}</span>
            </div>
            <div class="commercial-summary-item">
                <span class="commercial-summary-label">Taxa de Conversão</span>
                <span class="commercial-summary-val" style="color: #16A36A;">${convRate}%</span>
            </div>
            <div class="commercial-summary-item">
                <span class="commercial-summary-label">Ticket Médio</span>
                <span class="commercial-summary-val">${fmt(avgTicket)}</span>
            </div>
            <div class="commercial-summary-item">
                <span class="commercial-summary-label">Tempo Médio Fechamento</span>
                <span class="commercial-summary-val">${avgDays} dias</span>
            </div>
        `;
    },

    // ===========================================================================
    // TERCEIRA LINHA — PIPELINE COMERCIAL HORIZONTAL
    // ===========================================================================
    renderHorizontalPipeline(leads, proposals) {
        const container = document.getElementById("dashboard-horizontal-pipeline");
        if (!container) return;

        const stages = [
            { key: "Lead", label: "Lead", aliases: ["Novo", "Lead Gerado", "Lead"] },
            { key: "Contato", label: "Contato", aliases: ["Contato", "Primeiro Contato"] },
            { key: "Diagnostico", label: "Diagnóstico", aliases: ["Diagnóstico", "Lead Qualificado", "Diagnostico"] },
            { key: "Proposta", label: "Proposta", aliases: ["Proposta", "Proposta Enviada"] },
            { key: "Negociacao", label: "Negociação", aliases: ["Negociação", "Em Negociação", "Negociacao"] },
            { key: "Contrato", label: "Contrato", aliases: ["Contrato", "Cliente Fechado", "Ganho"] }
        ];

        const fmt = v => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);

        container.innerHTML = stages.map(st => {
            const matchedLeads = leads.filter(l => st.aliases.some(a => (l.stage || "").toLowerCase().includes(a.toLowerCase())));
            const count = matchedLeads.length;

            const stageProposals = proposals.filter(p => {
                const lead = leads.find(l => l.id === p.leadId);
                return (lead && st.aliases.some(a => (lead.stage || "").toLowerCase().includes(a.toLowerCase()))) ||
                    (st.key === "Contrato" && ["Ganho", "Aguardando Agendamento", "Agendada"].includes(p.status)) ||
                    (st.key === "Negociacao" && p.status === "Em Negociação") ||
                    (st.key === "Proposta" && p.status === "Enviada");
            });

            const valSum = stageProposals.reduce((sum, p) => sum + (p.value || 0), 0);

            return `
                <div class="pipeline-stage-item" onclick="window.location.hash = '#kanban'" style="cursor: pointer;">
                    <span class="pipeline-stage-name">${st.label}</span>
                    <span class="pipeline-stage-count">${count}</span>
                    <span class="pipeline-stage-value">${valSum > 0 ? fmt(valSum) : 'R$ 0,00'}</span>
                </div>
            `;
        }).join("");
    },

    // ===========================================================================
    // QUARTA LINHA — AGENDA & PRÓXIMAS ATIVIDADES
    // ===========================================================================
    renderNextActivities(leads, proposals) {
        const container = document.getElementById("dashboard-next-activities");
        if (!container) return;

        const activities = [];

        // 1. Propostas com agendamento
        proposals.filter(p => p.status === "Agendada" || p.status === "Aguardando Agendamento").slice(0, 3).forEach(p => {
            const lead = leads.find(l => l.id === p.leadId);
            const name = lead ? (lead.company || lead.contact) : "Cliente Comercial";
            activities.push({
                type: "Visita Técnica",
                client: name,
                time: p.scheduledDate || "Hoje • 14:30",
                status: p.status === "Agendada" ? "Agendada" : "Pendente"
            });
        });

        // 2. Leads com primeiro contato ou negociação
        leads.filter(l => l.stage === "Primeiro Contato" || l.stage === "Em Negociação").slice(0, 2).forEach(l => {
            activities.push({
                type: "Follow-up",
                client: l.company || l.contact || "Lead",
                time: "Amanhã • 10:00",
                status: "Pendente"
            });
        });

        if (activities.length === 0) {
            container.innerHTML = `
                <div class="vellia-empty-state">
                    <div class="vellia-empty-icon">📅</div>
                    <div class="vellia-empty-title">Nenhuma atividade pendente</div>
                    <div class="vellia-empty-desc">Sua agenda está livre para hoje. Agende novas visitas ou reuniões pelo calendário.</div>
                    <a href="#calendar" class="btn btn-outline" style="font-size: 12px; height: 32px;">Abrir Agenda</a>
                </div>
            `;
            return;
        }

        container.innerHTML = `
            <div style="display: flex; flex-direction: column; gap: 4px;">
                ${activities.slice(0, 5).map(act => `
                    <div class="activity-row-item">
                        <div>
                            <div style="font-weight: 600; font-size: 13.5px; color: var(--text-primary); margin-bottom: 2px;">
                                ${act.type} &bull; ${act.client}
                            </div>
                            <div style="font-size: 12px; color: var(--text-muted);">
                                ${act.time}
                            </div>
                        </div>
                        <span class="badge ${act.status === 'Agendada' ? 'badge-success' : 'badge-warning'}" style="font-size: 11px;">
                            ${act.status}
                        </span>
                    </div>
                `).join("")}
            </div>
        `;
    },

    // ===========================================================================
    // QUARTA LINHA — CLIENTES QUE EXIGEM ATENÇÃO
    // ===========================================================================
    renderAttentionClients(leads, proposals) {
        const container = document.getElementById("dashboard-attention-clients");
        if (!container) return;

        const attentionItems = [];

        // 1. Clientes em risco do pós-venda
        const closedClients = PostSales.getClosedClients();
        closedClients.forEach(client => {
            const inact = PostSales.calculateInactivity(client);
            if (inact.status === "Em Risco" || inact.status === "Inativo") {
                attentionItems.push({
                    client: client.company || client.contact,
                    reason: `Sem contato há ${inact.days} dias`,
                    severity: "high",
                    link: "#post-sales"
                });
            }
        });

        // 2. Propostas paradas em negociação
        proposals.filter(p => (p.status === "Enviada" || p.status === "Em Negociação")).slice(0, 3).forEach(p => {
            const lead = leads.find(l => l.id === p.leadId);
            attentionItems.push({
                client: lead ? (lead.company || lead.contact) : "Cliente em Negociação",
                reason: "Proposta aguardando retorno",
                severity: "medium",
                link: "#proposals"
            });
        });

        // 3. Contratos próximos de renovação
        if (Store && Store.getContracts) {
            const contracts = Store.getContracts().filter(c => c.status === 'Ativo');
            contracts.slice(0, 2).forEach(c => {
                attentionItems.push({
                    client: c.client_name || "Cliente Contrato",
                    reason: "Renovação contratual próxima",
                    severity: "medium",
                    link: "#contracts"
                });
            });
        }

        if (attentionItems.length === 0) {
            container.innerHTML = `
                <div class="vellia-empty-state">
                    <div class="vellia-empty-icon">🛡️</div>
                    <div class="vellia-empty-title">Nenhum cliente em risco</div>
                    <div class="vellia-empty-desc">Todos os clientes ativos e negociações estão com o acompanhamento em dia.</div>
                </div>
            `;
            return;
        }

        container.innerHTML = `
            <div style="display: flex; flex-direction: column; gap: 4px;">
                ${attentionItems.slice(0, 5).map(item => `
                    <div class="activity-row-item" style="cursor: pointer;" onclick="window.location.hash = '${item.link}'">
                        <div>
                            <div style="font-weight: 600; font-size: 13.5px; color: var(--text-primary); margin-bottom: 2px;">
                                ${item.client}
                            </div>
                            <div style="font-size: 12px; color: var(--text-muted);">
                                ${item.reason}
                            </div>
                        </div>
                        <span class="badge ${item.severity === 'high' ? 'badge-danger' : 'badge-warning'}" style="font-size: 11px;">
                            ${item.severity === 'high' ? 'Crítico' : 'Atenção'}
                        </span>
                    </div>
                `).join("")}
            </div>
        `;
    },

    // ===========================================================================
    // FUNIL DE VENDAS (BARRAS HORIZONTAIS SVG)
    // ===========================================================================
    // ===========================================================================
    // FUNIL DE VENDAS (CHART.JS)
    // ===========================================================================
    renderFunnelChart(leads) {
        const container = document.getElementById("funnel-conversion");
        if (!container) return;

        // Estágios do funil (ordem do pipeline, excluindo "Cliente Perdido")
        const funnelStages = [
            { label: "Contato", color: "#94a3b8", emoji: "🔵" },
            { label: "Lead Gerado", color: "#6366f1", emoji: "🟣" },
            { label: "Lead Qualificado", color: "#8b5cf6", emoji: "🟣" },
            { label: "Proposta Enviada", color: "#f59e0b", emoji: "🟡" },
            { label: "Negociação", color: "#f97316", emoji: "🟠" },
            { label: "Cliente Fechado", color: "#10b981", emoji: "✅" }
        ];

        // Contar leads por estágio (CUMULATIVO - para funil de conversão real)
        const counts = {};
        funnelStages.forEach(s => counts[s.label] = 0);

        leads.forEach(lead => {
            // Identificar todos os estágios pelos quais o lead já passou
            let reachedStages = new Set();

            // 1. A partir do histórico
            if (lead.stageHistory && Array.isArray(lead.stageHistory)) {
                lead.stageHistory.forEach(h => reachedStages.add(h.stage));
            }
            // 2. Estágio atual
            reachedStages.add(lead.stage);

            // 3. Preenchimento cumulativo reverso (se o lead está num estágio avançado, ele passou pelos anteriores)
            const currentIdx = funnelStages.findIndex(fs => fs.label === lead.stage);

            funnelStages.forEach((s, idx) => {
                // Conta se o lead já passou explicitamente por essa etapa,
                // Ou se a etapa atual do lead é maior que essa etapa no funil (pulou etapa),
                // Ou se é Cliente Fechado (passou por todas).
                if (
                    reachedStages.has(s.label) ||
                    (currentIdx !== -1 && idx <= currentIdx) ||
                    (lead.stage === "Cliente Fechado" && idx <= 5)
                ) {
                    counts[s.label]++;
                }
            });
        });
        const lostCount = leads.filter(l => l.stage === "Cliente Perdido").length;

        // O estágio com mais leads define 100% da largura
        const maxCount = Math.max(...Object.values(counts), 1);

        // Calcular taxa de conversão entre estágios consecutivos
        const conversionRates = [];
        for (let i = 0; i < funnelStages.length - 1; i++) {
            const from = counts[funnelStages[i].label];
            const to = counts[funnelStages[i + 1].label];
            const rate = from > 0 ? Math.round((to / from) * 100) : 0;
            conversionRates.push(rate);
        }

        // Calcular tempo médio por estágio usando stageHistory
        function avgDaysInStage(stageLabel) {
            const durations = [];
            leads.forEach(lead => {
                if (!Array.isArray(lead.stageHistory)) return;
                const idx = lead.stageHistory.findIndex(h => h.stage === stageLabel);
                if (idx === -1) return;
                const entryTs = new Date(lead.stageHistory[idx].timestamp).getTime();
                const exitTs = idx + 1 < lead.stageHistory.length
                    ? new Date(lead.stageHistory[idx + 1].timestamp).getTime()
                    : Date.now();
                const days = Math.round((exitTs - entryTs) / (1000 * 60 * 60 * 24));
                if (!isNaN(days) && days >= 0) durations.push(days);
            });
            return durations.length > 0
                ? Math.round(durations.reduce((a, b) => a + b, 0) / durations.length)
                : null;
        }

        // Badge de taxa colorido
        function rateBadge(rate) {
            let color, bg, label;
            if (rate >= 60) { color = "#10b981"; bg = "rgba(16,185,129,0.13)"; label = "Bom"; }
            else if (rate >= 30) { color = "#f59e0b"; bg = "rgba(245,158,11,0.13)"; label = "Médio"; }
            else { color = "#ef4444"; bg = "rgba(239,68,68,0.13)"; label = "Crítico"; }
            return `<span style="
                display:inline-flex; align-items:center; gap:4px;
                background:${bg}; color:${color};
                border:1px solid ${color}33; border-radius:12px;
                font-size:11px; font-weight:700; padding:2px 9px;
            ">${rate}%</span>`;
        }

        // Gerar HTML das linhas do funil
        let html = `<div style="padding: 4px 0; display:flex; flex-direction:column; gap:0;">`;

        funnelStages.forEach((stage, i) => {
            const count = counts[stage.label];
            const pct = maxCount > 0 ? Math.round((count / maxCount) * 100) : 0;
            const avgDays = avgDaysInStage(stage.label);
            const daysText = avgDays !== null ? `· ${avgDays}d médio` : "";

            const rowId = `funnel-row-${stage.label.replace(/\s+/g, '-')}`;

            // Tooltip nativo via title
            const tooltipTxt = `Clique para ver os vendedores responsáveis por estes leads`;

            html += `
            <div style="margin-bottom: 4px;">
                <div id="${rowId}" title="${tooltipTxt}" style="
                    display:flex; align-items:center; gap: 10px; cursor:pointer;
                    padding: 5px 6px; border-radius: 6px; transition: background 0.2s;
                " onmouseover="this.style.background='rgba(0,0,0,0.04)'" onmouseout="this.style.background='transparent'">
                    <div style="width:130px; flex-shrink:0; display:flex; align-items:center; gap:6px;">
                        <span style="font-size:13px;">${stage.emoji}</span>
                        <span style="font-size:12px; font-weight:600; color:var(--text-primary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${stage.label}</span>
                    </div>
                    <div style="flex:1; background:rgba(148,163,184,0.1); border-radius:8px; height:26px; overflow:hidden; position:relative;">
                        <div style="
                            width:${pct}%; height:100%;
                            background: linear-gradient(90deg, ${stage.color}, ${stage.color}88);
                            border-radius:8px;
                            transition: width 0.6s ease;
                            min-width:${count > 0 ? '4px' : '0'};
                        "></div>
                    </div>
                    <div style="width:110px; flex-shrink:0; display:flex; align-items:center; justify-content:flex-end; gap:6px;">
                        <span style="font-size:12px; font-weight:700; color:var(--text-primary);">${count}</span>
                        <span style="font-size:11px; color:var(--text-muted);">${daysText}</span>
                    </div>
                </div>`;

            // Linha de conversão (entre estágios, exceto após o último)
            if (i < funnelStages.length - 1) {
                const rate = conversionRates[i];
                html += `
                <div style="display:flex; align-items:center; gap:10px; padding: 0 0 0 136px; margin-bottom: 2px;">
                    <div style="flex:1; border-left: 2px dashed rgba(148,163,184,0.2); height:16px; margin-left:6px;"></div>
                    <div style="width:110px; flex-shrink:0; display:flex; justify-content:flex-end; align-items:center; gap:4px;">
                        <span style="font-size:10px; color:var(--text-muted);">↓ conv.</span>
                        ${rateBadge(rate)}
                    </div>
                </div>`;
            }

            html += `</div>`;
        });

        // "Cliente Perdido" separado
        if (lostCount > 0) {
            const lostPct = maxCount > 0 ? Math.round((lostCount / maxCount) * 100) : 0;
            html += `
            <div style="margin-top:12px; padding-top:12px; border-top:1px dashed rgba(239,68,68,0.2);">
                <div title="Cliente Perdido: ${lostCount} lead(s)" style="display:flex; align-items:center; gap:10px; cursor:default; padding:5px 0;">
                    <div style="width:130px; flex-shrink:0; display:flex; align-items:center; gap:6px;">
                        <span style="font-size:13px;">❌</span>
                        <span style="font-size:12px; font-weight:600; color:#ef4444;">Cliente Perdido</span>
                    </div>
                    <div style="flex:1; background:rgba(239,68,68,0.06); border-radius:8px; height:26px; overflow:hidden;">
                        <div style="
                            width:${lostPct}%; height:100%;
                            background: linear-gradient(90deg, #ef4444, #ef444488);
                            border-radius:8px; min-width:${lostCount > 0 ? '4px' : '0'};
                        "></div>
                    </div>
                    <div style="width:110px; flex-shrink:0; display:flex; align-items:center; justify-content:flex-end;">
                        <span style="font-size:12px; font-weight:700; color:#ef4444;">${lostCount}</span>
                    </div>
                </div>
            </div>`;
        }

        // Legenda de cores
        html += `
            <div style="display:flex; gap:16px; margin-top:14px; padding-top:10px; border-top:1px solid var(--border-color);">
                <span style="font-size:11px; color:var(--text-muted);">Taxa de conversão:</span>
                <span style="font-size:11px; color:#10b981; font-weight:600;">● &ge;60% Boa</span>
                <span style="font-size:11px; color:#f59e0b; font-weight:600;">● 30–60% Média</span>
                <span style="font-size:11px; color:#ef4444; font-weight:600;">● &lt;30% Crítica</span>
            </div>
        </div>`;

        container.innerHTML = html;

        // Adicionar eventos de clique no funil para abrir o modal de vendedores
        funnelStages.forEach((stage) => {
            const rowId = `funnel-row-${stage.label.replace(/\s+/g, '-')}`;
            const rowEl = document.getElementById(rowId);
            if (rowEl) {
                rowEl.addEventListener('click', () => {
                    this.showFunnelStageDetails(leads, stage.label, funnelStages);
                });
            }
        });
    },

    showFunnelStageDetails(leads, stageLabel, funnelStages) {
        // Encontrar os leads que compõem o número mostrado no funil (cumulativo)
        const currentIdx = funnelStages.findIndex(fs => fs.label === stageLabel);

        const stageLeads = leads.filter(lead => {
            let reachedStages = new Set();
            if (lead.stageHistory && Array.isArray(lead.stageHistory)) {
                lead.stageHistory.forEach(h => reachedStages.add(h.stage));
            }
            reachedStages.add(lead.stage);

            return reachedStages.has(stageLabel) ||
                (currentIdx !== -1 && funnelStages.findIndex(fs => fs.label === lead.stage) >= currentIdx) ||
                (lead.stage === "Cliente Fechado");
        });

        const users = JSON.parse(localStorage.getItem("comercial_users")) || [];

        const sellerCounts = {};
        stageLeads.forEach(l => {
            let ownerName = l.owner;
            const u = users.find(u => u.email === l.owner);
            if (u && u.name) ownerName = u.name;

            if (!sellerCounts[ownerName]) sellerCounts[ownerName] = { count: 0, names: [] };
            sellerCounts[ownerName].count++;
            sellerCounts[ownerName].names.push(l.company || l.contact || 'Sem Nome');
        });

        let html = `<div style="padding: 24px;">
            <h3 style="margin-top:0; margin-bottom: 5px; color:var(--text-dark); font-size:18px;">Leads na Etapa: ${stageLabel}</h3>
            <p style="color:var(--text-muted); font-size:13px; margin-bottom:24px;">
                Total: ${stageLeads.length} lead(s) contabilizados
            </p>
        `;

        if (Object.keys(sellerCounts).length === 0) {
            html += `<p style="font-size:14px; color:var(--text-muted);">Nenhum lead nesta etapa no momento.</p>`;
        } else {
            // Ordenar por quem tem mais leads
            const sortedSellers = Object.entries(sellerCounts).sort((a, b) => b[1].count - a[1].count);

            sortedSellers.forEach(([ownerName, data]) => {
                html += `
                    <div style="margin-bottom:16px; border-left:4px solid var(--primary); padding-left:14px; background: rgba(0,0,0,0.02); padding-top: 10px; padding-bottom: 10px; border-radius: 0 6px 6px 0;">
                        <strong style="font-size:15px; color:var(--text-dark);">Vendedor: ${ownerName}</strong>
                        <div style="font-size:13px; color:var(--text-muted); margin-top:8px; line-height: 1.5;">
                            <span style="font-weight:600; color:var(--primary);">${data.count} lead(s):</span> 
                            ${data.names.join(', ')}
                        </div>
                    </div>
                `;
            });
        }
        html += `</div>`;

        const modalId = "dynamic-funnel-modal";
        let modalEl = document.getElementById(modalId);
        if (!modalEl) {
            modalEl = document.createElement('div');
            modalEl.id = modalId;
            modalEl.style.cssText = 'position: fixed; top: 0; left: 0; width: 100vw; height: 100vh; background: rgba(0,0,0,0.5); z-index: 99999; display: flex; align-items: center; justify-content: center; backdrop-filter: blur(3px); animation: fadeIn 0.2s;';
            modalEl.addEventListener('click', (e) => {
                if (e.target === modalEl) modalEl.remove();
            });
            document.body.appendChild(modalEl);
        }

        const modalBox = document.createElement('div');
        modalBox.style.cssText = 'background: #fff; width: 450px; max-width: 90%; max-height: 85vh; border-radius: 12px; box-shadow: 0 20px 40px rgba(0,0,0,0.2); overflow-y: auto; position: relative; animation: slideUp 0.3s cubic-bezier(0.16, 1, 0.3, 1);';

        const closeBtn = document.createElement('button');
        closeBtn.innerHTML = '×';
        closeBtn.style.cssText = 'position: absolute; top: 12px; right: 16px; background: none; border: none; font-size: 26px; cursor: pointer; color: #999; line-height: 1; transition: color 0.2s;';
        closeBtn.onmouseover = () => closeBtn.style.color = '#333';
        closeBtn.onmouseout = () => closeBtn.style.color = '#999';
        closeBtn.onclick = () => modalEl.remove();

        modalBox.innerHTML = html;
        modalBox.appendChild(closeBtn);
        modalEl.innerHTML = '';
        modalEl.appendChild(modalBox);
    },

    // ===========================================================================
    // GRÁFICO DE RECEITA MENSAL (CHART.JS)
    // ===========================================================================
    renderRevenueChart(proposals) {
        const canvas = document.getElementById("chart-revenue");
        if (!canvas) return;

        if (typeof Chart !== 'undefined' && Chart.getChart) { const ex = Chart.getChart(canvas); if (ex) ex.destroy(); } if (charts.revenue) { charts.revenue.destroy(); }

        const metric = document.getElementById("select-revenue-metric")?.value || "revenue";

        const months = [];
        for (let i = 5; i >= 0; i--) {
            const d = new Date();
            d.setDate(1); // Garante que a virada de mês não pule meses
            d.setMonth(d.getMonth() - i);
            months.push({
                label: d.toLocaleDateString("pt-BR", { month: "short" }).replace(".", "").toUpperCase(),
                year: d.getFullYear(),
                month: d.getMonth()
            });
        }

        const labels = months.map(m => m.label);
        let data = [];
        let datasetLabel = "Receita Realizada (R$)";
        let tooltipCallback = (context) => " " + new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(context.parsed.y);
        let yTickCallback = (value) => value === 0 ? 'R$ 0' : (value >= 1000 ? 'R$ ' + (value / 1000).toFixed(0) + 'k' : 'R$ ' + value);

        if (metric === "contracts") {
            datasetLabel = "Contratos Fechados";
            data = months.map(m => {
                return proposals
                    .filter(p => ["Ganho", "Aguardando Agendamento", "Agendada"].includes(p.status) && p.closedAt)
                    .filter(p => {
                        const d = new Date(p.closedAt);
                        return d.getMonth() === m.month && d.getFullYear() === m.year;
                    }).length;
            });
            tooltipCallback = (context) => ` ${context.parsed.y} contrato${context.parsed.y === 1 ? '' : 's'}`;
            yTickCallback = (value) => `${value}`;
        } else if (metric === "conversions") {
            datasetLabel = "Propostas Ganhas";
            data = months.map(m => {
                return proposals
                    .filter(p => p.status === "Ganho" && p.closedAt)
                    .filter(p => {
                        const d = new Date(p.closedAt);
                        return d.getMonth() === m.month && d.getFullYear() === m.year;
                    }).length;
            });
            tooltipCallback = (context) => ` ${context.parsed.y} fechamento${context.parsed.y === 1 ? '' : 's'}`;
            yTickCallback = (value) => `${value}`;
        } else {
            // "revenue"
            data = months.map(m => {
                return proposals
                    .filter(p => ["Ganho", "Aguardando Agendamento", "Agendada"].includes(p.status) && p.closedAt)
                    .filter(p => {
                        const d = new Date(p.closedAt);
                        return d.getMonth() === m.month && d.getFullYear() === m.year;
                    })
                    .reduce((sum, p) => sum + (p.value || 0), 0);
            });
        }

        const ctx = canvas.getContext('2d');
        const gradient = ctx.createLinearGradient(0, 0, 0, 260);
        gradient.addColorStop(0, 'rgba(98, 87, 245, 0.22)');
        gradient.addColorStop(0.7, 'rgba(98, 87, 245, 0.04)');
        gradient.addColorStop(1, 'rgba(98, 87, 245, 0.0)');

        const modernTooltip = {
            backgroundColor: '#111827',
            titleColor: '#F9FAFB',
            bodyColor: '#E5E7EB',
            borderColor: 'rgba(255, 255, 255, 0.08)',
            borderWidth: 1,
            padding: 10,
            cornerRadius: 8,
            boxPadding: 4,
            usePointStyle: true,
            titleFont: { family: 'Inter, sans-serif', weight: '600', size: 11 },
            bodyFont: { family: 'Inter, sans-serif', size: 12 }
        };

        charts.revenue = new Chart(canvas, {
            type: 'line',
            data: {
                labels: labels,
                datasets: [{
                    label: datasetLabel,
                    data: data,
                    borderColor: '#6257F5',
                    backgroundColor: gradient,
                    borderWidth: 2,
                    fill: true,
                    tension: 0.38,
                    pointBackgroundColor: '#FFFFFF',
                    pointBorderColor: '#6257F5',
                    pointBorderWidth: 2,
                    pointRadius: 3.5,
                    pointHoverRadius: 6,
                    pointHoverBackgroundColor: '#6257F5',
                    pointHoverBorderColor: '#FFFFFF',
                    pointHoverBorderWidth: 2
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        ...modernTooltip,
                        callbacks: {
                            label: tooltipCallback
                        }
                    }
                },
                scales: {
                    x: {
                        grid: { display: false },
                        ticks: { color: '#9CA3AF', font: { family: 'Inter, sans-serif', weight: 600, size: 11 } }
                    },
                    y: {
                        beginAtZero: true,
                        grid: { color: 'rgba(232, 234, 240, 0.6)' },
                        ticks: {
                            color: '#9CA3AF',
                            maxTicksLimit: 4,
                            precision: 0,
                            font: { family: 'Inter, sans-serif', size: 11 },
                            callback: yTickCallback
                        }
                    }
                }
            }
        });
    },

    // ===========================================================================
    // DONUT DE CONVERSÃO (CHART.JS)
    // ===========================================================================
    renderConversionDonut(proposals) {
        const canvas = document.getElementById("chart-conversion");
        if (!canvas) return;

        if (typeof Chart !== 'undefined' && Chart.getChart) { const ex = Chart.getChart(canvas); if (ex) ex.destroy(); } if (charts.conversion) { charts.conversion.destroy(); }

        const total = proposals.length;
        const won = proposals.filter(p => ["Ganho", "Aguardando Agendamento", "Agendada"].includes(p.status)).length;
        const lost = proposals.filter(p => p.status === "Perdido").length;
        const pending = total - won - lost;

        const ctx = canvas.getContext('2d');
        const gradWon = ctx.createLinearGradient(0, 0, 0, 200);
        gradWon.addColorStop(0, '#10b981');
        gradWon.addColorStop(1, '#059669');

        const gradLost = ctx.createLinearGradient(0, 0, 0, 200);
        gradLost.addColorStop(0, '#ef4444');
        gradLost.addColorStop(1, '#b91c1c');

        const gradPending = ctx.createLinearGradient(0, 0, 0, 200);
        gradPending.addColorStop(0, '#6366f1');
        gradPending.addColorStop(1, '#4f46e5');

        const glassTooltip = {
            backgroundColor: 'rgba(15, 23, 42, 0.92)',
            titleColor: '#ffffff',
            bodyColor: '#e2e8f0',
            borderColor: 'rgba(255, 255, 255, 0.12)',
            borderWidth: 1,
            padding: 12,
            cornerRadius: 10,
            boxPadding: 6,
            usePointStyle: true,
            titleFont: { family: 'Inter, sans-serif', weight: '700', size: 12 },
            bodyFont: { family: 'Inter, sans-serif', size: 12 }
        };

        charts.conversion = new Chart(canvas, {
            type: 'doughnut',
            data: {
                labels: ['Ganhos', 'Perdidos', 'Em Aberto'],
                datasets: [{
                    data: [won, lost, pending],
                    backgroundColor: [gradWon, gradLost, gradPending],
                    borderWidth: 0,
                    hoverOffset: 6,
                    borderRadius: 4
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '74%',
                plugins: {
                    tooltip: glassTooltip,
                    legend: {
                        position: 'right',
                        labels: {
                            color: '#64748b',
                            font: { family: 'Inter, sans-serif', weight: 600, size: 11 },
                            usePointStyle: true,
                            padding: 16
                        }
                    }
                }
            },
            plugins: [{
                id: 'textCenter',
                beforeDraw: function (chart) {
                    if (total === 0) return;
                    var width = chart.width,
                        height = chart.height,
                        ctx = chart.ctx;

                    ctx.restore();
                    var fontSize = (height / 114).toFixed(2);
                    ctx.font = "800 " + fontSize + "em Inter, sans-serif";
                    ctx.textBaseline = "middle";

                    const isDark = document.body.classList.contains("dark") ||
                        document.documentElement.getAttribute("data-theme") === "dark";
                    ctx.fillStyle = isDark ? "#f8fafc" : "#1e293b";

                    var convRate = Math.round((won / total) * 100);
                    var text = convRate + "%",
                        textX = Math.round((chart.chartArea.left + chart.chartArea.right - ctx.measureText(text).width) / 2),
                        textY = chart.chartArea.top + (chart.chartArea.bottom - chart.chartArea.top) / 2;

                    ctx.fillText(text, textX, textY);
                    ctx.save();
                }
            }]
        });
    },

    // ===========================================================================
    // LEADS POR SEGMENTO (CHART.JS POLAR AREA)
    // ===========================================================================
    renderSegmentBreakdown(leads) {
        const canvas = document.getElementById("chart-segments");
        if (!canvas) return;

        if (typeof Chart !== 'undefined' && Chart.getChart) { const ex = Chart.getChart(canvas); if (ex) ex.destroy(); } if (charts.segments) { charts.segments.destroy(); }

        const segMap = {};
        leads.forEach(l => {
            if (!segMap[l.segment]) segMap[l.segment] = 0;
            segMap[l.segment]++;
        });

        const sorted = Object.entries(segMap).sort((a, b) => b[1] - a[1]).slice(0, 6);
        const labels = sorted.map(s => s[0]);
        const data = sorted.map(s => s[1]);
        const colors = [
            'rgba(99, 102, 241, 0.85)',
            'rgba(139, 92, 246, 0.85)',
            'rgba(245, 158, 11, 0.85)',
            'rgba(16, 185, 129, 0.85)',
            'rgba(249, 115, 22, 0.85)',
            'rgba(239, 68, 68, 0.85)'
        ];

        const glassTooltip = {
            backgroundColor: 'rgba(15, 23, 42, 0.92)',
            titleColor: '#ffffff',
            bodyColor: '#e2e8f0',
            borderColor: 'rgba(255, 255, 255, 0.12)',
            borderWidth: 1,
            padding: 12,
            cornerRadius: 10,
            boxPadding: 6,
            usePointStyle: true,
            titleFont: { family: 'Inter, sans-serif', weight: '700', size: 12 },
            bodyFont: { family: 'Inter, sans-serif', size: 12 }
        };

        charts.segments = new Chart(canvas, {
            type: 'polarArea',
            data: {
                labels: labels,
                datasets: [{
                    data: data,
                    backgroundColor: colors,
                    borderWidth: 1.5,
                    borderColor: 'var(--bg-surface)'
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    tooltip: glassTooltip,
                    legend: {
                        position: 'right',
                        labels: {
                            color: '#64748b',
                            font: { family: 'Inter, sans-serif', size: 11, weight: 600 },
                            usePointStyle: true,
                            padding: 12
                        }
                    }
                },
                scales: {
                    r: {
                        ticks: { display: false },
                        grid: { color: 'rgba(148, 163, 184, 0.08)' }
                    }
                }
            }
        });
    },

    // ===========================================================================
    // ORIGEM DOS LEADS (CHART.JS DOUGHNUT)
    // ===========================================================================
    renderSourcesChart(leads) {
        const canvas = document.getElementById("chart-sources");
        if (!canvas) return;

        if (typeof Chart !== 'undefined' && Chart.getChart) { const ex = Chart.getChart(canvas); if (ex) ex.destroy(); } if (charts.sources) { charts.sources.destroy(); }

        const srcMap = {};
        leads.forEach(l => {
            const src = l.source || "Outbound";
            if (!srcMap[src]) srcMap[src] = 0;
            srcMap[src]++;
        });

        const labels = Object.keys(srcMap);
        const data = Object.values(srcMap);

        const ctx = canvas.getContext('2d');
        const colors = [
            '#6366f1',
            '#8b5cf6',
            '#06b6d4',
            '#10b981',
            '#f59e0b',
            '#ef4444'
        ];

        const gradients = colors.map((col) => {
            const grad = ctx.createLinearGradient(0, 0, 0, 200);
            grad.addColorStop(0, col);
            grad.addColorStop(1, col + '88');
            return grad;
        });

        const glassTooltip = {
            backgroundColor: 'rgba(15, 23, 42, 0.92)',
            titleColor: '#ffffff',
            bodyColor: '#e2e8f0',
            borderColor: 'rgba(255, 255, 255, 0.12)',
            borderWidth: 1,
            padding: 12,
            cornerRadius: 10,
            boxPadding: 6,
            usePointStyle: true,
            titleFont: { family: 'Inter, sans-serif', weight: '700', size: 12 },
            bodyFont: { family: 'Inter, sans-serif', size: 12 }
        };

        charts.sources = new Chart(canvas, {
            type: 'doughnut',
            data: {
                labels: labels,
                datasets: [{
                    data: data,
                    backgroundColor: gradients,
                    borderWidth: 0,
                    hoverOffset: 6,
                    borderRadius: 4
                }]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                cutout: '72%',
                plugins: {
                    tooltip: glassTooltip,
                    legend: {
                        position: 'right',
                        labels: {
                            color: '#64748b',
                            font: { family: 'Inter, sans-serif', size: 11, weight: 600 },
                            usePointStyle: true,
                            padding: 12
                        }
                    }
                }
            }
        });
    },

    // ===========================================================================
    // RANKING DE VENDEDORES
    // ===========================================================================
    renderVendorRanking(proposals) {
        const container = document.getElementById("chart-ranking");
        if (!container) return;

        const users = Store.getUsers();
        const sellers = users.filter(u => {
            if (!u || u.status !== "active") return false;
            if (u.role === "system" || u.id === "usr_meta_config" || (u.email && u.email.includes("config@"))) return false;
            if (u.name && (u.name.trim().startsWith("{") || u.name.trim().startsWith("["))) return false;
            const role = (u.role || "").toLowerCase();
            return role === "seller" || role === "vendedor";
        });
        const leads = Store.getLeads();

        const ranking = sellers.map(u => {
            const myProps = proposals.filter(p => p.createdBy === u.email);
            const won = myProps.filter(p => ["Ganho", "Aguardando Agendamento", "Agendada"].includes(p.status)).length;
            const revenue = myProps.filter(p => ["Ganho", "Aguardando Agendamento", "Agendada"].includes(p.status)).reduce((s, p) => s + (p.value || 0), 0);
            const convRate = myProps.length > 0 ? Math.round((won / myProps.length) * 100) : 0;

            // Leads gerados pelo vendedor (criados ou atribuídos)
            const sellerLeads = leads.filter(l => l.createdBy === u.email || l.owner === u.email);
            const leadsCount = sellerLeads.length;
            const leadsQualified = sellerLeads.filter(l => l.stage !== "Lead Novo" && l.stage !== "Contato").length;

            // Interações / WhatsApp realizadas pelo vendedor
            const waCount = leads.reduce((total, lead) => {
                const myWa = (lead.interactions || []).filter(int => int.userEmail === u.email).length;
                return total + myWa;
            }, 0);

            // Fórmula de pontuação unificada (Score XP):
            // 50 pts por lead cadastrado + 30 pts por lead qualificado + 10 pts por interação + 100 pts por proposta + 500 pts por ganho + receita
            const score = (leadsCount * 50) + (leadsQualified * 30) + (waCount * 10) + (myProps.length * 100) + (won * 500) + revenue;

            return { ...u, totalProposals: myProps.length, won, revenue, convRate, leadsCount, score, waCount };
        }).sort((a, b) => b.score - a.score || b.revenue - a.revenue);

        const fmt = v => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);
        const medals = ["🥇", "🥈", "🥉"];

        if (ranking.length === 0) {
            container.innerHTML = `<p style="color: var(--text-muted); font-size: 13px; text-align: center; padding: 20px 0;">Nenhum vendedor cadastrado.</p>`;
            return;
        }

        container.innerHTML = ranking.map((r, i) => `
            <div onclick="window.location.hash = '#team'" style="display: flex; align-items: center; gap: 14px; padding: 12px 14px; background: var(--bg-app); border: 1px solid var(--border-color); border-radius: var(--radius-md); margin-bottom: 10px; cursor: pointer; transition: all var(--transition-fast);" onmouseover="this.style.transform='translateY(-2px)'" onmouseout="this.style.transform='none'">
                <div style="font-size: 22px; width: 32px; text-align: center; flex-shrink: 0;">${medals[i] || `#${i + 1}`}</div>
                <div class="user-avatar" style="width: 38px; height: 38px; font-size: 13px; flex-shrink: 0;">${r.avatar || r.name.substring(0, 2).toUpperCase()}</div>
                <div style="flex-grow: 1; min-width: 0;">
                    <div style="display: flex; align-items: center; gap: 6px;">
                        <span style="font-weight: 700; font-size: 13px; color: var(--text-primary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${r.name}</span>
                        <span class="badge" style="background: rgba(99,102,241,0.12); color:#6366f1; border: 1px solid rgba(99,102,241,0.2); font-size: 10px; padding: 1px 5px; font-weight: 700;">⭐ ${Math.round(r.score).toLocaleString('pt-BR')} pts</span>
                    </div>
                    <div style="font-size: 11px; color: var(--text-muted); margin-top: 2px;">🎯 ${r.leadsCount} lead${r.leadsCount !== 1 ? 's' : ''} · 📝 ${r.totalProposals} prop. · ✅ ${r.won} ganhos · ${r.convRate}% conv.</div>
                </div>
                <div style="text-align: right; flex-shrink: 0;">
                    <div style="font-weight: 800; font-size: 14px; color: var(--success);">${fmt(r.revenue)}</div>
                    <div style="font-size: 10px; color: var(--text-muted);">receita gerada</div>
                </div>
            </div>
        `).join("");
    },

    // ===========================================================================
    // ATIVIDADE RECENTE (FEED)
    // ===========================================================================
    renderRecentActivity(leads, proposals) {
        const container = document.getElementById("dash-activity-feed");
        if (!container) return;

        const events = [];
        const users = Store.getUsers() || [];
        const userMap = new Map();
        users.forEach(u => {
            if (u.email) userMap.set(u.email.toLowerCase().trim(), u);
        });

        // 1. ACESSOS DE USUÁRIOS AO SISTEMA (Login & Atividade Recente nos últimos minutos)
        const now = new Date();
        users.forEach(u => {
            if (!u.lastLoginAt) return;
            const loginDate = new Date(u.lastLoginAt);
            if (isNaN(loginDate.getTime())) return;

            const diffMinutes = Math.floor((now - loginDate) / (1000 * 60));
            // Destaca acessos recentes (últimos 60 min têm selo especial, mas lista os últimos logins de todos)
            const isOnlineNow = diffMinutes <= 2;
            const isRecent = diffMinutes <= 15;

            const roleBadge = u.role === "admin" ? "Administrador" : (u.role === "manager" || u.role === "gerente" ? "Gerente" : "Vendedor");

            let statusTag = "";
            if (isOnlineNow) {
                statusTag = `<span style="display: inline-flex; align-items: center; gap: 4px; font-size: 10px; font-weight: 800; background: rgba(16, 185, 129, 0.15); color: #059669; padding: 2px 7px; border-radius: 99px; margin-left: 6px;"><span style="width: 6px; height: 6px; border-radius: 50%; background: #10b981; animation: pulse 1.5s infinite;"></span> ONLINE AGORA</span>`;
            } else if (isRecent) {
                statusTag = `<span style="display: inline-flex; align-items: center; gap: 4px; font-size: 10px; font-weight: 700; background: rgba(59, 130, 246, 0.12); color: #2563eb; padding: 2px 7px; border-radius: 99px; margin-left: 6px;">Ativo há ${diffMinutes} min</span>`;
            }

            events.push({
                type: "access",
                timestamp: loginDate,
                icon: "👤",
                avatar: u.avatar || (u.name ? u.name.substring(0, 2).toUpperCase() : "US"),
                text: `<strong>${u.name || u.email}</strong> acessou o sistema ${statusTag}`,
                sub: `${roleBadge} • ${u.email}`,
                color: isOnlineNow ? "#10b981" : (isRecent ? "#3b82f6" : "var(--text-muted)"),
                isOnline: isOnlineNow
            });
        });

        // 2. MUDANÇAS DE ESTÁGIO DOS LEADS
        leads.forEach(lead => {
            if (lead.stageHistory && lead.stageHistory.length > 0) {
                const last = [...lead.stageHistory].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))[0];
                const author = userMap.get((last.userEmail || "").toLowerCase().trim())?.name || last.userEmail;
                events.push({
                    type: "lead",
                    timestamp: new Date(last.timestamp),
                    leadId: lead.id,
                    icon: "🔄",
                    text: `<strong>${lead.company}</strong> movido para <strong>${lead.stage}</strong>`,
                    sub: author ? `Por ${author}` : last.userEmail,
                    color: "var(--primary)"
                });
            }
        });

        // 3. PROPOSTAS CRIADAS / FECHADAS / PERDIDAS
        proposals.forEach(p => {
            const lead = leads.find(l => l.company === p.company);
            const leadId = lead ? lead.id : null;
            const seller = p.seller || p.createdBy || (p.authorEmail ? (userMap.get(p.authorEmail.toLowerCase())?.name || p.authorEmail) : "Comercial");

            events.push({
                type: "proposal",
                timestamp: new Date(p.createdAt),
                leadId,
                icon: "📝",
                text: `Proposta enviada para <strong>${p.company}</strong>`,
                sub: `${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(p.value)} • ${seller}`,
                color: "var(--primary)"
            });

            if (p.closedAt && ["Ganho", "Aguardando Agendamento", "Agendada", "fechado"].includes(p.status)) {
                events.push({
                    type: "proposal",
                    timestamp: new Date(p.closedAt),
                    leadId,
                    icon: "✅",
                    text: `Venda fechada com <strong>${p.company}</strong>`,
                    sub: `+${new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(p.value)} • ${seller}`,
                    color: "var(--success)"
                });
            }

            if (p.closedAt && (p.status === "Perdido" || p.status === "perdida")) {
                events.push({
                    type: "proposal",
                    timestamp: new Date(p.closedAt),
                    leadId,
                    icon: "❌",
                    text: `Perda registrada — <strong>${p.company}</strong>`,
                    sub: `${p.lossReason || "Sem motivo informado"} • ${seller}`,
                    color: "var(--danger)"
                });
            }
        });

        // Filtragem por Pílula (Todos / Acessos / Vendas & Leads)
        const activeFilter = this._activityFilter || "all";
        let filteredEvents = events;
        if (activeFilter === "access") {
            filteredEvents = events.filter(e => e.type === "access");
        } else if (activeFilter === "commercial") {
            filteredEvents = events.filter(e => e.type === "lead" || e.type === "proposal");
        }

        const sorted = filteredEvents.sort((a, b) => b.timestamp - a.timestamp).slice(0, 10);

        if (sorted.length === 0) {
            container.innerHTML = `<p style="color: var(--text-muted); font-size: 13px; text-align: center; padding: 24px 0;">Nenhuma atividade recente encontrada com o filtro selecionado.</p>`;
            return;
        }

        const fmtDate = d => {
            const timeAgoStr = typeof formatTimeAgo === "function" ? formatTimeAgo(d) : "";
            const exactTime = d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
            const dayMonth = d.toLocaleDateString("pt-BR", { day: "2-digit", month: "short" });
            return `${timeAgoStr ? `<span style="color:var(--text-primary); font-weight:700;">${timeAgoStr}</span><br>` : ''}${dayMonth}, ${exactTime}`;
        };

        container.innerHTML = sorted.map(ev => `
            <div ${ev.leadId ? `onclick="window.location.hash = '#crm'; setTimeout(() => import('./crm.js').then(m => m.CRM.openLeadDrawer('${ev.leadId}')), 100);"` : ''} style="display: flex; align-items: flex-start; gap: 12px; padding: 11px 0; border-bottom: 1px solid var(--border-color); ${ev.leadId ? 'cursor: pointer; transition: transform var(--transition-fast);' : ''}" ${ev.leadId ? 'onmouseover="this.style.transform=\'translateX(4px)\'" onmouseout="this.style.transform=\'none\'"' : ''}>
                <div style="font-size: 18px; flex-shrink: 0; width: 36px; height: 36px; border-radius: 10px; background: ${ev.type === 'access' ? 'rgba(99,102,241,0.08)' : 'rgba(0,0,0,0.04)'}; display: flex; align-items: center; justify-content: center;">
                    ${ev.avatar ? `<span style="font-size: 12px; font-weight: 800; color: ${ev.isOnline ? '#059669' : 'var(--primary)'};">${ev.avatar}</span>` : ev.icon}
                </div>
                <div style="flex-grow: 1; min-width: 0;">
                    <div style="font-size: 13px; color: var(--text-primary); line-height: 1.45;">${ev.text}</div>
                    <div style="font-size: 11px; color: ${ev.color}; font-weight: 600; margin-top: 2px;">${ev.sub}</div>
                </div>
                <div style="font-size: 10.5px; color: var(--text-muted); flex-shrink: 0; text-align: right; line-height: 1.3; margin-top: 2px;">
                    ${fmtDate(ev.timestamp)}
                </div>
            </div>
        `).join("");
    },

    // ===========================================================================
    // CHART: EVOLUÇÃO DE TAREFAS DA SEMANA (SELLER DASHBOARD)
    // ===========================================================================
    renderTasksWeekChart() {
        const weekCanvas = document.getElementById("chart-tasks-week");
        const donutCanvas = document.getElementById("chart-tasks-donut");
        const pctLabel = document.getElementById("task-pct-value");
        if (!weekCanvas) return;

        const session = JSON.parse(sessionStorage.getItem("comercial_session") || localStorage.getItem("comercial_session") || "null");
        if (!session) return;

        const userEmail = session.email;
        const storageKey = `seller_tasks_${userEmail}`;
        const allTasks = JSON.parse(localStorage.getItem(storageKey) || "[]");

        // Build last 7 days data
        const days = [];
        for (let i = 6; i >= 0; i--) {
            const d = new Date();
            d.setDate(d.getDate() - i);
            const label = d.toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit" });
            const dateStr = d.toLocaleDateString("pt-BR");
            const dayTasks = allTasks.filter(t => t.date === dateStr);
            days.push({
                label,
                total: dayTasks.length,
                done: dayTasks.filter(t => t.done).length,
                isToday: i === 0
            });
        }

        // Week bar chart
        if (typeof Chart !== 'undefined' && Chart.getChart) { const ex = Chart.getChart(weekCanvas); if (ex) ex.destroy(); } if (charts.tasksWeek) charts.tasksWeek.destroy();
        charts.tasksWeek = new Chart(weekCanvas, {
            type: "bar",
            data: {
                labels: days.map(d => d.label),
                datasets: [
                    {
                        label: "Concluídas",
                        data: days.map(d => d.done),
                        backgroundColor: days.map(d => d.isToday ? "#10b981" : "rgba(16,185,129,0.6)"),
                        borderRadius: 5,
                        borderSkipped: false,
                        order: 1
                    },
                    {
                        label: "Pendentes",
                        data: days.map(d => Math.max(0, d.total - d.done)),
                        backgroundColor: days.map(d => d.isToday ? "#e2e8f0" : "rgba(226,232,240,0.5)"),
                        borderRadius: 5,
                        borderSkipped: false,
                        order: 2
                    }
                ]
            },
            options: {
                responsive: true,
                maintainAspectRatio: false,
                plugins: {
                    legend: { display: false },
                    tooltip: {
                        callbacks: {
                            label: ctx => `${ctx.dataset.label}: ${ctx.raw}`
                        }
                    }
                },
                scales: {
                    x: {
                        stacked: true,
                        grid: { display: false },
                        ticks: { color: "#64748b", font: { size: 11 } }
                    },
                    y: {
                        stacked: true,
                        display: false,
                        grid: { display: false }
                    }
                }
            }
        });

        // Today's donut
        const today = days[days.length - 1];
        const donePct = today.total > 0 ? Math.round((today.done / today.total) * 100) : 0;
        if (pctLabel) pctLabel.textContent = `${donePct}%`;

        if (donutCanvas) {
            if (typeof Chart !== 'undefined' && Chart.getChart) { const ex = Chart.getChart(donutCanvas); if (ex) ex.destroy(); } if (charts.tasksDonut) charts.tasksDonut.destroy();
            charts.tasksDonut = new Chart(donutCanvas, {
                type: "doughnut",
                data: {
                    datasets: [{
                        data: [today.done, Math.max(0, today.total - today.done)],
                        backgroundColor: ["#10b981", "#e2e8f0"],
                        borderWidth: 0,
                        hoverOffset: 2
                    }]
                },
                options: {
                    responsive: false,
                    cutout: "72%",
                    plugins: { legend: { display: false }, tooltip: { enabled: false } }
                }
            });
        }
    },

    setupAdminTaskManager() {
        const viewSeller = document.getElementById("admin-task-view-seller");
        const selectSeller = document.getElementById("admin-task-seller-select");
        const inputTask = document.getElementById("admin-task-input");
        const prioritySelect = document.getElementById("admin-task-priority");
        const btnAssign = document.getElementById("btn-admin-assign-task");
        const adminTaskList = document.getElementById("admin-task-list");

        if (!selectSeller || !viewSeller) return;

        // Popular selects com todos os membros ativos da equipe
        const populateSellerSelects = () => {
            const currentSelected = selectSeller.value;
            const currentView = viewSeller.value;

            const teamMembers = Store.getUsers().filter(u => {
                if (!u || u.status !== "active") return false;
                if (u.role === "system" || u.id === "usr_meta_config" || (u.email && u.email.includes("config@"))) return false;
                if (u.name && (u.name.trim().startsWith("{") || u.name.trim().startsWith("["))) return false;
                return true;
            });

            // Ordenar por nome
            teamMembers.sort((a, b) => (a.name || "").localeCompare(b.name || ""));

            selectSeller.innerHTML = `<option value="">Selecione o vendedor / responsável...</option>`;
            viewSeller.innerHTML = `<option value="">Ver tarefas de...</option>`;

            teamMembers.forEach(s => {
                let roleBadge = "";
                const r = (s.role || "").toLowerCase();
                if (r === "seller" || r === "vendedor") roleBadge = " (Vendedor)";
                else if (r === "admin" || r === "administrador") roleBadge = " (Admin)";
                else if (r === "gerente" || r === "manager") roleBadge = " (Gerente)";
                else if (r) roleBadge = ` (${s.role})`;

                const label = `${s.name || s.email}${roleBadge}`;
                selectSeller.add(new Option(label, s.email));
                viewSeller.add(new Option(label, s.email));
            });

            if (currentSelected && teamMembers.some(m => m.email === currentSelected)) {
                selectSeller.value = currentSelected;
            }
            if (currentView && teamMembers.some(m => m.email === currentView)) {
                viewSeller.value = currentView;
            }
        };

        populateSellerSelects();

        // Conectar botões de sugestões rápidas (Chips)
        document.querySelectorAll(".btn-task-preset-chip").forEach(chip => {
            chip.onclick = () => {
                const taskText = chip.getAttribute("data-task");
                if (taskText && inputTask) {
                    inputTask.value = taskText;
                    inputTask.focus();
                    chip.style.transform = "scale(0.95)";
                    setTimeout(() => { chip.style.transform = ""; }, 150);
                }
            };
        });

        // Suporte à tecla Enter para atribuir rapidamente
        if (inputTask) {
            inputTask.onkeydown = (e) => {
                if (e.key === "Enter") {
                    e.preventDefault();
                    if (btnAssign) btnAssign.click();
                }
            };
        }

        // Ao mudar o vendedor no cadastro, atualiza também a visualização
        selectSeller.onchange = () => {
            if (selectSeller.value) {
                viewSeller.value = selectSeller.value;
                renderAssignedTasks();
            }
        };

        const renderAssignedTasks = () => {
            const email = viewSeller.value;
            if (!email) {
                adminTaskList.innerHTML = `<p style="color: var(--text-muted); font-size: 13px; text-align: center; padding: 12px 0;">Selecione um vendedor acima para ver as tarefas atribuídas.</p>`;
                return;
            }

            const today = new Date().toLocaleDateString("pt-BR");
            const allTasks = Store.getTasks(email);
            const tasks = allTasks.filter(t => t.date === today);

            if (tasks.length === 0) {
                adminTaskList.innerHTML = `<p style="color: var(--text-muted); font-size: 13px; text-align: center; padding: 12px 0;">Nenhuma tarefa atribuída hoje para este vendedor.</p>`;
                return;
            }

            const priorityBadge = p => {
                if (p === "high") return `<span style="background: rgba(220,38,38,0.1); color: #dc2626; padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 700; margin-right: 6px;">ALTA</span>`;
                if (p === "low") return `<span style="background: rgba(22,163,74,0.1); color: #16a34a; padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 700; margin-right: 6px;">BAIXA</span>`;
                return `<span style="background: rgba(234,179,8,0.1); color: #ca8a04; padding: 2px 6px; border-radius: 4px; font-size: 10px; font-weight: 700; margin-right: 6px;">NORMAL</span>`;
            };

            adminTaskList.innerHTML = tasks.map((t) => `
                <div style="display: flex; align-items: center; justify-content: space-between; padding: 8px 12px; border-radius: 8px; background: var(--bg-surface); border: 1px solid var(--border-color); ${t.done ? 'opacity: 0.6;' : ''}">
                    <div style="font-size: 13px; color: var(--text-primary);">
                        ${priorityBadge(t.priority)}
                        ${t.assignedBy && t.assignedBy !== email ? `<span style="font-size: 10px; color: var(--primary); font-weight: 600; border: 1px solid var(--primary); padding: 1px 4px; border-radius: 4px; margin-right: 6px;">GESTOR</span> ` : ''}
                        <span style="${t.done ? 'text-decoration: line-through;' : ''}">${t.text}</span>
                    </div>
                    <div style="display: flex; align-items: center; gap: 8px;">
                        <span style="font-size: 11px; font-weight: 700; color: ${t.done ? 'var(--success)' : 'var(--text-muted)'}">${t.done ? 'Concluída ✅' : 'Pendente ⏳'}</span>
                        <button class="delete-task-btn" data-email="${email}" data-id="${t.id || t.text}" style="background: none; border: none; cursor: pointer; color: #dc2626; padding: 4px; display: flex; align-items: center;">
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="3 6 5 6 21 6"/><path d="M19 6l-1 14a2 2 0 0 1-2 2H8a2 2 0 0 1-2-2L5 6"/></svg>
                        </button>
                    </div>
                </div>
            `).join("");

            // Evento excluir
            adminTaskList.querySelectorAll(".delete-task-btn").forEach(btn => {
                btn.onclick = () => {
                    const mail = btn.getAttribute("data-email");
                    const taskId = btn.getAttribute("data-id");
                    let list = Store.getTasks(mail);
                    list = list.filter(t => (t.id !== taskId && t.text !== taskId));
                    Promise.resolve(Store.saveTasks(mail, list)).then(() => {
                        renderAssignedTasks();
                        window.dispatchEvent(new Event("storage"));
                        if (typeof Toast !== "undefined") Toast.show("Tarefa removida com sucesso.", "info");
                    });
                };
            });
        };

        viewSeller.onchange = renderAssignedTasks;

        btnAssign.onclick = () => {
            const targetSeller = selectSeller.value;
            const text = inputTask ? inputTask.value.trim() : "";
            const priority = prioritySelect ? prioritySelect.value : "normal";

            if (!targetSeller) {
                selectSeller.focus();
                selectSeller.style.borderColor = "#ef4444";
                setTimeout(() => { selectSeller.style.borderColor = ""; }, 2500);
                if (typeof Toast !== "undefined") Toast.show("Por favor, selecione quem receberá a tarefa.", "warning");
                else alert("Por favor, selecione quem receberá a tarefa.");
                return;
            }
            if (!text) {
                if (inputTask) {
                    inputTask.focus();
                    inputTask.style.borderColor = "#ef4444";
                    setTimeout(() => { inputTask.style.borderColor = ""; }, 2500);
                }
                if (typeof Toast !== "undefined") Toast.show("Digite a tarefa ou clique em uma das sugestões rápidas.", "warning");
                else alert("Digite a tarefa ou clique em uma das sugestões rápidas.");
                return;
            }

            const today = new Date().toLocaleDateString("pt-BR");
            const tasks = Store.getTasks(targetSeller);

            tasks.push({
                id: `task_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
                text,
                done: false,
                date: today,
                priority,
                assignedBy: Auth.getCurrentUser()?.email || "gestao@vellia.com"
            });

            Promise.resolve(Store.saveTasks(targetSeller, tasks)).then(() => {
                if (inputTask) inputTask.value = "";
                window.dispatchEvent(new Event("storage"));
                window.dispatchEvent(new CustomEvent("vellia:tasksChanged"));
                viewSeller.value = targetSeller;
                renderAssignedTasks();
                if (typeof Toast !== "undefined") Toast.show("Tarefa atribuída com sucesso!", "success");
            }).catch(err => {
                console.error("Erro ao salvar tarefa:", err);
            });
        };

        // Recarregar lista de membros caso os usuários sejam atualizados em segundo plano
        window.addEventListener("vellia:userUpdated", populateSellerSelects);

        if (!window._adminTasksListenerBound) {
            const handleAdminTasksUpdate = () => {
                const viewSel = document.getElementById("admin-task-view-seller");
                if (viewSel && viewSel.value) {
                    renderAssignedTasks();
                }
                import('./dashboard.js').then(m => {
                    if (m.Dashboard && typeof m.Dashboard.renderTasksWeekChart === 'function') {
                        m.Dashboard.renderTasksWeekChart();
                    }
                });
            };
            window.addEventListener("storage", handleAdminTasksUpdate);
            window.addEventListener("vellia:tasksChanged", handleAdminTasksUpdate);
            window._adminTasksListenerBound = true;
        }
    },

    // ===========================================================================
    // REGISTRO & MONITOR DE ATIVIDADES EM TEMPO REAL (VENDEDORES & ADM)
    // ===========================================================================
    getLiveActivities() {
        try {
            return JSON.parse(localStorage.getItem("vellia_live_activities") || "[]");
        } catch (e) {
            return [];
        }
    },

    saveLiveActivities(list, broadcast = true) {
        localStorage.setItem("vellia_live_activities", JSON.stringify(list));
        if (broadcast) {
            window.dispatchEvent(new CustomEvent("vellia:liveTasksChanged"));
            if (this._liveBus) {
                try {
                    this._liveBus.postMessage({ type: "LIVE_ACTIVITIES_CHANGED", timestamp: Date.now() });
                } catch (e) { }
            }
        }
    },

    parseTaskToActivity(task) {
        if (!task || !task.text || !task.text.includes("[ATIVIDADE_EXTRA]")) return null;
        try {
            const raw = task.text.replace("[ATIVIDADE_EXTRA]", "").trim();
            // Formato estruturado com pipes: "|atividade|dur|startedAt|status|actualMinutes"
            if (raw.startsWith("|")) {
                const parts = raw.split("|").map(p => p.trim());
                return {
                    id: task.id,
                    sellerEmail: task.owner,
                    sellerName: task.assignedBy || task.owner,
                    workspace: task.workspace || "Veeluen Solutions",
                    activity: parts[1] || "Atividade Extra",
                    durationMinutes: parseInt(parts[2]) || 30,
                    startedAt: parts[3] || new Date().toISOString(),
                    expectedEndAt: new Date(new Date(parts[3] || Date.now()).getTime() + (parseInt(parts[2]) || 30) * 60000).toISOString(),
                    status: parts[4] || (task.done ? "completed" : "in_progress"),
                    completedAt: task.done ? new Date().toISOString() : null,
                    actualMinutes: parts[5] ? parseInt(parts[5]) : null,
                    date: task.date || new Date().toLocaleDateString("pt-BR")
                };
            }
            // Formato amigável fallback: "Atividade (30 min)"
            const durMatch = raw.match(/\((\d+)\s*min\)/i);
            const dur = durMatch ? parseInt(durMatch[1]) : 30;
            const cleanText = raw.replace(/\(\d+\s*min\)/i, "").replace("Concluída em", "").trim();
            return {
                id: task.id,
                sellerEmail: task.owner,
                sellerName: task.assignedBy || task.owner,
                workspace: task.workspace || "Veeluen Solutions",
                activity: cleanText || "Atividade Extra",
                durationMinutes: dur,
                startedAt: new Date().toISOString(),
                expectedEndAt: new Date(Date.now() + dur * 60000).toISOString(),
                status: task.done ? "completed" : "in_progress",
                completedAt: task.done ? new Date().toISOString() : null,
                actualMinutes: task.done ? dur : null,
                date: task.date || new Date().toLocaleDateString("pt-BR")
            };
        } catch (e) {
            return null;
        }
    },

    async syncLiveActivitiesFromCloud() {
        try {
            const SUPABASE_URL = "https://ogrbsonpkiamoytxjshg.supabase.co";
            const SUPABASE_KEY = "sb_publishable_Wi3eKJi5uyEzqihEDF6Eaw_-i0zcHe7";
            const res = await fetch(`${SUPABASE_URL}/rest/v1/comercial_tasks?text=like.*%5BATIVIDADE_EXTRA%5D*&order=id.desc&limit=100`, {
                headers: {
                    "apikey": SUPABASE_KEY,
                    "Authorization": `Bearer ${SUPABASE_KEY}`
                }
            });
            if (!res.ok) return;
            const remoteTasks = await res.json();
            if (!Array.isArray(remoteTasks)) return;

            let localList = this.getLiveActivities();
            let changed = false;

            remoteTasks.forEach(rt => {
                const parsed = this.parseTaskToActivity(rt);
                if (!parsed) return;
                const idx = localList.findIndex(a => a.id === parsed.id);
                if (idx === -1) {
                    localList.unshift(parsed);
                    changed = true;
                } else {
                    const curr = localList[idx];
                    if (curr.status !== parsed.status || curr.actualMinutes !== parsed.actualMinutes) {
                        localList[idx] = { ...curr, ...parsed };
                        changed = true;
                    }
                }
            });

            if (changed) {
                this.saveLiveActivities(localList, false);
            }
            // Sempre re-renderizar o monitor após o sync em nuvem para garantir exibição em navegadores novos
            this.renderLiveTasksMonitor();
            if (changed) {
                this.renderManagerDailyProductivity(false);
            }
        } catch (e) {
            // Silencioso em caso de offline
        }
    },

    handleIncomingRealtimeTask(task, type) {
        if (!task || !task.text || !task.text.includes("[ATIVIDADE_EXTRA]")) return;
        const parsed = this.parseTaskToActivity(task);
        if (!parsed) return;

        let localList = this.getLiveActivities();
        const idx = localList.findIndex(a => a.id === parsed.id);

        if (type === "DELETE" || type === "DELETE_ROW") {
            if (idx !== -1) {
                localList.splice(idx, 1);
                this.saveLiveActivities(localList);
                this.renderLiveTasksMonitor();
            }
            return;
        }

        if (idx === -1) {
            localList.unshift(parsed);
        } else {
            localList[idx] = { ...localList[idx], ...parsed };
        }
        this.saveLiveActivities(localList);
        this.renderLiveTasksMonitor();
    },

    openAssignActivityModal(sellerEmail, sellerName) {
        const oldModal = document.getElementById("vellia-assign-activity-modal-overlay");
        if (oldModal) oldModal.remove();

        const initials = ((sellerName || sellerEmail || "VD").substring(0, 2)).toUpperCase();

        const overlay = document.createElement("div");
        overlay.id = "vellia-assign-activity-modal-overlay";
        overlay.style.cssText = `
            position: fixed; inset: 0; z-index: 10000;
            background: rgba(15, 23, 42, 0.65);
            backdrop-filter: blur(6px);
            display: flex; align-items: center; justify-content: center;
            padding: 16px; animation: fadeIn 0.2s ease;
        `;

        const presets = [
            { text: "📞 Prospecção Ativa por Telefone", val: "Prospecção Ativa por Telefone", dur: 30 },
            { text: "💬 Follow-up WhatsApp com Leads", val: "Follow-up WhatsApp com Leads", dur: 30 },
            { text: "📝 Elaboração e Envio de Propostas", val: "Elaboração e Envio de Propostas", dur: 45 },
            { text: "👥 Reunião / Alinhamento Comercial", val: "Reunião / Alinhamento Comercial", dur: 30 },
            { text: "🚗 Visita Externa a Cliente", val: "Visita Externa a Cliente", dur: 60 },
            { text: "📊 Atualização e Higienização do CRM", val: "Atualização e Higienização do CRM", dur: 30 }
        ];

        overlay.innerHTML = `
            <div style="background: var(--bg-card, #ffffff); border: 1px solid var(--border-color, #e2e8f0); border-radius: 16px; width: 100%; max-width: 520px; box-shadow: 0 20px 50px rgba(0,0,0,0.25); overflow: hidden;">
                <!-- Cabeçalho -->
                <div style="padding: 18px 22px; border-bottom: 1px solid var(--border-color, #e2e8f0); display: flex; align-items: center; justify-content: space-between; background: var(--bg-surface, #f8fafc);">
                    <div style="display: flex; align-items: center; gap: 10px;">
                        <div style="width: 38px; height: 38px; border-radius: 10px; background: linear-gradient(135deg, #6366f1 0%, #4f46e5 100%); display: flex; align-items: center; justify-content: center; color: #fff; font-size: 18px; box-shadow: 0 4px 12px rgba(99,102,241,0.3);">
                            ⚡
                        </div>
                        <div>
                            <h4 style="margin: 0; font-size: 15.5px; font-weight: 800; color: var(--text-primary, #0f172a);">Atribuir Atividade em Tempo Real</h4>
                            <span style="font-size: 11.5px; color: var(--text-muted, #64748b);">A atividade entrará em execução no painel do vendedor imediatamente.</span>
                        </div>
                    </div>
                    <button id="btn-close-assign-modal" style="background: none; border: none; font-size: 20px; color: var(--text-muted); cursor: pointer; padding: 4px 8px; border-radius: 6px;">✕</button>
                </div>

                <!-- Conteúdo -->
                <div style="padding: 22px;">
                    <!-- Card do Vendedor Selecionado -->
                    <div style="display: flex; align-items: center; justify-content: space-between; padding: 10px 14px; background: var(--bg-body, #f1f5f9); border: 1px solid var(--border-color, #e2e8f0); border-radius: 10px; margin-bottom: 18px;">
                        <div style="display: flex; align-items: center; gap: 10px;">
                            <div style="width: 34px; height: 34px; border-radius: 50%; background: #6366f1; color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 12px;">
                                ${initials}
                            </div>
                            <div>
                                <div style="font-weight: 700; font-size: 13.5px; color: var(--text-primary);">${sellerName || sellerEmail}</div>
                                <div style="font-size: 11px; color: var(--text-muted);">${sellerEmail}</div>
                            </div>
                        </div>
                        <span style="font-size: 11px; font-weight: 700; color: #059669; background: rgba(16,185,129,0.12); padding: 3px 8px; border-radius: 20px; display: inline-flex; align-items: center; gap: 4px;">
                            <span class="live-pulse-indicator"></span> Disponível
                        </span>
                    </div>

                    <!-- Presets Rápidos -->
                    <div style="margin-bottom: 16px;">
                        <label style="font-size: 11.5px; font-weight: 700; text-transform: uppercase; color: var(--text-muted); display: block; margin-bottom: 8px; letter-spacing: 0.4px;">
                            Atividades Sugeridas (Clique para selecionar)
                        </label>
                        <div style="display: flex; flex-wrap: wrap; gap: 6px;">
                            ${presets.map(p => `
                                <button type="button" class="btn-assign-preset-chip" data-val="${p.val}" data-dur="${p.dur}" style="background: var(--bg-surface); border: 1px solid var(--border-color); color: var(--text-primary); padding: 6px 10px; border-radius: 8px; font-size: 11.5px; font-weight: 600; cursor: pointer; transition: all 0.15s ease;">
                                    ${p.text}
                                </button>
                            `).join("")}
                        </div>
                    </div>

                    <!-- Campo Descrição -->
                    <div style="margin-bottom: 18px;">
                        <label style="font-size: 12px; font-weight: 700; color: var(--text-primary); display: block; margin-bottom: 6px;">
                            O que o vendedor deve fazer agora? *
                        </label>
                        <textarea id="assign-activity-text" class="form-control" placeholder="Ex: Prospecção ativa de 20 clientes da lista de químicos..." style="width: 100%; min-height: 72px; padding: 10px 12px; font-size: 13px; border-radius: 8px; border: 1.5px solid var(--border-color); background: var(--bg-body); box-sizing: border-box; resize: vertical;" required></textarea>
                    </div>

                    <!-- Seletor de Duração -->
                    <div style="margin-bottom: 22px;">
                        <label style="font-size: 12px; font-weight: 700; color: var(--text-primary); display: block; margin-bottom: 6px;">
                            Duração prevista:
                        </label>
                        <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
                            <button type="button" class="btn-assign-dur" data-min="15" style="padding: 6px 12px; border-radius: 8px; border: 1px solid var(--border-color); background: var(--bg-surface); font-size: 12px; font-weight: 600; cursor: pointer;">15 min</button>
                            <button type="button" class="btn-assign-dur active" data-min="30" style="padding: 6px 12px; border-radius: 8px; border: 1.5px solid #6366f1; background: rgba(99,102,241,0.1); color: #6366f1; font-size: 12px; font-weight: 700; cursor: pointer;">30 min</button>
                            <button type="button" class="btn-assign-dur" data-min="45" style="padding: 6px 12px; border-radius: 8px; border: 1px solid var(--border-color); background: var(--bg-surface); font-size: 12px; font-weight: 600; cursor: pointer;">45 min</button>
                            <button type="button" class="btn-assign-dur" data-min="60" style="padding: 6px 12px; border-radius: 8px; border: 1px solid var(--border-color); background: var(--bg-surface); font-size: 12px; font-weight: 600; cursor: pointer;">1 hora</button>
                            <button type="button" class="btn-assign-dur" data-min="90" style="padding: 6px 12px; border-radius: 8px; border: 1px solid var(--border-color); background: var(--bg-surface); font-size: 12px; font-weight: 600; cursor: pointer;">1h 30m</button>
                            <button type="button" class="btn-assign-dur" data-min="120" style="padding: 6px 12px; border-radius: 8px; border: 1px solid var(--border-color); background: var(--bg-surface); font-size: 12px; font-weight: 600; cursor: pointer;">2 horas</button>
                            <div style="display: flex; align-items: center; gap: 4px; margin-left: 4px;">
                                <input type="number" id="assign-activity-custom-min" value="30" min="5" max="480" style="width: 50px; height: 32px; text-align: center; border: 1px solid var(--border-color); border-radius: 8px; background: var(--bg-surface); font-size: 12px; font-weight: 700; outline: none;">
                                <span style="font-size: 11px; color: var(--text-muted); font-weight: 600;">min</span>
                            </div>
                        </div>
                    </div>

                    <!-- Botões de Ação -->
                    <div style="display: flex; justify-content: flex-end; gap: 10px; border-top: 1px solid var(--border-color); padding-top: 16px;">
                        <button type="button" id="btn-cancel-assign-modal" class="btn btn-outline" style="padding: 9px 16px; font-size: 12.5px; border-radius: 8px;">Cancelar</button>
                        <button type="button" id="btn-submit-assign-activity" class="btn btn-primary" style="padding: 9px 20px; font-size: 13px; font-weight: 700; border-radius: 8px; display: inline-flex; align-items: center; gap: 6px; box-shadow: 0 4px 14px rgba(99,102,241,0.35);">
                            <span>Iniciar Atividade Agora</span>
                            <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polygon points="5 3 19 12 5 21 5 3"/></svg>
                        </button>
                    </div>
                </div>
            </div>
        `;

        document.body.appendChild(overlay);

        const textarea = overlay.querySelector("#assign-activity-text");
        const customMin = overlay.querySelector("#assign-activity-custom-min");

        // Eventos dos chips de presets
        overlay.querySelectorAll(".btn-assign-preset-chip").forEach(chip => {
            chip.addEventListener("click", () => {
                const val = chip.getAttribute("data-val");
                const dur = chip.getAttribute("data-dur");
                textarea.value = val;
                customMin.value = dur;

                overlay.querySelectorAll(".btn-assign-dur").forEach(b => {
                    if (b.getAttribute("data-min") === dur) {
                        b.classList.add("active");
                        b.style.borderColor = "#6366f1";
                        b.style.background = "rgba(99,102,241,0.1)";
                        b.style.color = "#6366f1";
                    } else {
                        b.classList.remove("active");
                        b.style.borderColor = "var(--border-color)";
                        b.style.background = "var(--bg-surface)";
                        b.style.color = "var(--text-primary)";
                    }
                });

                textarea.focus();
            });
        });

        // Eventos dos botões de duração
        overlay.querySelectorAll(".btn-assign-dur").forEach(btn => {
            btn.addEventListener("click", () => {
                const m = btn.getAttribute("data-min");
                customMin.value = m;
                overlay.querySelectorAll(".btn-assign-dur").forEach(b => {
                    b.classList.remove("active");
                    b.style.borderColor = "var(--border-color)";
                    b.style.background = "var(--bg-surface)";
                    b.style.color = "var(--text-primary)";
                });
                btn.classList.add("active");
                btn.style.borderColor = "#6366f1";
                btn.style.background = "rgba(99,102,241,0.1)";
                btn.style.color = "#6366f1";
            });
        });

        customMin.addEventListener("input", () => {
            const val = customMin.value;
            overlay.querySelectorAll(".btn-assign-dur").forEach(b => {
                if (b.getAttribute("data-min") === val) {
                    b.classList.add("active");
                    b.style.borderColor = "#6366f1";
                    b.style.background = "rgba(99,102,241,0.1)";
                    b.style.color = "#6366f1";
                } else {
                    b.classList.remove("active");
                    b.style.borderColor = "var(--border-color)";
                    b.style.background = "var(--bg-surface)";
                    b.style.color = "var(--text-primary)";
                }
            });
        });

        const closeModal = () => {
            overlay.remove();
        };

        overlay.querySelector("#btn-close-assign-modal").onclick = closeModal;
        overlay.querySelector("#btn-cancel-assign-modal").onclick = closeModal;
        overlay.addEventListener("click", (e) => {
            if (e.target === overlay) closeModal();
        });

        // Submeter atribuição
        overlay.querySelector("#btn-submit-assign-activity").onclick = () => {
            const text = textarea.value.trim();
            if (!text) {
                Toast.show("Por favor, informe a atividade a ser executada.", "warning");
                textarea.focus();
                return;
            }
            const duration = parseInt(customMin.value) || 30;
            closeModal();
            this.startLiveActivity(sellerEmail, sellerName, text, duration);
        };

        setTimeout(() => textarea.focus(), 100);
    },

    startLiveActivity(sellerEmail, sellerName, activityText, durationMinutes) {
        if (!activityText || !activityText.trim()) {
            Toast.show("Por favor, informe a atividade que será executada.", "warning");
            return;
        }

        const dur = parseInt(durationMinutes) || 30;
        const now = new Date();
        const expectedEnd = new Date(now.getTime() + dur * 60000);
        const workspace = localStorage.getItem("activeCompany") || "Veeluen Solutions";

        const activities = this.getLiveActivities();

        // Encerra qualquer atividade anterior em andamento para este vendedor
        activities.forEach(a => {
            if (a.sellerEmail === sellerEmail && a.status === "in_progress") {
                a.status = "completed";
                a.completedAt = now.toISOString();
                a.actualMinutes = Math.max(1, Math.round((now.getTime() - new Date(a.startedAt).getTime()) / 60000));
            }
        });

        const newAct = {
            id: `act_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
            sellerEmail,
            sellerName,
            workspace,
            activity: activityText.trim(),
            durationMinutes: dur,
            startedAt: now.toISOString(),
            expectedEndAt: expectedEnd.toISOString(),
            status: "in_progress",
            completedAt: null,
            actualMinutes: null,
            date: now.toLocaleDateString("pt-BR")
        };

        activities.unshift(newAct);
        this.saveLiveActivities(activities);

        // Sincronizar também no Store/Supabase em comercial_tasks para visibilidade em tempo real entre todas as máquinas
        try {
            const SUPABASE_URL = "https://ogrbsonpkiamoytxjshg.supabase.co";
            const SUPABASE_KEY = "sb_publishable_Wi3eKJi5uyEzqihEDF6Eaw_-i0zcHe7";
            const taskPayload = {
                id: newAct.id,
                workspace: workspace,
                owner: sellerEmail,
                text: `[ATIVIDADE_EXTRA]|${newAct.activity}|${dur}|${newAct.startedAt}|in_progress`,
                done: false,
                date: newAct.date,
                priority: "high",
                assignedBy: sellerName || sellerEmail
            };

            fetch(`${SUPABASE_URL}/rest/v1/comercial_tasks`, {
                method: "POST",
                headers: {
                    "apikey": SUPABASE_KEY,
                    "Authorization": `Bearer ${SUPABASE_KEY}`,
                    "Content-Type": "application/json",
                    "Prefer": "resolution=merge-duplicates"
                },
                body: JSON.stringify(taskPayload)
            }).catch(e => console.warn("Live task cloud sync error:", e));

            const currentTasks = Store.getTasks(sellerEmail) || [];
            currentTasks.unshift(taskPayload);
            localStorage.setItem(`seller_tasks_${sellerEmail}`, JSON.stringify(currentTasks));
            Store.addLog(sellerEmail, "LIVE_TASK_STARTED", `Iniciou atividade extra: "${newAct.activity}" (${dur} min)`);
        } catch (e) { }

        Toast.show(`Atividade extra iniciada com sucesso! (${dur} min)`, "success");
        this.renderLiveTasksMonitor();
    },

    finishLiveActivity(activityId) {
        const activities = this.getLiveActivities();
        const act = activities.find(a => a.id === activityId);
        if (!act) return;

        const now = new Date();
        act.status = "completed";
        act.completedAt = now.toISOString();
        act.actualMinutes = Math.max(1, Math.round((now.getTime() - new Date(act.startedAt).getTime()) / 60000));

        this.saveLiveActivities(activities);

        try {
            const SUPABASE_URL = "https://ogrbsonpkiamoytxjshg.supabase.co";
            const SUPABASE_KEY = "sb_publishable_Wi3eKJi5uyEzqihEDF6Eaw_-i0zcHe7";
            const taskPayload = {
                text: `[ATIVIDADE_EXTRA]|${act.activity}|${act.durationMinutes}|${act.startedAt}|completed|${act.actualMinutes}`,
                done: true,
                priority: "completed"
            };

            fetch(`${SUPABASE_URL}/rest/v1/comercial_tasks?id=eq.${activityId}`, {
                method: "PATCH",
                headers: {
                    "apikey": SUPABASE_KEY,
                    "Authorization": `Bearer ${SUPABASE_KEY}`,
                    "Content-Type": "application/json"
                },
                body: JSON.stringify(taskPayload)
            }).catch(e => console.warn("Live task finish cloud sync error:", e));

            const currentTasks = Store.getTasks(act.sellerEmail) || [];
            const t = currentTasks.find(x => x.id === activityId);
            if (t) {
                t.done = true;
                t.priority = "completed";
                t.text = `[ATIVIDADE_EXTRA]|${act.activity}|${act.durationMinutes}|${act.startedAt}|completed|${act.actualMinutes}`;
                localStorage.setItem(`seller_tasks_${act.sellerEmail}`, JSON.stringify(currentTasks));
            }
            Store.addLog(act.sellerEmail, "LIVE_TASK_FINISHED", `Concluiu atividade extra: "${act.activity}" (${act.actualMinutes} min)`);
        } catch (e) { }

        Toast.show(`Atividade concluída com sucesso! Tempo dedicado: ${act.actualMinutes} min.`, "success");
        this.renderLiveTasksMonitor();
    },

    cancelLiveActivity(activityId) {
        if (!confirm("Deseja realmente cancelar esta atividade extra em execução?")) return;
        const activities = this.getLiveActivities();
        const act = activities.find(a => a.id === activityId);
        if (act) {
            act.status = "cancelled";
            act.completedAt = new Date().toISOString();
            this.saveLiveActivities(activities);

            try {
                const SUPABASE_URL = "https://ogrbsonpkiamoytxjshg.supabase.co";
                const SUPABASE_KEY = "sb_publishable_Wi3eKJi5uyEzqihEDF6Eaw_-i0zcHe7";
                fetch(`${SUPABASE_URL}/rest/v1/comercial_tasks?id=eq.${activityId}`, {
                    method: "PATCH",
                    headers: {
                        "apikey": SUPABASE_KEY,
                        "Authorization": `Bearer ${SUPABASE_KEY}`,
                        "Content-Type": "application/json"
                    },
                    body: JSON.stringify({ priority: "cancelled", done: true })
                }).catch(e => console.warn("Live task cancel cloud sync error:", e));
            } catch (e) { }
        }
        Toast.show("Atividade cancelada.", "info");
        this.renderLiveTasksMonitor();
    },

    renderLiveTasksMonitor() {
        const user = Auth.getCurrentUser();
        if (!user) return;

        const roleNorm = (user.role || "").toLowerCase().trim();
        const isAdmin = ["admin", "administrador", "manager", "gerente", "gerente comercial"].includes(roleNorm);
        let container = null;

        if (isAdmin) {
            container = document.getElementById("live-tasks-monitor-panel");
            const sellerContainer = document.getElementById("seller-live-activity-card");
            if (sellerContainer) sellerContainer.style.display = "none";
            if (container) container.style.display = "block";
        } else {
            container = document.getElementById("seller-live-activity-card") || document.getElementById("live-tasks-monitor-panel");
            const adminContainer = document.getElementById("live-tasks-monitor-panel");
            if (adminContainer && container !== adminContainer) adminContainer.style.display = "none";
            if (container) container.style.display = "block";
        }

        if (!container) return;
        const todayStr = new Date().toLocaleDateString("pt-BR");
        const allActivities = this.getLiveActivities();
        const activeCompany = localStorage.getItem("activeCompany") || "Veeluen Solutions";

        // Filtrar atividades pelo dia de hoje ou em andamento (Admins com acesso "Ambas" veem de todas as empresas)
        const hasBothAccess = isAdmin && (!user.companyAccess || user.companyAccess === "Ambas");
        const todayActivities = allActivities.filter(a => {
            const matchesComp = hasBothAccess || !a.workspace || a.workspace === activeCompany;
            return matchesComp && (a.date === todayStr || a.status === "in_progress");
        });

        // Pegar usuários vendedores da empresa
        const allUsers = Store.getUsers ? Store.getUsers() : [];
        const sellers = allUsers.filter(u => {
            const r = (u.role || "").toLowerCase().trim();
            if (r !== "seller" && r !== "vendedor" && r !== "manager" && r !== "gerente") return false;
            if (!hasBothAccess && u.companyAccess && u.companyAccess !== "Ambas" && u.companyAccess !== activeCompany) return false;
            return true;
        });

        // Injetar estilos CSS modernos e sofisticados se ainda não existirem
        if (!document.getElementById("live-tasks-anim-styles")) {
            const styleEl = document.createElement("style");
            styleEl.id = "live-tasks-anim-styles";
            styleEl.textContent = `
                @keyframes livePulseDot {
                    0% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(16, 185, 129, 0.7); }
                    70% { transform: scale(1.15); box-shadow: 0 0 0 7px rgba(16, 185, 129, 0); }
                    100% { transform: scale(0.95); box-shadow: 0 0 0 0 rgba(16, 185, 129, 0); }
                }
                .live-pulse-indicator {
                    width: 8px; height: 8px; border-radius: 50%; background: #10b981;
                    display: inline-block; animation: livePulseDot 1.8s infinite; vertical-align: middle;
                }
                .live-task-card {
                    background: var(--bg-surface);
                    border: 1px solid var(--border-color);
                    border-radius: 16px;
                    padding: 24px 26px;
                    box-shadow: 0 4px 24px -2px rgba(0, 0, 0, 0.04);
                    position: relative;
                    overflow: hidden;
                    transition: all 0.3s ease;
                }
                .live-task-card::before {
                    content: '';
                    position: absolute;
                    top: 0; left: 0; right: 0;
                    height: 3px;
                    background: linear-gradient(90deg, #6366f1, #8b5cf6, #10b981);
                    opacity: 0.9;
                }
                .live-input-box {
                    display: flex;
                    align-items: center;
                    background: var(--bg-body);
                    border: 1.5px solid var(--border-color);
                    border-radius: 12px;
                    padding: 0 14px;
                    transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
                }
                .live-input-box:focus-within {
                    border-color: #6366f1;
                    background: var(--bg-surface);
                    box-shadow: 0 0 0 4px rgba(99, 102, 241, 0.12);
                }
                .live-input-box input {
                    width: 100%;
                    border: none;
                    outline: none;
                    background: transparent;
                    color: var(--text-primary);
                    font-size: 13.5px;
                    font-weight: 500;
                    height: 46px;
                    padding-left: 10px;
                }
                .live-input-box input::placeholder {
                    color: var(--text-muted);
                    font-size: 13px;
                }
                .quick-task-pill {
                    font-size: 12px;
                    font-weight: 600;
                    padding: 6px 13px;
                    border-radius: 10px;
                    border: 1px solid var(--border-color);
                    background: var(--bg-body);
                    color: var(--text-secondary);
                    cursor: pointer;
                    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
                    display: inline-flex;
                    align-items: center;
                    gap: 6px;
                    user-select: none;
                }
                .quick-task-pill:hover {
                    border-color: #6366f1;
                    color: #6366f1;
                    background: rgba(99, 102, 241, 0.08);
                    transform: translateY(-1.5px);
                    box-shadow: 0 4px 12px -2px rgba(99, 102, 241, 0.16);
                }
                .quick-task-pill:active {
                    transform: scale(0.97);
                }
                .duration-btn {
                    padding: 7px 14px;
                    border-radius: 10px;
                    border: 1px solid var(--border-color);
                    background: var(--bg-body);
                    font-size: 12.5px;
                    font-weight: 600;
                    color: var(--text-secondary);
                    cursor: pointer;
                    transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
                }
                .duration-btn:hover {
                    border-color: #6366f1;
                    color: var(--text-primary);
                }
                .duration-btn.active {
                    background: linear-gradient(135deg, #6366f1 0%, #4f46e5 100%);
                    color: #ffffff;
                    border-color: transparent;
                    box-shadow: 0 4px 12px rgba(99, 102, 241, 0.35);
                    font-weight: 700;
                }
                .btn-live-start {
                    background: linear-gradient(135deg, #4f46e5 0%, #6366f1 100%);
                    color: #ffffff;
                    border: none;
                    border-radius: 12px;
                    padding: 11px 26px;
                    font-size: 14px;
                    font-weight: 700;
                    cursor: pointer;
                    display: inline-flex;
                    align-items: center;
                    gap: 8px;
                    box-shadow: 0 4px 16px -2px rgba(79, 70, 229, 0.4);
                    transition: all 0.25s cubic-bezier(0.4, 0, 0.2, 1);
                }
                .btn-live-start:hover {
                    transform: translateY(-2px);
                    box-shadow: 0 8px 24px -2px rgba(79, 70, 229, 0.55);
                    background: linear-gradient(135deg, #4338ca 0%, #4f46e5 100%);
                }
                .btn-live-start:active {
                    transform: scale(0.98);
                }
            `;
            document.head.appendChild(styleEl);
        }

        if (isAdmin) {
            // ================================================================
            // VISÃO DO ADMINISTRADOR / GESTOR
            // ================================================================
            const inProgressTotal = todayActivities.filter(a => a.status === "in_progress").length;
            const completedTotal = todayActivities.filter(a => a.status === "completed").length;

            container.innerHTML = `
                <!-- Cabeçalho do Painel ADM -->
                <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 20px; flex-wrap: wrap; gap: 12px;">
                    <div style="display: flex; align-items: center; gap: 12px;">
                        <div style="width: 42px; height: 42px; border-radius: 12px; background: linear-gradient(135deg, #10b981 0%, #059669 100%); display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 12px rgba(16,185,129,0.25);">
                            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                        </div>
                        <div>
                            <div style="display: flex; align-items: center; gap: 8px;">
                                <h4 style="font-weight: 800; font-size: 16px; color: var(--text-primary); margin: 0;">Atividades da Equipe em Tempo Real</h4>
                                <span class="live-pulse-indicator" title="Monitoramento ao vivo"></span>
                                <span style="font-size: 11px; font-weight: 800; color: #10b981; background: rgba(16,185,129,0.12); padding: 2px 8px; border-radius: 12px;">AO VIVO</span>
                            </div>
                            <span style="font-size: 12px; color: var(--text-muted);">Acompanhamento ao vivo das atividades extras em execução pelos vendedores naquele momento.</span>
                        </div>
                    </div>
                    <div style="display: flex; gap: 10px; align-items: center;">
                        <div style="display: flex; gap: 6px;">
                            <span style="font-size: 11.5px; background: rgba(16,185,129,0.12); color: #10b981; padding: 5px 10px; border-radius: 6px; font-weight: 700;">
                                🔥 ${inProgressTotal} em andamento agora
                            </span>
                            <span style="font-size: 11.5px; background: var(--bg-body); border: 1px solid var(--border-color); color: var(--text-muted); padding: 5px 10px; border-radius: 6px; font-weight: 600;">
                                ✅ ${completedTotal} concluídas hoje
                            </span>
                        </div>
                        <button id="btn-refresh-live-tasks" class="btn btn-outline" style="padding: 6px 12px; font-size: 12px; display: flex; align-items: center; gap: 6px;">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>
                            Atualizar
                        </button>
                    </div>
                </div>

                <!-- Grid de Vendedores: Status Ao Vivo (O que estão fazendo agora?) -->
                <div style="margin-bottom: 24px;">
                    <div style="font-size: 12px; font-weight: 700; text-transform: uppercase; color: var(--text-muted); letter-spacing: 0.5px; margin-bottom: 12px; display: flex; align-items: center; gap: 6px;">
                        <span>👥 Status Atual dos Vendedores (${sellers.length})</span>
                    </div>
                    <div style="display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 14px;">
                        ${sellers.map(s => {
                const activeAct = todayActivities.find(a => a.sellerEmail === s.email && a.status === "in_progress");
                const isBusy = !!activeAct;

                if (isBusy) {
                    const startTime = new Date(activeAct.startedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
                    return `
                                <div style="background: linear-gradient(135deg, rgba(16,185,129,0.09) 0%, rgba(5,150,105,0.03) 100%); border: 1.5px solid rgba(16,185,129,0.4); border-radius: 12px; padding: 14px; display: flex; flex-direction: column; justify-content: space-between; box-shadow: 0 4px 14px rgba(16,185,129,0.08); transition: transform 0.2s ease;">
                                    <div>
                                        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 10px;">
                                            <div style="display: flex; align-items: center; gap: 8px;">
                                                <div style="width: 32px; height: 32px; border-radius: 50%; background: #10b981; color: #fff; display: flex; align-items: center; justify-content: center; font-weight: 800; font-size: 12px;">
                                                    ${(s.name || s.email).substring(0, 2).toUpperCase()}
                                                </div>
                                                <div>
                                                    <div style="font-weight: 800; font-size: 13.5px; color: var(--text-primary);">${s.name || s.email}</div>
                                                    <div style="font-size: 11px; color: var(--text-muted);">${s.email}</div>
                                                </div>
                                            </div>
                                            <span style="display: inline-flex; align-items: center; gap: 5px; font-size: 10.5px; font-weight: 800; color: #059669; background: rgba(16,185,129,0.15); padding: 3px 8px; border-radius: 20px;">
                                                <span class="live-pulse-indicator"></span> EXECUTANDO AGORA
                                            </span>
                                        </div>

                                        <div style="background: var(--bg-surface); border: 1px solid rgba(16,185,129,0.25); border-radius: 8px; padding: 10px 12px; margin-bottom: 10px;">
                                            <div style="font-size: 11px; text-transform: uppercase; color: #059669; font-weight: 800; margin-bottom: 2px;">Atividade em Andamento:</div>
                                            <div style="font-weight: 700; font-size: 13px; color: var(--text-primary); line-height: 1.4;">${activeAct.activity}</div>
                                        </div>
                                    </div>

                                    <div>
                                        <div style="display: flex; justify-content: space-between; font-size: 11px; color: var(--text-muted); margin-bottom: 6px;">
                                            <span>Iniciado às <strong>${startTime}</strong></span>
                                            <span>Previsão: <strong>${activeAct.durationMinutes} min</strong></span>
                                        </div>
                                        <div style="display: flex; align-items: center; justify-content: space-between; font-size: 11.5px; font-weight: 700;">
                                            <span style="color: var(--text-primary);">
                                                ⏱️ <span class="live-timer-elapsed" data-started="${activeAct.startedAt}" data-duration="${activeAct.durationMinutes}">Calculando...</span>
                                            </span>
                                            <button class="btn-admin-finish-task" data-id="${activeAct.id}" style="border: none; background: rgba(16,185,129,0.15); color: #059669; font-weight: 700; font-size: 11px; padding: 3px 8px; border-radius: 6px; cursor: pointer;">
                                                Concluir
                                            </button>
                                        </div>
                                    </div>
                                </div>
                                `;
                } else {
                    // Vendedor livre
                    const lastFinished = todayActivities.filter(a => a.sellerEmail === s.email && a.status === "completed")[0];
                    return `
                                <div style="background: var(--bg-body); border: 1px solid var(--border-color); border-radius: 12px; padding: 14px; display: flex; flex-direction: column; justify-content: space-between; opacity: 0.9;">
                                    <div>
                                        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
                                            <div style="display: flex; align-items: center; gap: 8px;">
                                                <div style="width: 32px; height: 32px; border-radius: 50%; background: var(--bg-surface); border: 1px solid var(--border-color); color: var(--text-muted); display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 12px;">
                                                    ${(s.name || s.email).substring(0, 2).toUpperCase()}
                                                </div>
                                                <div>
                                                    <div style="font-weight: 700; font-size: 13.5px; color: var(--text-primary);">${s.name || s.email}</div>
                                                    <div style="font-size: 11px; color: var(--text-muted);">${s.email}</div>
                                                </div>
                                            </div>
                                            <span style="font-size: 11px; color: var(--text-muted); background: var(--bg-surface); border: 1px solid var(--border-color); padding: 2px 7px; border-radius: 12px;">
                                                Disponível
                                            </span>
                                        </div>
                                        <div style="font-size: 11.5px; color: var(--text-muted); margin-top: 6px;">
                                            ${lastFinished ? `Última: "${lastFinished.activity}" (${lastFinished.actualMinutes || lastFinished.durationMinutes} min)` : "Nenhuma atividade extra registrada hoje."}
                                        </div>
                                    </div>
                                    <div style="margin-top: 10px; display: flex; justify-content: flex-end;">
                                        <button class="btn-admin-assign-quick" data-email="${s.email}" data-name="${s.name}" style="background: none; border: 1px dashed var(--border-color); padding: 4px 10px; border-radius: 6px; font-size: 11px; color: var(--primary); cursor: pointer; font-weight: 600;">
                                            + Atribuir Atividade
                                        </button>
                                    </div>
                                </div>
                                `;
                }
            }).join("")}
                    </div>
                </div>

                <!-- Tabela de Atividades Extras Registradas Hoje -->
                <div>
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; flex-wrap: wrap; gap: 8px;">
                        <span style="font-size: 12px; font-weight: 700; text-transform: uppercase; color: var(--text-muted); letter-spacing: 0.5px;">
                            📋 Histórico de Atividades Extras do Dia (${todayActivities.length})
                        </span>
                    </div>

                    ${todayActivities.length === 0 ? `
                        <div style="text-align: center; padding: 24px; color: var(--text-muted); font-size: 13px; background: var(--bg-body); border-radius: 10px; border: 1px dashed var(--border-color);">
                            Nenhuma atividade extra foi registrada hoje pelos vendedores ainda.
                        </div>
                    ` : `
                        <div style="overflow-x: auto; background: var(--bg-body); border-radius: 10px; border: 1px solid var(--border-color);">
                            <table style="width: 100%; border-collapse: collapse; font-size: 12.5px; text-align: left;">
                                <thead>
                                    <tr style="border-bottom: 1px solid var(--border-color); background: var(--bg-surface); color: var(--text-muted); font-size: 11px; text-transform: uppercase;">
                                        <th style="padding: 10px 14px;">Vendedor</th>
                                        <th style="padding: 10px 14px;">Atividade Extra</th>
                                        <th style="padding: 10px 14px;">Início</th>
                                        <th style="padding: 10px 14px;">Duração Prevista</th>
                                        <th style="padding: 10px 14px;">Tempo Real</th>
                                        <th style="padding: 10px 14px; text-align: right;">Status</th>
                                    </tr>
                                </thead>
                                <tbody>
                                    ${todayActivities.map(a => {
                const startTime = new Date(a.startedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
                let statusBadge = "";
                if (a.status === "in_progress") {
                    statusBadge = `<span style="background: rgba(16,185,129,0.15); color: #10b981; font-weight: 800; padding: 3px 8px; border-radius: 6px; font-size: 11px;">🟢 Em Andamento</span>`;
                } else if (a.status === "completed") {
                    statusBadge = `<span style="background: rgba(99,102,241,0.12); color: var(--primary); font-weight: 700; padding: 3px 8px; border-radius: 6px; font-size: 11px;">✅ Concluída</span>`;
                } else {
                    statusBadge = `<span style="background: rgba(100,116,139,0.12); color: var(--text-muted); padding: 3px 8px; border-radius: 6px; font-size: 11px;">Cancelada</span>`;
                }

                return `
                                        <tr style="border-bottom: 1px solid var(--border-color);">
                                            <td style="padding: 10px 14px; font-weight: 700; color: var(--text-primary); white-space: nowrap;">
                                                ${a.sellerName || a.sellerEmail}
                                            </td>
                                            <td style="padding: 10px 14px; color: var(--text-primary); font-weight: 500;">
                                                ${a.activity}
                                            </td>
                                            <td style="padding: 10px 14px; color: var(--text-muted); white-space: nowrap;">
                                                ${startTime}
                                            </td>
                                            <td style="padding: 10px 14px; color: var(--text-muted); white-space: nowrap;">
                                                ${a.durationMinutes} min
                                            </td>
                                            <td style="padding: 10px 14px; font-weight: 600; color: var(--text-primary); white-space: nowrap;">
                                                ${a.actualMinutes ? `${a.actualMinutes} min` : (a.status === "in_progress" ? `<span class="live-timer-elapsed" data-started="${a.startedAt}">...</span>` : "-")}
                                            </td>
                                            <td style="padding: 10px 14px; text-align: right; white-space: nowrap;">
                                                ${statusBadge}
                                            </td>
                                        </tr>
                                        `;
            }).join("")}
                                </tbody>
                            </table>
                        </div>
                    `}
                </div>
            `;

            // Vincular botões do ADM
            container.querySelectorAll(".btn-admin-finish-task").forEach(btn => {
                btn.onclick = () => this.finishLiveActivity(btn.getAttribute("data-id"));
            });

            container.querySelectorAll(".btn-admin-assign-quick").forEach(btn => {
                btn.onclick = () => {
                    const email = btn.getAttribute("data-email");
                    const name = btn.getAttribute("data-name");
                    this.openAssignActivityModal(email, name);
                };
            });

            const btnRefresh = document.getElementById("btn-refresh-live-tasks");
            if (btnRefresh) {
                btnRefresh.onclick = async () => {
                    const originalHtml = btnRefresh.innerHTML;
                    btnRefresh.disabled = true;
                    btnRefresh.innerHTML = `<span class="live-pulse-indicator"></span> Sincronizando...`;
                    await this.syncLiveActivitiesFromCloud();
                    this.renderLiveTasksMonitor();
                    Toast.show("Atividades sincronizadas em tempo real!", "success");
                };
            }

        } else {
            // ================================================================
            // VISÃO DO VENDEDOR (ex: Mika)
            // ================================================================
            const currentSellerEmail = user.email;
            const currentSellerName = user.name || "Vendedor";
            const myActivities = todayActivities.filter(a => a.sellerEmail === currentSellerEmail);
            const activeActivity = myActivities.find(a => a.status === "in_progress");

            // Soma de minutos dedicados hoje em atividades extras
            const totalMinutesToday = myActivities
                .filter(a => a.status === "completed")
                .reduce((sum, a) => sum + (a.actualMinutes || a.durationMinutes || 0), 0);

            if (activeActivity) {
                // VENDEDOR TEM ATIVIDADE EM ANDAMENTO AGORA (MODO COCKPIT DE FOCO)
                const startTime = new Date(activeActivity.startedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });

                container.innerHTML = `
                    <div class="live-task-card" style="background: linear-gradient(135deg, rgba(16,185,129,0.06) 0%, rgba(5,150,105,0.02) 100%); border-color: rgba(16,185,129,0.3); box-shadow: 0 8px 30px -4px rgba(16,185,129,0.12);">
                        <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 12px; margin-bottom: 18px;">
                            <div style="display: flex; align-items: center; gap: 10px;">
                                <span class="live-pulse-indicator"></span>
                                <span style="font-size: 11px; font-weight: 800; text-transform: uppercase; letter-spacing: 0.6px; color: #059669; background: rgba(16,185,129,0.16); padding: 4px 12px; border-radius: 20px;">
                                    ATIVIDADE EM EXECUÇÃO AGORA
                                </span>
                                <span style="font-size: 12px; color: var(--text-muted);">Iniciada às <strong style="color: var(--text-primary); font-weight: 700;">${startTime}</strong></span>
                            </div>
                            <span style="font-size: 12px; font-weight: 700; color: #059669; background: var(--bg-surface); padding: 5px 12px; border-radius: 10px; border: 1px solid rgba(16,185,129,0.25); display: inline-flex; align-items: center; gap: 6px;">
                                🎯 Duração planejada: <strong>${activeActivity.durationMinutes} min</strong>
                            </span>
                        </div>

                        <div style="margin-bottom: 22px;">
                            <h3 style="font-size: 20px; font-weight: 800; color: var(--text-primary); margin: 0 0 6px 0; line-height: 1.35; letter-spacing: -0.3px;">
                                ${activeActivity.activity}
                            </h3>
                            <p style="font-size: 12.5px; color: var(--text-secondary); margin: 0; display: flex; align-items: center; gap: 6px;">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="#10b981" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
                                Esta atividade está visível em tempo real no painel do Administrador.
                            </p>
                        </div>

                        <!-- Cronômetro e Barra de Progresso Digital -->
                        <div style="background: var(--bg-surface); border: 1px solid var(--border-color); border-radius: 14px; padding: 18px 22px; margin-bottom: 22px; box-shadow: 0 2px 10px rgba(0,0,0,0.02);">
                            <div style="display: flex; align-items: baseline; justify-content: space-between; flex-wrap: wrap; gap: 12px; margin-bottom: 12px;">
                                <div style="display: flex; align-items: baseline; gap: 10px;">
                                    <span style="font-size: 34px; font-weight: 900; color: #10b981; font-family: monospace; letter-spacing: -0.5px;" class="live-timer-elapsed" data-started="${activeActivity.startedAt}" data-duration="${activeActivity.durationMinutes}">
                                        00:00
                                    </span>
                                    <span style="font-size: 11px; font-weight: 700; color: var(--text-muted); text-transform: uppercase; letter-spacing: 0.5px;">decorridos</span>
                                </div>
                                <div style="font-size: 13px; font-weight: 700; color: var(--text-secondary);" id="live-timer-remaining">
                                    Calculando tempo restante...
                                </div>
                            </div>
                            <div style="background: var(--bg-body); border-radius: 99px; height: 8px; overflow: hidden; position: relative;">
                                <div id="live-timer-progress-bar" style="height: 100%; width: 0%; background: linear-gradient(90deg, #10b981, #059669); border-radius: 99px; transition: width 0.8s ease;"></div>
                            </div>
                        </div>

                        <!-- Botões de Ação do Vendedor -->
                        <div style="display: flex; gap: 12px; align-items: center; flex-wrap: wrap;">
                            <button id="btn-finish-current-task" style="background: linear-gradient(135deg, #10b981 0%, #059669 100%); color: #fff; font-weight: 800; padding: 11px 24px; font-size: 13.5px; border: none; border-radius: 12px; display: inline-flex; align-items: center; gap: 8px; cursor: pointer; box-shadow: 0 4px 16px rgba(16,185,129,0.35); transition: all 0.2s ease;">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
                                Concluir Atividade Agora
                            </button>
                            <button id="btn-cancel-current-task" class="btn btn-outline" style="padding: 11px 18px; font-size: 13px; border-radius: 12px;">
                                Cancelar
                            </button>
                        </div>
                    </div>
                `;

                const btnFinish = document.getElementById("btn-finish-current-task");
                if (btnFinish) btnFinish.onclick = () => this.finishLiveActivity(activeActivity.id);
                const btnCancel = document.getElementById("btn-cancel-current-task");
                if (btnCancel) btnCancel.onclick = () => this.cancelLiveActivity(activeActivity.id);

            } else {
                // VENDEDOR NÃO TEM ATIVIDADE EM ANDAMENTO: FORMULÁRIO DE REGISTRO MODERNO E LIMPO
                container.innerHTML = `
                    <div class="live-task-card">
                        <!-- Cabeçalho com Ícone e Status -->
                        <div style="display: flex; align-items: center; justify-content: space-between; margin-bottom: 22px; flex-wrap: wrap; gap: 14px;">
                            <div style="display: flex; align-items: center; gap: 14px;">
                                <div style="width: 44px; height: 44px; border-radius: 12px; background: linear-gradient(135deg, #6366f1 0%, #8b5cf6 100%); display: flex; align-items: center; justify-content: center; box-shadow: 0 6px 18px -2px rgba(99,102,241,0.35);">
                                    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                                </div>
                                <div>
                                    <div style="display: flex; align-items: center; gap: 8px;">
                                        <h4 style="font-weight: 800; font-size: 15.5px; color: var(--text-primary); margin: 0; letter-spacing: -0.2px;">Registro de Atividade em Tempo Real</h4>
                                        <span style="display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 700; color: #10b981; background: rgba(16,185,129,0.1); border: 1px solid rgba(16,185,129,0.25); padding: 2px 8px; border-radius: 20px;">
                                            <span class="live-pulse-indicator"></span> Sincronizado ao ADM
                                        </span>
                                    </div>
                                    <p style="font-size: 12px; color: var(--text-muted); margin: 2px 0 0 0;">Informe a atividade extra que está iniciando para que o administrador acompanhe seu foco naquele momento.</p>
                                </div>
                            </div>
                            ${totalMinutesToday > 0 ? `
                                <div style="display: flex; align-items: center; gap: 6px; font-size: 12px; font-weight: 700; color: #10b981; background: rgba(16,185,129,0.08); padding: 6px 14px; border-radius: 10px; border: 1px solid rgba(16,185,129,0.2);">
                                    <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.5"><polyline points="20 6 9 17 4 12"/></svg>
                                    <span>${totalMinutesToday} min dedicados hoje</span>
                                </div>
                            ` : `
                                <span style="font-size: 11.5px; font-weight: 600; color: var(--text-muted); background: var(--bg-body); border: 1px solid var(--border-color); padding: 5px 12px; border-radius: 10px;">
                                    ⚡ Pronto para iniciar
                                </span>
                            `}
                        </div>

                        <!-- 1. Campo de Atividade -->
                        <div style="margin-bottom: 20px;">
                            <label style="font-size: 12px; font-weight: 700; color: var(--text-secondary); display: flex; align-items: center; gap: 6px; margin-bottom: 8px;">
                                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><path d="M12 20h9"/><path d="M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z"/></svg>
                                Qual atividade você vai executar agora?
                            </label>
                            <div class="live-input-box">
                                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="var(--text-muted)" stroke-width="2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>
                                <input type="text" id="live-activity-input" placeholder="Ex: Ligando para leads frios, Montagem de proposta técnica nº 1140, Follow-up WhatsApp..." autofocus>
                            </div>

                            <!-- Sugestões Rápidas em Pílulas Modernas -->
                            <div style="margin-top: 10px; display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                                <span style="font-size: 11px; font-weight: 600; color: var(--text-muted);">Atalhos rápidos:</span>
                                <button type="button" class="quick-task-pill" data-text="📞 Prospecção Ativa por Telefone">📞 Prospecção Ativa</button>
                                <button type="button" class="quick-task-pill" data-text="📄 Elaboração de Proposta Comercial">📄 Proposta Comercial</button>
                                <button type="button" class="quick-task-pill" data-text="💬 Follow-up com Clientes via WhatsApp">💬 Follow-up WhatsApp</button>
                                <button type="button" class="quick-task-pill" data-text="🤝 Reunião de Negociação / Alinhamento">🤝 Reunião com Cliente</button>
                                <button type="button" class="quick-task-pill" data-text="🔍 Qualificação e Pesquisa de Leads">🔍 Qualificação de Leads</button>
                                <button type="button" class="quick-task-pill" data-text="📑 Laudo Técnico & Inspeções">📑 Laudo Técnico</button>
                            </div>
                        </div>

                        <!-- 2. Linha Integrada: Duração Prevista + Botão Iniciar Atividade -->
                        <div style="display: flex; align-items: flex-end; justify-content: space-between; flex-wrap: wrap; gap: 16px; padding-top: 18px; border-top: 1px solid var(--border-color);">
                            <div>
                                <label style="font-size: 12px; font-weight: 700; color: var(--text-secondary); display: flex; align-items: center; gap: 6px; margin-bottom: 8px;">
                                    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 14 10"/></svg>
                                    Duração prevista da atividade:
                                </label>
                                <div style="display: flex; gap: 6px; align-items: center; flex-wrap: wrap;">
                                    <button type="button" class="duration-btn" data-min="15">15 min</button>
                                    <button type="button" class="duration-btn active" data-min="30">30 min</button>
                                    <button type="button" class="duration-btn" data-min="45">45 min</button>
                                    <button type="button" class="duration-btn" data-min="60">1 hora</button>
                                    <button type="button" class="duration-btn" data-min="90">1h 30m</button>
                                    <button type="button" class="duration-btn" data-min="120">2 horas</button>
                                    <div style="display: flex; align-items: center; gap: 4px; margin-left: 6px; background: var(--bg-body); border: 1px solid var(--border-color); border-radius: 10px; padding: 2px 8px;">
                                        <input type="number" id="live-activity-custom-min" value="30" min="5" max="480" style="width: 48px; height: 28px; text-align: center; border: none; background: transparent; color: var(--text-primary); font-weight: 700; font-size: 12.5px; outline: none;">
                                        <span style="font-size: 11px; color: var(--text-muted); font-weight: 600;">min</span>
                                    </div>
                                </div>
                            </div>

                            <div>
                                <button id="btn-start-seller-activity" class="btn-live-start">
                                    <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor"><polygon points="5 3 19 12 5 21 5 3"/></svg>
                                    Iniciar Atividade Agora
                                </button>
                            </div>
                        </div>

                        <!-- 3. Mini Histórico das Atividades Concluídas Hoje -->
                        ${myActivities.length > 0 ? `
                            <div style="margin-top: 22px; padding-top: 16px; border-top: 1px dashed var(--border-color);">
                                <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; color: var(--text-muted); letter-spacing: 0.5px; margin-bottom: 10px; display: flex; align-items: center; gap: 6px;">
                                    <span>📜 Histórico de Hoje</span>
                                    <span style="background: var(--bg-body); border: 1px solid var(--border-color); padding: 1px 7px; border-radius: 10px; font-size: 10px;">${myActivities.length}</span>
                                </div>
                                <div style="display: flex; flex-direction: column; gap: 6px;">
                                    ${myActivities.map(a => `
                                        <div style="display: flex; align-items: center; justify-content: space-between; padding: 7px 12px; border-radius: 8px; background: var(--bg-body); border: 1px solid var(--border-color); font-size: 12px;">
                                            <div style="display: flex; align-items: center; gap: 8px;">
                                                <span style="font-size: 13px;">${a.status === 'completed' ? '✅' : '⚪'}</span>
                                                <span style="font-weight: 600; color: var(--text-primary);">${a.activity}</span>
                                            </div>
                                            <div style="display: flex; align-items: center; gap: 10px; color: var(--text-muted); font-size: 11px;">
                                                <span>${new Date(a.startedAt).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}</span>
                                                <span style="background: var(--bg-surface); border: 1px solid var(--border-color); padding: 2px 7px; border-radius: 6px; font-weight: 700; color: #10b981;">
                                                    ${a.actualMinutes ? `${a.actualMinutes} min gastos` : `${a.durationMinutes} min`}
                                                </span>
                                            </div>
                                        </div>
                                    `).join("")}
                                </div>
                            </div>
                        ` : ""}
                    </div>
                `;

                // Interatividade do Formulário
                const inputActivity = document.getElementById("live-activity-input");
                const customMinInput = document.getElementById("live-activity-custom-min");
                const durationBtns = container.querySelectorAll(".duration-btn");

                // Clique nas sugestões rápidas
                container.querySelectorAll(".quick-task-pill").forEach(p => {
                    p.onclick = () => {
                        inputActivity.value = p.getAttribute("data-text");
                        inputActivity.focus();
                    };
                });

                // Seleção de botões de duração
                durationBtns.forEach(btn => {
                    btn.onclick = () => {
                        durationBtns.forEach(b => b.classList.remove("active"));
                        btn.classList.add("active");
                        customMinInput.value = btn.getAttribute("data-min");
                    };
                });

                customMinInput.oninput = () => {
                    durationBtns.forEach(b => b.classList.remove("active"));
                };

                // Botão de iniciar atividade
                const btnStart = document.getElementById("btn-start-seller-activity");
                if (btnStart) {
                    btnStart.onclick = () => {
                        const text = inputActivity ? inputActivity.value.trim() : "";
                        const dur = parseInt(customMinInput ? customMinInput.value : "30") || 30;
                        this.startLiveActivity(currentSellerEmail, currentSellerName, text, dur);
                    };
                }
            }
        }

        // Executar atualização imediata dos cronômetros
        this.updateLiveTimers();
    },

    updateLiveTimers() {
        const timerEls = document.querySelectorAll(".live-timer-elapsed");
        if (timerEls.length === 0) return;

        const now = Date.now();

        timerEls.forEach(el => {
            const startedIso = el.getAttribute("data-started");
            if (!startedIso) return;

            const startedAt = new Date(startedIso).getTime();
            if (isNaN(startedAt)) return;

            const elapsedMs = Math.max(0, now - startedAt);
            const totalSec = Math.floor(elapsedMs / 1000);
            const hours = Math.floor(totalSec / 3600);
            const minutes = Math.floor((totalSec % 3600) / 60);
            const seconds = totalSec % 60;

            const timeStr = hours > 0
                ? `${hours.toString().padStart(2, '0')}:${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`
                : `${minutes.toString().padStart(2, '0')}:${seconds.toString().padStart(2, '0')}`;

            el.textContent = timeStr;

            // Se tiver duração prevista, atualizar cálculo restante e barra
            const durationMin = parseInt(el.getAttribute("data-duration"));
            if (durationMin > 0) {
                const totalPlannedSec = durationMin * 60;
                const remainingSec = totalPlannedSec - totalSec;

                const remainingEl = document.getElementById("live-timer-remaining");
                if (remainingEl) {
                    if (remainingSec > 0) {
                        const remMin = Math.ceil(remainingSec / 60);
                        remainingEl.innerHTML = `⏳ <strong>${remMin} min</strong> restantes`;
                        remainingEl.style.color = "var(--text-secondary)";
                    } else {
                        const overMin = Math.floor(Math.abs(remainingSec) / 60);
                        remainingEl.innerHTML = `⚠️ Tempo previsto excedido em <strong>+${overMin} min</strong>`;
                        remainingEl.style.color = "#ef4444";
                    }
                }

                const progressBar = document.getElementById("live-timer-progress-bar");
                if (progressBar) {
                    const pct = Math.min(100, Math.round((totalSec / totalPlannedSec) * 100));
                    progressBar.style.width = pct + "%";
                    if (pct >= 100) {
                        progressBar.style.background = "#ef4444";
                    } else {
                        progressBar.style.background = "linear-gradient(90deg, #10b981, #059669)";
                    }
                }
            }
        });
    },

    // ===========================================================================
    // MATRIZ DE PERFORMANCE E ROI POR CANAL DE ANÚNCIOS
    // ===========================================================================
    renderChannelRoiMatrix(leads, proposals) {
        return; // Painel removido
        const container = document.getElementById("channel-roi-matrix-container");
        if (!container) return;

        const channels = [
            { name: "Meta Ads (Facebook)", key: ["Meta Ads", "Facebook"], icon: "🟦", color: "#1877F2" },
            { name: "Instagram Direct", key: ["Instagram Direct", "Instagram"], icon: "📸", color: "#E1306C" },
            { name: "Facebook Messenger", key: ["Facebook Messenger", "Messenger"], icon: "💬", color: "#0084FF" },
            { name: "WhatsApp API", key: ["WhatsApp", "WhatsApp Copilot"], icon: "🟢", color: "#25D366" },
            { name: "Google Ads", key: ["Google Ads", "Google"], icon: "🔍", color: "#EA4335" },
            { name: "Inbound Website", key: ["Inbound Website", "Website"], icon: "🌐", color: "#6366F1" },
            { name: "Outros / Indicação", key: ["Indicação Direct", "Outbound", "Outros"], icon: "🤝", color: "#8B5CF6" }
        ];

        const fmt = v => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v);

        const matrixData = channels.map(ch => {
            const chLeads = leads.filter(l => ch.key.some(k => (l.source || "").toLowerCase().includes(k.toLowerCase())));
            const totalCount = chLeads.length;
            const qualifiedCount = chLeads.filter(l => l.stage !== "Contato" && l.stage !== "Lead Gerado" && l.stage !== "Cliente Perdido").length;
            const wonLeads = chLeads.filter(l => l.stage === "Cliente Fechado");
            const wonCount = wonLeads.length;

            // Somar receita de propostas ganhas ou estimativa do lead
            const wonRevenue = proposals
                .filter(p => ["Ganho", "Aguardando Agendamento", "Agendada"].includes(p.status) && chLeads.some(l => l.id === p.leadId || l.company === p.company))
                .reduce((s, p) => s + (p.value || 0), 0) || wonLeads.reduce((s, l) => s + (l.estimatedValue || 0), 0);

            const convRate = totalCount > 0 ? Math.round((wonCount / totalCount) * 100) : 0;
            const ticketMedio = wonCount > 0 ? Math.round(wonRevenue / wonCount) : 0;

            return {
                ...ch,
                totalCount,
                qualifiedCount,
                wonCount,
                wonRevenue,
                convRate,
                ticketMedio
            };
        });

        const maxRevenue = Math.max(...matrixData.map(d => d.wonRevenue), 1);

        container.innerHTML = `
            <div style="overflow-x: auto;">
                <table class="table" style="width: 100%; border-collapse: collapse; font-size: 12.5px;">
                    <thead>
                        <tr style="border-bottom: 1px solid var(--border-color); color: var(--text-muted); text-align: left;">
                            <th style="padding: 10px 12px;">Canal de Anúncio / Origem</th>
                            <th style="padding: 10px 12px; text-align: center;">Total Leads</th>
                            <th style="padding: 10px 12px; text-align: center;">Qualificados (SDR)</th>
                            <th style="padding: 10px 12px; text-align: center;">Vendas Fechadas</th>
                            <th style="padding: 10px 12px; text-align: center;">Taxa de Conversão</th>
                            <th style="padding: 10px 12px; text-align: right;">Receita Gerada</th>
                            <th style="padding: 10px 12px; text-align: right;">Ticket Médio</th>
                        </tr>
                    </thead>
                    <tbody>
                        ${matrixData.map(row => {
            const pctBar = Math.round((row.wonRevenue / maxRevenue) * 100);
            return `
                                <tr style="border-bottom: 1px solid var(--border-color);">
                                    <td style="padding: 12px; font-weight: 700; color: var(--text-primary);">
                                        <div style="display: flex; align-items: center; gap: 8px;">
                                            <span>${row.icon}</span>
                                            <span>${row.name}</span>
                                        </div>
                                    </td>
                                    <td style="padding: 12px; text-align: center; font-weight: 600;">${row.totalCount}</td>
                                    <td style="padding: 12px; text-align: center; color: #8b5cf6; font-weight: 600;">${row.qualifiedCount}</td>
                                    <td style="padding: 12px; text-align: center; color: #10b981; font-weight: 700;">${row.wonCount}</td>
                                    <td style="padding: 12px; text-align: center;">
                                        <span class="badge" style="background: rgba(99,102,241,0.1); color: var(--primary); font-weight: 700;">${row.convRate}%</span>
                                    </td>
                                    <td style="padding: 12px; text-align: right; font-weight: 700; color: var(--text-primary);">
                                        <div>${fmt(row.wonRevenue)}</div>
                                        <div style="height: 4px; background: var(--bg-app); border-radius: 2px; margin-top: 4px; overflow: hidden; min-width: 100px;">
                                            <div style="height: 100%; width: ${pctBar}%; background: ${row.color}; border-radius: 2px; transition: width 0.6s;"></div>
                                        </div>
                                    </td>
                                    <td style="padding: 12px; text-align: right; font-weight: 600; color: var(--text-muted);">${fmt(row.ticketMedio)}</td>
                                </tr>
                            `;
        }).join("")}
                    </tbody>
                </table>
            </div>
        `;

        const lastUpdate = document.getElementById("channel-roi-last-update");
        if (lastUpdate) {
            lastUpdate.textContent = "Atualizado em tempo real: " + new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
        }
    },

    // ===========================================================================
    // PAINEL DE METAS & COMISSÕES DA EQUIPE COMERCIAL / VENDEDOR
    // ===========================================================================
    renderGoalsCommissionPanel() {
        const container = document.getElementById("dashboard-goals-commissions-panel");
        if (!container) return;

        const user = Auth.getCurrentUser();
        if (!user) return;

        const rate = parseFloat(localStorage.getItem("comercial_commission_rate")) || 5.0; // 5% por padrão
        const proposals = Store.getProposals();
        const users = Store.getUsers();

        // Mês atual
        const now = new Date();
        const currentPeriodStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
        const monthName = now.toLocaleDateString("pt-BR", { month: "long", year: "numeric" });
        const monthNameFormatted = monthName.charAt(0).toUpperCase() + monthName.slice(1);

        // Obter metas salvas
        const goalsConfig = JSON.parse(localStorage.getItem("comercial_goals_config")) || { meta_revenue: 50000 };
        const defaultRevenueGoal = goalsConfig.meta_revenue || 50000;

        // Lista de vendedores / gerentes
        const sellers = users.filter(u => u.role === "seller" || u.role === "manager" || u.role === "admin");

        // Inicializar valor de simulação se não existir
        if (this._simulatedValue === undefined) {
            this._simulatedValue = 0;
        }
        const simVal = this._simulatedValue;

        // Calcular estatísticas por vendedor
        const sellerStats = sellers.map(seller => {
            const sellerProps = proposals.filter(p => {
                const isWon = ["Ganho", "Aguardando Agendamento", "Agendada"].includes(p.status);
                const isOwner = p.createdBy === seller.email || p.ownerEmail === seller.email || p.userEmail === seller.email;
                return isWon && isOwner;
            });

            const wonRevenue = sellerProps.reduce((sum, p) => sum + (Number(p.value) || 0), 0);
            const commission = (wonRevenue * rate) / 100;
            const targetRevenue = defaultRevenueGoal;
            const pct = targetRevenue > 0 ? Math.min(100, Math.round((wonRevenue / targetRevenue) * 100)) : 0;

            return {
                email: seller.email,
                name: seller.name,
                avatar: seller.avatar || "👤",
                role: seller.role,
                wonRevenue,
                commission,
                targetRevenue,
                pct,
                wonCount: sellerProps.length
            };
        });

        // Ordenar vendedores pelo faturamento ganho
        sellerStats.sort((a, b) => b.wonRevenue - a.wonRevenue);

        const totalWonRevenue = sellerStats.reduce((s, st) => s + st.wonRevenue, 0);
        const totalTargetRevenue = sellerStats.reduce((s, st) => s + st.targetRevenue, 0);
        const totalCommission = (totalWonRevenue * rate) / 100;
        const totalPct = totalTargetRevenue > 0 ? Math.min(100, Math.round((totalWonRevenue / totalTargetRevenue) * 100)) : 0;

        const isSellerOnly = user.role === "seller";

        if (isSellerOnly) {
            // Visão individual do vendedor
            const myStat = sellerStats.find(s => s.email === user.email) || {
                wonRevenue: 0,
                commission: 0,
                targetRevenue: defaultRevenueGoal,
                pct: 0,
                wonCount: 0
            };

            // Aplicar simulação
            const wonRevenueSim = myStat.wonRevenue + simVal;
            const commissionSim = myStat.commission + (simVal * rate) / 100;
            const pctSim = myStat.targetRevenue > 0 ? Math.min(100, Math.round((wonRevenueSim / myStat.targetRevenue) * 100)) : 0;

            let badgeStatus = `<span class="badge badge-warning" style="background:#fef3c7; color:#d97706;">🟡 Em Andamento</span>`;
            if (pctSim >= 100) {
                badgeStatus = `<span class="badge badge-success" style="background:#dcfce7; color:#16a34a; font-weight:700;">🟢 Meta Batida! 🎉</span>`;
            } else if (pctSim < 40) {
                badgeStatus = `<span class="badge badge-danger" style="background:#fee2e2; color:#dc2626;">🔴 Abaixo da Meta</span>`;
            }

            container.innerHTML = `
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 16px; flex-wrap: wrap; gap: 10px;">
                    <div>
                        <h4 style="font-weight: 800; font-size: 15px; color: var(--text-primary); margin: 0 0 3px 0; display: flex; align-items: center; gap: 8px;">
                            🎯 Meu Desempenho & Comissão — ${monthNameFormatted} ${simVal > 0 ? `<span style="font-size:10px; padding:2px 6px; background:var(--primary); color:white; border-radius:4px; font-weight:normal;">Simulado</span>` : ""}
                        </h4>
                        <span style="font-size: 11.5px; color: var(--text-muted);">Acompanhe suas vendas fechadas e sua comissão acumulada no mês</span>
                    </div>
                    <div style="display: flex; align-items: center; gap: 8px;">
                        ${badgeStatus}
                    </div>
                </div>

                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 18px;">
                    <div style="background: var(--bg-body); border: 1px solid var(--border-color); border-radius: var(--radius-md); padding: 16px;">
                        <span style="font-size: 11px; font-weight: 700; color: var(--text-muted); text-transform: uppercase;">Faturamento Realizado</span>
                        <div style="font-size: 22px; font-weight: 800; color: #10b981; margin-top: 4px;">R$ ${wonRevenueSim.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</div>
                        <span style="font-size: 11px; color: var(--text-muted);">Meta: R$ ${myStat.targetRevenue.toLocaleString("pt-BR")}</span>
                    </div>

                    <div style="background: var(--bg-body); border: 1px solid var(--border-color); border-radius: var(--radius-md); padding: 16px;">
                        <span style="font-size: 11px; font-weight: 700; color: var(--text-muted); text-transform: uppercase;">Comissão a Receber (${rate}%)</span>
                        <div style="font-size: 22px; font-weight: 800; color: #8b5cf6; margin-top: 4px;">R$ ${commissionSim.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</div>
                        <span style="font-size: 11px; color: #8b5cf6; font-weight: 600;">Calculado sobre vendas pagas</span>
                    </div>

                    <div style="background: var(--bg-body); border: 1px solid var(--border-color); border-radius: var(--radius-md); padding: 16px;">
                        <span style="font-size: 11px; font-weight: 700; color: var(--text-muted); text-transform: uppercase;">Atingimento da Meta</span>
                        <div style="font-size: 22px; font-weight: 800; color: #1877F2; margin-top: 4px;">${pctSim}%</div>
                        <span style="font-size: 11px; color: var(--text-muted);">${myStat.wonCount} contrato(s) fechado(s)</span>
                    </div>
                </div>

                <div style="margin-bottom: 18px;">
                    <div style="display: flex; justify-content: space-between; font-size: 12px; font-weight: 700; color: var(--text-primary); margin-bottom: 6px;">
                        <span>Progresso da Meta Individual</span>
                        <span>${pctSim}% Concluído</span>
                    </div>
                    <div style="width: 100%; height: 10px; background: var(--bg-app); border-radius: 99px; overflow: hidden; border: 1px solid var(--border-color);">
                        <div style="width: ${pctSim}%; height: 100%; background: linear-gradient(90deg, #10b981, #059669); border-radius: 99px; transition: width 0.8s ease;"></div>
                    </div>
                </div>

                <div style="margin-top: 18px; padding-top: 16px; border-top: 1px dashed var(--border-color); display: flex; flex-direction: column; gap: 8px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
                        <span style="font-size: 12px; font-weight: 700; color: var(--text-primary);">
                            🧮 Simular Vendas Adicionais: <strong style="color: var(--primary);">R$ ${simVal.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}</strong>
                        </span>
                        <span style="font-size: 11px; color: var(--text-muted); font-weight: 600;">Comissão extra estimada: R$ ${((simVal * rate) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</span>
                    </div>
                    <input type="range" id="goals-simulation-slider" min="0" max="150000" step="5000" value="${simVal}" style="width: 100%; accent-color: var(--primary); cursor: pointer;">
                </div>
            `;
        } else {
            // Visão Gerente / Admin (Equipe Comercial Completa)
            const totalWonRevenueSim = totalWonRevenue + simVal;
            const totalCommissionSim = totalCommission + (simVal * rate) / 100;
            const totalPctSim = totalTargetRevenue > 0 ? Math.min(100, Math.round((totalWonRevenueSim / totalTargetRevenue) * 100)) : 0;

            const rowsHtml = sellerStats.map(st => {
                let badge = `<span class="badge badge-warning" style="background:#fef3c7; color:#d97706; font-size:11px;">🟡 Em Progresso</span>`;
                if (st.pct >= 100) {
                    badge = `<span class="badge badge-success" style="background:#dcfce7; color:#16a34a; font-weight:700; font-size:11px;">🟢 Meta Batida!</span>`;
                } else if (st.pct < 40) {
                    badge = `<span class="badge badge-danger" style="background:#fee2e2; color:#dc2626; font-size:11px;">🔴 Em Risco</span>`;
                }

                const barColor = st.pct >= 100 ? '#10b981' : st.pct >= 50 ? '#6366f1' : st.pct > 0 ? '#f59e0b' : 'var(--border-color)';

                return `
                    <tr style="border-bottom: 1px solid var(--border-color);">
                        <td style="padding: 12px 16px; display: flex; align-items: center; gap: 10px;">
                            <div style="width: 32px; height: 32px; border-radius: 50%; background: var(--primary); color: white; display: flex; align-items: center; justify-content: center; font-weight: 700; font-size: 12px;">
                                ${st.avatar}
                            </div>
                            <div>
                                <div style="font-weight: 700; font-size: 13px; color: var(--text-primary);">${st.name}</div>
                                <div style="font-size: 11px; color: var(--text-muted);">${st.email}</div>
                            </div>
                        </td>
                        <td style="padding: 12px 16px; font-weight: 700; color: #10b981;">R$ ${st.wonRevenue.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</td>
                        <td style="padding: 12px 16px; color: var(--text-secondary);">R$ ${st.targetRevenue.toLocaleString("pt-BR")}</td>
                        <td style="padding: 12px 16px;">
                            <div style="display: flex; align-items: center; gap: 8px;">
                                <div style="width: 70px; height: 6px; background: var(--bg-app); border-radius: 99px; overflow: hidden; border: 1px solid var(--border-color);">
                                    <div style="width: ${st.pct}%; height: 100%; background: ${barColor}; border-radius: 99px; transition: width 0.6s ease;"></div>
                                </div>
                                <span style="font-weight: 700; font-size: 12px; color: ${barColor === 'var(--border-color)' ? 'var(--text-muted)' : barColor};">${st.pct}%</span>
                            </div>
                        </td>
                        <td style="padding: 12px 16px; font-weight: 700; color: #8b5cf6;">R$ ${st.commission.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</td>
                        <td style="padding: 12px 16px; text-align: center;">${badge}</td>
                    </tr>
                `;
            }).join("");

            container.innerHTML = `
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 18px; flex-wrap: wrap; gap: 10px;">
                    <div>
                        <h4 style="font-weight: 800; font-size: 15px; color: var(--text-primary); margin: 0 0 3px 0; display: flex; align-items: center; gap: 8px;">
                            🎯 Metas & Comissões da Equipe Comercial — ${monthNameFormatted} ${simVal > 0 ? `<span style="font-size:10px; padding:2px 6px; background:var(--primary); color:white; border-radius:4px; font-weight:normal;">Simulado</span>` : ""}
                        </h4>
                        <span style="font-size: 11.5px; color: var(--text-muted);">Monitoramento de metas batidas e cálculo de comissões por vendedor</span>
                    </div>
                    <div style="display: flex; gap: 8px; align-items: center;">
                        <button class="btn btn-outline" style="font-size: 11.5px; padding: 5px 12px;" onclick="window.configureCommissionRate(${rate})">
                            ⚙️ Taxa de Comissão: <strong>${rate}%</strong>
                        </button>
                    </div>
                </div>

                <!-- KPI Cards Topo -->
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 16px; margin-bottom: 20px;">
                    <div style="background: var(--bg-body); border: 1px solid var(--border-color); border-radius: var(--radius-md); padding: 16px;">
                        <span style="font-size: 11px; font-weight: 700; color: var(--text-muted); text-transform: uppercase;">Total Fechado (Mês)</span>
                        <div style="font-size: 22px; font-weight: 800; color: #10b981; margin-top: 4px;">R$ ${totalWonRevenueSim.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</div>
                        <span style="font-size: 11px; color: var(--text-muted);">Meta Global: R$ ${totalTargetRevenue.toLocaleString("pt-BR")}</span>
                    </div>

                    <div style="background: var(--bg-body); border: 1px solid var(--border-color); border-radius: var(--radius-md); padding: 16px;">
                        <span style="font-size: 11px; font-weight: 700; color: var(--text-muted); text-transform: uppercase;">Total Comissões Equipe</span>
                        <div style="font-size: 22px; font-weight: 800; color: #8b5cf6; margin-top: 4px;">R$ ${totalCommissionSim.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</div>
                        <span style="font-size: 11px; color: #8b5cf6; font-weight: 600;">${rate}% sobre vendas do mês</span>
                    </div>

                    <div style="background: var(--bg-body); border: 1px solid var(--border-color); border-radius: var(--radius-md); padding: 16px;">
                        <span style="font-size: 11px; font-weight: 700; color: var(--text-muted); text-transform: uppercase;">Progresso da Meta Global</span>
                        <div style="font-size: 22px; font-weight: 800; color: #1877F2; margin-top: 4px;">${totalPctSim}%</div>
                        <span style="font-size: 11px; color: var(--text-muted);">${sellerStats.filter(s => s.pct >= 100).length} de ${sellerStats.length} vendedores bateram a meta</span>
                    </div>
                </div>

                <!-- Tabela da Equipe com rolagem interna compacta -->
                <div class="table-responsive" style="margin-bottom: 18px; max-height: 420px; overflow-y: auto; border: 1px solid var(--border-color); border-radius: var(--radius-md);">
                    <table class="custom-table" style="width: 100%; margin: 0;">
                        <thead style="position: sticky; top: 0; z-index: 2; background: var(--bg-surface);">
                            <tr>
                                <th>Vendedor</th>
                                <th>Fechado (Mês)</th>
                                <th>Meta Individual</th>
                                <th>Atingimento</th>
                                <th>Comissão (${rate}%)</th>
                                <th style="text-align: center;">Status</th>
                            </tr>
                        </thead>
                        <tbody>
                            ${rowsHtml}
                        </tbody>
                    </table>
                </div>

                <div style="margin-top: 18px; padding-top: 16px; border-top: 1px dashed var(--border-color); display: flex; flex-direction: column; gap: 8px;">
                    <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
                        <span style="font-size: 12px; font-weight: 700; color: var(--text-primary); justify-content: flex-start;">
                            🧮 Simular Vendas Adicionais Equipe: <strong style="color: var(--primary);">R$ ${simVal.toLocaleString("pt-BR", { maximumFractionDigits: 0 })}</strong>
                        </span>
                        <span style="font-size: 11px; color: var(--text-muted); font-weight: 600;">Comissão extra estimada: R$ ${((simVal * rate) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}</span>
                    </div>
                    <input type="range" id="goals-simulation-slider" min="0" max="300000" step="10000" value="${simVal}" style="width: 100%; accent-color: var(--primary); cursor: pointer;">
                </div>
            `;
        }

        // Vincular escuta ao slider de simulação imediatamente após renderizar
        const slider = document.getElementById("goals-simulation-slider");
        if (slider) {
            slider.addEventListener("input", (e) => {
                this._simulatedValue = Number(e.target.value);
                this.renderGoalsCommissionPanel();
            });
        }
    },

    // ===========================================================================
    // 🎯 PAINEL DE PRIORIDADE MÁXIMA DO GERENTE: PRODUTIVIDADE DIÁRIA POR VENDEDOR
    // Leads Adicionados no Dia | Ligações Feitas no Dia | Propostas Preenchidas
    // ===========================================================================
    setDailyProdPeriod(period, customDate = "") {
        this._dailyProdPeriod = period;
        if (period === "custom" && customDate) {
            this._dailyProdCustomDate = customDate;
        } else if (period === "today") {
            const now = new Date();
            this._dailyProdCustomDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
        } else if (period === "yesterday") {
            const yest = new Date(Date.now() - 86400000);
            this._dailyProdCustomDate = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, "0")}-${String(yest.getDate()).padStart(2, "0")}`;
        }
        this.renderManagerDailyProductivity();
    },

    getLocalDateKey(rawDate) {
        if (!rawDate) return null;
        if (typeof rawDate === "number") {
            const d = new Date(rawDate);
            if (isNaN(d.getTime())) return null;
            return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
        }
        const str = String(rawDate).trim();
        if (/^\d{4}-\d{2}-\d{2}$/.test(str)) return str;
        if (/^\d{4}-\d{2}-\d{2}T(00:00|12:00)/.test(str)) return str.substring(0, 10);
        if (/^\d{2}\/\d{2}\/\d{4}$/.test(str)) {
            const [dd, mm, yyyy] = str.split("/");
            return `${yyyy}-${mm}-${dd}`;
        }
        const d = new Date(str);
        if (isNaN(d.getTime())) return null;
        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
    },

    matchesDailyProdFilter(rawDateOrTs) {
        const period = this._dailyProdPeriod || "today";
        if (period === "all") return true;

        const key = this.getLocalDateKey(rawDateOrTs);
        if (!key) return false;

        const now = new Date();
        const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

        if (period === "today") {
            return key === todayKey;
        }
        if (period === "yesterday") {
            const yest = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1);
            const yestKey = `${yest.getFullYear()}-${String(yest.getMonth() + 1).padStart(2, "0")}-${String(yest.getDate()).padStart(2, "0")}`;
            return key === yestKey;
        }
        if (period === "custom" && this._dailyProdCustomDate) {
            return key === this._dailyProdCustomDate;
        }
        if (period === "7d") {
            const limit = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 6);
            const limitKey = `${limit.getFullYear()}-${String(limit.getMonth() + 1).padStart(2, "0")}-${String(limit.getDate()).padStart(2, "0")}`;
            return key >= limitKey && key <= todayKey;
        }
        if (period === "month") {
            const monthPrefix = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
            return key.startsWith(monthPrefix);
        }
        return true;
    },

    computeSellerDailyStats() {
        const activeCompany = localStorage.getItem("activeCompany") || "Veeluen Solutions";
        const allUsers = Store.getUsers ? Store.getUsers() : [];

        // Filtrar vendedores e gestores comerciais ativos
        const sellers = allUsers.filter(u => {
            if (!u || !u.email) return false;
            const role = (u.role || "").toLowerCase().trim();
            if (role !== "seller" && role !== "manager" && role !== "admin") return false;
            if (u.status === "inactive" || u.status === "Inativo") return false;
            if (u.companyAccess && u.companyAccess !== "Ambas" && u.companyAccess !== activeCompany) return false;
            return true;
        });

        const statsMap = new Map();
        sellers.forEach(s => {
            const emailKey = s.email.toLowerCase().trim();
            statsMap.set(emailKey, {
                user: s,
                email: emailKey,
                name: s.name || s.email.split("@")[0],
                role: s.role || "seller",
                avatar: (s.avatar || (s.name || s.email).substring(0, 2)).toUpperCase(),
                companyAccess: s.companyAccess || "Ambas",
                leads: [],
                calls: [],
                channelCounts: { call: 0, whatsapp: 0, email: 0, other: 0 },
                proposals: [],
                totalProposalValue: 0,
                lastActivityTs: 0,
                lastActivityText: ""
            });
        });

        // Helper para encontrar o vendedor responsável por um registro (priorizando e-mail exato do vendedor que realizou a ação)
        const resolveSellerKey = (emailHint, nameHint, fallbackEmail) => {
            const e1 = (emailHint || "").toLowerCase().trim();
            const n1 = (nameHint || "").toLowerCase().trim();
            const f1 = (fallbackEmail || "").toLowerCase().trim();

            // 1. Correspondência exata pelo e-mail do vendedor que executou a ação (createdBy / userEmail)
            if (e1 && statsMap.has(e1)) {
                const st = statsMap.get(e1);
                const role = (st?.role || "").toLowerCase().trim();
                if (role === "seller" || role === "vendedor") return e1;
            }

            // 2. Se houver nome explícito do vendedor (ex: campo seller da proposta), priorizar nome completo exato antes do primeiro nome
            if (n1) {
                for (const [k, st] of statsMap.entries()) {
                    const uName = st.name.toLowerCase().trim();
                    if (uName === n1) return k;
                }
                for (const [k, st] of statsMap.entries()) {
                    const uName = st.name.toLowerCase().trim();
                    const uFirst = uName.split(" ")[0];
                    if (uFirst.length >= 3 && n1.split(" ")[0] === uFirst) {
                        return k;
                    }
                }
            }

            // 3. Correspondência por e-mail fallback se for vendedor (ex: owner do lead)
            if (f1 && statsMap.has(f1)) {
                const st = statsMap.get(f1);
                const role = (st?.role || "").toLowerCase().trim();
                if (role === "seller" || role === "vendedor") return f1;
            }

            // 4. Correspondência por e-mail principal ou fallback (gestores/admins)
            if (e1 && statsMap.has(e1)) return e1;
            if (f1 && statsMap.has(f1)) return f1;

            // 5. Tentar correspondência caso owner tenha sido salvo como nome
            if (f1) {
                for (const [k, st] of statsMap.entries()) {
                    const uName = st.name.toLowerCase().trim();
                    if (uName === f1 || (uName.split(" ")[0].length >= 3 && f1.includes(uName.split(" ")[0]))) {
                        return k;
                    }
                }
            }
            return null;
        };

        const registerActivity = (st, ts, label) => {
            const numTs = typeof ts === "number" ? ts : new Date(ts).getTime();
            if (!isNaN(numTs) && numTs > st.lastActivityTs) {
                st.lastActivityTs = numTs;
                st.lastActivityText = label;
            }
        };

        // 1. CONTABILIZAR LEADS ADICIONADOS E LIGAÇÕES NAS INTERAÇÕES DOS LEADS
        const activeLeads = (Store.getLeads ? Store.getLeads() : []).filter(l => !(Store.isTestArtifactRecord && Store.isTestArtifactRecord(l)));
        const leadById = new Map();

        activeLeads.forEach(lead => {
            if (!lead) return;
            leadById.set(String(lead.id), lead);

            const leadTs = Store.getLeadTimestamp ? Store.getLeadTimestamp(lead) : (lead.createdAt ? new Date(lead.createdAt).getTime() : 0);
            if (leadTs > 0 && this.matchesDailyProdFilter(leadTs)) {
                const creatorHint = (lead.createdBy && lead.createdBy !== "sistema@vellia.com") ? lead.createdBy : (lead.owner || lead.stageHistory?.[0]?.userEmail || "");
                const sellerKey = resolveSellerKey(creatorHint, "", lead.owner);
                if (sellerKey && statsMap.has(sellerKey)) {
                    const st = statsMap.get(sellerKey);
                    st.leads.push({
                        id: lead.id,
                        company: lead.company || "Empresa sem nome",
                        contact: lead.contact || "—",
                        phone: lead.whatsapp || lead.phone || "—",
                        stage: lead.stage || "Contato",
                        timestamp: leadTs
                    });
                    registerActivity(st, leadTs, `Novo Lead: ${lead.company || "Cliente"}`);
                }
            }

            // Verificar interações do lead para contabilizar INTERAÇÕES NO DIA (Ligação, WhatsApp, E-mail, Reunião, Visita)
            const interactions = Array.isArray(lead.interactions) ? lead.interactions : [];
            interactions.forEach(int => {
                if (!int) return;
                const rawType = String(int.type || "").trim();
                const typeStr = rawType.toLowerCase();
                const descStr = String(int.description || "");
                const idStr = String(int.id || "");

                // Ignorar laudos técnicos de inspeção e redirecionamentos automáticos de carteira
                if (typeStr === "inspeção" || typeStr === "inspecao" || typeStr.includes("inspe")) return;
                if (idStr.startsWith("assign_") || descStr.includes("Lead redirecionado de")) return;

                let channelLabel = "Interação";
                let channelKey = "other";
                if (typeStr === "ligação" || typeStr === "ligacao" || typeStr.includes("liga") || typeStr.includes("telefone") || typeStr.includes("call")) {
                    channelLabel = "Ligação";
                    channelKey = "call";
                } else if (typeStr.includes("whatsapp") || typeStr === "wa" || descStr.toLowerCase().includes("whatsapp")) {
                    channelLabel = "WhatsApp";
                    channelKey = "whatsapp";
                } else if (typeStr.includes("mail") || descStr.toLowerCase().includes("e-mail")) {
                    channelLabel = "E-mail";
                    channelKey = "email";
                } else if (typeStr.includes("reuni")) {
                    channelLabel = "Reunião";
                    channelKey = "other";
                } else if (typeStr.includes("visit")) {
                    channelLabel = "Visita";
                    channelKey = "other";
                } else {
                    channelLabel = rawType && rawType !== "undefined" ? rawType : "Contato";
                    channelKey = "other";
                }

                let intTs = int.timestamp ? new Date(int.timestamp).getTime() : 0;
                if ((!intTs || isNaN(intTs)) && typeof int.id === "string" && int.id.startsWith("int_")) {
                    const parsed = parseInt(int.id.split("_")[1], 10);
                    if (!isNaN(parsed)) intTs = parsed;
                }
                if (intTs > 0 && this.matchesDailyProdFilter(intTs)) {
                    const userHint = (int.userEmail && int.userEmail !== "sistema@vellia.com") ? int.userEmail : (int.user || lead.owner || "");
                    const sellerKey = resolveSellerKey(userHint, int.user || "", lead.owner);
                    if (sellerKey && statsMap.has(sellerKey)) {
                        const st = statsMap.get(sellerKey);
                        st.calls.push({
                            id: int.id || `int_${intTs}`,
                            leadId: lead.id,
                            channel: channelLabel,
                            channelKey: channelKey,
                            company: lead.company || "Cliente",
                            contact: lead.contact || "—",
                            phone: lead.whatsapp || lead.phone || "—",
                            description: int.description || `${channelLabel} comercial registrada`,
                            timestamp: intTs
                        });
                        if (st.channelCounts && st.channelCounts[channelKey] !== undefined) {
                            st.channelCounts[channelKey] += 1;
                        }
                        registerActivity(st, intTs, `${channelLabel}: ${lead.company || "Cliente"}`);
                    }
                }
            });
        });

        // Contabilizar também atividades ao vivo de ligação/contato caso não estejam duplicadas
        const liveActs = this.getLiveActivities ? this.getLiveActivities() : [];
        liveActs.forEach(act => {
            if (!act || !act.activity) return;
            const matchesComp = !act.workspace || act.workspace === activeCompany;
            if (!matchesComp) return;
            const actText = act.activity.toLowerCase();
            if (!actText.includes("liga") && !actText.includes("📞") && !actText.includes("telefon") && !actText.includes("whatsapp") && !actText.includes("mail")) return;

            const actTs = act.startedAt ? new Date(act.startedAt).getTime() : 0;
            if (actTs > 0 && this.matchesDailyProdFilter(actTs)) {
                const sellerKey = resolveSellerKey(act.sellerEmail, act.sellerName, "");
                if (sellerKey && statsMap.has(sellerKey)) {
                    const st = statsMap.get(sellerKey);
                    const chKey = actText.includes("whatsapp") ? "whatsapp" : (actText.includes("mail") ? "email" : "call");
                    const chLabel = chKey === "whatsapp" ? "WhatsApp" : (chKey === "email" ? "E-mail" : "Ligação");
                    st.calls.push({
                        id: act.id || `live_${actTs}`,
                        leadId: "",
                        channel: chLabel,
                        channelKey: chKey,
                        company: "Bloco de Prospecção / Contato",
                        contact: act.sellerName || st.name,
                        phone: "—",
                        description: `${act.activity} (${act.actualMinutes || act.durationMinutes || 0} min)`,
                        timestamp: actTs
                    });
                    if (st.channelCounts && st.channelCounts[chKey] !== undefined) {
                        st.channelCounts[chKey] += 1;
                    }
                    registerActivity(st, actTs, `Atividade: ${act.activity}`);
                }
            }
        });

        // 2. CONTABILIZAR PROPOSTAS PREENCHIDAS NO PERÍODO
        const allProposals = (Store.getProposals ? Store.getProposals() : []).filter(p => !(Store.isTestArtifactRecord && Store.isTestArtifactRecord(p)));
        allProposals.forEach(prop => {
            if (!prop) return;
            let propTs = 0;
            if (prop.createdAt) {
                const t = new Date(prop.createdAt).getTime();
                if (!isNaN(t) && t > 0) propTs = t;
            }
            if (!propTs && typeof prop.id === "string" && prop.id.startsWith("prop_")) {
                const parsed = parseInt(prop.id.split("_")[1], 10);
                if (!isNaN(parsed) && parsed > 1000000000000) propTs = parsed;
            }
            const matchesCreated = propTs > 0 && this.matchesDailyProdFilter(propTs);
            const matchesSent = prop.sentAt && this.matchesDailyProdFilter(prop.sentAt);

            if (matchesCreated || matchesSent) {
                const effectiveTs = propTs || (prop.sentAt ? new Date(prop.sentAt).getTime() : Date.now());
                const assocLead = prop.leadId ? leadById.get(String(prop.leadId)) : null;
                const authorHint = (prop.createdBy && prop.createdBy !== "sistema@vellia.com") ? prop.createdBy : (prop.authorEmail || prop.ownerEmail || "");
                const sellerKey = resolveSellerKey(authorHint, prop.seller || "", assocLead?.owner || "");

                if (sellerKey && statsMap.has(sellerKey)) {
                    const st = statsMap.get(sellerKey);
                    const val = parseFloat(prop.value) || 0;
                    st.proposals.push({
                        id: prop.id,
                        budgetNumber: prop.budgetNumber || prop.id.substring(0, 6),
                        company: prop.company || assocLead?.company || "Cliente",
                        title: prop.title || prop.service || "Orçamento Comercial",
                        value: val,
                        status: prop.status || "Enviada",
                        timestamp: effectiveTs
                    });
                    st.totalProposalValue += val;
                    registerActivity(st, effectiveTs, `Proposta: ${prop.company || "Cliente"}`);
                }
            }
        });

        // Converter em lista: exibir todos os vendedores (role=seller) + gestores/admins que tiveram atividade no período
        const allStats = Array.from(statsMap.values());
        const sellerList = allStats.filter(st => {
            if ((st.role || "").toLowerCase() === "seller") return true;
            return st.leads.length > 0 || st.calls.length > 0 || st.proposals.length > 0;
        }).sort((a, b) => {
            const scoreA = (a.leads.length * 3) + (a.calls.length * 2) + (a.proposals.length * 4) + (a.role === "seller" ? 0.5 : 0);
            const scoreB = (b.leads.length * 3) + (b.calls.length * 2) + (b.proposals.length * 4) + (b.role === "seller" ? 0.5 : 0);
            if (scoreB !== scoreA) return scoreB - scoreA;
            return a.name.localeCompare(b.name);
        });

        // Ordenar itens internos por horário mais recente
        sellerList.forEach(st => {
            st.leads.sort((a, b) => b.timestamp - a.timestamp);
            st.calls.sort((a, b) => b.timestamp - a.timestamp);
            st.proposals.sort((a, b) => b.timestamp - a.timestamp);
        });

        const totals = sellerList.reduce((acc, st) => {
            acc.leads += st.leads.length;
            acc.calls += st.calls.length;
            acc.channelCounts.call += (st.channelCounts?.call || 0);
            acc.channelCounts.whatsapp += (st.channelCounts?.whatsapp || 0);
            acc.channelCounts.email += (st.channelCounts?.email || 0);
            acc.channelCounts.other += (st.channelCounts?.other || 0);
            acc.proposals += st.proposals.length;
            acc.proposalsValue += st.totalProposalValue;
            if (st.leads.length > 0 || st.calls.length > 0 || st.proposals.length > 0) {
                acc.activeSellers += 1;
            }
            return acc;
        }, { leads: 0, calls: 0, channelCounts: { call: 0, whatsapp: 0, email: 0, other: 0 }, proposals: 0, proposalsValue: 0, activeSellers: 0 });

        return { sellerList, totals };
    },

    injectDailyPanelStyles() {
        if (document.getElementById("mdp-harmonic-styles")) return;
        const style = document.createElement("style");
        style.id = "mdp-harmonic-styles";
        style.textContent = `
            #manager-daily-productivity-panel,
            #seller-daily-detail-modal,
            #quick-call-log-modal {
                --mdp-font-display: 'Plus Jakarta Sans', 'Inter', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
                --mdp-font-sans: 'Inter', 'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif;
                font-family: var(--mdp-font-sans);
                -webkit-font-smoothing: antialiased;
                -moz-osx-font-smoothing: grayscale;
                font-feature-settings: "cv02", "cv03", "cv04", "cv11";
            }
            #manager-daily-productivity-panel button,
            #manager-daily-productivity-panel input,
            #manager-daily-productivity-panel select,
            #seller-daily-detail-modal button,
            #seller-daily-detail-modal select,
            #quick-call-log-modal button,
            #quick-call-log-modal select,
            #quick-call-log-modal textarea {
                font-family: var(--mdp-font-sans);
                letter-spacing: -0.01em;
            }
            .mdp-segmented-group {
                display: inline-flex;
                background: var(--bg-app, #F1F5F9);
                border: 1px solid var(--border-color, #E2E8F0);
                border-radius: 10px;
                padding: 3px;
                gap: 2px;
            }
            .mdp-seg-btn {
                padding: 6px 13px;
                font-size: 12px;
                font-weight: 600;
                border-radius: 7px;
                border: none;
                cursor: pointer;
                transition: all 0.18s cubic-bezier(0.16, 1, 0.3, 1);
                background: transparent;
                color: var(--text-secondary, #64748B);
            }
            .mdp-seg-btn:hover {
                color: var(--text-primary, #0F172A);
            }
            .mdp-seg-btn.active {
                background: var(--bg-surface, #FFFFFF);
                color: var(--primary, #4F46E5);
                font-weight: 700;
                box-shadow: 0 1px 3px rgba(15, 23, 42, 0.08), 0 1px 2px rgba(15, 23, 42, 0.04);
            }
            .mdp-kpi-card {
                position: relative;
                background: var(--bg-surface, #FFFFFF);
                border: 1px solid var(--border-color, #E2E8F0);
                border-radius: 14px;
                padding: 18px 20px;
                cursor: pointer;
                transition: all 0.22s cubic-bezier(0.16, 1, 0.3, 1);
                display: flex;
                flex-direction: column;
                justify-content: space-between;
                gap: 12px;
                overflow: hidden;
                box-shadow: 0 1px 3px rgba(15, 23, 42, 0.02);
            }
            .mdp-kpi-card::before {
                content: '';
                position: absolute;
                top: 0; left: 0; right: 0;
                height: 3px;
                background: var(--card-accent, #4F46E5);
                opacity: 0.85;
                transition: height 0.2s ease;
            }
            .mdp-kpi-card:hover {
                transform: translateY(-2px);
                border-color: var(--card-border-hover, #C7D2FE);
                box-shadow: 0 12px 24px -6px rgba(15, 23, 42, 0.07);
            }
            .mdp-kpi-card:hover .mdp-kpi-arrow {
                transform: translateX(3px);
            }
            .mdp-kpi-arrow {
                transition: transform 0.2s ease;
                display: inline-flex;
            }
            .mdp-seller-row {
                display: grid;
                grid-template-columns: 1.55fr 0.95fr 1.1fr 1.1fr 1.3fr;
                align-items: center;
                padding: 13px 18px;
                gap: 12px;
                border-bottom: 1px solid var(--border-color, #F1F5F9);
                transition: background 0.15s ease;
            }
            .mdp-seller-row:last-child {
                border-bottom: none;
            }
            .mdp-seller-row:hover {
                background: var(--bg-app, #F8FAFC);
            }
            .mdp-metric-pill {
                display: inline-flex;
                align-items: center;
                justify-content: center;
                gap: 7px;
                min-width: 112px;
                height: 36px;
                padding: 0 13px;
                border-radius: 9px;
                font-size: 12.5px;
                font-weight: 600;
                cursor: pointer;
                transition: all 0.18s cubic-bezier(0.16, 1, 0.3, 1);
                border: 1px solid var(--border-color, #E2E8F0);
                background: var(--bg-app, #F8FAFC);
                color: var(--text-muted, #94A3B8);
            }
            .mdp-metric-pill:hover {
                transform: translateY(-1px);
                border-color: #CBD5E1;
                color: var(--text-primary, #0F172A);
                box-shadow: 0 3px 8px rgba(15, 23, 42, 0.05);
            }
            .mdp-metric-pill.has-leads {
                background: rgba(79, 70, 229, 0.07);
                border-color: rgba(79, 70, 229, 0.28);
                color: #4338CA;
            }
            .mdp-metric-pill.has-leads:hover {
                background: rgba(79, 70, 229, 0.12);
                border-color: #4F46E5;
                box-shadow: 0 4px 12px rgba(79, 70, 229, 0.14);
            }
            .mdp-metric-pill.has-calls {
                background: rgba(16, 185, 129, 0.08);
                border-color: rgba(16, 185, 129, 0.3);
                color: #047857;
            }
            .mdp-metric-pill.has-calls:hover {
                background: rgba(16, 185, 129, 0.14);
                border-color: #10B981;
                box-shadow: 0 4px 12px rgba(16, 185, 129, 0.15);
            }
            .mdp-metric-pill.has-proposals {
                background: rgba(124, 58, 237, 0.07);
                border-color: rgba(124, 58, 237, 0.28);
                color: #6D28D9;
                height: auto;
                min-height: 36px;
                padding: 5px 13px;
                flex-direction: column;
                gap: 1px;
            }
            .mdp-metric-pill.has-proposals:hover {
                background: rgba(124, 58, 237, 0.13);
                border-color: #7C3AED;
                box-shadow: 0 4px 12px rgba(124, 58, 237, 0.14);
            }
            .mdp-pill-num {
                font-family: var(--mdp-font-display);
                font-size: 14.5px;
                font-weight: 700;
                font-variant-numeric: tabular-nums;
                letter-spacing: -0.02em;
            }
            .mdp-quick-add-call {
                width: 32px;
                height: 36px;
                border-radius: 9px;
                border: 1px dashed rgba(16, 185, 129, 0.45);
                background: rgba(16, 185, 129, 0.04);
                color: #059669;
                font-weight: 700;
                font-size: 11.5px;
                cursor: pointer;
                display: inline-flex;
                align-items: center;
                justify-content: center;
                transition: all 0.15s ease;
                flex-shrink: 0;
            }
            .mdp-quick-add-call:hover {
                background: #10B981;
                color: #FFFFFF;
                border-style: solid;
                border-color: #10B981;
                box-shadow: 0 3px 8px rgba(16, 185, 129, 0.25);
            }
        `;
        document.head.appendChild(style);
    },

    renderManagerDailyProductivity(skipIfUnchanged = false) {
        const container = document.getElementById("manager-daily-productivity-panel");
        if (!container) return;

        this.injectDailyPanelStyles();

        const { sellerList, totals } = this.computeSellerDailyStats();
        this._lastSellerDailyStats = sellerList;
        this._lastDailyTotals = totals;

        const period = this._dailyProdPeriod || "today";
        const sig = `${period}|${this._dailyProdCustomDate}|${totals.leads}|${totals.calls}|${totals.proposals}|${totals.proposalsValue}|${sellerList.map(s => `${s.email}:${s.leads.length}:${s.calls.length}:${s.proposals.length}:${s.lastActivityTs}`).join(",")}`;
        if (skipIfUnchanged && this._lastDailyProdSig === sig && container.innerHTML.trim().length > 0) {
            return;
        }
        this._lastDailyProdSig = sig;

        const now = new Date();
        const todayIso = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
        const todayBr = now.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });

        const periodLabels = {
            today: `Hoje, ${todayBr}`,
            yesterday: "Ontem",
            "7d": "Últimos 7 Dias",
            month: "Este Mês",
            all: "Histórico Completo",
            custom: this._dailyProdCustomDate ? this._dailyProdCustomDate.split("-").reverse().join("/") : todayBr
        };
        const currentPeriodLabel = periodLabels[period] || periodLabels.today;

        const fmtCurrency = (v) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v || 0);

        const roleLabels = {
            seller: { label: "Consultor(a)", color: "#059669", bg: "rgba(16, 185, 129, 0.08)" },
            manager: { label: "Gestão Comercial", color: "#4F46E5", bg: "rgba(79, 70, 229, 0.08)" },
            admin: { label: "Diretoria", color: "#7C3AED", bg: "rgba(124, 58, 237, 0.08)" }
        };

        // Paleta harmônica e sofisticada de avatares para diferenciar visualmente cada vendedor
        const avatarPalettes = [
            "linear-gradient(135deg, #4F46E5 0%, #6366F1 100%)",
            "linear-gradient(135deg, #059669 0%, #10B981 100%)",
            "linear-gradient(135deg, #7C3AED 0%, #8B5CF6 100%)",
            "linear-gradient(135deg, #0284C7 0%, #38BDF8 100%)",
            "linear-gradient(135deg, #D97706 0%, #F59E0B 100%)",
            "linear-gradient(135deg, #E11D48 0%, #F43F5E 100%)"
        ];

        // Ícones SVG Vetoriais Limpos (Feather / Lucide)
        const svgUsers = `<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/></svg>`;
        const svgPhone = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>`;
        const svgFile = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>`;
        const svgArrowRight = `<svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><line x1="5" y1="12" x2="19" y2="12"/><polyline points="12 5 19 12 12 19"/></svg>`;

        container.innerHTML = `
            <div style="padding: 24px 26px;">
                <!-- Cabeçalho Executivo & Controles Harmônicos -->
                <div style="display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 16px; margin-bottom: 22px;">
                    <div style="display: flex; align-items: center; gap: 14px;">
                        <div style="width: 44px; height: 44px; border-radius: 12px; background: linear-gradient(135deg, #4F46E5 0%, #6366F1 100%); color: #FFFFFF; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 12px rgba(79, 70, 229, 0.22); flex-shrink: 0;">
                            <svg width="21" height="21" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/></svg>
                        </div>
                        <div>
                            <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                                <h3 style="margin: 0; font-family: var(--mdp-font-display); font-size: 18px; font-weight: 700; color: var(--text-primary, #0F172A); letter-spacing: -0.025em;">
                                    Produtividade Diária por Vendedor
                                </h3>
                                <span style="display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 600; padding: 3px 10px; border-radius: 99px; background: rgba(225, 29, 72, 0.08); color: #E11D48; border: 1px solid rgba(225, 29, 72, 0.18);">
                                    <span style="width: 6px; height: 6px; border-radius: 50%; background: #E11D48; display: inline-block;"></span>
                                    Prioridade Máxima
                                </span>
                                <span style="display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; font-weight: 600; padding: 3px 10px; border-radius: 99px; background: var(--bg-app, #F1F5F9); color: var(--text-secondary, #475569); border: 1px solid var(--border-color, #E2E8F0);">
                                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="4" width="18" height="18" rx="2" ry="2"/><line x1="16" y1="2" x2="16" y2="6"/><line x1="8" y1="2" x2="8" y2="6"/><line x1="3" y1="10" x2="21" y2="10"/></svg>
                                    ${currentPeriodLabel}
                                </span>
                                <span style="display: inline-flex; align-items: center; gap: 5px; font-size: 11px; font-weight: 600; padding: 3px 10px; border-radius: 99px; background: rgba(16, 185, 129, 0.09); color: #059669; border: 1px solid rgba(16, 185, 129, 0.25);">
                                    <span style="width: 6px; height: 6px; border-radius: 50%; background: #10B981; display: inline-block; box-shadow: 0 0 6px #10B981;"></span>
                                    Tempo Real (Supabase)
                                </span>
                            </div>
                            <p style="margin: 4px 0 0 0; font-size: 13px; font-weight: 400; color: var(--text-secondary, #64748B); letter-spacing: -0.005em;">
                                Acompanhamento em tempo real de <strong style="font-weight: 600; color: var(--text-primary, #1E293B);">Leads Adicionados</strong>, <strong style="font-weight: 600; color: var(--text-primary, #1E293B);">Interações no Dia (Ligação, WhatsApp e E-mail)</strong> e <strong style="font-weight: 600; color: var(--text-primary, #1E293B);">Propostas Preenchidas</strong>.
                            </p>
                        </div>
                    </div>

                    <!-- Controles Segmentados de Dia + Sincronizar + Botão Registrar Interação -->
                    <div style="display: flex; align-items: center; gap: 10px; flex-wrap: wrap;">
                        <div class="mdp-segmented-group">
                            <button type="button" class="mdp-seg-btn ${period === 'today' ? 'active' : ''}" onclick="window.Dashboard.setDailyProdPeriod('today')">Hoje</button>
                            <button type="button" class="mdp-seg-btn ${period === 'yesterday' ? 'active' : ''}" onclick="window.Dashboard.setDailyProdPeriod('yesterday')">Ontem</button>
                            <button type="button" class="mdp-seg-btn ${period === '7d' ? 'active' : ''}" onclick="window.Dashboard.setDailyProdPeriod('7d')">7 Dias</button>
                            <button type="button" class="mdp-seg-btn ${period === 'month' ? 'active' : ''}" onclick="window.Dashboard.setDailyProdPeriod('month')">Mês</button>
                            <button type="button" class="mdp-seg-btn ${period === 'all' ? 'active' : ''}" onclick="window.Dashboard.setDailyProdPeriod('all')">Tudo</button>
                        </div>

                        <input type="date" id="manager-daily-date-picker" value="${this._dailyProdCustomDate || todayIso}" onchange="window.Dashboard.setDailyProdPeriod('custom', this.value)" title="Selecionar data específica" style="height: 36px; padding: 0 11px; font-size: 12.5px; font-weight: 600; border-radius: 10px; border: 1px solid var(--border-color, #E2E8F0); background: var(--bg-surface, #FFFFFF); color: var(--text-primary, #0F172A); cursor: pointer; outline: none;">

                        <button type="button" id="btn-mdp-force-sync" onclick="window.Dashboard.forceCloudSync(this)" title="Sincronizar dados em tempo real com a nuvem" style="height: 36px; padding: 0 12px; font-size: 12px; font-weight: 600; border-radius: 10px; background: var(--bg-surface, #FFFFFF); color: var(--text-primary, #1E293B); border: 1px solid var(--border-color, #E2E8F0); cursor: pointer; display: inline-flex; align-items: center; gap: 6px; transition: all 0.15s ease;">
                            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"><polyline points="23 4 23 10 17 10"/><polyline points="1 20 1 14 7 14"/><path d="M3.51 9a9 9 0 0 1 14.85-3.36L23 10M1 14l4.64 4.36A9 9 0 0 0 20.49 15"/></svg>
                            <span>Sincronizar</span>
                        </button>

                        <button type="button" onclick="window.Dashboard.openQuickCallModal()" style="height: 36px; padding: 0 15px; font-size: 12.5px; font-weight: 600; border-radius: 10px; background: linear-gradient(135deg, #10B981 0%, #059669 100%); color: #FFFFFF; border: none; cursor: pointer; display: inline-flex; align-items: center; gap: 7px; box-shadow: 0 4px 12px rgba(16, 185, 129, 0.22); transition: all 0.2s ease;" onmouseover="this.style.transform='translateY(-1px)'" onmouseout="this.style.transform='none'">
                            ${svgPhone}
                            <span>Registrar Interação</span>
                        </button>
                    </div>
                </div>

                <!-- 3 GRANDES CARDS EXECUTIVOS CLICÁVEIS -->
                <div style="display: grid; grid-template-columns: repeat(auto-fit, minmax(250px, 1fr)); gap: 16px; margin-bottom: 22px;">
                    <!-- Card 1: Leads Adicionados -->
                    <div id="card-daily-total-leads" class="mdp-kpi-card" style="--card-accent: #4F46E5; --card-border-hover: #A5B4FC;" role="button" tabindex="0" onclick="window.Dashboard.openSellerDailyDetailModal('all', 'leads')">
                        <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;">
                            <div>
                                <span style="font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-secondary, #64748B); display: block; margin-bottom: 6px;">
                                    Leads Adicionados (${period === 'today' ? 'Hoje' : currentPeriodLabel})
                                </span>
                                <div style="font-family: var(--mdp-font-display); font-size: 34px; font-weight: 700; color: var(--text-primary, #0F172A); line-height: 1.05; letter-spacing: -0.03em; font-variant-numeric: tabular-nums;" id="mgr-total-leads-today">
                                    ${totals.leads}
                                </div>
                            </div>
                            <div style="width: 42px; height: 42px; border-radius: 11px; background: rgba(79, 70, 229, 0.09); color: #4F46E5; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><line x1="19" y1="8" x2="19" y2="14"/><line x1="22" y1="11" x2="16" y2="11"/></svg>
                            </div>
                        </div>
                        <div style="display: flex; align-items: center; justify-content: space-between; padding-top: 10px; border-top: 1px solid var(--border-color, #F1F5F9); font-size: 12px; font-weight: 600; color: #4F46E5;">
                            <span>Ver leads cadastrados</span>
                            <span class="mdp-kpi-arrow">${svgArrowRight}</span>
                        </div>
                    </div>

                    <!-- Card 2: Interações no Dia (Ligação, WhatsApp e E-mail) -->
                    <div id="card-daily-total-calls" class="mdp-kpi-card" style="--card-accent: #10B981; --card-border-hover: #6EE7B7;" role="button" tabindex="0" onclick="window.Dashboard.openSellerDailyDetailModal('all', 'calls')">
                        <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;">
                            <div>
                                <span style="font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-secondary, #64748B); display: block; margin-bottom: 6px;">
                                    Interações no Dia (${period === 'today' ? 'Hoje' : currentPeriodLabel})
                                </span>
                                <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                                    <span style="font-family: var(--mdp-font-display); font-size: 34px; font-weight: 700; color: var(--text-primary, #0F172A); line-height: 1.05; letter-spacing: -0.03em; font-variant-numeric: tabular-nums;" id="mgr-total-calls-today">
                                        ${totals.calls}
                                    </span>
                                    <div style="display: inline-flex; align-items: center; gap: 5px; flex-wrap: wrap;">
                                        <span style="font-size: 11px; font-weight: 600; padding: 2px 7px; border-radius: 6px; background: rgba(16, 185, 129, 0.1); color: #059669;" title="Ligações telefônicas">📞 ${totals.channelCounts?.call || 0}</span>
                                        <span style="font-size: 11px; font-weight: 600; padding: 2px 7px; border-radius: 6px; background: rgba(37, 211, 102, 0.12); color: #15803D;" title="Contatos via WhatsApp">💬 ${totals.channelCounts?.whatsapp || 0}</span>
                                        <span style="font-size: 11px; font-weight: 600; padding: 2px 7px; border-radius: 6px; background: rgba(59, 130, 246, 0.1); color: #2563EB;" title="Contatos via E-mail">✉️ ${totals.channelCounts?.email || 0}</span>
                                    </div>
                                </div>
                            </div>
                            <div style="width: 42px; height: 42px; border-radius: 11px; background: rgba(16, 185, 129, 0.1); color: #059669; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 11.5a8.38 8.38 0 0 1-.9 3.8 8.5 8.5 0 0 1-7.6 4.7 8.38 8.38 0 0 1-3.8-.9L3 21l1.9-5.7a8.38 8.38 0 0 1-.9-3.8 8.5 8.5 0 0 1 4.7-7.6 8.38 8.38 0 0 1 3.8-.9h.5a8.48 8.48 0 0 1 8 8v.5z"/></svg>
                            </div>
                        </div>
                        <div style="display: flex; align-items: center; justify-content: space-between; padding-top: 10px; border-top: 1px solid var(--border-color, #F1F5F9); font-size: 12px; font-weight: 600; color: #059669;">
                            <span>Ver histórico de interações (Ligação, WhatsApp e E-mail)</span>
                            <span class="mdp-kpi-arrow">${svgArrowRight}</span>
                        </div>
                    </div>

                    <!-- Card 3: Propostas Preenchidas -->
                    <div id="card-daily-total-proposals" class="mdp-kpi-card" style="--card-accent: #7C3AED; --card-border-hover: #C4B5FD;" role="button" tabindex="0" onclick="window.Dashboard.openSellerDailyDetailModal('all', 'proposals')">
                        <div style="display: flex; align-items: flex-start; justify-content: space-between; gap: 12px;">
                            <div>
                                <span style="font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: 0.05em; color: var(--text-secondary, #64748B); display: block; margin-bottom: 6px;">
                                    Propostas Preenchidas (${period === 'today' ? 'Hoje' : currentPeriodLabel})
                                </span>
                                <div style="display: flex; align-items: baseline; gap: 10px; flex-wrap: wrap;">
                                    <span style="font-family: var(--mdp-font-display); font-size: 34px; font-weight: 700; color: var(--text-primary, #0F172A); line-height: 1.05; letter-spacing: -0.03em; font-variant-numeric: tabular-nums;" id="mgr-total-proposals-today">
                                        ${totals.proposals}
                                    </span>
                                    <span style="font-family: var(--mdp-font-display); font-size: 13px; font-weight: 700; color: #6D28D9; background: rgba(124, 58, 237, 0.1); padding: 3px 9px; border-radius: 7px;">
                                        ${fmtCurrency(totals.proposalsValue)}
                                    </span>
                                </div>
                            </div>
                            <div style="width: 42px; height: 42px; border-radius: 11px; background: rgba(124, 58, 237, 0.1); color: #7C3AED; display: flex; align-items: center; justify-content: center; flex-shrink: 0;">
                                <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
                            </div>
                        </div>
                        <div style="display: flex; align-items: center; justify-content: space-between; padding-top: 10px; border-top: 1px solid var(--border-color, #F1F5F9); font-size: 12px; font-weight: 600; color: #7C3AED;">
                            <span>Ver orçamentos emitidos</span>
                            <span class="mdp-kpi-arrow">${svgArrowRight}</span>
                        </div>
                    </div>
                </div>

                <!-- TABELA / GRID EXECUTIVO POR VENDEDOR -->
                <div style="border: 1px solid var(--border-color, #E2E8F0); border-radius: 14px; overflow: hidden; background: var(--bg-surface, #FFFFFF);">
                    <!-- Cabeçalho da Grade -->
                    <div style="display: grid; grid-template-columns: 1.55fr 0.95fr 1.1fr 1.1fr 1.3fr; align-items: center; background: var(--bg-app, #F8FAFC); border-bottom: 1px solid var(--border-color, #E2E8F0); padding: 11px 18px; font-size: 11px; font-weight: 600; color: var(--text-secondary, #64748B); text-transform: uppercase; letter-spacing: 0.05em; gap: 12px;">
                        <div>Vendedor / Responsável</div>
                        <div style="text-align: center;">Leads no Dia</div>
                        <div style="text-align: center;">Interações no Dia</div>
                        <div style="text-align: center;">Propostas Preenchidas</div>
                        <div style="text-align: right;">Status & Ações</div>
                    </div>

                    <!-- Linhas de Vendedores -->
                    <div>
                        ${sellerList.length === 0 ? `
                            <div style="padding: 28px; text-align: center; color: var(--text-muted); font-size: 13px;">
                                Nenhum vendedor encontrado para esta empresa.
                            </div>
                        ` : sellerList.map((st, idx) => {
            const rStyle = roleLabels[st.role] || roleLabels.seller;
            const hasAny = st.leads.length > 0 || st.calls.length > 0 || st.proposals.length > 0;
            const lastTimeStr = st.lastActivityTs > 0
                ? new Date(st.lastActivityTs).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
                : null;
            const avatarBg = avatarPalettes[idx % avatarPalettes.length];

            return `
                            <div class="mdp-seller-row">
                                <!-- Coluna 0: Vendedor -->
                                <div onclick="window.Dashboard.openSellerDailyDetailModal('${st.email}', 'all')" style="display: flex; align-items: center; gap: 12px; min-width: 0; cursor: pointer;" title="Ver relatório completo de ${st.name}">
                                    <div style="position: relative; width: 38px; height: 38px; border-radius: 10px; background: ${avatarBg}; color: #FFFFFF; display: flex; align-items: center; justify-content: center; font-family: var(--mdp-font-display); font-weight: 700; font-size: 13px; flex-shrink: 0; box-shadow: 0 2px 6px rgba(15, 23, 42, 0.1);">
                                        ${st.avatar}
                                        ${hasAny ? `<span style="position: absolute; bottom: -2px; right: -2px; width: 10px; height: 10px; border-radius: 50%; background: #10B981; border: 2px solid var(--bg-surface, #FFFFFF);"></span>` : ''}
                                    </div>
                                    <div style="min-width: 0;">
                                        <div style="display: flex; align-items: center; gap: 7px; flex-wrap: wrap;">
                                            <span style="font-family: var(--mdp-font-display); font-size: 14px; font-weight: 600; color: var(--text-primary, #0F172A); letter-spacing: -0.01em; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${st.name}</span>
                                            <span style="font-size: 10px; font-weight: 600; padding: 2px 7px; border-radius: 6px; background: ${rStyle.bg}; color: ${rStyle.color};">
                                                ${rStyle.label}
                                            </span>
                                        </div>
                                        <div style="font-size: 12px; font-weight: 400; color: var(--text-secondary, #64748B); margin-top: 1px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                                            ${st.email}
                                        </div>
                                    </div>
                                </div>

                                <!-- Coluna 1: Leads Adicionados -->
                                <div style="text-align: center;">
                                    <button type="button" class="mdp-metric-pill btn-daily-seller-leads ${st.leads.length > 0 ? 'has-leads' : ''}" data-seller="${st.email}" onclick="window.Dashboard.openSellerDailyDetailModal('${st.email}', 'leads')" title="Ver leads adicionados por ${st.name}">
                                        ${svgUsers}
                                        <span class="mdp-pill-num">${st.leads.length}</span>
                                        <span>${st.leads.length === 1 ? 'Lead' : 'Leads'}</span>
                                    </button>
                                </div>

                                <!-- Coluna 2: Interações no Dia (Ligação, WhatsApp, E-mail) -->
                                <div style="text-align: center;">
                                    <div style="display: inline-flex; align-items: center; gap: 6px;">
                                        <button type="button" class="mdp-metric-pill btn-daily-seller-calls ${st.calls.length > 0 ? 'has-calls' : ''}" style="${st.calls.length > 0 ? 'height: auto; min-height: 36px; padding: 5px 12px; flex-direction: column; gap: 2px;' : ''}" data-seller="${st.email}" onclick="window.Dashboard.openSellerDailyDetailModal('${st.email}', 'calls')" title="Ver interações feitas por ${st.name} (Ligação, WhatsApp e E-mail)">
                                            <div style="display: flex; align-items: center; gap: 6px;">
                                                ${svgPhone}
                                                <span class="mdp-pill-num">${st.calls.length}</span>
                                                <span>${st.calls.length === 1 ? 'Interação' : 'Interações'}</span>
                                            </div>
                                            ${st.calls.length > 0 ? `
                                                <span style="font-size: 10px; font-weight: 700; color: #047857; display: inline-flex; gap: 5px;">
                                                    <span>📞 ${st.channelCounts?.call || 0}</span>
                                                    <span>💬 ${st.channelCounts?.whatsapp || 0}</span>
                                                    <span>✉️ ${st.channelCounts?.email || 0}</span>
                                                </span>
                                            ` : ''}
                                        </button>
                                        <button type="button" class="mdp-quick-add-call" onclick="window.Dashboard.openQuickCallModal('${st.email}')" title="Registrar nova interação (Ligação, WhatsApp ou E-mail) para ${st.name}">
                                            +1
                                        </button>
                                    </div>
                                </div>

                                <!-- Coluna 3: Propostas Preenchidas -->
                                <div style="text-align: center;">
                                    <button type="button" class="mdp-metric-pill btn-daily-seller-proposals ${st.proposals.length > 0 ? 'has-proposals' : ''}" data-seller="${st.email}" onclick="window.Dashboard.openSellerDailyDetailModal('${st.email}', 'proposals')" title="Ver propostas preenchidas por ${st.name}">
                                        <div style="display: flex; align-items: center; gap: 6px;">
                                            ${svgFile}
                                            <span class="mdp-pill-num">${st.proposals.length}</span>
                                            <span>${st.proposals.length === 1 ? 'Proposta' : 'Propostas'}</span>
                                        </div>
                                        ${st.totalProposalValue > 0 ? `
                                            <span style="font-size: 10.5px; font-weight: 700; color: #5B21B6; letter-spacing: -0.01em;">
                                                ${fmtCurrency(st.totalProposalValue)}
                                            </span>
                                        ` : ''}
                                    </button>
                                </div>

                                <!-- Coluna 4: Status & Detalhes -->
                                <div style="display: flex; align-items: center; justify-content: flex-end; gap: 10px; min-width: 0;">
                                    <div style="text-align: right; min-width: 0; flex: 1;">
                                        ${hasAny ? `
                                            <div style="display: inline-flex; align-items: center; gap: 5px; font-size: 11.5px; font-weight: 600; color: #059669; white-space: nowrap;">
                                                <span style="width: 6px; height: 6px; border-radius: 50%; background: #10B981;"></span>
                                                Ativo às ${lastTimeStr || 'hoje'}
                                            </div>
                                            <span style="font-size: 11px; color: var(--text-secondary, #64748B); display: block; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; margin-top: 1px;">
                                                ${st.lastActivityText}
                                            </span>
                                        ` : `
                                            <span style="font-size: 11.5px; color: var(--text-muted, #94A3B8); font-weight: 500; white-space: nowrap;">
                                                Sem registros
                                            </span>
                                        `}
                                    </div>
                                    <button type="button" onclick="window.Dashboard.openSellerDailyDetailModal('${st.email}', 'all')" style="height: 32px; padding: 0 12px; font-size: 12px; font-weight: 600; border-radius: 8px; border: 1px solid var(--border-color, #E2E8F0); background: var(--bg-surface, #FFFFFF); color: var(--text-primary, #1E293B); white-space: nowrap; flex-shrink: 0; cursor: pointer; display: inline-flex; align-items: center; gap: 5px; transition: all 0.15s ease;" onmouseover="this.style.borderColor='#CBD5E1'; this.style.background='var(--bg-app)'" onmouseout="this.style.borderColor='var(--border-color)'; this.style.background='var(--bg-surface)'">
                                        <span>Detalhes</span>
                                        <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
                                    </button>
                                </div>
                            </div>
                            `;
        }).join("")}
                    </div>
                </div>
            </div>
        `;

        // Se o modal de detalhamento estiver aberto no momento da atualização em tempo real, atualizá-lo automaticamente
        const openModal = document.getElementById("seller-daily-detail-modal");
        if (openModal && openModal.style.display === "flex" && this._lastOpenModalArgs && !this._isRefreshingDetailModal) {
            this._isRefreshingDetailModal = true;
            try {
                this.openSellerDailyDetailModal(this._lastOpenModalArgs.sellerEmailOrAll, this._lastOpenModalArgs.focusSection);
            } finally {
                this._isRefreshingDetailModal = false;
            }
        }
    },

    async forceCloudSync(btnEl) {
        if (btnEl) {
            btnEl.disabled = true;
            btnEl.style.opacity = "0.7";
            const span = btnEl.querySelector("span");
            if (span) span.textContent = "Sincronizando...";
        }
        try {
            if (Store && typeof Store.syncFromSupabase === "function") {
                await Store.syncFromSupabase();
            }
            if (typeof this.syncLiveActivitiesFromCloud === "function") {
                await this.syncLiveActivitiesFromCloud();
            }
            this._lastDailyProdSig = "";
            this.renderManagerDailyProductivity(false);
            if (Toast && Toast.show) {
                Toast.show("Dados sincronizados em tempo real com a nuvem!", "success");
            }
        } catch (err) {
            console.warn("Erro ao sincronizar:", err);
        } finally {
            if (btnEl) {
                btnEl.disabled = false;
                btnEl.style.opacity = "1";
                const span = btnEl.querySelector("span");
                if (span) span.textContent = "Sincronizar";
            }
        }
    },

    openSellerDailyDetailModal(sellerEmailOrAll = "all", focusSection = "all") {
        this._lastOpenModalArgs = { sellerEmailOrAll, focusSection };
        this.injectDailyPanelStyles();
        const computed = this.computeSellerDailyStats();
        const sellerList = computed.sellerList;
        const isAllTeam = !sellerEmailOrAll || sellerEmailOrAll === "all";

        let targetStats = null;
        if (isAllTeam) {
            const allLeads = [];
            const allCalls = [];
            const allProposals = [];
            let totalVal = 0;

            sellerList.forEach(st => {
                st.leads.forEach(l => allLeads.push({ ...l, sellerName: st.name, sellerEmail: st.email }));
                st.calls.forEach(c => allCalls.push({ ...c, sellerName: st.name, sellerEmail: st.email }));
                st.proposals.forEach(p => allProposals.push({ ...p, sellerName: st.name, sellerEmail: st.email }));
                totalVal += st.totalProposalValue;
            });

            allLeads.sort((a, b) => b.timestamp - a.timestamp);
            allCalls.sort((a, b) => b.timestamp - a.timestamp);
            allProposals.sort((a, b) => b.timestamp - a.timestamp);

            targetStats = {
                email: "all",
                name: "Toda a Equipe Comercial",
                avatar: "EQ",
                leads: allLeads,
                calls: allCalls,
                proposals: allProposals,
                totalProposalValue: totalVal
            };
        } else {
            const found = sellerList.find(s => s.email === sellerEmailOrAll.toLowerCase().trim());
            if (!found) return;
            targetStats = {
                ...found,
                leads: found.leads.map(l => ({ ...l, sellerName: found.name, sellerEmail: found.email })),
                calls: found.calls.map(c => ({ ...c, sellerName: found.name, sellerEmail: found.email })),
                proposals: found.proposals.map(p => ({ ...p, sellerName: found.name, sellerEmail: found.email }))
            };
        }

        let modal = document.getElementById("seller-daily-detail-modal");
        if (!modal) {
            modal = document.createElement("div");
            modal.id = "seller-daily-detail-modal";
            modal.style.cssText = "position: fixed; inset: 0; background: rgba(15, 23, 42, 0.6); backdrop-filter: blur(5px); z-index: 3000; display: flex; align-items: center; justify-content: center; padding: 16px;";
            modal.addEventListener("click", (e) => {
                if (e.target === modal) modal.style.display = "none";
            });
            document.body.appendChild(modal);
        }

        const fmtCurrency = (v) => new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(v || 0);
        const fmtDt = (ts) => ts ? new Date(ts).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" }) : "—";

        const showLeads = focusSection === "all" || focusSection === "leads";
        const showCalls = focusSection === "all" || focusSection === "calls";
        const showProposals = focusSection === "all" || focusSection === "proposals";

        const sectionTitles = {
            leads: `Leads Adicionados — ${targetStats.name}`,
            calls: `Interações no Dia (Ligação, WhatsApp e E-mail) — ${targetStats.name}`,
            proposals: `Propostas Preenchidas — ${targetStats.name}`,
            all: `Relatório de Produtividade — ${targetStats.name}`
        };

        const chBadgeMap = {
            call: { icon: "📞", label: "Ligação", bg: "rgba(16, 185, 129, 0.1)", color: "#059669" },
            whatsapp: { icon: "💬", label: "WhatsApp", bg: "rgba(37, 211, 102, 0.14)", color: "#15803D" },
            email: { icon: "✉️", label: "E-mail", bg: "rgba(59, 130, 246, 0.12)", color: "#2563EB" },
            other: { icon: "📌", label: "Contato", bg: "rgba(100, 116, 139, 0.12)", color: "#475569" }
        };

        modal.style.display = "flex";
        modal.innerHTML = `
            <div style="background: var(--bg-surface, #FFFFFF); border: 1px solid var(--border-color, #E2E8F0); border-radius: 18px; width: 100%; max-width: 780px; max-height: 88vh; display: flex; flex-direction: column; box-shadow: 0 25px 60px -15px rgba(15, 23, 42, 0.35); overflow: hidden;">
                <!-- Header -->
                <div style="padding: 18px 24px; border-bottom: 1px solid var(--border-color, #E2E8F0); display: flex; align-items: center; justify-content: space-between; background: var(--bg-app, #F8FAFC); gap: 12px; flex-wrap: wrap;">
                    <div style="display: flex; align-items: center; gap: 12px;">
                        <div style="width: 42px; height: 42px; border-radius: 11px; background: linear-gradient(135deg, #4F46E5, #6366F1); color: #FFFFFF; display: flex; align-items: center; justify-content: center; font-family: var(--mdp-font-display); font-weight: 700; font-size: 14px;">
                            ${targetStats.avatar}
                        </div>
                        <div>
                            <h3 style="margin: 0; font-family: var(--mdp-font-display); font-size: 17px; font-weight: 700; color: var(--text-primary, #0F172A); letter-spacing: -0.02em;">
                                ${sectionTitles[focusSection] || sectionTitles.all}
                            </h3>
                            <span style="font-size: 12.5px; color: var(--text-secondary, #64748B); font-weight: 500;">
                                ${targetStats.leads.length} Leads &bull; ${targetStats.calls.length} Interações &bull; ${targetStats.proposals.length} Propostas (${fmtCurrency(targetStats.totalProposalValue)})
                            </span>
                        </div>
                    </div>

                    <div style="display: flex; align-items: center; gap: 8px;">
                        <select onchange="window.Dashboard.openSellerDailyDetailModal(this.value, '${focusSection}')" style="height: 36px; padding: 0 12px; font-size: 12.5px; font-weight: 600; border-radius: 9px; border: 1px solid var(--border-color, #E2E8F0); background: var(--bg-surface, #FFFFFF); color: var(--text-primary, #0F172A); cursor: pointer; outline: none;">
                            <option value="all" ${isAllTeam ? 'selected' : ''}>Todos os Vendedores</option>
                            ${sellerList.map(s => `<option value="${s.email}" ${!isAllTeam && s.email === targetStats.email ? 'selected' : ''}>${s.name}</option>`).join("")}
                        </select>
                        <button type="button" onclick="document.getElementById('seller-daily-detail-modal').style.display='none'" style="width: 36px; height: 36px; border-radius: 9px; border: 1px solid var(--border-color, #E2E8F0); background: var(--bg-surface, #FFFFFF); color: var(--text-secondary, #64748B); cursor: pointer; font-size: 18px; display: flex; align-items: center; justify-content: center;">&times;</button>
                    </div>
                </div>

                <!-- Abas Segmentadas no Topo do Modal -->
                <div style="display: flex; gap: 8px; padding: 12px 24px; background: var(--bg-surface, #FFFFFF); border-bottom: 1px solid var(--border-color, #E2E8F0); flex-wrap: wrap;">
                    <button type="button" onclick="window.Dashboard.openSellerDailyDetailModal('${targetStats.email}', 'leads')" style="padding: 7px 14px; border-radius: 8px; font-size: 12.5px; font-weight: 600; cursor: pointer; transition: all 0.15s; border: 1px solid ${focusSection === 'leads' ? '#4F46E5' : 'var(--border-color)'}; background: ${focusSection === 'leads' ? '#4F46E5' : 'var(--bg-app)'}; color: ${focusSection === 'leads' ? '#FFFFFF' : 'var(--text-secondary)'};">
                        Leads Adicionados (${targetStats.leads.length})
                    </button>
                    <button type="button" onclick="window.Dashboard.openSellerDailyDetailModal('${targetStats.email}', 'calls')" style="padding: 7px 14px; border-radius: 8px; font-size: 12.5px; font-weight: 600; cursor: pointer; transition: all 0.15s; border: 1px solid ${focusSection === 'calls' ? '#059669' : 'var(--border-color)'}; background: ${focusSection === 'calls' ? '#059669' : 'var(--bg-app)'}; color: ${focusSection === 'calls' ? '#FFFFFF' : 'var(--text-secondary)'};">
                        Interações no Dia (${targetStats.calls.length})
                    </button>
                    <button type="button" onclick="window.Dashboard.openSellerDailyDetailModal('${targetStats.email}', 'proposals')" style="padding: 7px 14px; border-radius: 8px; font-size: 12.5px; font-weight: 600; cursor: pointer; transition: all 0.15s; border: 1px solid ${focusSection === 'proposals' ? '#7C3AED' : 'var(--border-color)'}; background: ${focusSection === 'proposals' ? '#7C3AED' : 'var(--bg-app)'}; color: ${focusSection === 'proposals' ? '#FFFFFF' : 'var(--text-secondary)'};">
                        Propostas Preenchidas (${targetStats.proposals.length})
                    </button>
                    <button type="button" onclick="window.Dashboard.openSellerDailyDetailModal('${targetStats.email}', 'all')" style="padding: 7px 14px; border-radius: 8px; font-size: 12.5px; font-weight: 600; cursor: pointer; transition: all 0.15s; border: 1px solid ${focusSection === 'all' ? '#0F172A' : 'var(--border-color)'}; background: ${focusSection === 'all' ? '#0F172A' : 'var(--bg-app)'}; color: ${focusSection === 'all' ? '#FFFFFF' : 'var(--text-secondary)'};">
                        Visão Completa
                    </button>
                </div>

                <!-- Body -->
                <div style="padding: 20px 24px; overflow-y: auto; display: flex; flex-direction: column; gap: 20px;">
                    ${showLeads ? `
                    <!-- 1. Leads Adicionados -->
                    <div style="border: 1px solid var(--border-color, #E2E8F0); border-radius: 12px; padding: 16px; background: var(--bg-surface, #FFFFFF);">
                        <div style="font-size: 12px; font-weight: 700; color: #4F46E5; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center;">
                            <span>Leads Adicionados (${targetStats.leads.length})</span>
                            <span style="font-size: 11.5px; color: var(--text-muted); font-weight: 500; text-transform: none;">Clique sobre o cliente para abrir a ficha</span>
                        </div>
                        ${targetStats.leads.length === 0 ? `
                            <div style="font-size: 13px; color: var(--text-muted); padding: 16px; text-align: center; background: var(--bg-app); border-radius: 8px;">Nenhum lead adicionado neste período.</div>
                        ` : `
                            <div style="display: flex; flex-direction: column; gap: 8px;">
                                ${targetStats.leads.map(l => `
                                    <div onclick="document.getElementById('seller-daily-detail-modal').style.display='none'; window.CRM?.openLeadDrawer('${l.id}');" onmouseover="this.style.borderColor='#6366F1'" onmouseout="this.style.borderColor='var(--border-color)'" style="cursor: pointer; display: flex; align-items: center; justify-content: space-between; padding: 11px 14px; background: var(--bg-app, #F8FAFC); border-radius: 10px; border: 1px solid var(--border-color, #E2E8F0); gap: 10px; transition: all 0.15s;">
                                        <div>
                                            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                                                <span style="font-family: var(--mdp-font-display); font-weight: 700; font-size: 13.5px; color: var(--text-primary);">${l.company}</span>
                                                <span style="font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 6px; background: rgba(79,70,229,0.09); color: #4F46E5;">${l.sellerName}</span>
                                                <span style="font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 6px; background: var(--bg-surface); border: 1px solid var(--border-color); color: var(--text-secondary);">${l.stage}</span>
                                            </div>
                                            <div style="font-size: 12px; color: var(--text-secondary); margin-top: 3px;">Contato: <strong style="font-weight: 600;">${l.contact}</strong> &bull; Tel: <strong style="font-weight: 600;">${l.phone}</strong></div>
                                        </div>
                                        <div style="display: flex; align-items: center; gap: 10px; flex-shrink: 0;">
                                            <span style="font-size: 11.5px; color: var(--text-muted); font-weight: 500;">${fmtDt(l.timestamp)}</span>
                                            <button type="button" class="btn btn-outline btn-sm" style="font-size: 11.5px; height: 30px; padding: 0 11px; font-weight: 600; color: #4F46E5; border-color: rgba(79,70,229,0.3); border-radius: 7px;">
                                                Abrir Ficha &rarr;
                                            </button>
                                        </div>
                                    </div>
                                `).join("")}
                            </div>
                        `}
                    </div>
                    ` : ''}

                    ${showCalls ? `
                    <!-- 2. Interações no Dia (Ligação, WhatsApp e E-mail) -->
                    <div style="border: 1px solid var(--border-color, #E2E8F0); border-radius: 12px; padding: 16px; background: var(--bg-surface, #FFFFFF);">
                        <div style="font-size: 12px; font-weight: 700; color: #059669; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 8px;">
                            <span>Interações no Dia — Ligação, WhatsApp e E-mail (${targetStats.calls.length})</span>
                            <button type="button" onclick="document.getElementById('seller-daily-detail-modal').style.display='none'; window.Dashboard.openQuickCallModal('${isAllTeam ? '' : targetStats.email}');" style="font-size: 11.5px; font-weight: 600; color: #059669; background: rgba(16,185,129,0.1); border: 1px solid rgba(16,185,129,0.28); border-radius: 7px; padding: 4px 11px; cursor: pointer;">
                                + Registrar Interação
                            </button>
                        </div>
                        ${targetStats.calls.length === 0 ? `
                            <div style="font-size: 13px; color: var(--text-muted); padding: 16px; text-align: center; background: var(--bg-app); border-radius: 8px;">Nenhuma interação registrada neste período.</div>
                        ` : `
                            <div style="display: flex; flex-direction: column; gap: 8px;">
                                ${targetStats.calls.map(c => {
                                    const chStyle = chBadgeMap[c.channelKey] || chBadgeMap.other;
                                    const chLabel = c.channel || chStyle.label;
                                    return `
                                    <div onclick="${c.leadId ? `document.getElementById('seller-daily-detail-modal').style.display='none'; window.CRM?.openLeadDrawer('${c.leadId}');` : ''}" style="${c.leadId ? 'cursor: pointer;' : ''} display: flex; align-items: center; justify-content: space-between; padding: 11px 14px; background: var(--bg-app, #F8FAFC); border-radius: 10px; border: 1px solid var(--border-color, #E2E8F0); gap: 10px; transition: all 0.15s;">
                                        <div style="min-width: 0; flex: 1;">
                                            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                                                <span style="font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 6px; background: ${chStyle.bg}; color: ${chStyle.color};">${chStyle.icon} ${chLabel}</span>
                                                <span style="font-family: var(--mdp-font-display); font-weight: 700; font-size: 13.5px; color: var(--text-primary);">${c.company}</span>
                                                <span style="font-size: 12px; color: var(--text-secondary);">(${c.contact} &bull; ${c.phone})</span>
                                                <span style="font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 6px; background: rgba(79,70,229,0.08); color: #4F46E5;">${c.sellerName}</span>
                                            </div>
                                            <div style="font-size: 12.5px; color: var(--text-secondary); margin-top: 4px; line-height: 1.45;">${c.description}</div>
                                        </div>
                                        <div style="display: flex; align-items: center; gap: 10px; flex-shrink: 0;">
                                            <span style="font-size: 11.5px; color: var(--text-muted); white-space: nowrap; font-weight: 500;">${fmtDt(c.timestamp)}</span>
                                            ${c.leadId ? `
                                                <button type="button" class="btn btn-outline btn-sm" style="font-size: 11.5px; height: 30px; padding: 0 11px; font-weight: 600; color: #059669; border-color: rgba(16,185,129,0.3); border-radius: 7px;">
                                                    Ver Cliente &rarr;
                                                </button>
                                            ` : ''}
                                        </div>
                                    </div>
                                    `;
                                }).join("")}
                            </div>
                        `}
                    </div>
                    ` : ''}

                    ${showProposals ? `
                    <!-- 3. Propostas Preenchidas -->
                    <div style="border: 1px solid var(--border-color, #E2E8F0); border-radius: 12px; padding: 16px; background: var(--bg-surface, #FFFFFF);">
                        <div style="font-size: 12px; font-weight: 700; color: #7C3AED; text-transform: uppercase; letter-spacing: 0.04em; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center;">
                            <span>Propostas Preenchidas (${targetStats.proposals.length})</span>
                            <span style="background: rgba(124,58,237,0.1); padding: 3px 10px; border-radius: 6px; font-family: var(--mdp-font-display);">Total: ${fmtCurrency(targetStats.totalProposalValue)}</span>
                        </div>
                        ${targetStats.proposals.length === 0 ? `
                            <div style="font-size: 13px; color: var(--text-muted); padding: 16px; text-align: center; background: var(--bg-app); border-radius: 8px;">Nenhuma proposta preenchida neste período.</div>
                        ` : `
                            <div style="display: flex; flex-direction: column; gap: 8px;">
                                ${targetStats.proposals.map(p => `
                                    <div onclick="document.getElementById('seller-daily-detail-modal').style.display='none'; window.location.hash='#proposals'; setTimeout(() => window.Proposals?.openBudgetScreen('${p.id}'), 250);" onmouseover="this.style.borderColor='#7C3AED'" onmouseout="this.style.borderColor='var(--border-color)'" style="cursor: pointer; display: flex; align-items: center; justify-content: space-between; padding: 11px 14px; background: var(--bg-app, #F8FAFC); border-radius: 10px; border: 1px solid var(--border-color, #E2E8F0); gap: 10px; transition: all 0.15s;">
                                        <div>
                                            <div style="display: flex; align-items: center; gap: 8px; flex-wrap: wrap;">
                                                <span style="font-family: var(--mdp-font-display); font-weight: 700; font-size: 13.5px; color: var(--text-primary);">Orçamento #${p.budgetNumber} — ${p.company}</span>
                                                <span style="font-size: 11px; font-weight: 600; padding: 2px 8px; border-radius: 6px; background: rgba(124,58,237,0.1); color: #7C3AED;">${p.sellerName}</span>
                                            </div>
                                            <div style="font-size: 12px; color: var(--text-secondary); margin-top: 3px;">${p.title} &bull; Status: <strong style="font-weight: 600;">${p.status}</strong> &bull; ${fmtDt(p.timestamp)}</div>
                                        </div>
                                        <div style="display: flex; align-items: center; gap: 12px; flex-shrink: 0;">
                                            <span style="font-family: var(--mdp-font-display); font-weight: 700; font-size: 14px; color: #059669; font-variant-numeric: tabular-nums;">${fmtCurrency(p.value)}</span>
                                            <button type="button" class="btn btn-outline btn-sm" style="font-size: 11.5px; height: 30px; padding: 0 11px; font-weight: 600; color: #7C3AED; border-color: rgba(124,58,237,0.3); border-radius: 7px;">
                                                Abrir Proposta &rarr;
                                            </button>
                                        </div>
                                    </div>
                                `).join("")}
                            </div>
                        `}
                    </div>
                    ` : ''}
                </div>
            </div>
        `;
    },

    openQuickCallModal(preselectedSellerEmail = "", preselectedLeadId = "") {
        this.injectDailyPanelStyles();
        const curUser = Auth.getCurrentUser();
        const isSellerRole = curUser && (curUser.role === "seller" || curUser.role === "vendedor");
        const sellerEmail = preselectedSellerEmail || curUser?.email || "admin@vellia.com";
        const allLeads = Store.getLeads ? Store.getLeads() : [];
        const leads = isSellerRole
            ? allLeads.filter(l => (l.owner || "").toLowerCase() === (curUser.email || "").toLowerCase() || (l.createdBy || "").toLowerCase() === (curUser.email || "").toLowerCase() || String(l.id) === String(preselectedLeadId))
            : allLeads;
        const finalLeads = leads.length > 0 ? leads : allLeads;
        const sellers = (Store.getUsers ? Store.getUsers() : []).filter(u => u && (u.role === "seller" || u.role === "manager" || u.role === "admin"));

        const initialLead = finalLeads.find(l => String(l.id) === String(preselectedLeadId)) || finalLeads[0] || null;
        const initialPhone = initialLead ? (initialLead.whatsapp || initialLead.phone || initialLead.phone2 || "Sem telefone cadastrado") : "—";

        let modal = document.getElementById("quick-call-log-modal");
        if (!modal) {
            modal = document.createElement("div");
            modal.id = "quick-call-log-modal";
            modal.style.cssText = "position: fixed; inset: 0; background: rgba(15, 23, 42, 0.62); backdrop-filter: blur(5px); z-index: 3100; display: flex; align-items: center; justify-content: center; padding: 16px;";
            modal.addEventListener("click", (e) => {
                if (e.target === modal) modal.style.display = "none";
            });
            document.body.appendChild(modal);
        }

        const quickOutcomes = [
            {
                key: "answered",
                badge: "✅ Atendeu",
                title: "Atendeu — Cliente Qualificado",
                desc: "✅ Atendeu — Cliente qualificado e demonstrou interesse comercial.",
                color: "#059669",
                bg: "rgba(16, 185, 129, 0.08)",
                border: "rgba(16, 185, 129, 0.3)"
            },
            {
                key: "proposal",
                badge: "📄 Pediu Proposta",
                title: "Atendeu — Solicitou Proposta Comercial",
                desc: "📄 Atendeu — Cliente solicitou elaboração e envio de proposta comercial.",
                color: "#6D28D9",
                bg: "rgba(124, 58, 237, 0.08)",
                border: "rgba(124, 58, 237, 0.3)",
                allowOpenProposal: true
            },
            {
                key: "callback",
                badge: "🔄 Retornar",
                title: "Pediu para Retornar Depois",
                desc: "🔄 Contato ocupado — pediu para retornar a ligação em outro horário.",
                color: "#D97706",
                bg: "rgba(245, 158, 11, 0.08)",
                border: "rgba(245, 158, 11, 0.3)"
            },
            {
                key: "no_answer",
                badge: "📵 Não Atendeu",
                title: "Não Atendeu / Caixa Postal",
                desc: "📵 Tentativa de ligação realizada — cliente não atendeu / caixa postal.",
                color: "#475569",
                bg: "var(--bg-app, #F8FAFC)",
                border: "var(--border-color, #E2E8F0)"
            }
        ];

        modal.style.display = "flex";
        modal.innerHTML = `
            <div style="background: var(--bg-surface, #FFFFFF); border: 1px solid var(--border-color, #E2E8F0); border-radius: 18px; width: 100%; max-width: 560px; box-shadow: 0 25px 60px -15px rgba(15, 23, 42, 0.38); overflow: hidden;">
                <!-- Cabeçalho -->
                <div style="padding: 16px 22px; border-bottom: 1px solid var(--border-color, #E2E8F0); display: flex; align-items: center; justify-content: space-between; background: var(--bg-app, #F8FAFC);">
                    <div style="display: flex; align-items: center; gap: 12px;">
                        <div style="width: 40px; height: 40px; border-radius: 11px; background: linear-gradient(135deg, #10B981, #059669); color: #FFFFFF; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 10px rgba(16, 185, 129, 0.25);">
                            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72 12.84 12.84 0 0 0 .7 2.81 2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45 12.84 12.84 0 0 0 2.81.7A2 2 0 0 1 22 16.92z"/></svg>
                        </div>
                        <div>
                            <h3 style="margin: 0; font-family: var(--mdp-font-display); font-size: 16.5px; font-weight: 700; color: var(--text-primary, #0F172A); letter-spacing: -0.02em;">
                                Registrar Interação em 2 Segundos
                            </h3>
                            <span style="font-size: 12px; color: var(--text-secondary, #64748B);">
                                Escolha o canal (Ligação, WhatsApp ou E-mail) e salve em 1 clique
                            </span>
                        </div>
                    </div>
                    <button type="button" onclick="document.getElementById('quick-call-log-modal').style.display='none'" style="width: 34px; height: 34px; border-radius: 8px; border: 1px solid var(--border-color); background: var(--bg-surface); font-size: 18px; color: var(--text-secondary); cursor: pointer;">&times;</button>
                </div>

                <div style="padding: 18px 22px; display: flex; flex-direction: column; gap: 14px; max-height: 82vh; overflow-y: auto;">
                    <!-- Seletor de Canal da Interação -->
                    <div>
                        <label style="font-size: 11px; font-weight: 700; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.04em; display: block; margin-bottom: 6px;">Canal do Contato Realizado</label>
                        <input type="hidden" id="quick-call-channel" value="Ligação">
                        <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px;" id="quick-call-channel-group">
                            <button type="button" class="quick-channel-btn active" data-channel="Ligação" style="height: 36px; border-radius: 9px; border: 1.5px solid #10B981; background: rgba(16, 185, 129, 0.1); color: #059669; font-weight: 700; font-size: 12.5px; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;">
                                📞 Ligação
                            </button>
                            <button type="button" class="quick-channel-btn" data-channel="WhatsApp" style="height: 36px; border-radius: 9px; border: 1.5px solid var(--border-color, #E2E8F0); background: var(--bg-surface, #FFFFFF); color: var(--text-secondary, #64748B); font-weight: 600; font-size: 12.5px; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;">
                                💬 WhatsApp
                            </button>
                            <button type="button" class="quick-channel-btn" data-channel="E-mail" style="height: 36px; border-radius: 9px; border: 1.5px solid var(--border-color, #E2E8F0); background: var(--bg-surface, #FFFFFF); color: var(--text-secondary, #64748B); font-weight: 600; font-size: 12.5px; cursor: pointer; display: flex; align-items: center; justify-content: center; gap: 6px;">
                                ✉️ E-mail
                            </button>
                        </div>
                    </div>

                    <!-- Linha 1: Vendedor e Cliente -->
                    <div style="display: grid; grid-template-columns: 1fr 1.25fr; gap: 10px;">
                        <div>
                            <label style="font-size: 11px; font-weight: 700; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.04em; display: block; margin-bottom: 5px;">Vendedor Responsável</label>
                            <select id="quick-call-seller" class="form-control" style="width: 100%; height: 38px; font-size: 12.5px; font-weight: 600; border-radius: 9px;" ${isSellerRole ? 'disabled' : ''}>
                                ${sellers.map(s => `<option value="${s.email}" ${s.email.toLowerCase() === sellerEmail.toLowerCase() ? 'selected' : ''}>${s.name}</option>`).join("")}
                            </select>
                        </div>
                        <div>
                            <label style="font-size: 11px; font-weight: 700; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.04em; display: block; margin-bottom: 5px;">Cliente / Lead Contatado</label>
                            <select id="quick-call-lead" class="form-control" style="width: 100%; height: 38px; font-size: 12.5px; font-weight: 600; border-radius: 9px;">
                                ${finalLeads.map(l => `<option value="${l.id}" ${String(l.id) === String(preselectedLeadId) ? 'selected' : ''}>${l.company} — ${l.contact || 'Sem contato'}</option>`).join("")}
                            </select>
                        </div>
                    </div>

                    <!-- Banner de Telefone Rápido do Cliente -->
                    <div style="display: flex; align-items: center; justify-content: space-between; padding: 9px 14px; border-radius: 10px; background: var(--bg-app, #F8FAFC); border: 1px solid var(--border-color, #E2E8F0);">
                        <div style="display: flex; align-items: center; gap: 8px;">
                            <span style="font-size: 15px;">📱</span>
                            <div>
                                <span style="font-size: 10px; font-weight: 700; color: var(--text-muted); text-transform: uppercase; display: block;">Telefone / WhatsApp do Lead</span>
                                <span id="quick-call-phone-display" style="font-family: var(--mdp-font-display); font-size: 13.5px; font-weight: 700; color: var(--text-primary);">${initialPhone}</span>
                            </div>
                        </div>
                        <button type="button" id="btn-quick-call-copy-phone" style="height: 28px; padding: 0 10px; font-size: 11.5px; font-weight: 600; border-radius: 7px; border: 1px solid var(--border-color); background: var(--bg-surface); color: var(--text-primary); cursor: pointer;">
                            📋 Copiar Número
                        </button>
                    </div>

                    <!-- 4 Opções Rápidas em 1 Clique (2 Segundos) -->
                    <div>
                        <label style="font-size: 11px; font-weight: 700; color: #059669; text-transform: uppercase; letter-spacing: 0.04em; display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px;">
                            <span>⚡ Resultado Rápido (1 Clique = Salva na Hora)</span>
                            <span style="font-size: 10.5px; color: var(--text-muted); font-weight: 500; text-transform: none;">Ou clique no texto para editar abaixo</span>
                        </label>
                        <div style="display: flex; flex-direction: column; gap: 7px;">
                            ${quickOutcomes.map(o => `
                                <div class="quick-call-preset" data-text="${o.desc}" style="display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 9px 12px; border-radius: 10px; border: 1px solid ${o.border}; background: ${o.bg}; cursor: pointer; transition: all 0.15s ease;">
                                    <div style="min-width: 0; flex: 1;">
                                        <div style="font-family: var(--mdp-font-display); font-size: 13px; font-weight: 700; color: ${o.color};">${o.title}</div>
                                        <div style="font-size: 11.5px; color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${o.desc}</div>
                                    </div>
                                    <div style="display: flex; align-items: center; gap: 6px; flex-shrink: 0;">
                                        ${o.allowOpenProposal ? `
                                            <button type="button" class="btn-instant-call-and-prop" data-text="${o.desc}" style="height: 30px; padding: 0 10px; font-size: 11px; font-weight: 700; border-radius: 7px; border: 1px solid #7C3AED; background: #FFFFFF; color: #7C3AED; cursor: pointer; white-space: nowrap;" title="Registrar ligação e já abrir tela de proposta para este cliente">
                                                + Abrir Proposta
                                            </button>
                                        ` : ''}
                                        <button type="button" class="btn-instant-call-save" data-text="${o.desc}" style="height: 30px; padding: 0 11px; font-size: 11.5px; font-weight: 700; border-radius: 7px; border: none; background: ${o.color === '#475569' ? '#334155' : o.color}; color: #FFFFFF; cursor: pointer; white-space: nowrap;">
                                            ⚡ Registrar
                                        </button>
                                    </div>
                                </div>
                            `).join("")}
                        </div>
                    </div>

                    <!-- Campo de Observação Personalizada -->
                    <div>
                        <label style="font-size: 11px; font-weight: 700; color: var(--text-secondary); text-transform: uppercase; letter-spacing: 0.04em; display: block; margin-bottom: 5px;">Observação / Detalhes da Conversa (Opcional)</label>
                        <textarea id="quick-call-desc" class="form-control" placeholder="Se desejar, complemente com detalhes da ligação..." style="width: 100%; min-height: 62px; padding: 10px 12px; font-size: 13px; border-radius: 9px;"></textarea>
                    </div>

                    <div style="display: flex; justify-content: flex-end; gap: 8px; margin-top: 2px;">
                        <button type="button" onclick="document.getElementById('quick-call-log-modal').style.display='none'" class="btn btn-outline" style="height: 38px; padding: 0 16px; font-size: 12.5px; border-radius: 9px;">Cancelar</button>
                        <button type="button" id="btn-confirm-quick-call" class="btn btn-primary" style="height: 38px; padding: 0 20px; font-size: 12.5px; font-weight: 700; border-radius: 9px; background: linear-gradient(135deg, #10B981, #059669); border: none;">
                            ✓ Salvar Interação
                        </button>
                    </div>
                </div>
            </div>
        `;

        modal.querySelectorAll(".quick-channel-btn").forEach(btn => {
            btn.onclick = () => {
                const ch = btn.getAttribute("data-channel") || "Ligação";
                const chInput = document.getElementById("quick-call-channel");
                if (chInput) chInput.value = ch;
                modal.querySelectorAll(".quick-channel-btn").forEach(b => {
                    const isAct = b === btn;
                    b.classList.toggle("active", isAct);
                    b.style.borderColor = isAct ? "#10B981" : "var(--border-color, #E2E8F0)";
                    b.style.background = isAct ? "rgba(16, 185, 129, 0.1)" : "var(--bg-surface, #FFFFFF)";
                    b.style.color = isAct ? "#059669" : "var(--text-secondary, #64748B)";
                    b.style.fontWeight = isAct ? "700" : "600";
                });
            };
        });

        const leadSelect = document.getElementById("quick-call-lead");
        const phoneDisplay = document.getElementById("quick-call-phone-display");
        if (leadSelect && phoneDisplay) {
            leadSelect.onchange = () => {
                const selLead = finalLeads.find(l => String(l.id) === String(leadSelect.value));
                phoneDisplay.textContent = selLead ? (selLead.whatsapp || selLead.phone || selLead.phone2 || "Sem telefone cadastrado") : "—";
            };
        }

        const btnCopyPhone = document.getElementById("btn-quick-call-copy-phone");
        if (btnCopyPhone && phoneDisplay) {
            btnCopyPhone.onclick = () => {
                const num = phoneDisplay.textContent;
                if (!num || num === "—" || num.includes("Sem telefone")) return;
                navigator.clipboard.writeText(num);
                btnCopyPhone.textContent = "✓ Copiado!";
                setTimeout(() => { btnCopyPhone.textContent = "📋 Copiar Número"; }, 1500);
            };
        }

        const executeSaveCall = (customDesc, openProposalAfter = false) => {
            const sEmail = document.getElementById("quick-call-seller")?.value || sellerEmail;
            const lId = document.getElementById("quick-call-lead")?.value;
            const channelType = document.getElementById("quick-call-channel")?.value || "Ligação";
            const desc = (customDesc || document.getElementById("quick-call-desc")?.value || "").trim() || `${channelType} comercial realizada`;
            if (!lId) {
                alert("Selecione um cliente/lead para registrar a interação.");
                return;
            }
            const targetLead = Store.getLeadById ? Store.getLeadById(lId) : null;
            Store.addLeadInteraction(lId, sEmail, {
                type: channelType,
                description: desc
            });
            try {
                if (window.Audit && typeof window.Audit.logStageChange === "function" && targetLead) {
                    window.Audit.logStageChange(sEmail, targetLead.company, targetLead.stage, targetLead.stage, `${channelType} registrada: ${desc}`);
                }
            } catch (e) {}

            modal.style.display = "none";
            this._lastDailyProdSig = "";
            this.renderManagerDailyProductivity(false);

            if (window.CRM) {
                window.CRM.renderLeadsTable?.();
                if (window.CRM.activeLeadId && String(window.CRM.activeLeadId) === String(lId)) {
                    const updated = Store.getLeadById(lId);
                    if (updated) window.CRM.renderTimeline?.(updated);
                }
            }

            if (window.Toast && typeof window.Toast.show === "function") {
                window.Toast.show(`${channelType} registrada em tempo real!`, "success");
            }

            if (openProposalAfter && targetLead) {
                window.CRM?.closeLeadDrawer?.();
                window.location.hash = "#proposals";
                setTimeout(() => {
                    window.Proposals?.openBudgetScreen?.(null, targetLead);
                }, 150);
            }
        };

        modal.querySelectorAll(".quick-call-preset").forEach(card => {
            card.onclick = (e) => {
                if (e.target.closest(".btn-instant-call-save") || e.target.closest(".btn-instant-call-and-prop")) return;
                const descEl = document.getElementById("quick-call-desc");
                if (descEl) {
                    descEl.value = card.getAttribute("data-text");
                    descEl.focus();
                }
            };
        });

        modal.querySelectorAll(".btn-instant-call-save").forEach(btn => {
            btn.onclick = (e) => {
                e.stopPropagation();
                executeSaveCall(btn.getAttribute("data-text"), false);
            };
        });

        modal.querySelectorAll(".btn-instant-call-and-prop").forEach(btn => {
            btn.onclick = (e) => {
                e.stopPropagation();
                executeSaveCall(btn.getAttribute("data-text"), true);
            };
        });

        const btnConfirm = document.getElementById("btn-confirm-quick-call");
        if (btnConfirm) {
            btnConfirm.onclick = () => executeSaveCall(null, false);
        }
    },

};

// Expor globalmente para os botões no HTML
window.refreshLiveTasksMonitor = () => Dashboard.renderLiveTasksMonitor();
window.refreshMetaAdsPanel = () => Dashboard.renderLiveTasksMonitor();
window.configureCommissionRate = function (currentRate) {
    const input = prompt("Digite a porcentagem da taxa de comissão padrão para as vendas (ex: 5 para 5%):", currentRate || 5);
    if (input !== null) {
        const val = parseFloat(input.replace(",", "."));
        if (!isNaN(val) && val >= 0) {
            localStorage.setItem("comercial_commission_rate", val);
            alert(`✅ Taxa de comissão alterada para ${val}% com sucesso!`);
            Dashboard.renderAll();
        } else {
            alert("⚠️ Por favor insira um número válido.");
        }
    }
};
window.Dashboard = Dashboard;
