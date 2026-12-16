import { redirect } from "next/navigation";

// Estúdio de conteúdo desligado (a edição de vídeo passou para o claude-youtube-editor, no PC).
// O código e os dados ficam guardados; para religar, apague este arquivo e volte o item no menu (components/Shell.tsx).
export default function EstudioDesligado() {
  redirect("/");
}
