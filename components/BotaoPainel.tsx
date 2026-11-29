"use client";

import { useEffect, useState } from "react";
import { Icone } from "@/components/Icone";

const LARGA = 1280; // a partir desta largura o painel fica ao lado da conversa; abaixo, por cima dela
const EVENTO = "painel-cliente";

function aplicar(aberto: boolean, lembrar: boolean) {
  document.documentElement.dataset.painel = aberto ? "aberto" : "fechado";
  window.dispatchEvent(new CustomEvent(EVENTO, { detail: aberto }));
  // Só a tela grande lembra a escolha: no celular o painel cobre a conversa e precisa começar fechado
  if (lembrar && window.innerWidth >= LARGA) {
    try {
      localStorage.setItem(EVENTO, aberto ? "aberto" : "fechado");
    } catch {}
  }
}

function useAberto() {
  const [aberto, setAberto] = useState(false);
  useEffect(() => {
    const ouvir = (e: Event) => setAberto(Boolean((e as CustomEvent<boolean>).detail));
    window.addEventListener(EVENTO, ouvir);
    return () => window.removeEventListener(EVENTO, ouvir);
  }, []);
  return aberto;
}

// Abre e fecha o painel do cliente ao lado da conversa (na tela grande, lembra a escolha neste aparelho).
export function BotaoPainel() {
  const aberto = useAberto();

  useEffect(() => {
    let salvo: string | null = null;
    try {
      salvo = localStorage.getItem(EVENTO);
    } catch {}
    const larga = window.innerWidth >= LARGA;
    aplicar(larga ? salvo !== "fechado" : false, false);
  }, []);

  return (
    <button type="button" className={"btn sm" + (aberto ? " ativo" : "")} onClick={() => aplicar(!aberto, true)} aria-pressed={aberto} title="Painel do cliente">
      <Icone nome="painel" tamanho={16} /> Cliente
    </button>
  );
}

// No celular e no tablet o painel fica por cima da conversa: botão de fechar, fundo escuro que fecha ao tocar e tecla Esc.
export function FecharPainel() {
  const aberto = useAberto();
  useEffect(() => {
    if (!aberto) return;
    const esc = (e: KeyboardEvent) => e.key === "Escape" && window.innerWidth < LARGA && aplicar(false, true);
    window.addEventListener("keydown", esc);
    return () => window.removeEventListener("keydown", esc);
  }, [aberto]);
  return (
    <button type="button" className="painel-fechar" onClick={() => aplicar(false, true)} aria-label="Fechar painel do cliente">
      <Icone nome="fechar" tamanho={20} />
    </button>
  );
}

/** Fundo escuro atrás do painel (fora dele): tocar fora fecha. */
export function FundoPainel() {
  const aberto = useAberto();
  return aberto ? <div className="painel-fundo" onClick={() => aplicar(false, true)} aria-hidden="true" /> : null;
}
