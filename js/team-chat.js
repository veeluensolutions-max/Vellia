import { Store } from "./store.js";
import { Auth } from "./auth.js";

// =========================================================================
// Vellia CRM — Chat Interno da Equipe em Tempo Real (Supabase Sync)
// Canais: #Geral (toda a equipe) + Mensagens Diretas (DM) por colaborador
// Persistência em nuvem via tabela comercial_logs (action = "TEAM_CHAT")
// =========================================================================

const SUPABASE_URL = "https://ogrbsonpkiamoytxjshg.supabase.co";
const SUPABASE_KEY = "sb_publishable_Wi3eKJi5uyEzqihEDF6Eaw_-i0zcHe7";

export const TeamChat = {
    initialized: false,
    isOpen: false,
    activeRoom: "geral", // "geral" ou "dm:<email1>|<email2>"
    activeRecipientName: "Canal Geral (Equipe)",
    messages: [],
    unreadCount: 0,
    lastUnreadRoom: null,
    lastReadTs: 0,
    _pollTimer: null,

    init() {
        if (this.initialized) return;
        const user = Auth.getCurrentUser();
        if (!user) return;
        this.initialized = true;

        this.lastReadTs = parseInt(localStorage.getItem(`vellia_chat_last_read_${user.email}`) || "0", 10) || 0;

        this.injectUI();
        this.bindEvents();
        this.fetchMessages();

        // Sincronização em tempo real via WebSocket (disparado por realtime.js)
        window.addEventListener("vellia:chatMessage", (e) => {
            const rawLog = e.detail;
            const parsed = this.parseLogToMessage(rawLog);
            if (!parsed) return;
            if (!this.messages.some(m => m.id === parsed.id)) {
                this.messages.push(parsed);
                this.messages.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));
                this.updateUnreadBadge();
                if (this.isOpen) {
                    this.renderMessages();
                    if (parsed.room === this.activeRoom) {
                        this.markCurrentRoomAsRead();
                    }
                } else if (this.isMessageRelevantToMe(parsed)) {
                    const me = Auth.getCurrentUser();
                    if (me && parsed.senderEmail !== me.email.toLowerCase().trim()) {
                        this.showIncomingMessageToast(parsed);
                    }
                }
            }
        });

        // Fallback de polling leve a cada 8s
        if (this._pollTimer) clearInterval(this._pollTimer);
        this._pollTimer = setInterval(() => {
            if (Auth.isAuthenticated()) {
                this.fetchMessages(true);
            }
        }, 8000);
    },

    getDmRoomId(emailA, emailB) {
        const pair = [String(emailA || "").toLowerCase().trim(), String(emailB || "").toLowerCase().trim()].sort();
        return `dm:${pair[0]}|${pair[1]}`;
    },

    parseLogToMessage(lg) {
        if (!lg || lg.action !== "TEAM_CHAT") return null;
        try {
            const payload = typeof lg.details === "string" ? JSON.parse(lg.details) : lg.details;
            if (!payload || !payload.text) return null;
            return {
                id: lg.id,
                timestamp: lg.timestamp || new Date().toISOString(),
                senderEmail: (lg.userEmail || "").toLowerCase().trim(),
                senderName: payload.senderName || lg.userEmail || "Usuário",
                room: payload.room || "geral",
                to: payload.to || "all",
                text: String(payload.text)
            };
        } catch (e) {
            return null;
        }
    },

    async fetchMessages(silent = false) {
        try {
            const res = await fetch(
                `${SUPABASE_URL}/rest/v1/comercial_logs?action=eq.TEAM_CHAT&order=timestamp.desc&limit=120`,
                {
                    headers: {
                        "apikey": SUPABASE_KEY,
                        "Authorization": `Bearer ${SUPABASE_KEY}`
                    }
                }
            );
            if (!res.ok) return;
            const rows = await res.json();
            if (!Array.isArray(rows)) return;

            const parsed = rows.map(r => this.parseLogToMessage(r)).filter(Boolean);
            parsed.sort((a, b) => new Date(a.timestamp) - new Date(b.timestamp));

            const prevLen = this.messages.length;
            this.messages = parsed;
            this.updateUnreadBadge();

            if (this.isOpen && (!silent || parsed.length !== prevLen)) {
                this.renderMessages();
            }
        } catch (e) {
            // Silencioso em caso de offline
        }
    },

    async sendMessage(text) {
        const clean = String(text || "").trim();
        if (!clean) return;
        const user = Auth.getCurrentUser();
        if (!user) return;

        const msgId = `chat_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;
        const nowIso = new Date().toISOString();
        const toEmail = this.activeRoom === "geral"
            ? "all"
            : this.activeRoom.replace("dm:", "").split("|").find(e => e !== user.email.toLowerCase().trim()) || "all";

        const msgObj = {
            id: msgId,
            timestamp: nowIso,
            senderEmail: user.email.toLowerCase().trim(),
            senderName: user.name || user.email,
            room: this.activeRoom,
            to: toEmail,
            text: clean
        };

        // Atualização otimista imediata na tela
        this.messages.push(msgObj);
        this.renderMessages();
        this.markCurrentRoomAsRead();

        // Persistir no Supabase (comercial_logs)
        try {
            await fetch(`${SUPABASE_URL}/rest/v1/comercial_logs`, {
                method: "POST",
                headers: {
                    "apikey": SUPABASE_KEY,
                    "Authorization": `Bearer ${SUPABASE_KEY}`,
                    "Content-Type": "application/json",
                    "Prefer": "resolution=merge-duplicates"
                },
                body: JSON.stringify({
                    id: msgId,
                    timestamp: nowIso,
                    userEmail: user.email.toLowerCase().trim(),
                    action: "TEAM_CHAT",
                    details: JSON.stringify({
                        room: this.activeRoom,
                        to: toEmail,
                        senderName: user.name || user.email,
                        text: clean
                    }),
                    status: "INFO"
                })
            });
        } catch (e) {
            console.warn("Erro ao enviar mensagem do chat interno:", e);
        }
    },

    isMessageRelevantToMe(msg) {
        const user = Auth.getCurrentUser();
        if (!user) return false;
        const myEmail = user.email.toLowerCase().trim();
        if (msg.room === "geral") return true;
        return msg.room.includes(myEmail);
    },

    updateUnreadBadge() {
        const user = Auth.getCurrentUser();
        if (!user) return;
        const myEmail = user.email.toLowerCase().trim();
        const unreadMsgs = this.messages.filter(m =>
            this.isMessageRelevantToMe(m) &&
            m.senderEmail !== myEmail &&
            new Date(m.timestamp).getTime() > this.lastReadTs
        );

        this.unreadCount = unreadMsgs.length;
        // Guardar a sala da mensagem não lida mais recente para abrir direto nela ao clicar na notificação
        this.lastUnreadRoom = unreadMsgs.length > 0 ? unreadMsgs[unreadMsgs.length - 1].room : null;

        const badge = document.getElementById("team-chat-unread-badge");
        if (badge) {
            badge.textContent = this.unreadCount > 99 ? "99+" : String(this.unreadCount);
            badge.style.display = this.unreadCount > 0 ? "flex" : "none";
        }
    },

    showIncomingMessageToast(msg) {
        const old = document.getElementById("vellia-chat-toast");
        if (old) old.remove();

        const toast = document.createElement("div");
        toast.id = "vellia-chat-toast";
        toast.style.cssText = `
            position: fixed; bottom: 88px; right: 24px; z-index: 2600;
            background: var(--bg-surface, #fff); color: var(--text-primary, #0f172a);
            border: 1px solid rgba(37, 99, 235, 0.35); border-left: 4px solid #2563eb;
            border-radius: 12px; padding: 12px 16px; max-width: 320px; cursor: pointer;
            box-shadow: 0 12px 32px rgba(15, 23, 42, 0.22);
            display: flex; flex-direction: column; gap: 4px;
        `;
        const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
        const roomLabel = msg.room === "geral" ? "# Canal Geral" : "Mensagem Direta";
        toast.innerHTML = `
            <div style="display: flex; align-items: center; justify-content: space-between; gap: 8px;">
                <strong style="font-size: 12.5px; color: #2563eb;">💬 ${esc(msg.senderName)}</strong>
                <span style="font-size: 10px; color: var(--text-muted);">${roomLabel}</span>
            </div>
            <div style="font-size: 12.5px; color: var(--text-secondary); white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">${esc(msg.text)}</div>
            <div style="font-size: 10.5px; font-weight: 700; color: var(--primary); margin-top: 2px;">Clique para abrir a conversa →</div>
        `;
        toast.addEventListener("click", () => {
            toast.remove();
            this.open(msg.room);
        });
        document.body.appendChild(toast);
        setTimeout(() => { if (toast.parentNode) toast.remove(); }, 7000);
    },

    markCurrentRoomAsRead() {
        const user = Auth.getCurrentUser();
        if (!user) return;
        this.lastReadTs = Date.now();
        try {
            localStorage.setItem(`vellia_chat_last_read_${user.email}`, String(this.lastReadTs));
        } catch (e) {}
        this.updateUnreadBadge();
    },

    injectUI() {
        if (document.getElementById("vellia-team-chat-fab")) return;

        // Botão flutuante ao lado do Copiloto IA
        const fab = document.createElement("button");
        fab.id = "vellia-team-chat-fab";
        fab.title = "Chat Interno da Equipe";
        fab.style.cssText = `
            position: fixed; bottom: 24px; right: 92px; z-index: 2500;
            width: 52px; height: 52px; border-radius: 50%; border: none;
            background: linear-gradient(135deg, #2563eb, #4f46e5);
            color: #fff; cursor: pointer; display: flex; align-items: center; justify-content: center;
            box-shadow: 0 10px 28px rgba(37, 99, 235, 0.4);
            transition: transform 0.2s ease, box-shadow 0.2s ease;
        `;
        fab.innerHTML = `
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/></svg>
            <span id="team-chat-unread-badge" style="display: none; position: absolute; top: -4px; right: -4px; min-width: 20px; height: 20px; padding: 0 5px; border-radius: 999px; background: #ef4444; color: #fff; font-size: 10.5px; font-weight: 800; align-items: center; justify-content: center; border: 2px solid #fff;">0</span>
        `;
        fab.onmouseenter = () => { fab.style.transform = "scale(1.07)"; };
        fab.onmouseleave = () => { fab.style.transform = "scale(1)"; };
        document.body.appendChild(fab);

        // Janela do Chat Interno
        const win = document.createElement("div");
        win.id = "vellia-team-chat-window";
        win.style.cssText = `
            display: none; position: fixed; bottom: 88px; right: 24px; z-index: 2550;
            width: 370px; max-width: calc(100vw - 32px); height: 510px; max-height: calc(100vh - 120px);
            background: var(--bg-surface, #fff); border: 1px solid var(--border-color, #e2e8f0);
            border-radius: 16px; box-shadow: 0 20px 55px rgba(15, 23, 42, 0.25);
            flex-direction: column; overflow: hidden;
        `;
        win.innerHTML = `
            <div style="padding: 14px 16px; background: linear-gradient(135deg, #1e3a8a, #2563eb); color: #fff; display: flex; align-items: center; justify-content: space-between;">
                <div style="display: flex; align-items: center; gap: 10px;">
                    <span style="font-size: 18px;">💬</span>
                    <div>
                        <div style="font-weight: 800; font-size: 14px; line-height: 1.2;">Chat Interno Vellia</div>
                        <div id="team-chat-room-subtitle" style="font-size: 11px; opacity: 0.85;"># Canal Geral (Equipe)</div>
                    </div>
                </div>
                <button type="button" id="btn-close-team-chat" style="background: rgba(255,255,255,0.15); border: none; color: #fff; width: 28px; height: 28px; border-radius: 8px; cursor: pointer; font-size: 18px; line-height: 1;">&times;</button>
            </div>
            <div style="padding: 8px 12px; border-bottom: 1px solid var(--border-color, #e2e8f0); background: var(--bg-app, #f8fafc); display: flex; align-items: center; gap: 8px;">
                <label for="team-chat-room-select" style="font-size: 11px; font-weight: 700; color: var(--text-muted); white-space: nowrap;">Conversa:</label>
                <select id="team-chat-room-select" class="form-control" style="flex: 1; height: 32px; font-size: 12px; padding: 0 8px; border-radius: 8px;"></select>
            </div>
            <div id="team-chat-messages" style="flex: 1; overflow-y: auto; padding: 14px; display: flex; flex-direction: column; gap: 10px; background: var(--bg-app, #f8fafc);">
                <!-- Mensagens renderizadas dinamicamente -->
            </div>
            <form id="team-chat-form" style="padding: 10px 12px; border-top: 1px solid var(--border-color, #e2e8f0); background: var(--bg-surface, #fff); display: flex; gap: 8px; align-items: center;">
                <input type="text" id="team-chat-input" class="form-control" placeholder="Digite sua mensagem..." autocomplete="off" style="flex: 1; height: 38px; border-radius: 10px; font-size: 13px; padding: 0 12px;">
                <button type="submit" class="btn btn-primary" style="height: 38px; padding: 0 14px; border-radius: 10px; font-weight: 700; font-size: 12.5px;">Enviar</button>
            </form>
        `;
        document.body.appendChild(win);
    },

    populateRoomSelector() {
        const sel = document.getElementById("team-chat-room-select");
        const me = Auth.getCurrentUser();
        if (!sel || !me) return;

        const myEmail = me.email.toLowerCase().trim();
        const unreadByRoom = {};
        this.messages.forEach(m => {
            if (this.isMessageRelevantToMe(m) && m.senderEmail !== myEmail && new Date(m.timestamp).getTime() > this.lastReadTs) {
                unreadByRoom[m.room] = (unreadByRoom[m.room] || 0) + 1;
            }
        });

        const users = (Store.getUsers ? Store.getUsers() : []).filter(u =>
            u && u.email && u.role !== "system" &&
            !u.email.toLowerCase().includes("config@") &&
            u.email.toLowerCase().trim() !== myEmail &&
            (u.status || "active") === "active"
        );

        const geralUnread = unreadByRoom["geral"] ? ` (${unreadByRoom["geral"]} nova${unreadByRoom["geral"] > 1 ? "s" : ""})` : "";
        let html = `<option value="geral">🌐 # Canal Geral (Toda a Equipe)${geralUnread}</option>`;
        users.forEach(u => {
            const roomId = this.getDmRoomId(myEmail, u.email);
            const cnt = unreadByRoom[roomId] ? ` (${unreadByRoom[roomId]} nova${unreadByRoom[roomId] > 1 ? "s" : ""})` : "";
            html += `<option value="${roomId}">👤 ${u.name} (Mensagem Direta)${cnt}</option>`;
        });
        sel.innerHTML = html;
        sel.value = this.activeRoom;
        const opt = sel.options[sel.selectedIndex];
        const sub = document.getElementById("team-chat-room-subtitle");
        if (sub && opt) sub.textContent = opt.textContent;
    },

    bindEvents() {
        const fab = document.getElementById("vellia-team-chat-fab");
        const closeBtn = document.getElementById("btn-close-team-chat");
        const roomSel = document.getElementById("team-chat-room-select");
        const form = document.getElementById("team-chat-form");
        const input = document.getElementById("team-chat-input");

        if (fab) fab.addEventListener("click", () => this.toggle());
        if (closeBtn) closeBtn.addEventListener("click", () => this.close());

        if (roomSel) {
            roomSel.addEventListener("change", () => {
                this.activeRoom = roomSel.value || "geral";
                const opt = roomSel.options[roomSel.selectedIndex];
                this.activeRecipientName = opt ? opt.textContent : "Canal Geral";
                const sub = document.getElementById("team-chat-room-subtitle");
                if (sub) sub.textContent = this.activeRecipientName;
                this.renderMessages();
                this.markCurrentRoomAsRead();
            });
        }

        if (form) {
            form.addEventListener("submit", async (e) => {
                e.preventDefault();
                if (!input) return;
                const val = input.value;
                if (!val.trim()) return;
                input.value = "";
                await this.sendMessage(val);
            });
        }
    },

    toggle() {
        if (this.isOpen) this.close();
        else this.open();
    },

    open(targetRoom = null) {
        const win = document.getElementById("vellia-team-chat-window");
        if (!win) return;
        this.isOpen = true;
        // Se foi passada uma sala específica OU se há mensagem não lida, abrir diretamente naquela conversa!
        if (targetRoom) {
            this.activeRoom = targetRoom;
        } else if (this.unreadCount > 0 && this.lastUnreadRoom) {
            this.activeRoom = this.lastUnreadRoom;
        }
        this.populateRoomSelector();
        win.style.display = "flex";
        this.renderMessages();
        this.markCurrentRoomAsRead();
        this.fetchMessages();
        setTimeout(() => document.getElementById("team-chat-input")?.focus(), 100);
    },

    close() {
        const win = document.getElementById("vellia-team-chat-window");
        if (win) win.style.display = "none";
        this.isOpen = false;
    },

    renderMessages() {
        const container = document.getElementById("team-chat-messages");
        const me = Auth.getCurrentUser();
        if (!container || !me) return;

        const myEmail = me.email.toLowerCase().trim();
        const roomMsgs = this.messages.filter(m => m.room === this.activeRoom);

        if (roomMsgs.length === 0) {
            container.innerHTML = `
                <div style="margin: auto; text-align: center; color: var(--text-muted); font-size: 12.5px; padding: 24px 12px;">
                    <div style="font-size: 28px; margin-bottom: 8px;">💬</div>
                    Nenhuma mensagem nesta conversa ainda.<br>Envie a primeira mensagem para a equipe!
                </div>
            `;
            return;
        }

        const esc = (s) => String(s || "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

        container.innerHTML = roomMsgs.map(m => {
            const isMine = m.senderEmail === myEmail;
            const time = m.timestamp
                ? new Date(m.timestamp).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
                : "";
            return `
                <div style="display: flex; flex-direction: column; align-items: ${isMine ? "flex-end" : "flex-start"};">
                    ${!isMine ? `<span style="font-size: 10.5px; font-weight: 700; color: var(--text-muted); margin-bottom: 2px; padding-left: 4px;">${esc(m.senderName)}</span>` : ""}
                    <div style="
                        max-width: 82%; padding: 8px 12px; border-radius: 12px;
                        background: ${isMine ? "linear-gradient(135deg, #2563eb, #4f46e5)" : "var(--bg-surface, #fff)"};
                        color: ${isMine ? "#fff" : "var(--text-primary, #0f172a)"};
                        border: ${isMine ? "none" : "1px solid var(--border-color, #e2e8f0)"};
                        font-size: 13px; line-height: 1.4; word-break: break-word;
                        box-shadow: 0 2px 6px rgba(0,0,0,0.05);
                    ">
                        <div>${esc(m.text)}</div>
                        <div style="font-size: 10px; opacity: 0.75; text-align: right; margin-top: 3px;">${time}</div>
                    </div>
                </div>
            `;
        }).join("");

        container.scrollTop = container.scrollHeight;
    }
};

window.TeamChat = TeamChat;
