"use server";

import { revalidatePath } from "next/cache";
import { quemSou } from "@/lib/permissoes";
import { gerarRoteiroIA } from "@/lib/roteiro";
import type { ConfigVideo, OpcoesRoteiro, Roteiro } from "@/lib/estudio";

const SEM_TABELA = "Falta rodar o script supabase/022_estudio.sql no Supabase.";
const traduzir = (msg: string) => (/estudio_|does not exist|schema cache/i.test(msg) ? SEM_TABELA : msg);

export async function gerarRoteiro(o: OpcoesRoteiro): Promise<{ erro: string | null; id?: string; roteiro?: Roteiro }> {
  const { supabase, user, papel } = await quemSou();
  if (!user || !papel) return { erro: "Você não tem permissão para fazer isso." };
  if (!o.tema?.trim()) return { erro: "Escolha ou escreva um tema." };
  try {
    const roteiro = await gerarRoteiroIA({ ...o, tema: o.tema.trim() });
    const { tema, ...opcoes } = o;
    const { data, error } = await supabase.from("estudio_roteiros")
      .insert({ tema: tema.trim(), opcoes, roteiro, criado_por: user.id }).select("id").single();
    if (error) return { erro: traduzir(error.message), roteiro };
    revalidatePath("/estudio");
    return { erro: null, id: data.id, roteiro };
  } catch (e) {
    return { erro: e instanceof Error ? e.message : "Não foi possível gerar o roteiro." };
  }
}

export async function salvarRoteiro(id: string, roteiro: Roteiro): Promise<{ erro: string | null }> {
  const { supabase, user, papel } = await quemSou();
  if (!user || !papel) return { erro: "Você não tem permissão para fazer isso." };
  const { error } = await supabase.from("estudio_roteiros").update({ roteiro }).eq("id", id);
  return { erro: error ? traduzir(error.message) : null };
}

export async function pedirEdicao(p: { titulo: string; bruto: string; roteiroId?: string | null; config: ConfigVideo }): Promise<{ erro: string | null; id?: string }> {
  const { supabase, user, papel } = await quemSou();
  if (!user || !papel) return { erro: "Você não tem permissão para fazer isso." };
  if (!p.bruto) return { erro: "Envie o vídeo gravado." };
  const { data, error } = await supabase.from("estudio_videos").insert({
    titulo: p.titulo.trim() || "Vídeo sem título",
    bruto_caminho: p.bruto,
    roteiro_id: p.roteiroId || null,
    config: p.config,
    criado_por: user.id,
  }).select("id").single();
  if (error) return { erro: traduzir(error.message) };
  revalidatePath("/estudio");
  return { erro: null, id: data.id };
}

export async function refazerVideo(id: string): Promise<{ erro: string | null }> {
  const { supabase, user, papel } = await quemSou();
  if (!user || !papel) return { erro: "Você não tem permissão para fazer isso." };
  const { error } = await supabase.from("estudio_videos")
    .update({ situacao: "na_fila", progresso: 0, mensagem: null, atualizado_em: new Date().toISOString() }).eq("id", id);
  revalidatePath(`/estudio/video/${id}`);
  return { erro: error ? traduzir(error.message) : null };
}
