import makeWASocket, {
    DisconnectReason,
    useMultiFileAuthState,
    downloadMediaMessage,
    jidNormalizedUser,
} from '@whiskeysockets/baileys';
import qrcode from 'qrcode';
import pino  from 'pino';
import { fileURLToPath } from 'url';
import path from 'path';
import fs   from 'fs/promises';

const __filename = fileURLToPath(import.meta.url);
const __dirname  = path.dirname(__filename);
const AUTH_DIR   = path.join(__dirname, '../../../.whatsapp-auth');

const logger = pino({ level: 'silent' });

// Cada oficina (organização) tem a própria sessão: conexão, conversas, mensagens e fila.
// Assim uma nunca vê nem usa o WhatsApp da outra
const sessoes = new Map(); // idOrganizacao → sessao

// Devolve a sessão da oficina. Se ainda não existe, cria uma vazia
export function pegarSessao(idOrganizacao) {
    const id = String(idOrganizacao);

    if (!sessoes.has(id)) {
        sessoes.set(id, {
            pastaDaSessao: path.join(AUTH_DIR, id), // credenciais ficam numa pasta por oficina
            sock:     null,
            qrBase64: null,
            status:   'disconnected', // 'disconnected' | 'connecting' | 'qr' | 'connected'
            config:   { somenteMensagensNovas: false },

            chatMap:    new Map(), // jid → chatInfo  (keyed by phone JID)
            msgMap:     new Map(), // jid → RawMessage[] (keyed by phone JID)
            contactMap: new Map(), // jid → nome do contato
            lidToJid:   new Map(), // lid@lid → phone@s.whatsapp.net
            sseSet:     new Set(), // response objects

            loteQueue:       [],
            loteProcessando: false,
        });
    }
    return sessoes.get(id);
}

// Quando o servidor liga: reconecta cada oficina que já tinha uma sessão salva
export async function reconectarSessoesSalvas() {
    let itens = [];
    try {
        itens = await fs.readdir(AUTH_DIR, { withFileTypes: true });
    } catch {
        return; // a pasta ainda não existe, ninguém conectou
    }

    for (const item of itens) {
        if (item.isDirectory()) {
            await conectar(pegarSessao(item.name));
        }
    }
}

// ── SSE broadcast ─────────────────────────────────────────────────────────────
function broadcast(sessao, evt, data) {
    const raw = `event: ${evt}\ndata: ${JSON.stringify(data)}\n\n`;
    sessao.sseSet.forEach(res => {
        try { res.write(raw); }
        catch { sessao.sseSet.delete(res); }
    });
}

// ── SSE subscription ──────────────────────────────────────────────────────────
export function addSSE(sessao, res) {
    sessao.sseSet.add(res);
    res.on('close', () => sessao.sseSet.delete(res));
    // Estado imediato para o cliente que acabou de conectar
    res.write(`event: status\ndata: ${JSON.stringify({ status: sessao.status, qr: sessao.qrBase64 })}\n\n`);
    if (sessao.chatMap.size > 0) {
        res.write(`event: chats\ndata: ${JSON.stringify(getChats(sessao))}\n\n`);
    }
}

// ── Leitura de estado ─────────────────────────────────────────────────────────
export const getStatus = (sessao) => ({ status: sessao.status, qr: sessao.qrBase64 });
export const getConfig = (sessao) => ({ ...sessao.config });
export const setConfig = (sessao, opts) => { Object.assign(sessao.config, opts); };

export const getChats = (sessao) =>
    [...sessao.chatMap.values()]
        .sort((a, b) => (b.ts || 0) - (a.ts || 0))
        .slice(0, 100);

export const getMsgs = (sessao, jid, limit = 50) => {
    const key = canonJid(sessao, jid);
    return (sessao.msgMap.get(key) || sessao.msgMap.get(jid) || [])
        .sort((a, b) => Number(a.messageTimestamp || 0) - Number(b.messageTimestamp || 0))
        .slice(-limit)
        .map(serializar);
};

// ── Conexão ───────────────────────────────────────────────────────────────────
export async function conectar(sessao) {
    if (sessao.sock) return;

    sessao.status = 'connecting';
    broadcast(sessao, 'status', { status: sessao.status });

    try {
        const { state, saveCreds } = await useMultiFileAuthState(sessao.pastaDaSessao);

        sessao.sock = makeWASocket({
            auth:                  state,
            printQRInTerminal:     false,
            logger,
            browser:               ['Motogest', 'Chrome', '1.0'],
            syncFullHistory:       false,
            generateHighQualityLinkPreview: false,
        });

        // ── Eventos de conexão ───────────────────────────────────────────────
        sessao.sock.ev.on('connection.update', async (update) => {
            const { connection, lastDisconnect, qr } = update;

            if (qr) {
                sessao.qrBase64 = await qrcode.toDataURL(qr);
                sessao.status   = 'qr';
                // Primeiro atualiza o status (esconde o spinner), depois envia o QR
                broadcast(sessao, 'status', { status: 'qr' });
                broadcast(sessao, 'qr',     { qr: sessao.qrBase64 });
            }

            if (connection === 'close') {
                const code = lastDisconnect?.error?.output?.statusCode;
                sessao.sock = null; sessao.qrBase64 = null; sessao.status = 'disconnected';
                broadcast(sessao, 'status', { status: sessao.status });

                const sessaoInvalida = code === DisconnectReason.loggedOut
                                    || code === DisconnectReason.badSession;

                if (sessaoInvalida) {
                    // Apaga credenciais antigas para forçar novo QR na próxima tentativa
                    try { await fs.rm(sessao.pastaDaSessao, { recursive: true, force: true }); } catch {}
                    console.log('[WA] Sessão inválida — credenciais removidas. Conecte novamente.');
                } else {
                    console.log('[WA] Reconectando em 5s...');
                    setTimeout(() => conectar(sessao), 5000);
                }
            }

            if (connection === 'open') {
                sessao.qrBase64 = null; sessao.status = 'connected';
                broadcast(sessao, 'status', { status: sessao.status });
                console.log('[WA] Conectado!');
            }
        });

        sessao.sock.ev.on('creds.update', saveCreds);

        // ── Chats: carga inicial completa ────────────────────────────────────
        sessao.sock.ev.on('chats.set', ({ chats = [] }) => {
            chats.forEach(c => {
                if (!c.id) return;
                const jid = canonJid(sessao, c.id);
                sessao.chatMap.set(jid, {
                    jid,
                    nome:     resolveNome(sessao, jid, null) || c.name || formatJid(jid),
                    naoLidas: c.unreadCount || 0,
                    ts:       Number(c.conversationTimestamp || 0),
                    lastMsg:  null,
                });
            });
            broadcast(sessao, 'chats', getChats(sessao));
        });

        // ── Chats: novas conversas ou atualizações de nome/contagem ──────────
        sessao.sock.ev.on('chats.upsert', (newChats) => {
            newChats.forEach(c => {
                if (!c.id) return;
                const jid      = canonJid(sessao, c.id);
                const existing = sessao.chatMap.get(jid);
                sessao.chatMap.set(jid, {
                    jid,
                    nome:     resolveNome(sessao, jid, null) || c.name || existing?.nome || formatJid(jid),
                    naoLidas: c.unreadCount ?? existing?.naoLidas ?? 0,
                    ts:       Number(c.conversationTimestamp || existing?.ts || 0),
                    lastMsg:  existing?.lastMsg || null,
                });
            });
            broadcast(sessao, 'chats', getChats(sessao));
        });

        // ── Histórico de mensagens (sync inicial) ────────────────────────────
        sessao.sock.ev.on('messaging-history.set', ({ chats, messages }) => {
            // Popula chatMap com chats do histórico (sempre — mesmo com toggle ativo)
            if (chats?.length) {
                chats.forEach(c => {
                    if (!c.id) return;
                    if (!sessao.chatMap.has(c.id)) {
                        sessao.chatMap.set(c.id, {
                            jid:      c.id,
                            nome:     c.name || formatJid(c.id),
                            naoLidas: c.unreadCount || 0,
                            ts:       Number(c.conversationTimestamp || 0),
                            lastMsg:  null,
                        });
                    }
                });
            }

            // Mensagens históricas: ignora conteúdo se "somente mensagens novas"
            if (!sessao.config.somenteMensagensNovas) {
                for (const m of (messages || [])) {
                    const rawJid = m.key?.remoteJid;
                    if (!rawJid) continue;
                    const jid = canonJid(sessao, rawJid);

                    const arr = sessao.msgMap.get(jid) || [];
                    if (!arr.find(x => x.key?.id === m.key?.id)) arr.push(m);
                    sessao.msgMap.set(jid, arr);

                    const existing = sessao.chatMap.get(jid) || { jid, nome: resolveNome(sessao, jid, m.pushName) || formatJid(jid), naoLidas: 0, ts: 0 };
                    const ts = Number(m.messageTimestamp || 0);
                    if (ts >= existing.ts) {
                        sessao.chatMap.set(jid, { ...existing, ts, lastMsg: serializar(m) });
                    }
                }
            }

            broadcast(sessao, 'chats', getChats(sessao));
        });

        sessao.sock.ev.on('chats.update', (updates) => {
            updates.forEach(u => {
                const jid      = canonJid(sessao, u.id);
                const existing = sessao.chatMap.get(jid);
                if (existing) {
                    sessao.chatMap.set(jid, {
                        ...existing,
                        naoLidas: u.unreadCount ?? existing.naoLidas,
                        ts:       Number(u.conversationTimestamp || existing.ts),
                    });
                }
            });
            broadcast(sessao, 'chats', getChats(sessao));
        });

        // ── Contatos: atualiza nomes e mapeamento LID↔phone ─────────────────
        sessao.sock.ev.on('contacts.upsert', (contacts) => {
            contacts.forEach(c => {
                if (!c.id) return;
                const phoneJid = canonJid(sessao, c.id);
                const nome = c.name || c.notify || c.verifiedName;

                // Mantém mapeamento LID → phone JID
                if (c.lid && c.lid !== c.id) {
                    sessao.lidToJid.set(c.lid, phoneJid);

                    // Migra entrada @lid no chatMap para phone JID
                    const chatLid = sessao.chatMap.get(c.lid);
                    if (chatLid && !sessao.chatMap.has(phoneJid)) {
                        sessao.chatMap.set(phoneJid, { ...chatLid, jid: phoneJid });
                        sessao.chatMap.delete(c.lid);
                    }
                    // Migra mensagens @lid → phone JID
                    const msgsLid = sessao.msgMap.get(c.lid);
                    if (msgsLid && !sessao.msgMap.has(phoneJid)) {
                        sessao.msgMap.set(phoneJid, msgsLid);
                        sessao.msgMap.delete(c.lid);
                    }
                }

                if (nome) {
                    sessao.contactMap.set(phoneJid, nome);
                    const chat = sessao.chatMap.get(phoneJid);
                    if (chat) sessao.chatMap.set(phoneJid, { ...chat, nome });
                }
            });
            broadcast(sessao, 'chats', getChats(sessao));
        });

        // ── Mensagens ────────────────────────────────────────────────────────
        sessao.sock.ev.on('messages.upsert', async ({ messages, type }) => {
            for (const m of messages) {
                const rawJid = m.key?.remoteJid;
                if (!rawJid) continue;
                const jid = canonJid(sessao, rawJid);

                // Baixa mídia (imagem e áudio apenas; vídeo pode ser grande)
                const hasImage = !!m.message?.imageMessage;
                const hasAudio = !!m.message?.audioMessage;
                if (hasImage || hasAudio) {
                    try {
                        const buffer = await downloadMediaMessage(
                            m, 'buffer', {},
                            { logger, reuploadRequest: sessao.sock.updateMediaMessage }
                        );
                        const mime = m.message?.imageMessage?.mimetype
                            || m.message?.audioMessage?.mimetype
                            || 'application/octet-stream';
                        m._mediaBase64 = `data:${mime};base64,${buffer.toString('base64')}`;
                    } catch (e) {
                        console.error('[WA] Erro ao baixar mídia:', e.message);
                    }
                }

                // Guarda na memória
                const arr = sessao.msgMap.get(jid) || [];
                if (!arr.find(x => x.key?.id === m.key?.id)) arr.push(m);
                if (arr.length > 200) arr.splice(0, arr.length - 200);
                sessao.msgMap.set(jid, arr);

                // Atualiza chat — resolve nome: catálogo > pushName > número
                const existing = sessao.chatMap.get(jid) || { jid, nome: formatJid(jid), naoLidas: 0, ts: 0 };
                const nomeResolvido = resolveNome(sessao, jid, !m.key?.fromMe ? (m.pushName || null) : null);
                sessao.chatMap.set(jid, {
                    ...existing,
                    nome:    nomeResolvido || existing.nome,
                    ts:      Number(m.messageTimestamp || existing.ts),
                    lastMsg: serializar(m),
                });
            }

            if (type === 'notify') {
                messages.forEach(m => broadcast(sessao, 'mensagem', serializar(m)));
                broadcast(sessao, 'chats', getChats(sessao));
            }
        });

    } catch (err) {
        console.error('[WA] Erro ao iniciar:', err.message);
        sessao.sock = null; sessao.status = 'disconnected';
        broadcast(sessao, 'status', { status: sessao.status });
    }
}

// ── Desconexão ────────────────────────────────────────────────────────────────
export async function desconectar(sessao) {
    if (sessao.sock) {
        try { await sessao.sock.logout(); } catch {}
        sessao.sock = null;
    }
    // Remove credenciais para que a próxima conexão gere novo QR
    try { await fs.rm(sessao.pastaDaSessao, { recursive: true, force: true }); } catch {}
    sessao.status = 'disconnected'; sessao.qrBase64 = null;
    sessao.chatMap.clear(); sessao.msgMap.clear();
    broadcast(sessao, 'status', { status: sessao.status });
    console.log('[WA] Desconectado — credenciais removidas.');
}

// ── Fila de envio em lote ─────────────────────────────────────────────────────
export async function enfileirarLote(sessao, items) {
    sessao.loteQueue.push(...items);
    if (!sessao.loteProcessando) _processarLote(sessao);
    return { enfileirados: items.length };
}

export function getFilaStatus(sessao) {
    return { pendentes: sessao.loteQueue.length, processando: sessao.loteProcessando };
}

async function _processarLote(sessao) {
    sessao.loteProcessando = true;
    while (sessao.loteQueue.length > 0) {
        const item = sessao.loteQueue.shift();
        try {
            await enviar(sessao, item.jid, item.texto);
            if (item.onSuccess) await item.onSuccess().catch(err => console.error('onSuccess falhou:', err));
        } catch (e) {
            try {
                if (item.onError) await item.onError(e.message);
            } catch (e2) { console.error('onError falhou:', e2); }
        }
        if (sessao.loteQueue.length > 0) {
            await new Promise(r => setTimeout(r, 60000));
        }
    }
    sessao.loteProcessando = false;
}

// ── Envio ─────────────────────────────────────────────────────────────────────
export async function enviar(sessao, jid, texto) {
    if (!sessao.sock || sessao.status !== 'connected') throw new Error('WhatsApp não conectado.');

    const msg = await sessao.sock.sendMessage(jid, { text: texto });
    const arr = sessao.msgMap.get(jid) || [];
    arr.push(msg); sessao.msgMap.set(jid, arr);

    const s = serializar(msg);
    const c = sessao.chatMap.get(jid) || { jid, nome: formatJid(jid), naoLidas: 0, ts: 0 };
    sessao.chatMap.set(jid, { ...c, ts: s.timestamp, lastMsg: s });
    broadcast(sessao, 'chats', getChats(sessao));
    return s;
}

// ── Download de mídia sob demanda ─────────────────────────────────────────────
export async function baixarMedia(sessao, jid, msgId) {
    if (!sessao.sock) throw new Error('WhatsApp não conectado.');
    const msgs = sessao.msgMap.get(jid) || [];
    const m = msgs.find(x => x.key?.id === msgId);
    if (!m) throw new Error('Mensagem não encontrada na memória.');

    const buffer = await downloadMediaMessage(
        m, 'buffer', {},
        { logger, reuploadRequest: sessao.sock.updateMediaMessage }
    );

    const vid = m.message?.videoMessage;
    const doc = m.message?.documentMessage;
    const img = m.message?.imageMessage;
    const aud = m.message?.audioMessage;

    const mime     = vid?.mimetype || doc?.mimetype || img?.mimetype || aud?.mimetype || 'application/octet-stream';
    const filename = doc?.fileName || `midia_${msgId}`;
    return { buffer, mime, filename };
}

// ── Nova conversa ─────────────────────────────────────────────────────────────
export async function iniciarConversa(sessao, telefone) {
    if (!sessao.sock || sessao.status !== 'connected') throw new Error('WhatsApp não conectado.');

    const num = telefone.replace(/\D/g, '');
    if (!num) throw new Error('Número inválido.');

    // Verifica se existe no WhatsApp
    const [result] = await sessao.sock.onWhatsApp(num);
    if (!result?.exists) throw new Error('Número não encontrado no WhatsApp.');

    const jid = result.jid;
    if (!sessao.chatMap.has(jid)) {
        sessao.chatMap.set(jid, { jid, nome: formatJid(jid), naoLidas: 0, ts: Math.floor(Date.now() / 1000), lastMsg: null });
        broadcast(sessao, 'chats', getChats(sessao));
    }
    return { jid, nome: sessao.chatMap.get(jid).nome };
}

// ── Helpers ───────────────────────────────────────────────────────────────────

// Desembrulha mensagens efêmeras / visualização única que encapsulam o conteúdo real
function unwrap(msg) {
    return msg?.ephemeralMessage?.message
        || msg?.viewOnceMessage?.message
        || msg?.viewOnceMessageV2?.message?.message
        || msg?.documentWithCaptionMessage?.message
        || msg;
}

function serializar(m) {
    const raw = unwrap(m.message);

    const img  = raw?.imageMessage;
    const aud  = raw?.audioMessage;
    const vid  = raw?.videoMessage;
    const doc  = raw?.documentMessage;
    const stk  = raw?.stickerMessage;
    const loc  = raw?.locationMessage || raw?.liveLocationMessage;
    const ctt  = raw?.contactMessage;
    const ctts = raw?.contactsArrayMessage;
    const poll = raw?.pollCreationMessage || raw?.pollCreationMessageV2 || raw?.pollCreationMessageV3;
    const react = raw?.reactionMessage;
    const proto = raw?.protocolMessage;

    // Mensagens internas (reação, protocolo) não têm texto útil
    if (react || proto) {
        return {
            id: m.key?.id || '', jid: m.key?.remoteJid || '',
            fromMe: !!m.key?.fromMe, pushName: m.pushName || '',
            timestamp: Number(m.messageTimestamp || 0),
            body: null, mediaType: null, mediaBase64: null,
        };
    }

    const body =
        raw?.conversation ||
        raw?.extendedTextMessage?.text ||
        img?.caption ||
        vid?.caption ||
        doc?.caption ||
        (aud  ? (aud.ptt ? '[mensagem de voz]' : '[áudio]')          : null) ||
        (doc  ? `[arquivo: ${doc.fileName || 'documento'}]`           : null) ||
        (stk  ? '[figurinha]'                                         : null) ||
        (loc  ? '[localização]'                                       : null) ||
        (ctt  ? `[contato: ${ctt.displayName || ''}]`                : null) ||
        (ctts ? '[contatos]'                                          : null) ||
        (poll ? `[enquete: ${poll.name || ''}]`                      : null) ||
        (m.message ? '[mídia]' : '');

    const mediaType = img ? 'image' : aud ? 'audio' : vid ? 'video' : null;

    return {
        id:          m.key?.id          || '',
        jid:         m.key?.remoteJid   || '',
        fromMe:      !!m.key?.fromMe,
        pushName:    m.pushName         || '',
        timestamp:   Number(m.messageTimestamp || 0),
        body,
        mediaType,
        mediaBase64: m._mediaBase64     || null,
    };
}

// Resolve LID → phone JID; normaliza sufixo de device (:0, :5 …)
function canonJid(sessao, jid) {
    if (!jid) return jid;
    // LID → resolve para phone JID se tivermos o mapeamento
    if (jid.endsWith('@lid')) return sessao.lidToJid.get(jid) || jid;
    // Remove sufixo de dispositivo: 5521999@s.whatsapp.net (já normalizado)
    try { return jidNormalizedUser(jid); } catch { return jid; }
}

function resolveNome(sessao, jid, pushName) {
    return sessao.contactMap.get(jid) || (jid.endsWith('@lid') ? sessao.contactMap.get(sessao.lidToJid.get(jid) || '') : null) || pushName || null;
}

function formatJid(jid = '') {
    const raw = jid.split('@')[0];
    // LID ou identificador não numérico de privacidade
    if (jid.endsWith('@lid') || !/^\d+$/.test(raw)) return raw.slice(-6);
    // Brasileiro: +55 (DD) XXXXX-XXXX
    if (raw.length === 13 && raw.startsWith('55'))
        return `+55 (${raw.slice(2,4)}) ${raw.slice(4,9)}-${raw.slice(9)}`;
    if (raw.length === 12 && raw.startsWith('55'))
        return `+55 (${raw.slice(2,4)}) ${raw.slice(4,8)}-${raw.slice(8)}`;
    // EUA/Canadá
    if (raw.length === 11 && raw.startsWith('1'))
        return `+1 (${raw.slice(1,4)}) ${raw.slice(4,7)}-${raw.slice(7)}`;
    return `+${raw}`;
}
