// Tipos e opções do Estúdio (roteiro e esteira de vídeo). Usado no navegador, no servidor e no worker.

export type Opcao = { id: string; rotulo: string; dica?: string };

export const OBJETIVOS: Opcao[] = [
  { id: "educar", rotulo: "Educar", dica: "explicar um direito de forma simples" },
  { id: "mito", rotulo: "Quebrar um mito", dica: "corrigir algo que todo mundo acha" },
  { id: "noticia", rotulo: "Comentar notícia ou decisão", dica: "o que mudou e o que isso significa" },
  { id: "contato", rotulo: "Gerar contato", dica: "convidar a pessoa a tirar a dúvida com o escritório" },
];
export const PUBLICOS: Opcao[] = [
  { id: "leigo", rotulo: "Público leigo" },
  { id: "cliente", rotulo: "Clientes do escritório" },
  { id: "advogados", rotulo: "Outros advogados" },
];
export const DURACOES: Opcao[] = [
  { id: "30", rotulo: "Reels 30 s" },
  { id: "60", rotulo: "Reels 60 s" },
  { id: "90", rotulo: "Reels 90 s" },
  { id: "300", rotulo: "YouTube 5 min" },
];
export const TONS: Opcao[] = [
  { id: "didatico", rotulo: "Didático" },
  { id: "direto", rotulo: "Direto ao ponto" },
  { id: "proximo", rotulo: "Próximo, de conversa" },
  { id: "formal", rotulo: "Mais formal" },
];

export type OpcoesRoteiro = { tema: string; objetivo: string; publico: string; duracao: string; tom: string; pedido?: string };

export type Roteiro = {
  titulo: string;
  ganchos: string[];          // 3 opções de abertura
  gancho_escolhido?: number;
  blocos: { parte: string; fala: string; segundos: number; na_tela?: string }[];
  chamada: string;            // chamada para ação (dentro das regras da OAB)
  legenda_post: string;
  hashtags: string[];
  alertas_oab: string[];      // pontos de atenção (Provimento 205/2021)
};

// ---------------------------------------------------------------- vídeo
export const FORMATOS: Opcao[] = [
  { id: "9:16", rotulo: "Reels / TikTok / Shorts", dica: "vertical 1080×1920" },
  { id: "4:5", rotulo: "Feed do Instagram", dica: "1080×1350" },
  { id: "1:1", rotulo: "Quadrado", dica: "1080×1080" },
  { id: "16:9", rotulo: "YouTube", dica: "horizontal 1920×1080" },
];
export const LEGENDAS: Opcao[] = [
  { id: "nenhuma", rotulo: "Sem legenda" },
  { id: "simples", rotulo: "Simples", dica: "frase inteira embaixo" },
  { id: "palavra", rotulo: "Palavra por palavra", dica: "a palavra falada fica destacada" },
];
export const MOTIONS: Opcao[] = [
  { id: "surgir", rotulo: "Surgir (fade)" },
  { id: "zoom_in", rotulo: "Aproximar (zoom in)" },
  { id: "zoom_out", rotulo: "Afastar (zoom out)" },
  { id: "deslizar", rotulo: "Deslizar da lateral" },
  { id: "subir", rotulo: "Subir de baixo" },
];
export const POSICOES: Opcao[] = [
  { id: "tela_cheia", rotulo: "Tela cheia", dica: "cobre o vídeo (B-roll)" },
  { id: "janela", rotulo: "Janela no alto", dica: "o rosto continua aparecendo" },
  { id: "canto", rotulo: "Canto", dica: "pequena, no canto de cima" },
];

export type Insercao = { caminho: string; nome: string; inicio: number; duracao: number; motion: string; posicao: string };
export type Titulo = { texto: string; inicio: number; duracao: number; motion: string };
export type Corte = { inicio: number; fim: number };

export type ConfigVideo = {
  formato: string;
  cortarSilencios: boolean;
  cortarVicios: boolean;
  zoomNosCortes: boolean;     // alterna enquadramento a cada corte (jump cut)
  cortes: Corte[];            // trechos a remover, em segundos do vídeo bruto
  legenda: string;
  insercoes: Insercao[];      // imagens com motion, em segundos do vídeo bruto
  titulos: Titulo[];          // textos na tela com motion
  logo: boolean;
  pedido?: string;            // observação livre
};

export const CONFIG_PADRAO: ConfigVideo = {
  formato: "9:16", cortarSilencios: true, cortarVicios: true, zoomNosCortes: true,
  cortes: [], legenda: "palavra", insercoes: [], titulos: [], logo: true,
};

export const SITUACAO_VIDEO: Record<string, { rotulo: string; cor: string }> = {
  na_fila: { rotulo: "Na fila", cor: "" },
  processando: { rotulo: "Editando", cor: "warn" },
  pronto: { rotulo: "Pronto", cor: "good" },
  erro: { rotulo: "Erro", cor: "bad" },
};

export const rotuloDe = (lista: Opcao[], id: string) => lista.find((o) => o.id === id)?.rotulo ?? id;
export const tempo = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;
