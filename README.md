# Vidion Server — Como subir no Railway (grátis)

## O que é isso?
Servidor que conecta o WhatsApp dos seus clientes com o agente de IA do Vidion.
Quando um cliente manda mensagem, o servidor responde automaticamente.

---

## Passo a passo para subir no Railway

### 1. Crie uma conta no GitHub (se não tiver)
Acesse: https://github.com e crie uma conta gratuita.

### 2. Crie um repositório no GitHub
- Clique em "New repository"
- Nome: `vidion-server`
- Deixe como Public
- Clique em "Create repository"

### 3. Suba os arquivos
No GitHub, clique em "uploading an existing file" e sobe todos os arquivos desta pasta:
- server.js
- package.json
- railway.toml
- .gitignore
- .env.example

NÃO suba o arquivo .env (ele tem suas senhas).

### 4. Crie uma conta no Railway
Acesse: https://railway.app e entre com o GitHub.

### 5. Crie um novo projeto
- Clique em "New Project"
- Escolha "Deploy from GitHub repo"
- Selecione o repositório `vidion-server`
- Clique em "Deploy Now"

### 6. Configure as variáveis de ambiente
No Railway, vá em seu projeto → Settings → Variables e adicione:

```
ANTHROPIC_API_KEY = sua_chave_aqui
```

Pegue a chave em: https://console.anthropic.com

### 7. Pegue a URL do servidor
No Railway, vá em Settings → Networking → Generate Domain.
Você vai receber uma URL tipo: `https://vidion-server-xxx.railway.app`

Guarde essa URL — você vai usar no app do Vidion.

---

## Como usar a API

### Conectar um cliente novo (gera o QR code)
```
POST https://sua-url.railway.app/client/connect
Body: { "clientId": "restaurante-sabor", "clientName": "Restaurante Sabor" }
```

### Buscar o QR code para o cliente escanear
```
GET https://sua-url.railway.app/client/restaurante-sabor/qr
```
Retorna uma imagem base64. Quando o cliente escanear, o status muda para "connected".

### Ver status da conexão
```
GET https://sua-url.railway.app/client/restaurante-sabor/status
```

### Ver mensagens recebidas
```
GET https://sua-url.railway.app/client/restaurante-sabor/messages
```

### Enviar mensagem (quando você assume o chat)
```
POST https://sua-url.railway.app/client/restaurante-sabor/send
Body: { "to": "5511999990000@s.whatsapp.net", "text": "Olá! Como posso ajudar?" }
```

### Mudar modo do agente
```
POST https://sua-url.railway.app/client/restaurante-sabor/mode
Body: { "mode": "ai" }  // ai | human | hybrid
```

### Atualizar personalidade do agente
```
POST https://sua-url.railway.app/client/restaurante-sabor/config
Body: {
  "agentName": "Sabor Assistente",
  "persona": "Seja simpático e foque em reservas...",
  "language": "auto",
  "mode": "ai"
}
```

---

## Custo
- Railway: plano gratuito tem $5 de crédito por mês — suficiente para até 3 clientes rodando.
- Para escalar: plano pago começa em $5/mês por projeto.
- Anthropic (IA): Claude Haiku custa ~$0.001 por mensagem — praticamente zero.

---

## Dúvidas?
Se travar em algum passo, me chama no Vidion que eu te ajudo.
