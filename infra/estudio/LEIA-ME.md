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

## Logo e fonte

- **Logo:** envie quando quiser pelo CRM, em Estúdio de conteúdo › Logo do escritório. Os próximos vídeos já saem com ele; não precisa mexer no servidor.
- **Fonte:** Open Sans, aberta e gratuita, já vem instalada no editor.

## No dia a dia

- Ver o que está fazendo: `docker compose logs -f editor`
- Atualizar depois de mudanças no CRM: `bash instalar.sh`
- Parar: `docker compose down`

O `.env` fica só no servidor e nunca vão para o GitHub.
