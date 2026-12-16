import { DURACOES, OBJETIVOS, PUBLICOS, TONS, rotuloDe, type OpcoesRoteiro, type Roteiro } from "@/lib/estudio";

// Gerador de roteiro pela API da Anthropic (Claude). Chave na Vercel: ANTHROPIC_API_KEY.
const URL = "https://api.anthropic.com/v1/messages";
const MODELO = process.env.ANTHROPIC_MODELO || "claude-sonnet-5-5";

export const roteiroConfigurado = () => Boolean(process.env.ANTHROPIC_API_KEY);

const SISTEMA = `Você escreve roteiros de vídeos curtos para o escritório Goularte Filho Advocacia, para Instagram, TikTok e YouTube.
Regras obrigatórias (Código de Ética da OAB e Provimento 205/2021):
- Conteúdo informativo e educativo. Nada de promessa ou garantia de resultado, nada de "ganhe sua causa".
- Sem captação de clientela nem mercantilização: não citar preço, gratuidade, "consulta grátis", sorteios ou urgência artificial.
- Sem sensacionalismo, sem autopromoção exagerada, sem citar casos de clientes.
- A chamada para ação pode convidar a seguir o perfil, salvar o vídeo ou tirar dúvidas, de forma sóbria.
- Não invente leis, artigos, súmulas ou julgados. Cite norma só quando tiver certeza; caso contrário fale do direito em termos gerais.
Escreva em português do Brasil, com frases curtas, faladas, fáceis de ler em teleprompter.
Responda APENAS com um JSON válido, sem texto antes ou depois, no formato:
{"titulo": string, "ganchos": [3 strings], "blocos": [{"parte": string, "fala": string, "segundos": number, "na_tela": string}], "chamada": string, "legenda_post": string, "hashtags": [strings sem #], "alertas_oab": [strings]}
"blocos" é o desenvolvimento (sem o gancho e sem a chamada). "na_tela" sugere imagem, título ou destaque para a edição.
"alertas_oab" aponta qualquer trecho que mereça revisão ética; deixe vazio se estiver tudo certo.`;

export async function gerarRoteiroIA(o: OpcoesRoteiro): Promise<Roteiro> {
  const chave = process.env.ANTHROPIC_API_KEY;
  if (!chave) throw new Error("Falta a chave ANTHROPIC_API_KEY na Vercel.");
  const pedido = [
    `Tema: ${o.tema}`,
    `Objetivo: ${rotuloDe(OBJETIVOS, o.objetivo)}`,
    `Público: ${rotuloDe(PUBLICOS, o.publico)}`,
    `Duração total: ${rotuloDe(DURACOES, o.duracao)} (cerca de ${o.duracao} segundos, a 2,5 palavras por segundo)`,
    `Tom: ${rotuloDe(TONS, o.tom)}`,
    o.pedido ? `Pedido extra: ${o.pedido}` : "",
  ].filter(Boolean).join("\n");

  const r = await fetch(URL, {
    method: "POST",
    headers: { "x-api-key": chave, "anthropic-version": "2023-06-01", "content-type": "application/json" },
    body: JSON.stringify({ model: MODELO, max_tokens: 4000, system: SISTEMA, messages: [{ role: "user", content: pedido }] }),
    signal: AbortSignal.timeout(90_000),
  });
  if (r.status === 401) throw new Error("A Anthropic recusou a chave. Confira a ANTHROPIC_API_KEY na Vercel.");
  if (!r.ok) throw new Error(`A Anthropic respondeu ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const j = (await r.json()) as { content?: { type: string; text?: string }[] };
  const texto = (j.content ?? []).filter((c) => c.type === "text").map((c) => c.text).join("");
  const json = texto.slice(texto.indexOf("{"), texto.lastIndexOf("}") + 1);
  try {
    const rot = JSON.parse(json) as Roteiro;
    if (!Array.isArray(rot.blocos) || !Array.isArray(rot.ganchos)) throw new Error();
    rot.hashtags ??= [];
    rot.alertas_oab ??= [];
    rot.gancho_escolhido = 0;
    return rot;
  } catch {
    throw new Error("O roteiro veio num formato inesperado. Tente gerar de novo.");
  }
}
