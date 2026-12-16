// Porta de entrada dos vídeos no servidor: recebe o vídeo bruto direto do navegador (sem o limite
// do Supabase) e entrega o vídeo pronto para assistir e baixar. Quem entra é conferido pelo login do CRM.
import { randomUUID } from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { mkdir, readdir, rm, stat } from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import { pipeline } from "node:stream/promises";

export const PASTA_DADOS = process.env.PASTA_DADOS || path.resolve("dados");
const LIMITE = 8 * 1024 ** 3; // 8 GB por vídeo
const PREFIXO = "servidor:";

export const ehDoServidor = (caminho) => caminho?.startsWith(PREFIXO);
export const localDe = (caminho) => {
  const rel = path.normalize(caminho.slice(PREFIXO.length));
  if (rel.startsWith("..") || path.isAbsolute(rel)) throw new Error("caminho inválido");
  return path.join(PASTA_DADOS, rel);
};

export function iniciarServidor(db, porta = Number(process.env.PORTA || 8090)) {
  const validos = new Map(); // token → validade (cache de 5 min)
  async function autorizado(token) {
    if (!token) return false;
    const v = validos.get(token);
    if (v && v > Date.now()) return true;
    const { data } = await db.auth.getUser(token);
    if (!data?.user) return false;
    const { data: p } = await db.from("perfis").select("ativo").eq("id", data.user.id).maybeSingle();
    if (!p?.ativo) return false;
    validos.set(token, Date.now() + 5 * 60_000);
    if (validos.size > 500) validos.clear();
    return true;
  }

  const servidor = http.createServer(async (req, res) => {
    const origem = req.headers.origin;
    if (origem) {
      res.setHeader("Access-Control-Allow-Origin", origem);
      res.setHeader("Vary", "Origin");
      res.setHeader("Access-Control-Allow-Headers", "Authorization, Content-Type");
      res.setHeader("Access-Control-Allow-Methods", "GET, PUT, OPTIONS");
      res.setHeader("Access-Control-Expose-Headers", "Content-Length, Content-Range");
    }
    const responder = (cod, corpo) => { res.writeHead(cod, { "Content-Type": "application/json" }); res.end(JSON.stringify(corpo)); };
    try {
      if (req.method === "OPTIONS") { res.writeHead(204); return res.end(); }
      const url = new URL(req.url, "http://x");
      if (url.pathname === "/saude") return responder(200, { ok: true });
      const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "") || url.searchParams.get("t");
      if (!(await autorizado(token))) return responder(401, { erro: "Entre no CRM de novo e tente outra vez." });

      // Envio do vídeo bruto
      if (req.method === "PUT" && url.pathname === "/enviar") {
        const tamanho = Number(req.headers["content-length"] || 0);
        if (tamanho > LIMITE) return responder(413, { erro: "Vídeo maior que 8 GB." });
        const nome = (url.searchParams.get("nome") || "video.mp4").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.-]+/g, "_").slice(-80);
        const rel = `brutos/${randomUUID()}-${nome}`;
        await mkdir(path.join(PASTA_DADOS, "brutos"), { recursive: true });
        const destino = path.join(PASTA_DADOS, rel);
        try { await pipeline(req, createWriteStream(destino)); }
        catch (e) { await rm(destino, { force: true }); throw e; }
        return responder(200, { caminho: PREFIXO + rel });
      }

      // Assistir ou baixar (com suporte a avançar no player)
      if (req.method === "GET" && url.pathname.startsWith("/arquivo/")) {
        const arq = localDe(PREFIXO + decodeURIComponent(url.pathname.slice("/arquivo/".length)));
        const { size } = await stat(arq);
        const cab = { "Content-Type": "video/mp4", "Accept-Ranges": "bytes", "Cache-Control": "private, max-age=3600" };
        const baixar = url.searchParams.get("baixar");
        if (baixar) cab["Content-Disposition"] = `attachment; filename*=UTF-8''${encodeURIComponent(baixar)}`;
        const faixa = /bytes=(\d*)-(\d*)/.exec(req.headers.range ?? "");
        if (faixa) {
          const ini = faixa[1] ? Number(faixa[1]) : Math.max(0, size - Number(faixa[2]));
          const fim = faixa[1] && faixa[2] ? Math.min(Number(faixa[2]), size - 1) : size - 1;
          res.writeHead(206, { ...cab, "Content-Range": `bytes ${ini}-${fim}/${size}`, "Content-Length": fim - ini + 1 });
          return createReadStream(arq, { start: ini, end: fim }).pipe(res);
        }
        res.writeHead(200, { ...cab, "Content-Length": size });
        return createReadStream(arq).pipe(res);
      }
      responder(404, { erro: "não encontrado" });
    } catch (e) {
      if (!res.headersSent) responder(e.code === "ENOENT" ? 404 : 500, { erro: e.code === "ENOENT" ? "Arquivo não encontrado (pode ter sido apagado)." : e.message });
      else res.destroy();
    }
  });
  servidor.requestTimeout = 0; // envios grandes demoram
  servidor.listen(porta, () => console.log(`Recebendo vídeos na porta ${porta}`));

  // Limpeza: vídeo bruto fica 30 dias no servidor (o pronto fica até ser apagado à mão)
  const limpar = async () => {
    const pasta = path.join(PASTA_DADOS, "brutos");
    for (const n of await readdir(pasta).catch(() => [])) {
      const a = path.join(pasta, n);
      if (Date.now() - (await stat(a)).mtimeMs > 30 * 864e5) await rm(a, { force: true });
    }
  };
  setInterval(() => limpar().catch(() => {}), 6 * 3600_000);
  limpar().catch(() => {});
}
