# SingularII — observatório digital de divulgação científica

Plataforma de divulgação científica sobre física, astrofísica e cosmologia, com área pública e painel administrativo.

- **Frontend:** React + TypeScript + Vite + Tailwind v4 (`/`).
- **Backend:** Node.js + Express + TypeScript + Prisma + PostgreSQL (`/server`).

O frontend roda em dois modos:

- **`api`** (`VITE_DATA_MODE=api`): fala com o backend.
- **demo** (padrão): dados mockados no `localStorage`, sem servidor.

## Rodar com Docker (backend + frontend + banco)

Rode os comandos **na pasta do projeto** (onde está o `docker-compose.yml`). Em outra pasta o Docker responde `no configuration file provided: not found`.

```bash
cd D:\Workspace\Academicos\SingularitII
docker compose up -d --build     # http://localhost:8080  (API em http://localhost:3333/api)
docker compose stop              # desliga (os dados ficam no volume)
```

| Serviço | Imagem | O que faz |
|---|---|---|
| `db` | postgres:16-alpine | Banco `singularii`, mais o `singularii_test` usado pelos testes |
| `api` | `server/Dockerfile` | Aplica as migrações, popula o banco se estiver vazio (seed) e sobe a API |
| `web` | `Dockerfile` | Build do Vite em modo `api`, servido pelo nginx; `/api` é repassado para `api` |

Portas e segredos ficam em `.env` (veja `.env.example`). Em produção, defina `JWT_SECRET`.

### Testes

```bash
docker compose --profile test run --rm api-test   # backend: 31 unitários + 55 de integração/regressão
docker compose --profile test run --rm web-test   # frontend: 18 unitários + 9 de regressão da camada de dados
```

Os testes de integração rodam contra um PostgreSQL real e recriam os dados a cada arquivo. Eles só aceitam bancos com "test" no nome.

## Desenvolvimento local

```bash
npm install && npm run dev                 # frontend em modo demo — http://localhost:5173
npm test                                   # testes do frontend (vitest)

cd server && npm install
cp .env.example .env                       # ajuste DATABASE_URL
npx prisma migrate deploy && npm run db:seed
npm run dev                                # API — http://localhost:3333/api
# frontend contra a API local (outro terminal, na raiz):
# VITE_DATA_MODE=api VITE_API_URL=http://localhost:3333/api npm run dev
```

## Por que TypeScript + Prisma + PostgreSQL (e não PHP)

- **Uma linguagem só.** Os tipos de domínio, as regras de permissão e a lógica de certificados são TypeScript dos dois lados. O backend espelha `src/utils/permissions.ts` e `src/utils/certificates.ts`, e os testes comparam o comportamento.
- **Prisma.** Esquema declarativo, migrações versionadas e consultas tipadas. Um campo renomeado quebra a compilação em vez de quebrar em produção.
- **PostgreSQL.** JSON nativo para layout de temas e anexos, arrays para tópicos e níveis, constraints `UNIQUE` (código de certificado, uma inscrição por pessoa) e transações para a contagem de vagas.
- **PHP (Laravel)** também atenderia bem e tem hospedagem barata. Mas exigiria duplicar tipos e regras em outra linguagem, manter dois ecossistemas de teste e build, e o MVP já é todo TS.

## Papéis e regras

- **Admin e superadmin** gerenciam tudo, inclusive o que editores enviam.
- **Editor e colaborador** veem e gerenciam só o que criaram (`createdById`). O colaborador não publica.
- **Leitor** lê, favorita, se inscreve em eventos, comenta e emite certificados.

## Endpoints (`/api`)

| Área | Rotas |
|---|---|
| Auth | `POST /auth/login`, `POST /auth/register`, `GET /auth/me` |
| Conteúdo | CRUD em `/articles`, `/news`, `/events`, `/media`, `/supporters`, `/categories`, `/authors` (filtros `q`, `topic`, `level`, `createdById`) |
| Página inicial | `GET/PUT /home/carousel` — artigos e ordem do carrossel (admin) |
| Temas | CRUD em `/topics`, `PUT /topics/reorder`, `GET/PUT /topics/:slug/content` (associa artigos, notícias e eventos) |
| Níveis | CRUD em `/levels` (cor hex). Excluir um nível o remove dos conteúdos |
| Inscrições | `GET/POST /events/:id/registrations`, `GET /registrations/mine`, `POST /registrations/:id/cancel`, `PATCH /registrations/:id/attended` |
| Certificados | `POST /events/:id/certificates/config`, `GET /events/:id/certificates`, `POST /events/:id/certificates/issue-attended`, `POST /certificates/claim` (código ou QR), `POST /certificates/issue`, `GET /certificates/mine`, `GET /certificates/verify/:code`, `DELETE /certificates/:id` |
| Usuários | `/users` (CRUD com guarda de papéis), `GET /users/:id/registrations` |
| Outros | `/settings`, `POST /newsletter`, `/subscribers`, `GET /health` |

## Certificados de eventos

1. Em **Painel → Eventos → Inscritos e certificados**, o editor ou admin libera a emissão, define a carga horária e escolhe se exige presença.
2. O participante pode emitir o certificado de três formas:
   - **QR Code:** projetado na sala; leva a `/certificados?codigo=CERT-XXXXXX`.
   - **Código:** digitado em **Meus certificados**.
   - **Pelo painel:** "Emitir" para uma pessoa ou "Emitir para todos os presentes".
3. O certificado traz o nome do participante, os palestrantes, a data e a carga horária. Tem um código `SGII-XXXX-XXXX` e um QR que levam a `/certificados/verificar/:codigo`. Pode ser impresso ou salvo em PDF.

## Contas de demonstração

Senha de todas: `cosmos123`

| E-mail | Papel |
|---|---|
| admin@singularii.ciencia | Superadministrador |
| administrador@singularii.ciencia | Administrador |
| editora@singularii.ciencia | Editor |
| colaborador@singularii.ciencia | Colaborador |
| leitor@singularii.ciencia | Leitor |

No painel, o seletor **Simular papel** mostra a interface com as permissões de outro papel.
Em **Configurações → Restaurar dados originais** o estado de demonstração é reiniciado.

## Downloads e apoiadores

- **Downloads** (`/downloads`, antes Multimídia) reúne automaticamente toda imagem, vídeo e arquivo publicado em artigos, notícias e eventos, junto com a biblioteca do painel. Cada item mostra onde apareceu, e a busca aceita o nome do arquivo ou o título do artigo/evento.
- Eventos, artigos e notícias têm uma seção **Downloads (anexos)** no painel. Arquivos de até 2 MB ficam salvos com o conteúdo; maiores devem ser adicionados por link.
- **Painel → Apoiadores** cadastra instituições (nome, descrição, logo e link). No formulário do evento elas são escolhidas em **Realização** e **Apoio**, e aparecem na página do evento com a logo levando ao link. As logos de exemplo são provisórias: envie as oficiais pelo painel.

## Estrutura

```
src/
  animations/   stellarRenderer.ts (canvas do ciclo estelar), stellarStages.ts, variants.ts
  components/   ui/ layout/ cosmic/ content/ home/ admin/ loaders/
  contexts/     Theme, Auth (papéis simulados), Toast, Confirm
  data/         dados mockados (artigos, notícias, eventos, mídia, usuários, taxonomia)
  hooks/        useQuery (com invalidação por coleção), utilitários de DOM
  layouts/      PublicLayout, AdminLayout
  pages/        páginas públicas e admin/
  services/     camada de dados — trocar store.ts/index.ts por chamadas HTTP (ver http.ts)
  types/        contratos de domínio
  utils/        formatação, permissões, sanitização, CSV/ICS
```

## Camada de dados

A UI depende apenas das funções em `src/services/index.ts`. `createCollection` (`store.ts`) escolhe o transporte:

- **REST** (`request()` em `http.ts`, com token JWT) quando `VITE_DATA_MODE=api`.
- **localStorage**, no modo demo.

Para regenerar os dados iniciais do banco a partir dos mocks:

```bash
npx tsx --tsconfig tsconfig.json scripts/export-seed.ts
```

## Imagens

Fotografias e vídeos da NASA Image and Video Library (images.nasa.gov), de domínio público, com créditos exibidos em cada item.
