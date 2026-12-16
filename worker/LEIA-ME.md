# Editor do Estúdio

> No escritório o editor roda no servidor da Oracle: veja `infra/estudio/LEIA-ME.md`.
> Este guia serve para rodar num computador comum (teste ou reforço).

O CRM monta o pedido de edição; este programa, ligado no computador do escritório, pega os pedidos,
edita o vídeo com o FFmpeg e devolve o vídeo pronto para o CRM.

## Instalar (uma vez só)

1. Instale o **Node.js 20 ou mais novo**: https://nodejs.org (versão LTS).
2. Instale o **FFmpeg**:
   - Windows: abra o PowerShell e rode `winget install Gyan.FFmpeg` (depois feche e abra o PowerShell de novo).
   - Mac: `brew install ffmpeg`.
3. Confira se a fonte **Century Gothic** está instalada no computador.
4. Nesta pasta (`worker`), copie `.env.example` para `.env` e preencha:
   - `SUPABASE_SECRET_KEY`: Supabase › Project Settings › API Keys › Secret key.
   - `GROQ_API_KEY`: a mesma chave do Groq que está na Vercel.
5. Coloque o logo do escritório como `logo.png` nesta pasta (PNG com fundo transparente).
6. Rode `npm install`.

## Usar

Rode `npm start` e deixe a janela aberta. Enquanto ela estiver aberta, os vídeos pedidos no CRM
(Estúdio de conteúdo › Editar vídeo) são editados aqui. A página do vídeo no CRM mostra o andamento.

## O que ele faz

- Tira silêncios, “ééé”/“hum” e os trechos marcados à mão.
- Reenquadra para 9:16, 4:5, 1:1 ou 16:9 e, se pedido, aproxima o rosto a cada corte.
- Insere as imagens no momento marcado, com movimento (surgir, zoom, deslizar, subir) e posição (tela cheia, janela, canto).
- Coloca os títulos na tela com movimento.
- Legenda simples ou palavra por palavra (destacando a palavra falada).
- Logo no canto.

A chave secreta do Supabase dá acesso total ao banco: fica só no `.env` deste computador.
