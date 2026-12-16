import Link from "next/link";
import { supabaseServer } from "@/lib/supabase/server";
import { SITUACAO_VIDEO } from "@/lib/estudio";
import { LogoEstudio } from "@/components/LogoEstudio";

export default async function Estudio() {
  const supabase = await supabaseServer();
  const [{ data: roteiros, error }, { data: videos }] = await Promise.all([
    supabase.from("estudio_roteiros").select("id, tema, roteiro, criado_em").order("criado_em", { ascending: false }).limit(30),
    supabase.from("estudio_videos").select("id, titulo, situacao, progresso, criado_em").order("criado_em", { ascending: false }).limit(30),
  ]);
  const data = (s: string) => new Date(s).toLocaleDateString("pt-BR");

  return (
    <div className="view">
      <div className="vhead">
        <div>
          <h1>Estúdio de conteúdo</h1>
          <p>Monte o roteiro a partir de um tema, grave, e deixe a esteira editar o vídeo: cortes, legenda, imagens com movimento e a marca do escritório.</p>
        </div>
      </div>

      {error && <div className="aviso erro" style={{ marginBottom: 16 }}>Falta rodar o script supabase/022_estudio.sql no Supabase.</div>}

      <div className="estudio-inicio">
        <Link href="/estudio/roteiro" className="card estudio-porta">
          <strong>1 · Novo roteiro</strong>
          <span>Escolha o tema, o objetivo e o tom. Sai com gancho, falas, chamada e teleprompter.</span>
        </Link>
        <Link href="/estudio/video/novo" className="card estudio-porta">
          <strong>2 · Editar vídeo</strong>
          <span>Envie o vídeo gravado e monte a edição estação por estação.</span>
        </Link>
      </div>

      <LogoEstudio />

      <div className="estudio-listas">
        <section className="card">
          <h2>Vídeos</h2>
          {!videos?.length && <p className="vazio">Nenhum vídeo ainda.</p>}
          {videos?.map((v) => {
            const s = SITUACAO_VIDEO[v.situacao] ?? SITUACAO_VIDEO.na_fila;
            return (
              <Link key={v.id} href={`/estudio/video/${v.id}`} className="estudio-linha">
                <span>{v.titulo}<small>{data(v.criado_em)}</small></span>
                <span className={"chip " + s.cor}>{s.rotulo}{v.situacao === "processando" ? ` ${v.progresso}%` : ""}</span>
              </Link>
            );
          })}
        </section>
        <section className="card">
          <h2>Roteiros</h2>
          {!roteiros?.length && <p className="vazio">Nenhum roteiro ainda.</p>}
          {roteiros?.map((r) => (
            <Link key={r.id} href={`/estudio/roteiro?id=${r.id}`} className="estudio-linha">
              <span>{(r.roteiro as { titulo?: string })?.titulo ?? r.tema}<small>{r.tema} · {data(r.criado_em)}</small></span>
              <span className="chip">Abrir</span>
            </Link>
          ))}
        </section>
      </div>
    </div>
  );
}
