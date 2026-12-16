"use client";

import { useRouter } from "next/navigation";
import { useRef, useState, useTransition } from "react";
import { pedirEdicao } from "@/app/(app)/estudio/actions";
import { supabaseBrowser } from "@/lib/supabase/client";
import {
  CONFIG_PADRAO, FORMATOS, LEGENDAS, MOTIONS, POSICOES, rotuloDe, tempo,
  type ConfigVideo, type Opcao,
} from "@/lib/estudio";

const ETAPAS = ["Vídeo", "Formato", "Cortes", "Legenda", "Imagens e motions", "Títulos", "Identidade", "Revisar"];

const nomeSeguro = (n: string) => n.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^\w.-]+/g, "_").slice(-80);

function Botoes({ lista, valor, escolher }: { lista: Opcao[]; valor: string; escolher: (id: string) => void }) {
  return (
    <div className="esteira-opcoes">
      {lista.map((o) => (
        <button key={o.id} type="button" className={"esteira-opcao" + (valor === o.id ? " on" : "")} onClick={() => escolher(o.id)}>
          <strong>{o.rotulo}</strong>{o.dica && <small>{o.dica}</small>}
        </button>
      ))}
    </div>
  );
}

function SimNao({ rotulo, dica, valor, mudar }: { rotulo: string; dica?: string; valor: boolean; mudar: (v: boolean) => void }) {
  return (
    <div className="esteira-simnao">
      <div><strong>{rotulo}</strong>{dica && <small>{dica}</small>}</div>
      <div className="esteira-opcoes">
        <button type="button" className={"esteira-opcao" + (valor ? " on" : "")} onClick={() => mudar(true)}>Sim</button>
        <button type="button" className={"esteira-opcao" + (!valor ? " on" : "")} onClick={() => mudar(false)}>Não</button>
      </div>
    </div>
  );
}

export function EsteiraVideo({ roteiroId, servidor }: { roteiroId: string | null; servidor: string | null }) {
  const router = useRouter();
  const [etapa, setEtapa] = useState(0);
  const [c, setC] = useState<ConfigVideo>(CONFIG_PADRAO);
  const [titulo, setTitulo] = useState("");
  const [bruto, setBruto] = useState<string | null>(null);
  const [previa, setPrevia] = useState<string | null>(null);
  const [enviando, setEnviando] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const video = useRef<HTMLVideoElement>(null);
  const [inicioCorte, setInicioCorte] = useState<number | null>(null);
  const [img, setImg] = useState({ motion: "zoom_in", posicao: "janela", duracao: 3 });
  const [tit, setTit] = useState({ texto: "", motion: "subir", duracao: 3 });

  const agora = () => Math.round((video.current?.currentTime ?? 0) * 10) / 10;
  const muda = <K extends keyof ConfigVideo>(k: K, v: ConfigVideo[K]) => setC((x) => ({ ...x, [k]: v }));
  const avanca = () => setEtapa((e) => e + 1);

  async function enviarArquivo(arq: File, pasta: "imagens") {
    const caminho = `${pasta}/${crypto.randomUUID()}-${nomeSeguro(arq.name)}`;
    const { error } = await supabaseBrowser().storage.from("estudio").upload(caminho, arq, { contentType: arq.type });
    if (error) throw new Error(/bucket|not found/i.test(error.message) ? "Falta rodar o script supabase/022_estudio.sql no Supabase." : /size|large/i.test(error.message) ? "Arquivo maior que o limite do Supabase (veja Settings › Storage)." : error.message);
    return caminho;
  }

  // O vídeo bruto vai direto para o servidor do escritório (sem o limite de tamanho do Supabase)
  async function enviarAoServidor(arq: File): Promise<string> {
    if (!servidor) throw new Error("O endereço do servidor do Estúdio não está configurado (EVOLUTION_URL ou ESTUDIO_URL na Vercel).");
    const { data } = await supabaseBrowser().auth.getSession();
    const token = data.session?.access_token;
    if (!token) throw new Error("Sua sessão expirou. Entre de novo.");
    return new Promise((ok, falha) => {
      const x = new XMLHttpRequest();
      x.open("PUT", `${servidor}/enviar?nome=${encodeURIComponent(arq.name)}`);
      x.setRequestHeader("Authorization", `Bearer ${token}`);
      x.setRequestHeader("Content-Type", "application/octet-stream");
      x.upload.onprogress = (e) => e.lengthComputable && setEnviando(`Enviando o vídeo… ${Math.round((e.loaded / e.total) * 100)}%`);
      x.onload = () => {
        let j: { caminho?: string; erro?: string } = {};
        try { j = JSON.parse(x.responseText); } catch {}
        if (x.status === 200 && j.caminho) ok(j.caminho);
        else falha(new Error(j.erro || (x.status === 502 ? "O editor do servidor está desligado. Confira no servidor: docker compose ps" : `O servidor respondeu ${x.status}.`)));
      };
      x.onerror = () => falha(new Error("Não consegui falar com o servidor do Estúdio. Confira a internet e se o editor está ligado."));
      x.send(arq);
    });
  }

  async function escolherVideo(arq: File | undefined) {
    if (!arq) return;
    setErro(null);
    setBruto(null);
    setPrevia(URL.createObjectURL(arq));
    if (!titulo) setTitulo(arq.name.replace(/\.[^.]+$/, ""));
    setEnviando("Enviando o vídeo… 0%");
    try { setBruto(await enviarAoServidor(arq)); } catch (e) { setErro((e as Error).message); setPrevia(null); }
    setEnviando(null);
  }

  async function adicionarImagem(arq: File | undefined) {
    if (!arq) return;
    setErro(null);
    setEnviando("Enviando a imagem…");
    try {
      const caminho = await enviarArquivo(arq, "imagens");
      muda("insercoes", [...c.insercoes, { caminho, nome: arq.name, inicio: agora(), duracao: img.duracao, motion: img.motion, posicao: img.posicao }].sort((a, b) => a.inicio - b.inicio));
    } catch (e) { setErro((e as Error).message); }
    setEnviando(null);
  }

  const enviarPedido = () => iniciar(async () => {
    setErro(null);
    const r = await pedirEdicao({ titulo, bruto: bruto!, roteiroId, config: c });
    if (r.erro) setErro(r.erro);
    else router.push(`/estudio/video/${r.id}`);
  });

  const comVideo = etapa >= 2 && etapa <= 5;

  return (
    <div className="esteira">
      <ol className="esteira-trilha">
        {ETAPAS.map((e, i) => (
          <li key={e} className={i === etapa ? "atual" : i < etapa ? "feita" : ""}>
            <button type="button" disabled={i > etapa || !bruto} onClick={() => setEtapa(i)}>{e}</button>
          </li>
        ))}
      </ol>

      <div className={"esteira-corpo" + (comVideo ? " com-video" : "")}>
        {previa && (
          <div className="card esteira-video" hidden={!comVideo && etapa !== 0}>
            <video ref={video} src={previa} controls playsInline />
            {comVideo && <p className="dica">Pause no ponto certo e use os botões ao lado. Tempo atual: use o player.</p>}
          </div>
        )}

        <div className="card esteira-estacao">
          {etapa === 0 && (
            <>
              <h2>Qual vídeo vamos editar?</h2>
              <label className="esteira-upload">
                <input type="file" accept="video/*" onChange={(e) => escolherVideo(e.target.files?.[0])} />
                <span>{bruto ? "Trocar vídeo" : "Escolher o vídeo gravado"}</span>
              </label>
              {enviando && <p className="dica">{enviando} Não feche esta página até terminar.</p>}
              {bruto && !enviando && <p className="dica">Vídeo enviado.</p>}
              <div className="field full"><label htmlFor="titulo">Nome do vídeo</label><input id="titulo" value={titulo} onChange={(e) => setTitulo(e.target.value)} /></div>
              <button className="btn primary" disabled={!bruto} onClick={avanca}>Próximo</button>
            </>
          )}

          {etapa === 1 && <><h2>Para onde é o vídeo?</h2><Botoes lista={FORMATOS} valor={c.formato} escolher={(v) => { muda("formato", v); avanca(); }} /></>}

          {etapa === 2 && (
            <>
              <h2>Cortes</h2>
              <SimNao rotulo="Tirar os silêncios e pausas?" valor={c.cortarSilencios} mudar={(v) => muda("cortarSilencios", v)} />
              <SimNao rotulo="Tirar “ééé”, “hum”, “né”?" dica="usa a transcrição palavra por palavra" valor={c.cortarVicios} mudar={(v) => muda("cortarVicios", v)} />
              <SimNao rotulo="Aproximar o rosto a cada corte?" dica="alterna o enquadramento e disfarça o pulo" valor={c.zoomNosCortes} mudar={(v) => muda("zoomNosCortes", v)} />
              <h3>Cortar trechos à mão</h3>
              <p className="dica">Pause no começo do trecho que quer tirar, marque; depois pause no fim e marque de novo.</p>
              {inicioCorte === null
                ? <button className="btn" onClick={() => setInicioCorte(agora())}>Marcar início do corte</button>
                : <button className="btn primary" onClick={() => { const f = agora(); if (f > inicioCorte) muda("cortes", [...c.cortes, { inicio: inicioCorte, fim: f }].sort((a, b) => a.inicio - b.inicio)); setInicioCorte(null); }}>Marcar fim do corte (começou em {tempo(inicioCorte)})</button>}
              <ul className="esteira-lista">
                {c.cortes.map((k, i) => (
                  <li key={i}>Tirar de {tempo(k.inicio)} até {tempo(k.fim)}
                    <button className="linkbtn" onClick={() => muda("cortes", c.cortes.filter((_, j) => j !== i))}>remover</button></li>
                ))}
              </ul>
              <button className="btn primary" onClick={avanca}>Próximo</button>
            </>
          )}

          {etapa === 3 && <><h2>Legenda</h2><Botoes lista={LEGENDAS} valor={c.legenda} escolher={(v) => { muda("legenda", v); avanca(); }} /></>}

          {etapa === 4 && (
            <>
              <h2>Imagens e motions</h2>
              <p className="dica">Pause no momento em que a imagem deve entrar, escolha o movimento e a posição e envie a imagem.</p>
              <label>Movimento</label>
              <Botoes lista={MOTIONS} valor={img.motion} escolher={(v) => setImg({ ...img, motion: v })} />
              <label>Posição</label>
              <Botoes lista={POSICOES} valor={img.posicao} escolher={(v) => setImg({ ...img, posicao: v })} />
              <div className="field"><label htmlFor="dur">Fica na tela (segundos)</label><input id="dur" type="number" min={1} max={20} step={0.5} value={img.duracao} onChange={(e) => setImg({ ...img, duracao: Number(e.target.value) || 3 })} /></div>
              <label className="esteira-upload">
                <input type="file" accept="image/*" onChange={(e) => { adicionarImagem(e.target.files?.[0]); e.target.value = ""; }} />
                <span>Inserir imagem aqui</span>
              </label>
              {enviando && <p className="dica">{enviando}</p>}
              <ul className="esteira-lista">
                {c.insercoes.map((k, i) => (
                  <li key={i}>{tempo(k.inicio)} · {k.nome} · {rotuloDe(MOTIONS, k.motion)} · {rotuloDe(POSICOES, k.posicao)} · {k.duracao} s
                    <button className="linkbtn" onClick={() => muda("insercoes", c.insercoes.filter((_, j) => j !== i))}>remover</button></li>
                ))}
              </ul>
              <button className="btn primary" onClick={avanca}>Próximo</button>
            </>
          )}

          {etapa === 5 && (
            <>
              <h2>Títulos na tela</h2>
              <p className="dica">Frases curtas que aparecem com movimento, ex.: “Prazo de 30 dias”.</p>
              <div className="field full"><label htmlFor="tt">Texto</label><input id="tt" value={tit.texto} maxLength={60} onChange={(e) => setTit({ ...tit, texto: e.target.value })} /></div>
              <Botoes lista={MOTIONS} valor={tit.motion} escolher={(v) => setTit({ ...tit, motion: v })} />
              <div className="field"><label htmlFor="tdur">Fica na tela (segundos)</label><input id="tdur" type="number" min={1} max={20} step={0.5} value={tit.duracao} onChange={(e) => setTit({ ...tit, duracao: Number(e.target.value) || 3 })} /></div>
              <button className="btn" disabled={!tit.texto.trim()} onClick={() => { muda("titulos", [...c.titulos, { ...tit, texto: tit.texto.trim(), inicio: agora() }].sort((a, b) => a.inicio - b.inicio)); setTit({ ...tit, texto: "" }); }}>Colocar título aqui</button>
              <ul className="esteira-lista">
                {c.titulos.map((k, i) => (
                  <li key={i}>{tempo(k.inicio)} · “{k.texto}” · {rotuloDe(MOTIONS, k.motion)}
                    <button className="linkbtn" onClick={() => muda("titulos", c.titulos.filter((_, j) => j !== i))}>remover</button></li>
                ))}
              </ul>
              <button className="btn primary" onClick={avanca}>Próximo</button>
            </>
          )}

          {etapa === 6 && (
            <>
              <h2>Identidade do escritório</h2>
              <SimNao rotulo="Logo no canto?" dica="usa o logo enviado em Estúdio › Logo do escritório; sem logo enviado, o vídeo sai sem" valor={c.logo} mudar={(v) => muda("logo", v)} />
              <div className="field full"><label htmlFor="obs">Algum pedido a mais? (opcional)</label><textarea id="obs" rows={3} value={c.pedido ?? ""} onChange={(e) => muda("pedido", e.target.value)} /></div>
              <button className="btn primary" onClick={avanca}>Próximo</button>
            </>
          )}

          {etapa === 7 && (
            <>
              <h2>Confere o pedido</h2>
              <ul className="esteira-resumo">
                <li><strong>{titulo}</strong></li>
                <li>Formato: {rotuloDe(FORMATOS, c.formato)}</li>
                <li>Cortes: {[c.cortarSilencios && "silêncios", c.cortarVicios && "vícios de linguagem", c.cortes.length && `${c.cortes.length} trecho(s) à mão`].filter(Boolean).join(", ") || "nenhum"}{c.zoomNosCortes ? " · zoom a cada corte" : ""}</li>
                <li>Legenda: {rotuloDe(LEGENDAS, c.legenda)}</li>
                <li>Imagens: {c.insercoes.length} · Títulos: {c.titulos.length}</li>
                <li>Logo: {c.logo ? "sim" : "não"}</li>
              </ul>
              <button className="btn primary" disabled={pendente || !bruto} onClick={enviarPedido}>{pendente ? "Enviando…" : "Mandar para edição"}</button>
            </>
          )}
          {erro && <div className="aviso erro" style={{ marginTop: 12 }}>{erro}</div>}
        </div>
      </div>
    </div>
  );
}
