require('dotenv').config();
const express = require('express');
const cors = require('cors');
const QRCode = require('qrcode');
const { makeWASocket, DisconnectReason, useMultiFileAuthState } = require('@whiskeysockets/baileys');
const pino = require('pino');
const path = require('path');
const fs = require('fs');

const app = express();
app.use(cors());
app.use(express.json());

// ─── Estado global por cliente ───────────────────────────────
const clients = {};
// clients[clientId] = { socket, status, qrCode, phone, name }

// ─── Conectar um cliente ─────────────────────────────────────
async function connectClient(clientId, clientName) {
  const sessionPath = path.join(__dirname, 'sessions', clientId);
  fs.mkdirSync(sessionPath, { recursive: true });

  const { state, saveCreds } = await useMultiFileAuthState(sessionPath);

  const sock = makeWASocket({
    auth: state,
    logger: pino({ level: 'silent' }),
    printQRInTerminal: false,
    browser: ['Vidion', 'Chrome', '1.0.0'],
  });

  clients[clientId] = {
    socket: sock,
    status: 'connecting',
    qrCode: null,
    phone: null,
    name: clientName || clientId,
    messages: [],
  };

  // QR Code gerado
  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;

    if (qr) {
      // Converte QR pra imagem base64
      const qrImage = await QRCode.toDataURL(qr);
      clients[clientId].qrCode = qrImage;
      clients[clientId].status = 'qr_ready';
      console.log(`[${clientId}] QR Code gerado — aguardando scan`);
    }

    if (connection === 'open') {
      clients[clientId].status = 'connected';
      clients[clientId].qrCode = null;
      clients[clientId].phone = sock.user?.id?.split(':')[0] || null;
      console.log(`[${clientId}] Conectado! Número: ${clients[clientId].phone}`);
    }

    if (connection === 'close') {
      const shouldReconnect =
        lastDisconnect?.error?.output?.statusCode !== DisconnectReason.loggedOut;

      if (shouldReconnect) {
        console.log(`[${clientId}] Reconectando...`);
        setTimeout(() => connectClient(clientId, clientName), 3000);
      } else {
        clients[clientId].status = 'disconnected';
        console.log(`[${clientId}] Desconectado — sessão encerrada`);
      }
    }
  });

  // Salva credenciais sempre que atualizar
  sock.ev.on('creds.update', saveCreds);

  // Recebe mensagens
  sock.ev.on('messages.upsert', async ({ messages }) => {
    for (const msg of messages) {
      if (msg.key.fromMe) continue; // ignora mensagens enviadas por você
      if (!msg.message) continue;

      const from = msg.key.remoteJid;
      const text =
        msg.message.conversation ||
        msg.message.extendedTextMessage?.text ||
        '';

      if (!text) continue;

      console.log(`[${clientId}] Mensagem de ${from}: ${text}`);

      // Salva no histórico
      clients[clientId].messages.push({
        from,
        text,
        time: new Date().toISOString(),
        direction: 'incoming',
      });

      // Responde com IA se o modo for automático
      const agentConfig = clients[clientId].agentConfig || defaultAgentConfig(clientName);
      if (agentConfig.mode === 'ai') {
        const reply = await generateAIReply(text, agentConfig, from);
        if (reply) {
          await sock.sendMessage(from, { text: reply });
          clients[clientId].messages.push({
            from: 'agent',
            text: reply,
            time: new Date().toISOString(),
            direction: 'outgoing',
          });
        }
      }
    }
  });
}

// ─── Config padrão do agente ─────────────────────────────────
function defaultAgentConfig(name) {
  return {
    mode: 'ai',
    agentName: `${name} Assistente`,
    persona: `Você é o assistente de ${name}. Seja simpático, eficiente e foque em converter o cliente em um agendamento ou reserva. Sempre pergunte o nome do cliente.`,
    language: 'auto',
    whenToHandoff: 'interest',
  };
}

// ─── Gera resposta com IA (Claude) ───────────────────────────
async function generateAIReply(userMessage, config, from) {
  try {
    const response = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': process.env.ANTHROPIC_API_KEY,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: 'claude-haiku-4-5-20251001',
        max_tokens: 300,
        system: config.persona,
        messages: [{ role: 'user', content: userMessage }],
      }),
    });

    const data = await response.json();
    return data.content?.[0]?.text || null;
  } catch (err) {
    console.error('Erro ao chamar IA:', err.message);
    return null;
  }
}

// ══════════════════════════════════════════════════════════════
// ROTAS DA API
// ══════════════════════════════════════════════════════════════

// Saúde do servidor
app.get('/', (req, res) => {
  res.json({ status: 'ok', message: 'Vidion Server rodando', clients: Object.keys(clients).length });
});

// Adicionar novo cliente e iniciar conexão
app.post('/client/connect', async (req, res) => {
  const { clientId, clientName } = req.body;
  if (!clientId) return res.status(400).json({ error: 'clientId obrigatório' });

  if (clients[clientId]?.status === 'connected') {
    return res.json({ status: 'already_connected', phone: clients[clientId].phone });
  }

  await connectClient(clientId, clientName || clientId);
  res.json({ status: 'connecting', message: 'Aguarde o QR code' });
});

// Buscar QR code do cliente
app.get('/client/:clientId/qr', (req, res) => {
  const { clientId } = req.params;
  const client = clients[clientId];

  if (!client) return res.status(404).json({ error: 'Cliente não encontrado' });
  if (client.status === 'connected') return res.json({ status: 'connected', phone: client.phone });
  if (!client.qrCode) return res.json({ status: client.status, qrCode: null });

  res.json({ status: 'qr_ready', qrCode: client.qrCode });
});

// Status do cliente
app.get('/client/:clientId/status', (req, res) => {
  const { clientId } = req.params;
  const client = clients[clientId];
  if (!client) return res.status(404).json({ error: 'Cliente não encontrado' });

  res.json({
    status: client.status,
    phone: client.phone,
    name: client.name,
    messagesCount: client.messages.length,
  });
});

// Listar todos os clientes
app.get('/clients', (req, res) => {
  const list = Object.entries(clients).map(([id, c]) => ({
    id,
    name: c.name,
    status: c.status,
    phone: c.phone,
    messagesCount: c.messages.length,
  }));
  res.json(list);
});

// Histórico de mensagens
app.get('/client/:clientId/messages', (req, res) => {
  const { clientId } = req.params;
  const client = clients[clientId];
  if (!client) return res.status(404).json({ error: 'Cliente não encontrado' });
  res.json(client.messages.slice(-50)); // últimas 50
});

// Enviar mensagem manual (takeover)
app.post('/client/:clientId/send', async (req, res) => {
  const { clientId } = req.params;
  const { to, text } = req.body;
  const client = clients[clientId];

  if (!client || client.status !== 'connected') {
    return res.status(400).json({ error: 'Cliente não conectado' });
  }

  await client.socket.sendMessage(to, { text });
  client.messages.push({ from: 'agent', text, time: new Date().toISOString(), direction: 'outgoing' });
  res.json({ sent: true });
});

// Atualizar config do agente
app.post('/client/:clientId/config', (req, res) => {
  const { clientId } = req.params;
  const client = clients[clientId];
  if (!client) return res.status(404).json({ error: 'Cliente não encontrado' });

  client.agentConfig = { ...defaultAgentConfig(client.name), ...req.body };
  res.json({ updated: true, config: client.agentConfig });
});

// Mudar modo (ai / human / hybrid)
app.post('/client/:clientId/mode', (req, res) => {
  const { clientId } = req.params;
  const { mode } = req.body; // 'ai' | 'human' | 'hybrid'
  const client = clients[clientId];
  if (!client) return res.status(404).json({ error: 'Cliente não encontrado' });

  if (!client.agentConfig) client.agentConfig = defaultAgentConfig(client.name);
  client.agentConfig.mode = mode;
  res.json({ mode });
});

// Desconectar cliente
app.post('/client/:clientId/disconnect', async (req, res) => {
  const { clientId } = req.params;
  const client = clients[clientId];
  if (!client) return res.status(404).json({ error: 'Cliente não encontrado' });

  await client.socket.logout();
  client.status = 'disconnected';
  res.json({ disconnected: true });
});

// ─── Iniciar servidor ────────────────────────────────────────
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Vidion Server rodando na porta ${PORT}`);
  console.log(`Acesse: http://localhost:${PORT}`);
});
