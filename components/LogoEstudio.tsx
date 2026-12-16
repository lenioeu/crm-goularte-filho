"use client";

import { useEffect, useState } from "react";
import { supabaseBrowser } from "@/lib/supabase/client";

// Logo do escritório usado nos vídeos. Fica em estudio/marca/; o editor usa sempre o mais recente.
export function LogoEstudio() {
  const [url, setUrl] = useState<string | null>(null);
  const [nomes, setNomes] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);

  async function carregar() {
    const s = supabaseBrowser().storage.from("estudio");
    const { data } = await s.list("marca", { sortBy: { column: "created_at", order: "desc" } });
    const lista = (data ?? []).filter((a) => a.name !== ".emptyFolderPlaceholder").map((a) => `marca/${a.name}`);
    setNomes(lista);
    setUrl(lista[0] ? (await s.createSignedUrl(lista[0], 3600)).data?.signedUrl ?? null : null);
  }
  useEffect(() => { carregar(); }, []);

  async function enviar(arq: File | undefined) {
    if (!arq) return;
    if (!/^image\/(png|jpeg|webp)$/.test(arq.type)) { setMsg("Use PNG (de preferência com fundo transparente), JPG ou WEBP."); return; }
    setOcupado(true); setMsg(null);
    const ext = arq.type === "image/png" ? "png" : arq.type === "image/webp" ? "webp" : "jpg";
    const { error } = await supabaseBrowser().storage.from("estudio").upload(`marca/logo-${Date.now()}.${ext}`, arq, { contentType: arq.type });
    if (error) setMsg(error.message);
    else { setMsg("Logo salvo. Os próximos vídeos já saem com ele."); await carregar(); }
    setOcupado(false);
  }

  async function remover() {
    setOcupado(true); setMsg(null);
    const { error } = await supabaseBrowser().storage.from("estudio").remove(nomes);
    if (error) setMsg(error.message); else { setMsg("Logo removido. Os vídeos sairão sem logo."); await carregar(); }
    setOcupado(false);
  }

  return (
    <section className="card estudio-logo">
      <h2>Logo do escritório</h2>
      <div className="estudio-logo-corpo">
        <div className="estudio-logo-previa">{url ? <img src={url} alt="Logo atual" /> : <span>Sem logo</span>}</div>
        <div>
          <p className="dica">{url ? "Este logo aparece no canto dos vídeos." : "Ainda não há logo. Envie quando estiver pronto; até lá os vídeos saem sem logo."}</p>
          <div className="esteira-acoes" style={{ marginTop: 8 }}>
            <label className="btn sm">
              <input type="file" accept="image/png,image/jpeg,image/webp" hidden disabled={ocupado} onChange={(e) => { enviar(e.target.files?.[0]); e.target.value = ""; }} />
              {ocupado ? "Enviando…" : url ? "Trocar logo" : "Enviar logo"}
            </label>
            {url && <button className="btn sm" disabled={ocupado} onClick={remover}>Remover</button>}
          </div>
          {msg && <p className="dica">{msg}</p>}
        </div>
      </div>
    </section>
  );
}
