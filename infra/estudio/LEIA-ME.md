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
3. Coloque o logo e a fonte (veja abaixo).
4. Rode `bash instalar.sh` e cole as duas chaves quando ele pedir.

## Logo e fonte

Do seu computador, envie para o servidor (troque `IP` pelo endereço do servidor):

```bash
scp logo.png ubuntu@IP:~/crm-goularte-filho/infra/estudio/marca/logo.png
scp "C:\Windows\Fonts\GOTHIC.TTF" "C:\Windows\Fonts\GOTHICB.TTF" ubuntu@IP:~/crm-goularte-filho/infra/estudio/fontes/
```

Depois rode `bash instalar.sh` de novo para o editor usar a fonte.

## No dia a dia

- Ver o que está fazendo: `docker compose logs -f editor`
- Atualizar depois de mudanças no CRM: `bash instalar.sh`
- Parar: `docker compose down`

As fontes e o `.env` ficam só no servidor e nunca vão para o GitHub.
