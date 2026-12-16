"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { gerarRoteiro, salvarRoteiro } from "@/app/(app)/estudio/actions";
import { DURACOES, OBJETIVOS, PUBLICOS, TONS, type Opcao, type OpcoesRoteiro, type Roteiro } from "@/lib/estudio";

const SUGESTOES = [
  "Auxílio-doença negado pelo INSS: e agora?",
  "Demissão por justa causa: quando é abusiva",
  "Horas extras que não aparecem no contracheque",
  "Pensão alimentícia: dá para pedir revisão?",
  "Aposentadoria da pessoa com deficiência",
  "Golpe do Pix: o banco tem que devolver?",
];

const ETAPAS = ["Tema", "Objetivo", "Público", "Duração", "Tom", "Revisar"];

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

export function EsteiraRoteiro({ salvo, temaInicial }: { salvo: { id: string; tema: string; roteiro: Roteiro } | null; temaInicial: string }) {
  const [etapa, setEtapa] = useState(salvo ? ETAPAS.length : 0);
  const [o, setO] = useState<OpcoesRoteiro>({ tema: salvo?.tema ?? temaInicial, objetivo: "educar", publico: "leigo", duracao: "60", tom: "didatico", pedido: "" });
  const [rot, setRot] = useState<Roteiro | null>(salvo?.roteiro ?? null);
  const [id, setId] = useState<string | null>(salvo?.id ?? null);
  const [erro, setErro] = useState<string | null>(null);
  const [pendente, iniciar] = useTransition();
  const [prompter, setPrompter] = useState(false);

  const muda = (k: keyof OpcoesRoteiro) => (v: string) => { setO({ ...o, [k]: v }); setEtapa(etapa + 1); };

  const gerar = () => iniciar(async () => {
    setErro(null);
    const r = await gerarRoteiro(o);
    if (r.erro) setErro(r.erro);
    if (r.roteiro) { setRot(r.roteiro); setEtapa(ETAPAS.length); }
    if (r.id) setId(r.id);
  });

  const escolherGancho = (i: number) => {
    if (!rot) return;
    const novo = { ...rot, gancho_escolhido: i };
    setRot(novo);
    if (id) salvarRoteiro(id, novo);
  };

  if (rot && etapa >= ETAPAS.length) {
    const gancho = rot.ganchos[rot.gancho_escolhido ?? 0];
    const total = rot.blocos.reduce((s, b) => s + (b.segundos || 0), 0);
    const falaCompleta = [gancho, ...rot.blocos.map((b) => b.fala), rot.chamada].join("\n\n");
    if (prompter) return <Teleprompter texto={falaCompleta} fechar={() => setPrompter(false)} />;
    return (
      <div className="roteiro-pronto">
        <div className="card">
          <h2>{rot.titulo}</h2>
          <p className="dica">Cerca de {total} s de desenvolvimento, mais gancho e chamada.</p>

          <h3>Gancho: escolha a abertura</h3>
          <div className="esteira-opcoes col">
            {rot.ganchos.map((g, i) => (
              <button key={i} type="button" className={"esteira-opcao" + ((rot.gancho_escolhido ?? 0) === i ? " on" : "")} onClick={() => escolherGancho(i)}>{g}</button>
            ))}
          </div>

          <h3>Desenvolvimento</h3>
          <ol className="roteiro-blocos">
            {rot.blocos.map((b, i) => (
              <li key={i}>
                <div className="rb-cab"><strong>{b.parte}</strong><span className="chip">{b.segundos} s</span></div>
                <p>{b.fala}</p>
                {b.na_tela && <small>Na tela: {b.na_tela}</small>}
              </li>
            ))}
          </ol>

          <h3>Chamada</h3>
          <p>{rot.chamada}</p>

          {rot.alertas_oab.length > 0 && (
            <div className="aviso" style={{ marginTop: 12 }}>
              <strong>Revise antes de gravar (OAB):</strong>
              <ul>{rot.alertas_oab.map((a, i) => <li key={i}>{a}</li>)}</ul>
            </div>
          )}

          <h3>Legenda do post</h3>
          <p style={{ whiteSpace: "pre-wrap" }}>{rot.legenda_post}</p>
          <p className="dica">{rot.hashtags.map((h) => "#" + h.replace(/^#/, "")).join(" ")}</p>
        </div>

        <div className="esteira-acoes">
          <button className="btn primary" onClick={() => setPrompter(true)}>Abrir teleprompter</button>
          <button className="btn" onClick={() => navigator.clipboard.writeText(falaCompleta + "\n\n---\n" + rot.legenda_post + "\n\n" + rot.hashtags.map((h) => "#" + h.replace(/^#/, "")).join(" "))}>Copiar tudo</button>
          {id && <Link className="btn" href={`/estudio/video/novo?roteiro=${id}`}>Já gravei: editar o vídeo</Link>}
          <button className="btn" onClick={() => { setRot(null); setId(null); setEtapa(0); }}>Novo roteiro</button>
        </div>
      </div>
    );
  }

  return (
    <div className="esteira">
      <ol className="esteira-trilha">
        {ETAPAS.map((e, i) => (
          <li key={e} className={i === etapa ? "atual" : i < etapa ? "feita" : ""}>
            <button type="button" disabled={i > etapa} onClick={() => setEtapa(i)}>{e}</button>
          </li>
        ))}
      </ol>

      <div className="card esteira-estacao">
        {etapa === 0 && (
          <>
            <h2>Sobre o que é o vídeo?</h2>
            <input className="esteira-tema" value={o.tema} onChange={(e) => setO({ ...o, tema: e.target.value })} placeholder="Escreva o tema…" autoFocus />
            <div className="esteira-sugestoes">
              {SUGESTOES.map((s) => <button key={s} type="button" className="fp" onClick={() => setO({ ...o, tema: s })}>{s}</button>)}
            </div>
            <button className="btn primary" disabled={!o.tema.trim()} onClick={() => setEtapa(1)}>Próximo</button>
          </>
        )}
        {etapa === 1 && <><h2>Qual o objetivo?</h2><Botoes lista={OBJETIVOS} valor={o.objetivo} escolher={muda("objetivo")} /></>}
        {etapa === 2 && <><h2>Para quem?</h2><Botoes lista={PUBLICOS} valor={o.publico} escolher={muda("publico")} /></>}
        {etapa === 3 && <><h2>Qual a duração?</h2><Botoes lista={DURACOES} valor={o.duracao} escolher={muda("duracao")} /></>}
        {etapa === 4 && <><h2>Qual o tom?</h2><Botoes lista={TONS} valor={o.tom} escolher={muda("tom")} /></>}
        {etapa === 5 && (
          <>
            <h2>Confere o pedido</h2>
            <p><strong>{o.tema}</strong></p>
            <p className="dica">{[OBJETIVOS, PUBLICOS, DURACOES, TONS].map((l, i) => l.find((x) => x.id === [o.objetivo, o.publico, o.duracao, o.tom][i])?.rotulo).join(" · ")}</p>
            <div className="field full">
              <label htmlFor="pedido">Quer acrescentar algo? (opcional)</label>
              <textarea id="pedido" rows={3} value={o.pedido} onChange={(e) => setO({ ...o, pedido: e.target.value })} placeholder="ex.: citar que o prazo para recorrer no INSS é de 30 dias" />
            </div>
            <button className="btn primary" disabled={pendente} onClick={gerar}>{pendente ? "Escrevendo o roteiro…" : "Gerar roteiro"}</button>
          </>
        )}
        {erro && <div className="aviso erro" style={{ marginTop: 12 }}>{erro}</div>}
      </div>
    </div>
  );
}

function Teleprompter({ texto, fechar }: { texto: string; fechar: () => void }) {
  const [vel, setVel] = useState(1);
  const [rodando, setRodando] = useState(false);
  const [espelho, setEspelho] = useState(false);
  return (
    <div className="prompter">
      <div className="prompter-barra">
        <button className="btn sm" onClick={() => setRodando(!rodando)}>{rodando ? "Pausar" : "Rolar"}</button>
        <label>Velocidade <input type="range" min={0.3} max={3} step={0.1} value={vel} onChange={(e) => setVel(Number(e.target.value))} /></label>
        <button className="btn sm" onClick={() => setEspelho(!espelho)}>Espelhar</button>
        <button className="btn sm" onClick={fechar}>Fechar</button>
      </div>
      <div className="prompter-area" ref={(el) => {
        if (!el) return;
        const w = el as HTMLDivElement & { _t?: number };
        cancelAnimationFrame(w._t ?? 0);
        const passo = () => { if (rodando) { el.scrollTop += vel; w._t = requestAnimationFrame(passo); } };
        if (rodando) w._t = requestAnimationFrame(passo);
      }}>
        <div className="prompter-texto" style={espelho ? { transform: "scaleX(-1)" } : undefined}>{texto}</div>
      </div>
    </div>
  );
}
