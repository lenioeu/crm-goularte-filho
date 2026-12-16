import { EsteiraVideo } from "@/components/EsteiraVideo";
import { estudioUrl } from "@/lib/estudioServidor";

export default async function NovoVideo({ searchParams }: { searchParams: Promise<{ roteiro?: string }> }) {
  const { roteiro } = await searchParams;
  return (
    <div className="view">
      <div className="vhead">
        <div>
          <h1>Editar vídeo</h1>
          <p>Envie o vídeo gravado e escolha, estação por estação, como ele deve ficar. A edição roda no servidor do escritório e o vídeo pronto volta para cá.</p>
        </div>
      </div>
      <EsteiraVideo roteiroId={roteiro ?? null} servidor={estudioUrl()} />
    </div>
  );
}
