// Endereço do editor no servidor da Oracle: o mesmo do WhatsApp, em /estudio.
// Pode ser trocado pela variável ESTUDIO_URL na Vercel.
export function estudioUrl() {
  const base = process.env.ESTUDIO_URL || ((process.env.EVOLUTION_URL ?? "").replace(/\/+$/, "") + "/estudio");
  return base.startsWith("http") ? base.replace(/\/+$/, "") : null;
}

/** Link do vídeo guardado no servidor, para o player e para baixar. */
export function linkServidor(caminho: string, token: string, baixar?: string) {
  const base = estudioUrl();
  if (!base) return null;
  const rel = caminho.replace(/^servidor:/, "");
  return `${base}/arquivo/${rel.split("/").map(encodeURIComponent).join("/")}?t=${encodeURIComponent(token)}${baixar ? `&baixar=${encodeURIComponent(baixar)}` : ""}`;
}
