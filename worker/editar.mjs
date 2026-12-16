// Edição do vídeo com o FFmpeg: cortes, enquadramento, imagens com motion, títulos, legenda e logo.
// Não depende do Supabase: recebe arquivos locais e devolve o vídeo pronto (dá para testar sozinho).
import { spawn } from "node:child_process";
import { writeFile } from "node:fs/promises";
import path from "node:path";

const FPS = 30;
const TAMANHOS = { "9:16": [1080, 1920], "4:5": [1080, 1350], "1:1": [1080, 1080], "16:9": [1920, 1080] };
const VICIOS = /^(é+|ée+|ã+|hum+|hm+|ahn*|eh+|uh+|né|tipo|então)$/i; // "tipo" e "então" só quando soltos e longos (ver abaixo)
const par = (n) => Math.max(2, Math.round(n / 2) * 2);
const f3 = (n) => Number(n).toFixed(3);

export function rodar(args, { cwd, aoProgresso, duracao } = {}) {
  return new Promise((ok, falha) => {
    const p = spawn(args[0], args.slice(1), { cwd });
    let saida = "", erro = "";
    p.stdout.on("data", (d) => {
      saida += d;
      const m = String(d).match(/out_time_ms=(\d+)/g);
      if (m && aoProgresso && duracao) aoProgresso(Math.min(99, (Number(m.at(-1).split("=")[1]) / 1e6 / duracao) * 100));
    });
    p.stderr.on("data", (d) => { erro += d; if (erro.length > 200000) erro = erro.slice(-100000); });
    p.on("error", (e) => falha(new Error(e.code === "ENOENT" ? `Não achei o ${args[0]}. Instale o FFmpeg e deixe-o no PATH.` : e.message)));
    p.on("close", (c) => (c === 0 ? ok({ saida, erro }) : falha(new Error(`${path.basename(args[0])} falhou: ${erro.slice(-1500)}`))));
  });
}

export async function sondar(arquivo) {
  const { saida } = await rodar(["ffprobe", "-v", "error", "-show_entries", "stream=codec_type,width,height:stream_side_data=rotation:format=duration", "-of", "json", arquivo]);
  const j = JSON.parse(saida);
  const v = j.streams.find((s) => s.codec_type === "video");
  if (!v) throw new Error("O arquivo não tem vídeo.");
  const rot = Math.abs(Number(v.side_data_list?.[0]?.rotation ?? 0));
  const [w, h] = rot === 90 || rot === 270 ? [v.height, v.width] : [v.width, v.height];
  return { duracao: Number(j.format.duration), w, h, temAudio: j.streams.some((s) => s.codec_type === "audio") };
}

export async function extrairAudio(entrada, saida) {
  await rodar(["ffmpeg", "-y", "-i", entrada, "-vn", "-ac", "1", "-ar", "16000", "-b:a", "32k", saida]);
}

async function silencios(entrada) {
  const { erro } = await rodar(["ffmpeg", "-i", entrada, "-vn", "-af", "silencedetect=noise=-35dB:d=0.6", "-f", "null", "-"]);
  const lista = [];
  let ini = null;
  for (const l of erro.split("\n")) {
    const a = l.match(/silence_start: ([\d.]+)/); if (a) ini = Number(a[1]);
    const b = l.match(/silence_end: ([\d.]+)/); if (b && ini !== null) { lista.push({ inicio: ini + 0.15, fim: Number(b[1]) - 0.15 }); ini = null; }
  }
  return lista.filter((s) => s.fim > s.inicio);
}

/** Trechos que ficam, a partir do que deve sair. */
export function trechosQueFicam(duracao, remover) {
  const r = remover.map((x) => ({ inicio: Math.max(0, x.inicio), fim: Math.min(duracao, x.fim) })).filter((x) => x.fim > x.inicio).sort((a, b) => a.inicio - b.inicio);
  const juntos = [];
  for (const x of r) { const u = juntos.at(-1); if (u && x.inicio <= u.fim + 0.05) u.fim = Math.max(u.fim, x.fim); else juntos.push({ ...x }); }
  const ficam = [];
  let t = 0;
  for (const x of juntos) { if (x.inicio - t > 0.3) ficam.push({ inicio: t, fim: x.inicio }); t = x.fim; }
  if (duracao - t > 0.3) ficam.push({ inicio: t, fim: duracao });
  return ficam.length ? ficam : [{ inicio: 0, fim: duracao }];
}

/** Converte um tempo do vídeo bruto para o tempo no vídeo editado (null se caiu num trecho cortado e não há próximo). */
export function mapear(t, ficam) {
  let acum = 0;
  for (const s of ficam) {
    if (t < s.inicio) return acum;               // caiu num corte: entra no começo do próximo trecho
    if (t <= s.fim) return acum + (t - s.inicio);
    acum += s.fim - s.inicio;
  }
  return null;
}

// ------------------------------------------------------------------ legenda (ASS)
const assTempo = (s) => { const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = (s % 60).toFixed(2).padStart(5, "0"); return `${h}:${String(m).padStart(2, "0")}:${x}`; };
const assTexto = (t) => t.replace(/[{}\\]/g, "").replace(/\n/g, " ");

function montarAss(palavras, modo, W, H, fonte) {
  const vertical = H > W;
  const tam = Math.round((vertical ? W : H) * (modo === "palavra" ? 0.075 : 0.055));
  const margem = Math.round(H * (vertical ? 0.24 : 0.08));
  const cab = `[Script Info]\nScriptType: v4.00+\nPlayResX: ${W}\nPlayResY: ${H}\nWrapStyle: 0\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: L,${fonte},${tam},&H00FFFFFF,&H00FFFFFF,&H00000000,&H64000000,1,0,0,0,100,100,0,0,1,${Math.round(tam / 12)},2,2,60,60,${margem},1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n`;
  const max = modo === "palavra" ? 3 : 7;
  const grupos = [];
  let g = [];
  for (const p of palavras) {
    const u = g.at(-1);
    if (g.length >= max || (u && p.inicio - u.fim > 0.6) || (u && /[.!?]$/.test(u.texto))) { grupos.push(g); g = []; }
    g.push(p);
  }
  if (g.length) grupos.push(g);
  const linhas = [];
  for (const [gi, grupo] of grupos.entries()) {
    const fimGrupo = Math.min(grupo.at(-1).fim + 0.3, grupos[gi + 1]?.[0].inicio ?? Infinity);
    if (modo === "palavra") {
      grupo.forEach((p, i) => {
        const fim = i < grupo.length - 1 ? grupo[i + 1].inicio : fimGrupo;
        const txt = grupo.map((q, j) => (j === i ? `{\\c&H00D7FF&\\fscx110\\fscy110}${assTexto(q.texto)}{\\r}` : assTexto(q.texto))).join(" ").toUpperCase();
        linhas.push(`Dialogue: 0,${assTempo(p.inicio)},${assTempo(Math.max(fim, p.inicio + 0.05))},L,,0,0,0,,${txt}`);
      });
    } else {
      linhas.push(`Dialogue: 0,${assTempo(grupo[0].inicio)},${assTempo(fimGrupo)},L,,0,0,0,,${grupo.map((q) => assTexto(q.texto)).join(" ")}`);
    }
  }
  return cab + linhas.join("\n") + "\n";
}

// ------------------------------------------------------------------ edição
/**
 * @param o.entrada vídeo bruto
 * @param o.saida   mp4 final
 * @param o.pasta   pasta de trabalho (temporária)
 * @param o.config  ConfigVideo (lib/estudio.ts)
 * @param o.palavras [{texto, inicio, fim}] da transcrição (tempos do bruto), ou []
 * @param o.imagens  { [caminho]: arquivo local }
 * @param o.logo     png do logo (opcional)
 * @param o.fonte    nome da fonte (padrão Century Gothic)
 */
export async function editar(o) {
  const { config: c, palavras = [], imagens = {}, fonte = "Century Gothic", aoProgresso = () => {} } = o;
  const info = await sondar(o.entrada);
  const [W, H] = TAMANHOS[c.formato] ?? TAMANHOS["9:16"];

  // 1. O que sai
  const remover = [...(c.cortes ?? [])];
  if (c.cortarSilencios && info.temAudio) remover.push(...(await silencios(o.entrada)));
  if (c.cortarVicios) {
    for (const p of palavras) {
      const limpo = p.texto.toLowerCase().replace(/[^\p{L}]/gu, "");
      const solto = p.fim - p.inicio > 0.45; // "tipo"/"então"/"né" só saem quando arrastados
      if (/^(é+|ée+|ã+|hum+|hm+|ahn*|eh+|uh+)$/.test(limpo) || (VICIOS.test(limpo) && solto)) remover.push({ inicio: p.inicio - 0.05, fim: p.fim + 0.05 });
    }
  }
  const ficam = trechosQueFicam(info.duracao, remover);
  const total = ficam.reduce((s, x) => s + x.fim - x.inicio, 0);

  // 2. Enquadramento
  const alvo = W / H;
  let cw = info.w, ch = info.h;
  if (info.w / info.h > alvo) cw = info.h * alvo; else ch = info.w / alvo;
  const enquadrar = (zoom) => {
    const w = par(cw / zoom), h = par(ch / zoom);
    const x = par((info.w - w) / 2), y = par(zoom > 1 ? (info.h - h) * 0.35 : (info.h - h) / 2);
    return `crop=${w}:${h}:${x}:${y},scale=${W}:${H}:flags=lanczos,setsar=1`;
  };

  const entradas = ["-i", o.entrada];
  const f = [];
  const n = ficam.length;
  f.push(`[0:v]split=${n}${ficam.map((_, i) => `[v${i}]`).join("")}`);
  if (info.temAudio) f.push(`[0:a]asplit=${n}${ficam.map((_, i) => `[a${i}]`).join("")}`);
  ficam.forEach((s, i) => {
    const zoom = c.zoomNosCortes && i % 2 === 1 ? 1.15 : 1;
    f.push(`[v${i}]trim=${f3(s.inicio)}:${f3(s.fim)},setpts=PTS-STARTPTS,${enquadrar(zoom)},fps=${FPS}[sv${i}]`);
    const d = s.fim - s.inicio;
    if (info.temAudio) f.push(`[a${i}]atrim=${f3(s.inicio)}:${f3(s.fim)},asetpts=PTS-STARTPTS,afade=t=in:d=0.02,afade=t=out:st=${f3(Math.max(0, d - 0.02))}:d=0.02[sa${i}]`);
  });
  f.push(`${ficam.map((_, i) => `[sv${i}]` + (info.temAudio ? `[sa${i}]` : "")).join("")}concat=n=${n}:v=1:a=${info.temAudio ? 1 : 0}[base]${info.temAudio ? "[aud]" : ""}`);
  let atual = "base";
  let idx = 1;

  // 3. Imagens com motion
  for (const [k, ins] of (c.insercoes ?? []).entries()) {
    const arq = imagens[ins.caminho];
    const S = mapear(ins.inicio, ficam);
    if (!arq || S === null || S >= total) continue;
    const D = Math.min(ins.duracao, total - S);
    entradas.push("-loop", "1", "-framerate", String(FPS), "-t", f3(D), "-i", arq);
    const quadros = Math.max(1, Math.round(D * FPS));
    let w, h, X, Y;
    if (ins.posicao === "tela_cheia") { w = W; h = H; X = 0; Y = 0; }
    else if (ins.posicao === "canto") { w = par(W * 0.34); h = par(w * 0.75); X = 40; Y = 40; }
    else { w = par(W * 0.86); h = par(w * (H > W ? 0.75 : 0.5)); X = par((W - w) / 2); Y = par(H * 0.07); }
    let cadeia = `[${idx}:v]scale=${w * 2}:${h * 2}:force_original_aspect_ratio=increase,crop=${w * 2}:${h * 2}`;
    if (ins.motion === "zoom_in" || ins.motion === "zoom_out") {
      const z = ins.motion === "zoom_in" ? `1+0.18*on/${quadros}` : `1.18-0.18*on/${quadros}`;
      cadeia += `,zoompan=z='${z}':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=1:s=${w}x${h}:fps=${FPS}`;
    } else cadeia += `,scale=${w}:${h}`;
    const fade = Math.min(0.3, D / 3);
    cadeia += `,format=yuva420p,fade=t=in:st=0:d=${f3(fade)}:alpha=1,fade=t=out:st=${f3(D - fade)}:d=${f3(fade)}:alpha=1,setpts=PTS-STARTPTS+${f3(S)}/TB[im${k}]`;
    f.push(cadeia);
    const p = `min(1,(t-${f3(S)})/0.45)`, ease = `(1-pow(1-${p},3))`;
    let x = String(X), y = String(Y);
    if (ins.motion === "deslizar") x = `${X}-(${X + w})*(1-${ease})`;
    if (ins.motion === "subir") y = `${Y}+(${H - Y})*(1-${ease})`;
    f.push(`[${atual}][im${k}]overlay=x='${x}':y='${y}':eof_action=pass:enable='between(t,${f3(S)},${f3(S + D)})'[ov${k}]`);
    atual = `ov${k}`;
    idx++;
  }

  // 4. Títulos na tela
  for (const [k, t] of (c.titulos ?? []).entries()) {
    const S = mapear(t.inicio, ficam);
    if (S === null || S >= total) continue;
    const D = Math.min(t.duracao, total - S), E = S + D;
    const arqTexto = path.join(o.pasta, `titulo${k}.txt`);
    await writeFile(arqTexto, t.texto);
    const tam = Math.round(Math.min(W, H) * 0.07);
    const p = `min(1,(t-${f3(S)})/0.4)`, ease = `(1-pow(1-${p},3))`;
    let x = "(w-text_w)/2", y = `${Math.round(H * 0.16)}`;
    if (t.motion === "deslizar") x = `(w-text_w)/2-w*(1-${ease})`;
    if (t.motion === "subir") y = `${Math.round(H * 0.16)}+${Math.round(H * 0.08)}*(1-${ease})`;
    const alpha = `if(lt(t,${f3(S + 0.3)}),(t-${f3(S)})/0.3,if(gt(t,${f3(E - 0.3)}),(${f3(E)}-t)/0.3,1))`;
    f.push(`[${atual}]drawtext=font='${fonte}':textfile='${path.basename(arqTexto)}':fontsize=${tam}:fontcolor=white:box=1:boxcolor=0x14213d@0.88:boxborderw=${Math.round(tam * 0.45)}:x='${x}':y='${y}':alpha='${alpha}':enable='between(t,${f3(S)},${f3(E)})'[tt${k}]`);
    atual = `tt${k}`;
  }

  // 5. Legenda
  if (c.legenda && c.legenda !== "nenhuma" && palavras.length) {
    const mapeadas = [];
    for (const p of palavras) {
      const meio = (p.inicio + p.fim) / 2;
      const s = ficam.find((x) => meio >= x.inicio && meio <= x.fim);
      if (!s) continue; // palavra cortada
      const ini = mapear(Math.max(p.inicio, s.inicio), ficam), fim = mapear(Math.min(p.fim, s.fim), ficam);
      if (/^(é+|ã+|hum+|hm+|ahn*|eh+|uh+)$/i.test(p.texto.replace(/[^\p{L}]/gu, ""))) continue;
      mapeadas.push({ texto: p.texto.trim(), inicio: ini, fim: Math.max(fim, ini + 0.08) });
    }
    await writeFile(path.join(o.pasta, "legenda.ass"), montarAss(mapeadas, c.legenda, W, H, fonte));
    f.push(`[${atual}]subtitles=legenda.ass${o.pastaFontes ? `:fontsdir='${o.pastaFontes}'` : ""}[leg]`);
    atual = "leg";
  }

  // 6. Logo
  if (c.logo && o.logo) {
    entradas.push("-loop", "1", "-i", o.logo);
    const lw = par(Math.min(W, H) * 0.2);
    f.push(`[${idx}:v]scale=${lw}:-1,format=rgba,colorchannelmixer=aa=0.9[logo]`);
    f.push(`[${atual}][logo]overlay=x=W-w-40:y=40:shortest=1[comlogo]`);
    atual = "comlogo";
    idx++;
  }
  f.push(`[${atual}]format=yuv420p[final]`);

  await writeFile(path.join(o.pasta, "filtros.txt"), f.join(";\n"));
  const args = ["ffmpeg", "-y", "-hide_banner", ...entradas, "-filter_complex_script", "filtros.txt", "-map", "[final]"];
  if (info.temAudio) args.push("-map", "[aud]", "-c:a", "aac", "-b:a", "160k");
  args.push("-c:v", "libx264", "-preset", "medium", "-crf", "20", "-r", String(FPS), "-t", f3(total), "-movflags", "+faststart", "-progress", "pipe:1", "-nostats", path.resolve(o.saida));
  await rodar(args, { cwd: o.pasta, aoProgresso, duracao: total });
  return { duracaoFinal: total, trechos: ficam.length };
}
