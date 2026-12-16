# Editor do Estúdio no servidor da Oracle

O editor fica no mesmo servidor gratuito do WhatsApp, ligado 24 horas. Ele pega os vídeos pedidos
no CRM (Estúdio de conteúdo › Editar vídeo), edita e devolve o vídeo pronto.

## Instalar (uma vez)

1. Entre no servidor da Oracle pelo SSH, do mesmo jeito que entrou para instalar o WhatsApp.
2. Atualize o código e entre na pasta do editor:
   ```bash
   cd ~/crm-goularte-filho && git pull && cd infra/estudio
   ```
   (Se a pasta do projeto estiver em outro lugar, use esse caminho.)
3. Rode `bash instalar.sh` e cole as duas chaves quando ele pedir.

## Como os vídeos chegam

O vídeo bruto vai do navegador direto para este servidor, pelo endereço do WhatsApp em `/estudio`
(o Caddy encaminha para o editor). Não passa pelo Supabase, então não há o limite de 50 MB.
O vídeo pronto também fica aqui. Os brutos são apagados 30 dias depois do envio; os prontos ficam.

Para ver o espaço usado: `docker system df -v | grep estudio`

## Logo e fonte

- **Logo:** envie quando quiser pelo CRM, em Estúdio de conteúdo › Logo do escritório. Os próximos vídeos já saem com ele; não precisa mexer no servidor.
- **Fonte:** Open Sans, aberta e gratuita, já vem instalada no editor.

## No dia a dia

- Ver o que está fazendo: `docker compose logs -f editor`
- Atualizar depois de mudanças no CRM: `bash instalar.sh`
- Parar: `docker compose down`

O `.env` fica só no servidor e nunca vão para o GitHub.
