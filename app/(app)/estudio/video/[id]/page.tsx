import Link from "next/link";
import { notFound } from "next/navigation";
import { AtualizarSozinho } from "@/components/AtualizarSozinho";
import { BotaoRefazer } from "@/components/BotaoRefazer";
import { supabaseServer } from "@/lib/supabase/server";
import { SITUACAO_VIDEO } from "@/lib/estudio";
import { linkServidor } from "@/lib/estudioServidor";

export default async function Video({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const supabase = await supabaseServer();
  const { data: v } = await supabase.from("estudio_videos").select("*, estudio_roteiros(roteiro)").eq("id", id).maybeSingle();
  if (!v) notFound();
  const s = SITUACAO_VIDEO[v.situacao] ?? SITUACAO_VIDEO.na_fila;
  let url: string | null | undefined = null, baixar: string | null | undefined = null;
  if (v.final_caminho?.startsWith("servidor:")) {
    const token = (await supabase.auth.getSession()).data.session?.access_token ?? "";
    url = linkServidor(v.final_caminho, token);
    baixar = linkServidor(v.final_caminho, token, `${v.titulo}.mp4`);
  } else if (v.final_caminho) {
    url = (await supabase.storage.from("estudio").createSignedUrl(v.final_caminho, 3600)).data?.signedUrl;
    baixar = (await supabase.storage.from("estudio").createSignedUrl(v.final_caminho, 3600, { download: `${v.titulo}.mp4` })).data?.signedUrl;
  }
  const rot = (v.estudio_roteiros as { roteiro?: { legenda_post?: string; hashtags?: string[] } } | null)?.roteiro;

  return (
    <div className="view">
      {(v.situacao === "na_fila" || v.situacao === "processando") && <AtualizarSozinho segundos={5} />}
      <div className="vhead">
        <div>
          <h1>{v.titulo}</h1>
          <p><span className={"chip " + s.cor}>{s.rotulo}</span> {v.mensagem}</p>
        </div>
        <Link className="btn" href="/estudio">Voltar ao estúdio</Link>
      </div>

      {v.situacao === "na_fila" && <div className="card"><p>Esperando o editor (servidor da Oracle) pegar o pedido. Se demorar, confira no servidor: <code>docker compose logs editor</code>.</p></div>}
      {v.situacao === "processando" && <div className="card"><div className="barra"><span style={{ width: `${v.progresso}%` }} /></div><p className="dica">{v.progresso}% · {v.mensagem}</p></div>}
      {v.situacao === "erro" && <div className="aviso erro">Não foi possível editar: {v.mensagem}</div>}

      {url && (
        <div className="estudio-final">
          <div className="card"><video src={url} controls playsInline className="estudio-player" /></div>
          <div className="card">
            {baixar && <a className="btn primary" href={baixar}>Baixar vídeo</a>}
            {rot?.legenda_post && (<><h3>Legenda do post</h3><p style={{ whiteSpace: "pre-wrap" }}>{rot.legenda_post}</p><p className="dica">{(rot.hashtags ?? []).map((h) => "#" + h.replace(/^#/, "")).join(" ")}</p></>)}
          </div>
        </div>
      )}
      {(v.situacao === "pronto" || v.situacao === "erro") && <div style={{ marginTop: 16 }}><BotaoRefazer id={v.id} /></div>}
    </div>
  );
}
