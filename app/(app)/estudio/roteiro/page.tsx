import { supabaseServer } from "@/lib/supabase/server";
import { EsteiraRoteiro } from "@/components/EsteiraRoteiro";
import type { Roteiro } from "@/lib/estudio";

export default async function NovoRoteiro({ searchParams }: { searchParams: Promise<{ id?: string; tema?: string }> }) {
  const { id, tema } = await searchParams;
  let salvo: { id: string; tema: string; roteiro: Roteiro } | null = null;
  if (id) {
    const supabase = await supabaseServer();
    const { data } = await supabase.from("estudio_roteiros").select("id, tema, roteiro").eq("id", id).maybeSingle();
    salvo = data as typeof salvo;
  }
  return (
    <div className="view">
      <div className="vhead">
        <div>
          <h1>Roteiro</h1>
          <p>Responda às perguntas da esteira. O roteiro segue as regras de publicidade da OAB (Provimento 205/2021) e avisa o que merece revisão.</p>
        </div>
      </div>
      <EsteiraRoteiro salvo={salvo} temaInicial={tema ?? ""} />
    </div>
  );
}
