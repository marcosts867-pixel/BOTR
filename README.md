# 🎟 Rifa Bot — WhatsApp + PDF Automático

Bot completo para gerenciar rifa via WhatsApp com geração automática de bilhete em PDF.

---

## Fluxo do bot

```
Participante envia "Oi"
  → Bot pede nome
  → Bot pede comprovante de pagamento
  → Admin recebe notificação com os dados
  → Admin responde: CONFIRMAR 5521999... ou REJEITAR 5521999...
  → Bot gera PDF do bilhete e envia ao participante
```

---

## Passo a passo para rodar

### 1. Z-API (Gateway do WhatsApp)

1. Acesse https://z-api.io e crie uma conta gratuita
2. Crie uma nova instância
3. Escaneie o QR Code com seu WhatsApp
4. Copie o **Instance ID** e o **Token**

### 2. Configurar variáveis de ambiente

Copie o arquivo de exemplo:
```bash
cp .env.example .env
```

Preencha o `.env` com seus dados reais.

### 3. Deploy no Railway

1. Acesse https://railway.app e crie conta com GitHub
2. Crie um novo projeto → "Deploy from GitHub repo"
3. Suba este repositório
4. Em **Variables**, adicione todas as variáveis do `.env`
5. O Railway gera uma URL pública automaticamente (ex: `https://rifa-bot.up.railway.app`)
6. Atualize a variável `BOT_URL` com essa URL

### 4. Configurar o Webhook na Z-API

No painel da Z-API, configure o webhook de recebimento para:
```
https://seu-bot.up.railway.app/webhook
```

### 5. Testar

Envie "Oi" para o seu WhatsApp conectado. O fluxo deve iniciar automaticamente.

---

## Comandos do admin

Enviados pelo número do admin (ADMIN_PHONE) diretamente para o bot:

| Comando | Ação |
|---|---|
| `CONFIRMAR 5521999999999` | Aprova o pagamento e envia o PDF |
| `REJEITAR 5521999999999` | Recusa e pede reenvio do comprovante |

---

## Estrutura do projeto

```
rifa-bot/
├── index.js          # Código principal do bot
├── package.json      # Dependências
├── .env.example      # Template de variáveis
└── README.md         # Este arquivo
```

---

## Observação sobre produção

O estado das sessões está em memória (`sessoes`). Se o servidor reiniciar, sessões em andamento são perdidas. Para produção com muitos usuários, substitua por um banco de dados simples como SQLite ou Redis.
