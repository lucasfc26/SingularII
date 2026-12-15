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
| `api` | `server/Dockerfile` | Aplica as migrações, popula o banco se estiver vazio (seed) e sobe a API. Arquivos enviados ficam no volume `uploads` |
| `web` | `Dockerfile` | Build do Vite em modo `api`, servido pelo nginx; `/api` é repassado para `api` |

Portas e segredos ficam em `.env` (veja `.env.example`). Em produção, defina `JWT_SECRET`.

### Testes

```bash
docker compose --profile test run --rm api-test   # backend: 144 testes (unitários + integração/regressão)
docker compose --profile test run --rm web-test   # frontend: 67 testes (unitários + regressão da camada de dados)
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

### Permissões no banco (tabela de features)

As páginas do painel e as ações ficam nas tabelas `Feature` e `RoleFeature`. Ao subir, a API cadastra as features novas com os papéis padrão e mantém o que já foi alterado.

- O menu lateral é montado com `GET /features/mine`: páginas sem permissão nem chegam ao navegador como item de menu, e abrir a URL direto mostra "sem permissão".
- A API confere a mesma tabela em cada rota, então esconder ou mostrar algo no frontend não dá acesso.
- **Painel → Equipe e permissões** edita a matriz (só o superadmin). O superadmin sempre tem tudo e leitores nunca recebem páginas do painel.
- A antiga simulação de papéis no cabeçalho foi removida.

## Configurações da plataforma

| Opção | Efeito |
|---|---|
| E-mails do site | Principal, redação, eventos, imprensa e privacidade aparecem em Contato, no rodapé, na política de privacidade e no aviso de manutenção |
| Inscrições em eventos | Desligado: os botões mostram "Inscrições desativadas" e a API recusa novas inscrições |
| Newsletter | Mostra os formulários e libera o envio de edições em **Painel → Newsletter** |
| Comentários | Liga os comentários em artigos, notícias e eventos. Cada conteúdo também tem "Permitir comentários"; os dois precisam estar ligados |
| Páginas do site | **Só o superadministrador** liga e desliga Notícias, Artigos, Eventos, Ao Vivo, Vagas e Cursos. Desligada, a página some do menu, do rodapé, da página inicial, da busca e das páginas de tema/perfil, e o endereço mostra a página 404. Na API, visitantes recebem 404 (as listas voltam vazias); a equipe continua acessando tudo pelo painel. Nada é apagado |
| Modo de manutenção | Visitantes veem só o aviso (com a mensagem configurada) e a API responde 503. A equipe continua usando tudo. Login, recuperação de senha, cancelamento da newsletter e os arquivos enviados continuam acessíveis |

## Newsletter

**Painel → Newsletter** cria edições (assunto, texto de abertura e conteúdos escolhidos), mostra a prévia, envia um teste para você e depois envia para todos os inscritos ativos via SMTP. Cada e-mail tem um link individual de cancelamento (`/newsletter/cancelar`). O envio roda em segundo plano e a tela mostra enviados e falhas.

## Comentários

Exigem conta. A pessoa pode excluir os próprios comentários. **Painel → Comentários** lista tudo, com busca, e permite ocultar (some do site sem apagar) ou excluir. O e-mail de quem comenta nunca é público.

- **Respostas:** cada comentário pode ser respondido. As respostas ficam em um único nível, abaixo do comentário original; responder a uma resposta continua na mesma conversa. Excluir um comentário exclui as respostas.
- **Reações:** coração e joinha, um de cada por pessoa (clicar de novo desfaz). Seguem as mesmas chaves dos comentários.
- **Notificações:** quem tem um comentário respondido recebe uma notificação no sininho do cabeçalho (site e painel). O link leva direto à resposta, destacada. Responder a si mesmo não notifica. O sininho atualiza a cada minuto enquanto a aba está aberta.

## Vídeos (YouTube e Vimeo)

- Em artigos e notícias, o bloco **Vídeo** aceita um link do YouTube (`watch?v=`, `youtu.be`, `shorts`, `live`), do Vimeo ou um arquivo `.mp4`.
- Em eventos, a seção **Vídeos** do formulário aceita vários links, que aparecem na página do evento.
- O site mostra primeiro uma prévia leve (miniatura e botão de play). O player do YouTube, no domínio `youtube-nocookie.com`, só carrega quando a pessoa aperta play, então não há cookies do YouTube antes disso. Cada vídeo tem **Expandir** (janela grande) e **Abrir no YouTube**.

## Faixa “Agora”

A faixa que corre na página de Notícias é editada em **Painel → Faixa “Agora”** (permissão `ticker:manage`; editora, administrador e superadministrador). Cada texto pode ter link, período (início e fim) e ser desativado sem ser apagado. A ordem é ajustável. Os textos aparecem antes das últimas notícias; a opção "Mostrar também as últimas notícias" deixa a faixa só com os textos.

## Ao Vivo

`/ao-vivo` lista as transmissões no ar e as dos próximos 7 dias. A sala de cada evento (`/ao-vivo/:slug`) abre 15 minutos antes do início e se atualiza sozinha. Ela traz:

- o player (YouTube ou Vimeo tocam na própria página; Meet, Zoom e outros abrem em nova aba);
- a programação, com o item atual destacado;
- o **Chat**, separado dos comentários da página do evento. Ele começa fechado e só abre quando a organização ou um palestrante liga a chave "Chat aberto" na sala. Fechar mantém as mensagens à vista, mas impede novas. O chat não depende da chave de comentários em Configurações e, em transmissões só para inscritos, também é só para inscritos;
- os materiais (anexos) e quem fala;
- o certificado: quem organiza pode **liberar o QR Code** na sala, e os inscritos passam a ver o código e o QR para emitir.

Controlam a sala (chat e certificado): administradores, editores, quem criou o evento e os palestrantes cujo perfil está ligado à própria conta (`PUT /api/live/:id/controls`).

No formulário do evento, **Quem pode assistir** define se a transmissão é pública ou só para inscritos. Em uma transmissão privada, a API nunca entrega o link para quem não tem inscrição confirmada (nem em `/events`), e o código do certificado só chega a inscritos e à organização.

## Vagas

`/vagas` reúne estágios, bolsas, iniciação científica, monitorias, projetos e outras oportunidades. Cada vaga tem tipo, **nível procurado** (ensino médio, graduação, mestrado, doutorado, pós-doutorado), tags, local, bolsa, carga horária, prazo e link do edital. A lista filtra por nível, tipo e texto, e mostra primeiro as vagas com inscrições abertas.

Quem tem conta se inscreve na página da vaga com uma **mensagem para a pessoa responsável** (a vaga pode trazer uma pergunta para orientar o texto). O responsável recebe uma notificação, vê as inscrições em **Painel → Vagas** e muda a situação (recebida, em análise, aprovada, não selecionada); o candidato é notificado e acompanha tudo em "Minhas inscrições". Enquanto a vaga está aberta, o candidato pode cancelar e se inscrever de novo.

Publicam vagas os papéis com `opportunities:manage` (por padrão editora, administrador e superadministrador; ajustável em Equipe e permissões). Editores só alteram e avaliam as próprias vagas; administradores, todas. Rascunhos só aparecem para quem criou e para administradores.

## Cursos

`/cursos` reúne cursos com **aulas** (texto e vídeos do YouTube, Vimeo ou arquivo), cada uma com um **tempo mínimo**, e uma **prova final** opcional. Visitantes veem a ementa; o conteúdo das aulas e as questões só chegam a quem se inscreve (e nunca a alternativa correta nem a orientação de correção).

- **Tempo das aulas**: a página conta o tempo enquanto a aula está aberta e a aba visível, e envia a cada 15 s. O servidor só credita o tempo real decorrido desde a última atualização da inscrição, então várias abas ou requisições forjadas não aceleram o curso. Ao atingir o mínimo, a aula é concluída sozinha.
- **Prova**: liberada quando todas as aulas estão concluídas. Múltipla escolha é corrigida na hora; respostas por extenso ficam "em correção" e quem criou o curso recebe uma notificação e corrige em **Painel → Cursos → Alunos e provas** (nota por questão e comentário). Reprovado, o aluno pode tentar de novo.
- **Certificado**: com a nota mínima do curso (ou, sem prova, ao concluir as aulas) o certificado é emitido automaticamente. Aparece em "Meus certificados" junto com os de eventos e é verificável em `/certificados/verificar/<código>`. A carga horária é a configurada no curso ou o tempo mínimo das aulas.

Criam cursos os papéis com `courses:manage` (por padrão toda a equipe: colaborador, editor, administrador e superadministrador). Cada um altera e corrige só os próprios cursos; administradores, todos.

O seed traz três cursos de exemplo. Bancos criados antes recebem os cursos e as novas vagas de exemplo uma única vez, na próxima inicialização (`Settings.seedVersion`): se forem apagados depois, não voltam.

## Novas versões do site

Cada versão gera arquivos de página com nomes novos. Uma aba aberta antes da atualização, ao abrir uma página que ainda não tinha carregado, recarrega sozinha uma vez e continua na nova versão, em vez de mostrar erro. O `index.html` é servido sem cache. Se algo ainda falhar, aparece uma tela com "Recarregar" e "Ir para o início" no lugar do erro técnico.

## Desempenho

- As listas de artigos, notícias e eventos ficam em cache por 60 s no navegador e são buscadas uma vez só, mesmo que várias partes da página peçam ao mesmo tempo. O cache é limpo em qualquer alteração.
- Cards e miniaturas usam versões menores das imagens da NASA (`~medium` e `~small`) em vez da versão grande.
- A animação de estrelas da página inicial para quando sai da tela. A abertura animada aparece só na página inicial e ficou mais curta.
- O leitor de QR Code e o KaTeX carregam só quando são usados.

## Duplicar conteúdo

Artigos e notícias têm o botão **Duplicar**, que cria uma cópia em rascunho. Em eventos, **Duplicar (sem inscritos)** abre o formulário já preenchido: só o conteúdo é copiado (programação, palestrantes, local, apoiadores, anexos). Inscritos, presenças, certificados, visualizações e comentários ficam no original, e a API ignora esses campos mesmo que sejam enviados.

## Cookies e documentos legais

- O site não usa cookies de publicidade nem rastreadores. O aviso de cookies separa **necessários** (login), **preferências** (tema) e **estatísticas** (contagem anônima de visualizações); os opcionais só funcionam depois de aceitos. O link "Preferências de cookies" no rodapé reabre a escolha.
- `/privacidade` e `/termos` descrevem o que a plataforma realmente faz e usam os e-mails de Configurações. Revise os textos com o jurídico da instituição antes de publicar.
- A verificação pública de certificados mostra só o que está impresso (nome, evento, data, carga horária), nunca o e-mail do participante.

## Números do site

Os números da página inicial e a linha "Números do site" do dashboard vêm da mesma consulta (`GET /stats/public`):

- **Artigos publicados**: artigos no ar.
- **Eventos realizados**: eventos já encerrados.
- **Pessoas alcançadas**: e-mails distintos entre contas ativas, inscritos na newsletter e participantes de eventos.
- **Conteúdos disponíveis**: artigos e notícias no ar, eventos e itens da biblioteca.

As visualizações são contadas por dia (uma por pessoa e conteúdo a cada 30 minutos). As tendências dos cartões comparam os últimos 30 dias com os 30 anteriores.

## Endpoints (`/api`)

| Área | Rotas |
|---|---|
| Auth | `POST /auth/login`, `POST /auth/register` (senha + confirmação), `POST /auth/verify-email`, `POST /auth/resend-verification`, `POST /auth/forgot-password`, `POST /auth/reset-password`, `POST /auth/change-password`, `GET /auth/me` |
| Perfis públicos | CRUD em `/authors` (autores e palestrantes; página `/perfis/:slug`) |
| Conteúdo | CRUD em `/articles`, `/news`, `/events`, `/media`, `/supporters`, `/categories`, `/authors` (filtros `q`, `topic`, `level`, `createdById`) |
| Página inicial | `GET/PUT /home/carousel` — artigos e ordem do carrossel (admin) |
| Temas | CRUD em `/topics`, `PUT /topics/reorder`, `GET/PUT /topics/:slug/content` (associa artigos, notícias e eventos) |
| Níveis | CRUD em `/levels` (cor hex). Excluir um nível o remove dos conteúdos |
| Inscrições | `GET/POST /events/:id/registrations`, `GET /registrations/mine`, `POST /registrations/:id/cancel`, `PATCH /registrations/:id/attended` |
| Certificados | `POST /events/:id/certificates/config`, `GET /events/:id/certificates`, `POST /events/:id/certificates/issue-attended`, `POST /certificates/claim` (código ou QR), `POST /certificates/issue`, `GET /certificates/mine`, `GET /certificates/verify/:code`, `DELETE /certificates/:id` |
| Usuários | `/users` (CRUD com guarda de papéis; `POST` cria a conta e envia convite), `POST /users/:id/send-password-reset`, `GET /users/:id/registrations` |
| Permissões | `GET /features/mine`, `GET /features`, `PUT /features/roles/:role` |
| Comentários | `GET /comments?type&id` (conversas com respostas e reações), `POST /comments` (`replyTo` para responder), `POST /comments/:id/reactions` (`heart` ou `like`), `GET /comments/moderation`, `PATCH /comments/:id`, `DELETE /comments/:id` |
| Notificações | `GET /notifications`, `POST /notifications/read` (`ids` opcionais), `DELETE /notifications/:id` |
| Faixa “Agora” | `GET /ticker` (público), `GET /ticker/all`, `POST /ticker`, `PATCH /ticker/:id`, `DELETE /ticker/:id`, `PUT /ticker/order`, `PUT /ticker/options` |
| Ao Vivo | `GET /live`, `GET /live/:idOuSlug` (link da transmissão e certificado conforme a inscrição) |
| Vagas | `/opportunities` (CRUD; `GET /:idOuSlug`), `POST /opportunities/:id/applications` (inscrição com `message`), `GET /opportunities/:id/applications`, `GET /opportunities/applications/mine`, `PATCH /opportunities/applications/:id` (`status`), `POST /opportunities/applications/:id/withdraw` |
| Cursos | `/courses` (CRUD; `GET /:idOuSlug` traz `me` com inscrição, tentativas e certificado), `POST /courses/:id/enroll`, `POST /courses/:id/withdraw`, `POST /courses/:id/lessons/:aula/progress` (`seconds`), `POST /courses/:id/exam` (`answers`), `POST /courses/:id/certificate`, `GET /courses/enrollments/mine`, `GET /courses/:id/enrollments`, `PATCH /courses/attempts/:id` (`grades`, `feedback`) |
| Newsletter | `POST /newsletter`, `POST /newsletter/unsubscribe`, CRUD em `/newsletter/campaigns`, `GET …/:id/preview`, `POST …/:id/test`, `POST …/:id/send`, `/subscribers` |
| Arquivos | `POST /uploads` (corpo binário, cabeçalho `X-File-Name`), `GET /uploads/:id` (aceita Range), `DELETE /uploads/:id` |
| Estatísticas | `GET /stats/public`, `GET /stats/dashboard`, `POST /views` |
| Outros | `/settings`, `GET /health` |

## Contas, e-mail e senhas

- **Cadastro:** senha (mín. 8 caracteres) digitada duas vezes. O campo de e-mail tem máscara: minúsculas, sem espaços nem acentos e um único `@`. A API confere o formato `nome@dominio.tld`.
- **Confirmação de e-mail:** depois do cadastro, a pessoa recebe um código de 6 dígitos, válido por 30 minutos, com até 5 tentativas e reenvio a cada 60 s. Com `EMAIL_VERIFICATION_REQUIRED=true`, o login só funciona depois de confirmar o e-mail.
- **Esqueci minha senha** (`/esqueci-senha`): envia por e-mail uma senha temporária aleatória, válida por 1 hora, e o link `/redefinir-senha`. Nessa página a pessoa informa a senha temporária e a nova senha duas vezes. A senha antiga continua valendo até a troca. Entrar pela tela de login com a senha temporária leva à redefinição. A resposta é a mesma para e-mails cadastrados ou não.
- **Administração:** admin e superadmin criam contas, com convite contendo uma senha temporária, alteram nome e e-mail e enviam redefinição de senha. Contas da equipe só são geridas pelo superadmin.
- **Foto de perfil:** em **Meu perfil**. A imagem é recortada em 256×256 no navegador e guardada no banco (até 400 KB).
- **Autores e palestrantes são usuários** marcados com as categorias “Autor” e “Palestrante” em **Painel → Usuários** (abas Autores/Palestrantes). Quem ainda não tem conta ganha um usuário “só perfil”, sem senha, que pode ser assumido depois por e-mail. Cada palestrante de evento aponta para um usuário.

### SMTP

Sem `SMTP_HOST`, os e-mails só aparecem no log da API. No Docker local (`MAIL_PREVIEW=1`, `NODE_ENV=development`) eles também aparecem na tela como **"E-mail simulado"**, para testar. Em produção isso nunca acontece. Para enviar de verdade, preencha no `.env`:

```env
APP_URL=https://seu-site
SMTP_HOST=smtp.exemplo.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=usuario
SMTP_PASS=senha
MAIL_FROM=SingularII <no-reply@seu-dominio>
EMAIL_VERIFICATION_REQUIRED=true
NODE_ENV=production
```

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
- Eventos, artigos e notícias têm uma seção **Downloads (anexos)** no painel. Os arquivos (até `UPLOAD_MAX_MB`, padrão 200 MB) vão para o servidor: ficam em disco (`UPLOAD_DIR`, no Docker o volume `uploads`) com um registro na tabela `StoredFile`. HTML, SVG e scripts enviados são sempre baixados, nunca abertos como página.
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
