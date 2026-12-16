# Editor do Estúdio: Node + FFmpeg. Funciona no servidor ARM gratuito da Oracle.
FROM node:22-bookworm-slim
RUN apt-get update \
 && apt-get install -y --no-install-recommends ffmpeg fontconfig fonts-open-sans fonts-dejavu-core ca-certificates \
 && rm -rf /var/lib/apt/lists/*
WORKDIR /app
COPY worker/package.json worker/package-lock.json ./
RUN npm ci --omit=dev
COPY worker/editar.mjs worker/estudio.mjs worker/servidor.mjs ./
# Fonte aberta e legível (Open Sans, licença livre)
RUN fc-cache -f
ENV NODE_ENV=production FONTE="Open Sans" PASTA_DADOS=/dados PORTA=8090
CMD ["node", "estudio.mjs"]
