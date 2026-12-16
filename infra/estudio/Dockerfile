# Editor do Estúdio: Node + FFmpeg. Funciona no servidor ARM gratuito da Oracle.
FROM node:22-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg fontconfig fonts-dejavu-core ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY worker/package.json worker/package-lock.json ./
RUN npm ci --omit=dev
COPY worker/editar.mjs worker/estudio.mjs ./
# Fontes do escritório (Century Gothic): coloque os .ttf em infra/estudio/fontes
COPY infra/estudio/fontes/ /usr/share/fonts/truetype/escritorio/
RUN fc-cache -f
ENV NODE_ENV=production LOGO=/app/marca/logo.png
CMD ["node", "estudio.mjs"]
