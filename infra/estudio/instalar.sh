#!/usr/bin/env bash
# Instala ou atualiza o editor do Estúdio. Rode no servidor, dentro desta pasta:  bash instalar.sh
set -euo pipefail
cd "$(dirname "$0")"

if [ ! -f .env ]; then
  echo "Primeira instalação: cole as chaves (não aparecem na tela)."
  read -rsp "Chave secreta do Supabase (Project Settings › API Keys › Secret key): " SUPA; echo
  read -rsp "Chave do Groq (a mesma da Vercel, começa com gsk_): " GROQ; echo
  cat > .env <<ENV
SUPABASE_URL=https://lszpuypfrprorlctctdq.supabase.co
SUPABASE_SECRET_KEY=$SUPA
GROQ_API_KEY=$GROQ
ENV
  chmod 600 .env
  echo "Arquivo .env criado."
else
  echo "Já existe um .env; mantive as chaves atuais."
fi


git -C ../.. pull --ff-only || true

# Rede do WhatsApp (o Caddy dele recebe a internet e encaminha /estudio para o editor)
REDE=$(docker network ls --format '{{.Name}}' | grep -E '_interna$' | head -1)
[ -n "$REDE" ] || { echo "Não achei a rede do WhatsApp. O WhatsApp (infra/whatsapp) está ligado?"; exit 1; }
grep -q '^REDE_WHATSAPP=' .env && sed -i "s/^REDE_WHATSAPP=.*/REDE_WHATSAPP=$REDE/" .env || echo "REDE_WHATSAPP=$REDE" >> .env

docker compose up -d --build
# Recarrega o Caddy com a rota /estudio
(cd ../whatsapp && docker compose restart caddy)
echo
echo "Pronto. Para acompanhar:  docker compose logs -f editor"
