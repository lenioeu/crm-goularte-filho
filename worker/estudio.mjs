// Editor do Estúdio: roda no computador do escritório, pega os pedidos "na fila" no Supabase,
// edita com o FFmpeg e devolve o vídeo pronto para o CRM.
// Uso:  npm install   e depois   npm start   (com o arquivo .env preenchido; veja LEIA-ME.md)
import { createClient } from "@supabase/supabase-js";
import { createWriteStream, existsSync } from "node:fs";
import { copyFile, mkdir, mkdtemp, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { editar, extrairAudio } from "./editar.mjs";
import { PASTA_DADOS, ehDoServidor, iniciarServidor, localDe } from "./servidor.mjs";

const URL_SUPABASE = process.env.SUPABASE_URL || "https://lszpuypfrprorlctctdq.supabase.co";
const CHAVE = process.env.SUPABASE_SECRET_KEY;
const GROQ = (process.env.GROQ_API_KEY ?? "").match(/gsk_[A-Za-z0-9]+/)?.[0];
const LOGO_LOCAL = process.env.LOGO || ""; // opcional: logo num arquivo local (o normal é enviar pelo CRM)
const FONTE = process.env.FONTE || "Open Sans";
const PASTA_FONTES = process.env.PASTA_FONTES || "";
const INTERVALO = 10_000;

if (!CHAVE) { console.error("Falta SUPABASE_SECRET_KEY no arquivo .env (veja LEIA-ME.md)."); process.exit(1); }
const db = createClient(URL_SUPABASE, CHAVE, { auth: { persistSession: false } });
const BALDE = "estudio";

const agora = () => new Date().toISOString();
async function marcar(id, campos) {
  await db.from("estudio_videos").update({ ...campos, atualizado_em: agora() }).eq("id", id);
}

async function baixar(caminho, destino) {
  const { data, error } = await db.storage.from(BALDE).createSignedUrl(caminho, 3600);
  if (error) throw new Error(`não consegui baixar ${caminho}: ${error.message}`);
  const r = await fetch(data.signedUrl);
  if (!r.ok) throw new Error(`download de ${caminho} respondeu ${r.status}`);
  await pipeline(Readable.fromWeb(r.body), createWriteStream(destino));
  return destino;
}

async function transcrever(audio) {
  if (!GROQ) throw new Error("Para legenda e corte de vícios, falta GROQ_API_KEY no .env.");
  const { size } = await stat(audio);
  if (size > 25 * 1048576) throw new Error("Áudio grande demais para transcrever (mais de ~100 min).");
  const form = new FormData();
  form.append("file", new Blob([await readFile(audio)], { type: "audio/mpeg" }), "audio.mp3");
  form.append("model", "whisper-large-v3");
  form.append("language", "pt");
  form.append("response_format", "verbose_json");
  form.append("timestamp_granularities[]", "word");
  form.append("timestamp_granularities[]", "segment");
  const r = await fetch("https://api.groq.com/openai/v1/audio/transcriptions", { method: "POST", headers: { Authorization: `Bearer ${GROQ}` }, body: form });
  if (!r.ok) throw new Error(`Groq respondeu ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = await r.json();
  return { texto: j.text ?? "", palavras: (j.words ?? []).map((w) => ({ texto: w.word, inicio: w.start, fim: w.end })) };
}

async function processar(v) {
  const pasta = await mkdtemp(path.join(tmpdir(), "estudio-"));
  const c = v.config ?? {};
  let ultimo = 0;
  const progresso = async (p, mensagem) => { if (p - ultimo >= 3 || mensagem) { ultimo = p; await marcar(v.id, { progresso: Math.round(p), ...(mensagem ? { mensagem } : {}) }); } };
  try {
    await progresso(2, "Baixando o vídeo");
    const entrada = ehDoServidor(v.bruto_caminho) ? localDe(v.bruto_caminho)
      : await baixar(v.bruto_caminho, path.join(pasta, "bruto" + (path.extname(v.bruto_caminho) || ".mp4")));
    await stat(entrada).catch(() => { throw new Error("O vídeo bruto não está mais no servidor (é apagado 30 dias depois do envio). Envie de novo."); });

    let palavras = [];
    let transcricao = v.transcricao;
    if ((c.legenda && c.legenda !== "nenhuma") || c.cortarVicios) {
      if (transcricao?.palavras?.length) palavras = transcricao.palavras;
      else {
        await progresso(8, "Transcrevendo a fala");
        const audio = path.join(pasta, "audio.mp3");
        await extrairAudio(entrada, audio);
        transcricao = await transcrever(audio);
        palavras = transcricao.palavras;
        await marcar(v.id, { transcricao });
      }
    }

    await progresso(15, "Baixando as imagens");
    const imagens = {};
    for (const [i, ins] of (c.insercoes ?? []).entries()) imagens[ins.caminho] = await baixar(ins.caminho, path.join(pasta, `img${i}${path.extname(ins.caminho)}`));

    // Logo: o mais recente enviado no CRM (Estúdio › Logo do escritório)
    let logo = null;
    if (c.logo) {
      const { data: marcas } = await db.storage.from(BALDE).list("marca", { sortBy: { column: "created_at", order: "desc" }, limit: 1 });
      if (marcas?.[0]) logo = await baixar(`marca/${marcas[0].name}`, path.join(pasta, "logo" + path.extname(marcas[0].name)));
      else if (LOGO_LOCAL && existsSync(LOGO_LOCAL)) logo = LOGO_LOCAL;
    }

    await progresso(20, "Editando");
    const saida = path.join(pasta, "final.mp4");
    await editar({
      entrada, saida, pasta, config: c, palavras, imagens, fonte: FONTE, pastaFontes: PASTA_FONTES,
      logo,
      aoProgresso: (p) => progresso(20 + p * 0.72),
    });

    // O vídeo pronto fica no servidor (sem o limite de tamanho do Supabase)
    await progresso(95, "Guardando o vídeo pronto");
    await mkdir(path.join(PASTA_DADOS, "finais"), { recursive: true });
    const destino = `servidor:finais/${v.id}.mp4`;
    await copyFile(saida, localDe(destino));
    await marcar(v.id, { situacao: "pronto", progresso: 100, mensagem: null, final_caminho: destino });
    console.log(`✔ ${v.titulo}`);
  } catch (e) {
    console.error(`✖ ${v.titulo}:`, e.message);
    await marcar(v.id, { situacao: "erro", mensagem: e.message.slice(0, 500) });
  } finally {
    await rm(pasta, { recursive: true, force: true });
  }
}

async function proximo() {
  const { data, error } = await db.from("estudio_videos").select("*").eq("situacao", "na_fila").order("criado_em").limit(1);
  if (error) { console.error("Supabase:", error.message); return false; }
  if (!data?.length) return false;
  // "Pega" o pedido só se ninguém pegou antes (dá para ligar mais de um computador)
  const { data: meu } = await db.from("estudio_videos").update({ situacao: "processando", progresso: 1, mensagem: "Começando", atualizado_em: agora() })
    .eq("id", data[0].id).eq("situacao", "na_fila").select("*");
  if (!meu?.length) return true;
  console.log(`▶ ${meu[0].titulo}`);
  await processar(meu[0]);
  return true;
}

iniciarServidor(db);
console.log("Editor do Estúdio ligado. Esperando pedidos… (Ctrl+C para parar)");
for (;;) {
  const teve = await proximo().catch((e) => { console.error(e.message); return false; });
  if (!teve) await new Promise((r) => setTimeout(r, INTERVALO));
}
