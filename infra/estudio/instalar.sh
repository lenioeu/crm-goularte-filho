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
docker compose up -d --build
echo
echo "Pronto. Para acompanhar:  docker compose logs -f editor"
