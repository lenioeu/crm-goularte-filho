"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { refazerVideo } from "@/app/(app)/estudio/actions";

export function BotaoRefazer({ id }: { id: string }) {
  const [pendente, iniciar] = useTransition();
  const router = useRouter();
  return <button className="btn" disabled={pendente} onClick={() => iniciar(async () => { await refazerVideo(id); router.refresh(); })}>{pendente ? "…" : "Editar de novo"}</button>;
}
