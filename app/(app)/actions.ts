"use server";

import { revalidatePath } from "next/cache";
import { usuarioAtual } from "@/lib/sessao";
import { redirect } from "next/navigation";
import { atualizarEvento, criarEvento, excluirEvento, tokenDeAcesso } from "@/lib/google";
import { randomInt } from "node:crypto";
import { ehDeAudiencia, lerModelosMensagem, preencherMensagem, quandoEnviar } from "@/lib/modelosMensagem";
import { clienteEhParteContraria } from "@/lib/conflito";
import { espelharNaAgendaDeQuemVai } from "@/lib/googleUsuario";
import { quemSou } from "@/lib/permissoes";
import { supabaseAdmin } from "@/lib/supabase/admin";
import { supabaseServer } from "@/lib/supabase/server";

export type Resultado = { erro: string | null; ok: string | null };

function traduzirErro(msg: string) {
  if (/row-level security/i.test(msg)) return "Você não tem permissão para fazer isso.";
  if (/duplicate key/i.test(msg)) return "Já existe um cadastro com esses dados.";
  return msg;
}

export async function sair() {
  const supabase = await supabaseServer();
  await supabase.auth.signOut();
  redirect("/login");
}

const texto = (f: FormData, k: string) => {
  const v = f.get(k);
  return typeof v === "string" && v.trim() ? v.trim() : null;
};

export async function criarCliente(_: Resultado, f: FormData): Promise<Resultado> {
  const nome = texto(f, "nome");
  if (!nome) return { erro: "Informe o nome do cliente.", ok: null };
  const supabase = await supabaseServer();
  const { error } = await supabase.from("clientes").insert({
    nome: nome.toUpperCase(),
    telefone_whatsapp: texto(f, "telefone")?.replace(/\D/g, "") || null,
    cpf_cnpj: texto(f, "cpf")?.toUpperCase() ?? null,
    email: texto(f, "email"),
    area_id: texto(f, "area_id"),
  });
  if (error) return { erro: traduzirErro(error.message), ok: null };
  revalidatePath("/clientes");
  revalidatePath("/");
  const conflito = await clienteEhParteContraria(supabase, nome, texto(f, "cpf"));
  return { erro: null, ok: `${nome.toUpperCase()} cadastrado.${conflito}` };
}

export async function criarArea(_: Resultado, f: FormData): Promise<Resultado> {
  const { supabase, papel } = await quemSou();
  if (papel !== "administrador") return { erro: "Só o administrador cria áreas.", ok: null };
  const nome = texto(f, "nome");
  if (!nome) return { erro: "Informe o nome da área.", ok: null };
  const { data: ultima } = await supabase.from("areas").select("ordem_bot").order("ordem_bot", { ascending: false }).limit(1).maybeSingle();
  const { error } = await supabase.from("areas").insert({
    nome,
    cor: texto(f, "cor") ?? "#1967d2",
    documentos_pedidos: texto(f, "documentos"),
    ordem_bot: (ultima?.ordem_bot ?? 0) + 1,
  });
  if (error) return { erro: traduzirErro(error.message), ok: null };
  revalidatePath("/areas");
  return { erro: null, ok: `Área “${nome}” criada.` };
}

export async function atualizarMembro(_: Resultado, f: FormData): Promise<Resultado> {
  const { supabase, user, papel: meuPapel } = await quemSou();
  if (meuPapel !== "administrador") return { erro: "Só o administrador altera o acesso das pessoas.", ok: null };
  const id = texto(f, "id");
  if (!id) return { erro: "Pessoa não encontrada.", ok: null };
  const papel = texto(f, "papel");
  if (!papel || !PAPEIS.includes(papel)) return { erro: "Escolha o tipo de acesso.", ok: null };
  const ativo = f.get("ativo") === "on";
  // Para o escritório não ficar sem administrador: ninguém tira o próprio acesso de administrador
  if (id === user?.id && (papel !== "administrador" || !ativo)) return { erro: "Você não pode tirar o seu próprio acesso de administrador.", ok: null };
  const { data, error } = await supabase.from("perfis").update({ papel, cargo_id: texto(f, "cargo_id"), ativo }).eq("id", id).select("id");
  if (error) return { erro: traduzirErro(error.message), ok: null };
  if (!data?.length) return { erro: "Não foi possível salvar. Recarregue a página.", ok: null };
  revalidatePath("/equipe");
  return { erro: null, ok: "Salvo." };
}

export async function criarCargo(_: Resultado, f: FormData): Promise<Resultado> {
  const { supabase, papel } = await quemSou();
  if (papel !== "administrador") return { erro: "Só o administrador cria cargos.", ok: null };
  const nome = texto(f, "nome");
  if (!nome) return { erro: "Informe o nome do cargo.", ok: null };
  const { error } = await supabase.from("cargos").insert({ nome });
  if (error) return { erro: traduzirErro(error.message), ok: null };
  revalidatePath("/equipe");
  return { erro: null, ok: `Cargo “${nome}” criado.` };
}

export async function salvarPerfil(_: Resultado, f: FormData): Promise<Resultado> {
  const nome = texto(f, "nome");
  if (!nome) return { erro: "Informe o seu nome.", ok: null };
  const supabase = await supabaseServer();
  const user = await usuarioAtual();
  if (!user) return { erro: "Sessão expirada. Entre de novo.", ok: null };
  const { error } = await supabase
    .from("perfis")
    .update({ nome, oab: texto(f, "oab"), telefone: texto(f, "telefone"), assinatura: texto(f, "assinatura") })
    .eq("id", user.id);
  if (error) return { erro: traduzirErro(error.message), ok: null };
  revalidatePath("/", "layout");
  return { erro: null, ok: "Perfil salvo." };
}

const ETAPAS = ["primeiro_contato", "triagem", "consulta_agendada", "proposta", "contrato_assinado", "nao_viavel"] as const;
type Etapa = (typeof ETAPAS)[number];
const etapaValida = (v: string | null): v is Etapa => !!v && (ETAPAS as readonly string[]).includes(v);

export async function criarCaso(_: Resultado, f: FormData): Promise<Resultado> {
  const titulo = texto(f, "titulo");
  if (!titulo) return { erro: "Descreva o caso em poucas palavras (ex.: “Verbas rescisórias”).", ok: null };
  const supabase = await supabaseServer();
  const areaId = texto(f, "area_id");

  let clienteId = texto(f, "cliente_id");
  if (!clienteId) {
    const nomeNovo = texto(f, "cliente_novo");
    if (!nomeNovo) return { erro: "Escolha um cliente da lista ou digite o nome de um cliente novo.", ok: null };
    const { data, error } = await supabase
      .from("clientes")
      .insert({ nome: nomeNovo.toUpperCase(), telefone_whatsapp: texto(f, "telefone")?.replace(/\D/g, "") || null, area_id: areaId })
      .select("id")
      .single();
    if (error) return { erro: traduzirErro(error.message), ok: null };
    clienteId = data.id;
  }

  const etapa = texto(f, "etapa");
  const { error } = await supabase.from("casos").insert({
    cliente_id: clienteId,
    titulo,
    area_id: areaId,
    resumo: texto(f, "resumo"),
    parte_contraria: texto(f, "parte_contraria"),
    responsavel_id: texto(f, "responsavel_id"),
    etapa: etapaValida(etapa) ? etapa : "primeiro_contato",
    sigiloso: f.get("sigiloso") === "on",
  });
  if (error) return { erro: traduzirErro(error.message), ok: null };
  revalidatePath("/funil");
  revalidatePath("/clientes");
  revalidatePath("/");
  return { erro: null, ok: "Caso criado no funil." };
}

export async function moverCaso(id: string, etapa: string, motivo: string | null): Promise<Resultado> {
  if (!etapaValida(etapa)) return { erro: "Etapa inválida.", ok: null };
  if (etapa === "nao_viavel" && !motivo?.trim()) return { erro: "Informe o motivo de o caso não ser viável.", ok: null };
  const supabase = await supabaseServer();
  const { error } = await supabase
    .from("casos")
    .update({ etapa, motivo_nao_viavel: etapa === "nao_viavel" ? motivo!.trim() : null })
    .eq("id", id);
  if (error) return { erro: traduzirErro(error.message), ok: null };
  revalidatePath("/funil");
  revalidatePath("/");
  return { erro: null, ok: "Movido." };
}

// ---------------------------------------------------------------- tarefas
const COLUNAS = ["a_fazer", "em_andamento", "revisao", "concluida"] as const;

export async function criarTarefa(_: Resultado, f: FormData): Promise<Resultado> {
  const titulo = texto(f, "titulo");
  if (!titulo) return { erro: "Descreva a tarefa.", ok: null };
  const supabase = await supabaseServer();
  const casoId = texto(f, "caso_id");
  let clienteId: string | null = null;
  if (casoId) {
    const { data } = await supabase.from("casos").select("cliente_id").eq("id", casoId).maybeSingle();
    clienteId = data?.cliente_id ?? null;
  }
  const { error } = await supabase.from("tarefas").insert({
    titulo,
    caso_id: casoId,
    cliente_id: clienteId,
    responsavel_id: texto(f, "responsavel_id"),
    revisor_id: texto(f, "revisor_id"),
    vence_em: texto(f, "vence_em"),
  });
  if (error) return { erro: traduzirErro(error.message), ok: null };
  revalidatePath("/tarefas");
  return { erro: null, ok: "Tarefa criada." };
}

export async function moverTarefa(id: string, coluna: string): Promise<Resultado> {
  if (!(COLUNAS as readonly string[]).includes(coluna)) return { erro: "Coluna inválida.", ok: null };
  const supabase = await supabaseServer();
  const { error } = await supabase.from("tarefas").update({ coluna }).eq("id", id);
  if (error) return { erro: traduzirErro(error.message), ok: null };
  revalidatePath("/tarefas");
  return { erro: null, ok: "Movida." };
}

// ---------------------------------------------------------------- audiências
export async function criarAudiencia(_: Resultado, f: FormData): Promise<Resultado> {
  const processoId = texto(f, "processo_id");
  const tipo = texto(f, "tipo_outro") ?? texto(f, "tipo");
  const data = texto(f, "data");
  const hora = texto(f, "hora");
  if (!processoId) return { erro: "Escolha o processo da audiência.", ok: null };
  if (!tipo) return { erro: "Informe o tipo da audiência.", ok: null };
  if (!data || !hora) return { erro: "Informe o dia e a hora.", ok: null };

  // Horário de Brasília (o Brasil não tem horário de verão desde 2019).
  const inicio = `${data}T${hora}:00-03:00`;
  if (Number.isNaN(new Date(inicio).getTime())) return { erro: "Data ou hora inválida.", ok: null };

  const supabase = await supabaseServer();
  const user = await usuarioAtual();
  const modalidade = texto(f, "modalidade") === "video" ? "video" : "presencial";
  const local = texto(f, "local");

  // A audiência é do processo; o caso vem dele (a agenda e a ficha ainda se guiam pelo caso)
  const { data: processo } = await supabase.from("processos").select("caso_id, numero_cnj, vara, tribunal").eq("id", processoId).maybeSingle();
  if (!processo) return { erro: "Processo não encontrado. Recarregue a página.", ok: null };
  const casoId = processo.caso_id;

  const { data: aud, error } = await supabase
    .from("audiencias")
    .insert({
      caso_id: casoId,
      processo_id: processoId,
      tipo,
      inicio,
      local,
      modalidade,
      responsavel_id: texto(f, "responsavel_id"),
      observacoes: texto(f, "observacoes"),
    })
    .select("id")
    .single();
  if (error) return { erro: traduzirErro(error.message), ok: null };

  const { data: caso } = await supabase.from("casos").select("cliente_id, titulo, clientes(nome)").eq("id", casoId).maybeSingle();
  const rel = caso?.clientes as { nome: string } | { nome: string }[] | null | undefined;
  const nomeCliente = (Array.isArray(rel) ? rel[0]?.nome : rel?.nome) ?? "";

  // Google Agenda (só quando a conta Google do escritório estiver conectada)
  let agenda = "";
  try {
    const token = await tokenDeAcesso();
    if (token) {
      const fim = new Date(new Date(inicio).getTime() + 60 * 60 * 1000).toISOString();
      const ev = await criarEvento(token, {
        titulo: `Audiência de ${tipo.toLowerCase()} · ${nomeCliente}`,
        inicio,
        fim,
        local: local ?? (modalidade === "video" ? "Por vídeo" : undefined),
        descricao: `Processo: ${processo.numero_cnj}${processo.vara ? ` · ${processo.vara}` : ""}\nCaso: ${caso?.titulo ?? ""}\n${texto(f, "observacoes") ?? ""}\nRegistrado pelo Órion CRM`.trim(),
      });
      await supabase.from("audiencias").update({ google_event_id: ev.id }).eq("id", aud.id);
      agenda = " Adicionada ao Google Agenda.";
    }
  } catch {
    agenda = " Não foi possível adicionar ao Google Agenda agora.";
  }

  // Cópia na agenda Google de quem vai (se a pessoa ligou a Agenda em Meu perfil)
  await espelharNaAgendaDeQuemVai(supabase, "audiencias", aud.id, texto(f, "responsavel_id"), {
    titulo: `Audiência de ${tipo.toLowerCase()} · ${nomeCliente}`,
    inicio,
    fim: new Date(new Date(inicio).getTime() + 60 * 60 * 1000).toISOString(),
    local: local ?? (modalidade === "video" ? "Por vídeo" : undefined),
    descricao: `Processo: ${processo.numero_cnj}${processo.vara ? ` · ${processo.vara}` : ""}\n${texto(f, "observacoes") ?? ""}\nRegistrado pelo Órion CRM`.trim(),
  });

  // Mensagens ao cliente pelos modelos marcados no formulário (Mensagens agendadas › Modelos)
  const { modelos } = await lerModelosMensagem(supabase);
  const dadosAud = { inicio, tipo, local, modalidade, processo: processo.numero_cnj };
  const programados: string[] = [];
  for (const m of modelos.filter((x) => ehDeAudiencia(x.gatilho) && f.get(`modelo_${x.id}`) === "on")) {
    const q = quandoEnviar(m, inicio);
    if (!q) continue;
    const enviarEm = `${q.data}T${q.hora}:00-03:00`;
    if (!caso?.cliente_id || new Date(enviarEm).getTime() <= Date.now()) continue; // já passou: não programa
    const { error: e2 } = await supabase.from("mensagens_agendadas").insert({
      cliente_id: caso.cliente_id,
      audiencia_id: aud.id,
      tipo: "lembrete_audiencia",
      texto: preencherMensagem(m.texto, nomeCliente, dadosAud),
      enviar_em: enviarEm,
      cancelar_se_responder: m.cancelar_se_responder,
      automatico: true,
      criado_por: user?.id ?? null,
    });
    if (!e2) programados.push(`${q.data.slice(8, 10)}/${q.data.slice(5, 7)} às ${q.hora.replace(":00", "h")}`);
  }
  const lembrete = programados.length ? ` Mensage${programados.length > 1 ? "ns" : "m"} ao cliente: ${programados.join(", ")}.` : "";

  revalidatePath("/calendario");
  revalidatePath("/");
  return { erro: null, ok: `Audiência agendada.${agenda}${lembrete}` };
}

/** Corrige uma audiência já marcada: atualiza a Google Agenda e reprograma as mensagens ao cliente. */
export async function editarAudiencia(_: Resultado, f: FormData): Promise<Resultado> {
  const id = texto(f, "id");
  const tipo = texto(f, "tipo_outro") ?? texto(f, "tipo");
  const data = texto(f, "data");
  const hora = texto(f, "hora");
  if (!id) return { erro: "Audiência não encontrada.", ok: null };
  if (!tipo) return { erro: "Informe o tipo da audiência.", ok: null };
  if (!data || !hora) return { erro: "Informe o dia e a hora.", ok: null };
  const inicio = `${data}T${hora}:00-03:00`;
  if (Number.isNaN(new Date(inicio).getTime())) return { erro: "Data ou hora inválida.", ok: null };

  const { supabase, user, papel } = await quemSou();
  if (!user || !papel) return { erro: "Sem permissão.", ok: null };
  const modalidade = texto(f, "modalidade") === "video" ? "video" : "presencial";
  const local = texto(f, "local");
  const observacoes = texto(f, "observacoes");

  const { data: aud } = await supabase
    .from("audiencias")
    .select("id, google_event_id, processos(numero_cnj, vara), casos(cliente_id, titulo, clientes(nome))")
    .eq("id", id)
    .maybeSingle();
  if (!aud) return { erro: "Audiência não encontrada. Recarregue a página.", ok: null };
  type Rel<T> = T | T[] | null;
  const um = <T,>(r: Rel<T>): T | null => (Array.isArray(r) ? r[0] ?? null : r);
  const processo = um(aud.processos as Rel<{ numero_cnj: string; vara: string | null }>);
  const caso = um(aud.casos as Rel<{ cliente_id: string; titulo: string; clientes: Rel<{ nome: string }> }>);
  const nomeCliente = um(caso?.clientes ?? null)?.nome ?? "";

  const { error } = await supabase
    .from("audiencias")
    .update({ tipo, inicio, local, modalidade, responsavel_id: texto(f, "responsavel_id"), observacoes })
    .eq("id", id);
  if (error) return { erro: traduzirErro(error.message), ok: null };

  // Google Agenda: corrige o evento; se ele não existia (ou foi apagado lá), cria de novo
  let agenda = "";
  try {
    const token = await tokenDeAcesso();
    if (token) {
      const ev = {
        titulo: `Audiência de ${tipo.toLowerCase()} · ${nomeCliente}`,
        inicio,
        fim: new Date(new Date(inicio).getTime() + 60 * 60 * 1000).toISOString(),
        local: local ?? (modalidade === "video" ? "Por vídeo" : undefined),
        descricao: `${processo ? `Processo: ${processo.numero_cnj}${processo.vara ? ` · ${processo.vara}` : ""}\n` : ""}Caso: ${caso?.titulo ?? ""}\n${observacoes ?? ""}\nRegistrado pelo Órion CRM`.trim(),
      };
      let atualizado = false;
      if (aud.google_event_id) {
        try {
          await atualizarEvento(token, aud.google_event_id, ev);
          atualizado = true;
        } catch {
          // evento apagado direto na Google Agenda: cria outro abaixo
        }
      }
      if (!atualizado) {
        const novo = await criarEvento(token, ev);
        await supabase.from("audiencias").update({ google_event_id: novo.id }).eq("id", id);
      }
      agenda = " Google Agenda atualizada.";
    }
  } catch {
    agenda = " Não foi possível atualizar a Google Agenda agora.";
  }

  await espelharNaAgendaDeQuemVai(supabase, "audiencias", id, texto(f, "responsavel_id"), {
    titulo: `Audiência de ${tipo.toLowerCase()} · ${nomeCliente}`,
    inicio,
    fim: new Date(new Date(inicio).getTime() + 60 * 60 * 1000).toISOString(),
    local: local ?? (modalidade === "video" ? "Por vídeo" : undefined),
    descricao: `${processo ? `Processo: ${processo.numero_cnj}${processo.vara ? ` · ${processo.vara}` : ""}\n` : ""}${observacoes ?? ""}\nRegistrado pelo Órion CRM`.trim(),
  });

  // Mensagens ao cliente: cancela as que ainda não saíram e programa de novo, com os dados novos,
  // as dos modelos marcados no formulário
  await supabase
    .from("mensagens_agendadas")
    .update({ status: "cancelada", erro: "audiência alterada" })
    .eq("audiencia_id", id)
    .eq("status", "programada")
    .eq("automatico", true);
  const { modelos } = await lerModelosMensagem(supabase);
  const dadosAud = { inicio, tipo, local, modalidade, processo: processo?.numero_cnj ?? null };
  const programados: string[] = [];
  for (const m of modelos.filter((x) => ehDeAudiencia(x.gatilho) && f.get(`modelo_${x.id}`) === "on")) {
    const q = quandoEnviar(m, inicio);
    if (!q) continue;
    const enviarEm = `${q.data}T${q.hora}:00-03:00`;
    if (!caso?.cliente_id || new Date(enviarEm).getTime() <= Date.now()) continue; // já passou: não programa
    const { error: e2 } = await supabase.from("mensagens_agendadas").insert({
      cliente_id: caso.cliente_id,
      audiencia_id: id,
      tipo: "lembrete_audiencia",
      texto: preencherMensagem(m.texto, nomeCliente, dadosAud),
      enviar_em: enviarEm,
      cancelar_se_responder: m.cancelar_se_responder,
      automatico: true,
      criado_por: user.id,
    });
    if (!e2) programados.push(`${q.data.slice(8, 10)}/${q.data.slice(5, 7)} às ${q.hora.replace(":00", "h")}`);
  }
  const lembrete = programados.length ? ` Mensage${programados.length > 1 ? "ns" : "m"} ao cliente: ${programados.join(", ")}.` : " Nenhuma mensagem ao cliente programada.";

  revalidatePath("/calendario");
  revalidatePath("/agendamentos");
  revalidatePath("/");
  return { erro: null, ok: `Audiência atualizada.${agenda}${lembrete}` };
}

export async function excluirAudiencia(id: string): Promise<Resultado> {
  const supabase = await supabaseServer();
  const { data: aud } = await supabase.from("audiencias").select("google_event_id").eq("id", id).maybeSingle();
  if (aud?.google_event_id) {
    try {
      const token = await tokenDeAcesso();
      if (token) await excluirEvento(token, aud.google_event_id);
    } catch {
      // O evento pode já ter sido apagado direto no Google Agenda.
    }
  }
  await espelharNaAgendaDeQuemVai(supabase, "audiencias", id, null, null);
  const { error } = await supabase.from("audiencias").delete().eq("id", id);
  if (error) return { erro: traduzirErro(error.message), ok: null };
  revalidatePath("/calendario");
  revalidatePath("/");
  return { erro: null, ok: "Audiência excluída." };
}

// ---------------------------------------------------------------- ficha do cliente
export async function atualizarCliente(_: Resultado, f: FormData): Promise<Resultado> {
  const id = texto(f, "id");
  const nome = texto(f, "nome");
  if (!id) return { erro: "Cliente não encontrado.", ok: null };
  if (!nome) return { erro: "O nome não pode ficar vazio.", ok: null };
  const supabase = await supabaseServer();
  const { error } = await supabase
    .from("clientes")
    .update({
      nome: nome.toUpperCase(),
      telefone_whatsapp: texto(f, "telefone")?.replace(/\D/g, "") || null,
      cpf_cnpj: texto(f, "cpf")?.toUpperCase() ?? null,
      email: texto(f, "email"),
      area_id: texto(f, "area_id"),
      responsavel_id: texto(f, "responsavel_id"),
      origem: texto(f, "origem")?.toUpperCase() ?? null,
      observacoes: texto(f, "observacoes")?.toUpperCase() ?? null,
    })
    .eq("id", id);
  if (error) return { erro: traduzirErro(error.message), ok: null };
  revalidatePath(`/clientes/${id}`);
  revalidatePath("/clientes");
  return { erro: null, ok: "Dados salvos." };
}

/** Tira da Google Agenda as audiências dos clientes e apaga os cadastros (casos, processos, conversas… vão junto). */
async function apagarClientes(ids: string[]): Promise<{ apagados: number; erro: string | null }> {
  const { supabase } = await quemSou();
  const { data: auds } = await supabase.from("audiencias").select("google_event_id, casos!inner(cliente_id)").in("casos.cliente_id", ids).not("google_event_id", "is", null);
  const token = auds?.length ? await tokenDeAcesso() : null;
  if (token) await Promise.all((auds ?? []).map((a) => excluirEvento(token, a.google_event_id as string).catch(() => null)));
  const { data, error } = await supabase.from("clientes").delete().in("id", ids).select("id");
  return { apagados: data?.length ?? 0, erro: error ? traduzirErro(error.message) : null };
}

/** Apaga o cliente e tudo ligado a ele no CRM (casos, processos, conversas…). A pasta no Drive fica intacta. */
export async function excluirCliente(id: string): Promise<Resultado> {
  const { papel } = await quemSou();
  if (papel !== "administrador") return { erro: "Só o administrador exclui clientes.", ok: null };
  const r = await apagarClientes([id]);
  if (r.erro) return { erro: r.erro, ok: null };
  if (!r.apagados) return { erro: "Cliente não encontrado.", ok: null };
  revalidatePath("/clientes");
  revalidatePath("/");
  redirect("/clientes");
}

/** Exclui vários clientes de uma vez (lista de Clientes). */
export async function excluirClientes(ids: string[]): Promise<Resultado> {
  const { papel } = await quemSou();
  if (papel !== "administrador") return { erro: "Só o administrador exclui clientes.", ok: null };
  const lista = ids.filter((x) => /^[0-9a-f-]{36}$/.test(x)).slice(0, 1000);
  if (!lista.length) return { erro: "Nenhum cliente selecionado.", ok: null };
  const r = await apagarClientes(lista);
  if (r.erro) return { erro: r.erro, ok: null };
  revalidatePath("/clientes");
  revalidatePath("/");
  return { erro: null, ok: `${r.apagados} ${r.apagados === 1 ? "cliente excluído" : "clientes excluídos"}.` };
}

// ------------------------------------------------------------------ Pessoas da equipe
const PAPEIS = ["administrador", "advogado", "estagiario", "atendimento"];

/** Senha provisória fácil de ditar: 3 palavras curtas + 2 números. */
function senhaProvisoria() {
  const silabas = ["ba", "ce", "di", "fo", "gu", "la", "me", "ni", "po", "ru", "sa", "te", "vi", "zo"];
  const parte = () => Array.from({ length: 3 }, () => silabas[randomInt(silabas.length)]).join("");
  return `${parte()}-${parte()}-${randomInt(10, 100)}`;
}

/** O administrador cria o acesso de alguém já liberado, com uma senha provisória. */
export async function adicionarPessoa(_: Resultado, f: FormData): Promise<Resultado> {
  const { papel } = await quemSou();
  if (papel !== "administrador") return { erro: "Só o administrador adiciona pessoas.", ok: null };
  const nome = texto(f, "nome");
  const email = texto(f, "email")?.toLowerCase();
  const acesso = texto(f, "papel") ?? "atendimento";
  if (!nome || !email) return { erro: "Informe o nome e o e-mail.", ok: null };
  if (!PAPEIS.includes(acesso)) return { erro: "Escolha o tipo de acesso.", ok: null };

  let admin;
  try {
    admin = supabaseAdmin();
  } catch (e) {
    return { erro: e instanceof Error ? e.message : String(e), ok: null };
  }
  const senha = senhaProvisoria();
  const { data, error } = await admin.auth.admin.createUser({ email, password: senha, email_confirm: true, user_metadata: { nome } });
  if (error) return { erro: /already|registered|exists/i.test(error.message) ? "Já existe um acesso com esse e-mail." : error.message, ok: null };
  // O perfil é criado pelo banco (aguardando); aqui já sai liberado, com acesso e cargo
  const { error: e2 } = await admin.from("perfis").update({ nome, papel: acesso, cargo_id: texto(f, "cargo_id"), ativo: true }).eq("id", data.user.id);
  if (e2) return { erro: e2.message, ok: null };
  revalidatePath("/equipe");
  return { erro: null, ok: `Acesso criado. Passe para ${nome}: e-mail ${email} e senha provisória ${senha} (ela troca em Meu perfil).` };
}

/** Apaga o acesso. O que a pessoa fez fica no sistema, sem o nome dela (script 006). */
export async function excluirPessoa(id: string): Promise<Resultado> {
  const { user, papel } = await quemSou();
  if (papel !== "administrador") return { erro: "Só o administrador exclui pessoas.", ok: null };
  if (user?.id === id) return { erro: "Você não pode excluir o próprio acesso.", ok: null };
  let admin;
  try {
    admin = supabaseAdmin();
  } catch (e) {
    return { erro: e instanceof Error ? e.message : String(e), ok: null };
  }
  const { error } = await admin.auth.admin.deleteUser(id);
  if (error) {
    if (/foreign key|violates|Database error/i.test(error.message)) {
      return { erro: "Falta rodar o script supabase/006_excluir_pessoas.sql no Supabase. Enquanto isso, desmarque “Ativo” para tirar o acesso.", ok: null };
    }
    return { erro: error.message, ok: null };
  }
  revalidatePath("/equipe");
  return { erro: null, ok: "Pessoa excluída." };
}

export async function trocarSenha(_: Resultado, f: FormData): Promise<Resultado> {
  const senha = String(f.get("senha") ?? "");
  const repetir = String(f.get("repetir") ?? "");
  if (senha.length < 8) return { erro: "A senha precisa ter pelo menos 8 caracteres.", ok: null };
  if (senha !== repetir) return { erro: "As duas senhas não são iguais.", ok: null };
  const supabase = await supabaseServer();
  const { error } = await supabase.auth.updateUser({ password: senha });
  if (error) return { erro: /same|different/i.test(error.message) ? "A senha nova precisa ser diferente da atual." : error.message, ok: null };
  return { erro: null, ok: "Senha trocada." };
}

// ------------------------------------------------------------------ Notas sobre o cliente (ficha)
export async function criarNota(_: Resultado, f: FormData): Promise<Resultado> {
  const { supabase, user, papel } = await quemSou();
  if (!user || !papel) return { erro: "Sem permissão.", ok: null };
  const clienteId = texto(f, "cliente_id");
  const conteudo = texto(f, "texto");
  if (!clienteId || !conteudo) return { erro: "Escreva a nota.", ok: null };
  const { error } = await supabase.from("notas_cliente").insert({ cliente_id: clienteId, autor_id: user.id, texto: conteudo });
  if (error) return { erro: /relation|does not exist|schema cache/i.test(error.message) ? "Falta rodar o script supabase/010_tiques_e_notas.sql no Supabase." : traduzirErro(error.message), ok: null };
  revalidatePath(`/clientes/${clienteId}`);
  return { erro: null, ok: "Nota registrada na linha do tempo." };
}

