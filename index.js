require("dotenv").config();
const express = require("express");
const axios = require("axios");
const PDFDocument = require("pdfkit");
const fs = require("fs");
const path = require("path");

const app = express();
app.use(express.json());

// ─── Configurações ───────────────────────────────────────────────────────────
const ZAPI_INSTANCE = process.env.ZAPI_INSTANCE;
const ZAPI_TOKEN    = process.env.ZAPI_TOKEN;
const ZAPI_BASE     = `https://api.z-api.io/instances/${ZAPI_INSTANCE}/token/${ZAPI_TOKEN}`;
const BOT_URL       = process.env.BOT_URL; // URL pública do Railway (ex: https://seu-bot.up.railway.app)
const ADMIN_PHONE   = process.env.ADMIN_PHONE; // Seu número com DDI: 5521999999999

// ─── Estado dos usuários (em memória) ────────────────────────────────────────
// Em produção, substitua por um banco de dados (SQLite, PostgreSQL, etc.)
const sessoes = {};
let contadorRifa = parseInt(process.env.NUMERO_INICIAL_RIFA || "1");

// ─── Helpers ─────────────────────────────────────────────────────────────────
function gerarCodigo() {
  const chars = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let cod = "#RZ-";
  for (let i = 0; i < 4; i++) cod += chars[Math.floor(Math.random() * chars.length)];
  return cod;
}

function formatarData(date) {
  return date.toLocaleString("pt-BR", {
    timeZone: "America/Sao_Paulo",
    day: "2-digit", month: "2-digit", year: "numeric",
    hour: "2-digit", minute: "2-digit", second: "2-digit",
  });
}

async function enviarMensagem(phone, message) {
  await axios.post(`${ZAPI_BASE}/send-text`, { phone, message });
}

async function enviarPDF(phone, filePath, caption) {
  const fileBuffer = fs.readFileSync(filePath);
  const base64 = fileBuffer.toString("base64");
  await axios.post(`${ZAPI_BASE}/send-document/base64`, {
    phone,
    base64: `data:application/pdf;base64,${base64}`,
    filename: path.basename(filePath),
    caption,
  });
}

// ─── Geração do PDF do bilhete ───────────────────────────────────────────────
function gerarPDF({ nome, numeroRifa, codigo, dataHora }) {
  return new Promise((resolve, reject) => {
    const filename = `bilhete_${codigo.replace("#", "")}.pdf`;
    const filePath = path.join("/tmp", filename);
    const doc = new PDFDocument({ size: "A5", margin: 40 });
    const stream = fs.createWriteStream(filePath);
    doc.pipe(stream);

    // Fundo decorativo
    doc.rect(0, 0, doc.page.width, doc.page.height).fill("#0f0f1a");
    doc.rect(20, 20, doc.page.width - 40, doc.page.height - 40)
       .lineWidth(2).stroke("#7f77dd");

    // Cabeçalho
    doc.fontSize(22).fillColor("#ffffff").font("Helvetica-Bold")
       .text("🎟 BILHETE DE RIFA", 0, 45, { align: "center" });

    doc.moveDown(0.3);
    doc.fontSize(11).fillColor("#afa9ec").font("Helvetica")
       .text("Rifa Oficial — Setup PS5 + Monitor", { align: "center" });

    // Divisor
    doc.moveTo(40, 115).lineTo(doc.page.width - 40, 115)
       .lineWidth(1).stroke("#534ab7");

    // Campos
    const campos = [
      ["Participante", nome],
      ["Número na Rifa", `# ${String(numeroRifa).padStart(3, "0")}`],
      ["Código de Autenticação", codigo],
      ["Data e Hora do Pagamento", dataHora],
    ];

    let y = 135;
    campos.forEach(([label, valor]) => {
      doc.fontSize(10).fillColor("#afa9ec").font("Helvetica").text(label.toUpperCase(), 45, y);
      y += 16;
      doc.fontSize(15).fillColor("#ffffff").font("Helvetica-Bold").text(valor, 45, y);
      y += 30;
    });

    // Divisor
    doc.moveTo(40, y).lineTo(doc.page.width - 40, y)
       .lineWidth(1).stroke("#534ab7");
    y += 15;

    // Rodapé
    doc.fontSize(9).fillColor("#5f5e5a").font("Helvetica")
       .text("Este bilhete é seu comprovante oficial de participação.", 45, y, { align: "center", width: doc.page.width - 90 })
       .text("Guarde-o! O sorteio será realizado ao vivo.", { align: "center", width: doc.page.width - 90 });

    doc.end();
    stream.on("finish", () => resolve(filePath));
    stream.on("error", reject);
  });
}

// ─── Lógica do fluxo de conversa ─────────────────────────────────────────────
async function processarMensagem(phone, message, mediaUrl) {
  if (!sessoes[phone]) sessoes[phone] = { etapa: "inicio" };
  const sessao = sessoes[phone];

  // Comando de reset
  if (message.toLowerCase() === "oi" || message.toLowerCase() === "olá") {
    sessoes[phone] = { etapa: "aguardando_nome" };
    await enviarMensagem(phone,
      "👋 Olá! Bem-vindo à *Rifa Setup PS5 + Monitor*!\n\n" +
      "Para garantir seu bilhete, preciso de algumas informações.\n\n" +
      "📝 Primeiro, me diga seu *nome completo*:"
    );
    return;
  }

  switch (sessao.etapa) {
    case "aguardando_nome":
      sessao.nome = message.trim();
      sessao.etapa = "aguardando_comprovante";
      await enviarMensagem(phone,
        `Obrigado, *${sessao.nome}*! 😊\n\n` +
        "Agora envie o *comprovante de pagamento* (foto, PDF ou vídeo do Pix).\n\n" +
        `💰 Valor: *R$ 20,00*\n` +
        `🏦 Chave Pix: *${process.env.PIX_KEY || "sua@chave.pix"}*`
      );
      break;

    case "aguardando_comprovante":
      if (!mediaUrl && !message.includes("http")) {
        await enviarMensagem(phone, "⚠️ Por favor, envie o *arquivo* do comprovante (imagem, PDF ou vídeo).");
        return;
      }
      sessao.comprovante = mediaUrl || message;
      sessao.etapa = "aguardando_validacao";

      // Notifica admin para validar
      await enviarMensagem(ADMIN_PHONE,
        `🔔 *Novo comprovante recebido!*\n\n` +
        `👤 Nome: ${sessao.nome}\n` +
        `📱 Telefone: ${phone}\n\n` +
        `Responda:\n✅ *CONFIRMAR ${phone}* — para aprovar\n❌ *REJEITAR ${phone}* — para recusar`
      );

      await enviarMensagem(phone,
        "✅ Comprovante recebido! Estamos verificando seu pagamento...\n\n" +
        "⏳ Aguarde a confirmação. Isso leva poucos minutos!"
      );
      break;

    default:
      await enviarMensagem(phone,
        "Para começar, envie *Oi* 👋"
      );
  }
}

// ─── Processamento de comandos do admin ──────────────────────────────────────
async function processarAdmin(message) {
  const confirmar = message.match(/^CONFIRMAR (\d+)/i);
  const rejeitar  = message.match(/^REJEITAR (\d+)/i);

  if (confirmar) {
    const phone = confirmar[1];
    const sessao = sessoes[phone];
    if (!sessao || sessao.etapa !== "aguardando_validacao") {
      await enviarMensagem(ADMIN_PHONE, `⚠️ Sessão não encontrada para ${phone}`);
      return;
    }

    // Gera dados do bilhete
    const numeroRifa = contadorRifa++;
    const codigo = gerarCodigo();
    const dataHora = formatarData(new Date());

    // Gera PDF
    const pdfPath = await gerarPDF({ nome: sessao.nome, numeroRifa, codigo, dataHora });

    // Envia bilhete ao participante
    await enviarPDF(phone, pdfPath,
      `🎉 *Pagamento confirmado, ${sessao.nome}!*\n\n` +
      `Seu número na rifa é *#${String(numeroRifa).padStart(3, "0")}*\n` +
      `Código: *${codigo}*\n\n` +
      `Boa sorte! 🍀`
    );

    // Notifica admin
    await enviarMensagem(ADMIN_PHONE,
      `✅ Bilhete gerado com sucesso!\n` +
      `👤 ${sessao.nome} | #${String(numeroRifa).padStart(3, "0")} | ${codigo}`
    );

    // Limpa sessão
    delete sessoes[phone];

    // Limpa PDF temporário
    fs.unlinkSync(pdfPath);

  } else if (rejeitar) {
    const phone = rejeitar[1];
    const sessao = sessoes[phone];
    if (!sessao) return;

    await enviarMensagem(phone,
      "❌ Infelizmente não conseguimos confirmar seu pagamento.\n\n" +
      "Por favor, envie o comprovante novamente ou entre em contato conosco."
    );
    sessoes[phone] = { etapa: "aguardando_comprovante", nome: sessao.nome };
    await enviarMensagem(ADMIN_PHONE, `🔁 ${phone} foi solicitado a reenviar o comprovante.`);
  }
}

// ─── Webhook principal ────────────────────────────────────────────────────────
app.post("/webhook", async (req, res) => {
  res.sendStatus(200); // Responde rápido para a Z-API não reenviar

  try {
    const body = req.body;

    // Ignora mensagens enviadas pelo próprio bot
    if (body.fromMe) return;

    const phone   = body.phone?.replace(/\D/g, "");
    const message = body.text?.message || "";
    const mediaUrl = body.image?.imageUrl || body.document?.documentUrl || body.video?.videoUrl || null;

    if (!phone) return;

    // Se for o admin enviando comando
    if (phone === ADMIN_PHONE) {
      await processarAdmin(message);
    } else {
      await processarMensagem(phone, message, mediaUrl);
    }
  } catch (err) {
    console.error("Erro no webhook:", err.message);
  }
});

app.get("/", (req, res) => res.send("🤖 Rifa Bot rodando!"));

app.listen(3000, () => console.log("Bot rodando na porta 3000"));
