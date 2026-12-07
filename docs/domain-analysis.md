# Análise de domínio (DDD estratégico): course-platform

Data: 2026-12-05. Feita por três agentes que leram em paralelo (1) `main/telegram`, `main/import` e `main/structure`; (2) `main/db`, `main/media`, `progress`, `ipc`, `index`, `shared` e `preload`; (3) o renderer, o PRD, a spec e o plano. Os pontos principais foram conferidos no código. Caminhos relativos a `src/`.

## Resumo

O produto pega um chat ou canal do Telegram e devolve um **curso**: módulos, seções e aulas na ordem certa, com retomada exata e streaming sem baixar tudo. O diferencial está em dois lugares: **inferir a estrutura** a partir de mensagens bagunçadas e **assistir com retomada**. O resto é suporte ou genérico.

O núcleo (`main/structure`) está bem isolado: não importa nada do Telegram, do banco nem da importação. Os problemas estão nas bordas:

- o vocabulário do Telegram (peer, accessHash, messageId, FLOOD) chega até o contrato compartilhado e ao renderer;
- `library-store.ts` e `ipc.ts` concentram assuntos demais;
- algumas regras de domínio estão em código de infraestrutura ou no renderer.

## Antes de tudo: o que são subdomínios e contextos

São duas ideias do DDD (Domain-Driven Design) que parecem iguais, mas olham para lados diferentes.

**Subdomínio** é uma parte do **problema de negócio**. Ele existe mesmo que não haja uma linha de código. "O aluno precisa saber onde parou" é um subdomínio (Aprendizado). "Alguém tem de falar com o Telegram" é outro. Cada um é classificado pelo valor que traz:

- **Core:** o motivo de o produto existir; o que ninguém faz igual. Aqui fica o melhor esforço e o código mais bem testado.
- **Supporting:** necessário e específico deste produto, mas não é o diferencial.
- **Generic:** problema já resolvido por aí (login, retry, cofre de senhas). Dá para usar uma biblioteca e não inventar nada.

**Bounded context** (contexto delimitado) é uma parte da **solução**: um pedaço do código com uma fronteira clara, dentro do qual cada palavra tem **um único significado**. A fronteira é, antes de tudo, de **linguagem**. Os módulos e as pastas vêm depois.

Exemplo concreto deste projeto. A palavra **"aula"** quer dizer coisas diferentes conforme o lugar:

| Onde | O que "aula" significa | O que importa sobre ela |
| --- | --- | --- |
| Importação e estrutura | uma mensagem de vídeo que ganhou número e título | legenda, código `#F12`, posição no guia |
| Catálogo | um item da árvore do curso | módulo, ordem, título |
| Aprendizado | algo que o aluno começou ou terminou | posição em segundos, concluída ou não |
| Reprodução | um arquivo para tocar | tamanho, mime, blocos no cache |
| Telegram | uma `Message` com `media` | peer, messageId, accessHash |

Hoje essas cinco visões moram juntas em `shared/types.ts`, e por isso o `LessonPlayback` acaba levando o `accessHash` do Telegram até a tela do player. Com contextos separados, cada um tem o seu modelo de "aula" com só o que precisa, e eles se comunicam por um **id** e por contratos pequenos.

Na prática, um contexto aqui é **uma pasta em `src/main/` com uma porta de entrada (funções e tipos exportados)**. Os outros contextos só usam essa porta e não mexem nas tabelas nem nas classes internas. Não é microsserviço nem deploy separado: o app continua um só.

**Como os contextos se relacionam.** Os nomes usados mais adiante:

- **ACL (camada anticorrupção):** um contexto traduz o modelo de um sistema externo para o seu próprio, assim o modelo de fora não "contamina" o resto. O contexto Telegram é a ACL do app.
- **Customer/Supplier:** um contexto (cliente) depende do que outro (fornecedor) oferece, e o fornecedor leva as necessidades dele em conta.
- **Open Host / Published Language:** um contexto publica um contrato estável e documentado para quem quiser consumir, por exemplo o `AppApi` que o renderer usa.
- **Shared Kernel:** um pedaço de modelo que dois contextos compartilham de propósito. Deve ser pequeno, porque mudá-lo afeta os dois lados.

```mermaid
flowchart LR
  subgraph Problema["Problema (subdomínios)"]
    direction TB
    C1["Core<br/>Estrutura do curso<br/>Aprendizado"]
    S1["Supporting<br/>Importação · Catálogo<br/>Reprodução"]
    G1["Generic<br/>Telegram · Conta<br/>Plataforma"]
  end
  subgraph Solucao["Solução (bounded contexts)"]
    direction TB
    BC1[CourseStructureContext]
    BC2[LearningContext]
    BC3[ImportContext]
    BC4[CatalogContext]
    BC5[PlaybackContext]
    BC6[TelegramContext]
    BC7[IdentityContext]
  end
  C1 --> BC1 & BC2
  S1 --> BC3 & BC4 & BC5
  G1 --> BC6 & BC7
```

O ideal é **um subdomínio para um contexto**, e é quase o que este projeto permite. A exceção é Plataforma desktop (IPC, janela, startup): não é contexto de negócio, é a "cola" que liga tudo.

## Mapa de subdomínios

| Subdomínio | Tipo | Código atual | Coesão |
| --- | --- | --- | --- |
| Estrutura do curso (inferência) | **Core** | `main/structure/*` (classify, guide, caption, normalize) | 8/10 ✅ |
| Aprendizado (progresso e retomada) | **Core** | `main/progress.ts`, parte de `db/library-store.ts`, `renderer/progress-view.ts`, `lib/progress-saver.ts` | 6/10 ⚠️ |
| Importação | Supporting | `main/import/*`, `renderer/import-job.ts`, telas ChatPicker e ImportPreview | 6/10 ⚠️ |
| Biblioteca (catálogo) | Supporting | `db/library-store.ts`, `db/migrations.ts`, telas Library e Course | 5/10 ⚠️ |
| Reprodução e cache de mídia | Supporting | `main/media/*` (block-cache, media-server, lesson-media), tela Player | 6/10 ⚠️ |
| Acesso ao Telegram | Generic | `main/telegram/*` (gateway, gramjs-gateway, connection, retry) | 7/10 ✅ |
| Conta e credenciais | Generic | `telegram/secrets.ts`, `secure-storage.ts`, telas Setup e Login | 7/10 ✅ |
| Plataforma desktop | Generic | `index.ts`, `startup.ts`, `navigation.ts`, `paths.ts`, `ipc.ts`, `preload` | 4/10 ❌ |
| Configurações | Generic | tabela `settings`, `getSetting` e `setSetting` no store | 3/10 ❌ |
| Organização manual | Core | `CourseOrganizer` em `modules/catalog` (renomear, mover, criar e apagar módulo); marcas `title_locked` e `position_locked` gravadas, ainda não lidas | n/a |
| Sincronização de aulas novas | Core (futuro) | ainda não existe; `last_synced_message_id` já está no schema | n/a |
| Materiais | Supporting | `modules/materials` (pacotes, extração de zip, regra de ligação), tabelas `material_packages` e `material_files`; a `materials` segue no catálogo | n/a |

Por que o progresso é Core: o PRD mede o sucesso por "concluir o primeiro módulo" e põe o medo de "perder onde parou" no centro do problema. A regra de conclusão a 90% e a de retomada a 98% (`progress.ts`) são do produto, não técnicas.

## Bounded contexts sugeridos

Cada contexto abaixo segue o mesmo roteiro: **o que é** em uma frase, **a pergunta** a que ele responde, **por que fica separado**, **o que contém**, **a linguagem** dele e **como conversa** com os outros.

### 1. CourseStructureContext: estrutura do curso (Core)

**O que é:** o "cérebro" que olha uma pilha de mensagens do Telegram e diz "isto é o módulo 3, seção 3.1, aula 12".

**Pergunta que responde:** *dada esta lista de mensagens, qual é a árvore do curso?*

**Por que é separado:** é o diferencial do produto e a parte mais difícil de acertar. É também a que mais vai mudar, com novos formatos de guia e de legenda. Isolado, dá para testar só com dados (mensagens de exemplo na entrada, árvore na saída), sem Telegram, banco nem Electron. **Hoje já está quase assim**: `structure/` não importa nada de fora.

**Contém:** `structure/*` (classify, guide, caption, normalize). Também a poda de módulos vazios, que hoje está em `import/import-service.ts:21-24`.

**Linguagem:** Guia (mensagem-índice com `=` para seções e `#F123` para aulas), Legenda (`#F12 3.1 - Título`), Estratégia (`guide | captions | chronological`), Módulo e Seção (nós por profundidade), Aula avulsa, Rascunho classificado.

**Como conversa:** é uma **função pura**. Recebe `RawMessage[]` (já traduzidas pelo contexto Telegram) e devolve `ClassifiedCourse`. Quem a chama é a Importação. Não conhece nenhum outro contexto.

### 2. LearningContext: aprendizado, progresso e retomada (Core)

**O que é:** tudo o que diz respeito ao **aluno** em relação a uma aula: onde parou, se terminou, qual é a próxima.

**Pergunta que responde:** *onde eu parei e o que vem agora?*

**Por que é separado:** o PRD mede o sucesso por "terminar o primeiro módulo", e o medo central do usuário é "perder onde parou". As regras são de produto, não técnicas: conclui a 90%, nunca "desconclui", volta ao zero se reabrir depois de 98%, salva a cada 5 s. Hoje essas regras estão espalhadas por `progress.ts`, `library-store.ts` (`saveProgress`, `readingOrder`), `renderer/progress-view.ts` e `lib/progress-saver.ts`. Juntá-las num lugar evita que o main e a tela discordem.

**Contém:** `progress.ts` (applyProgress, resumeAt), a tabela `progress`, a regra de próxima aula, o intervalo de salvamento e o estado exibido da aula ("não vista", "em andamento", "concluída").

**Linguagem:** Posição, Retomar, Concluída, Assistido, Continuar, Próxima aula, Velocidade do curso.

**Como conversa:** é **cliente** do Catálogo (Customer/Supplier): precisa dos ids e da ordem das aulas, mas não altera a árvore. Publica para o renderer o estado de progresso já calculado, e a tela só mostra.

### 3. ImportContext: importação (Supporting)

**O que é:** o **fluxo** de trazer um chat para dentro do app: escolher, analisar, mostrar a prévia, confirmar ou cancelar.

**Pergunta que responde:** *em que etapa está a importação deste chat e o que acontece se eu cancelar?*

**Por que é separado:** é um processo com estado (rascunho em memória, análise em andamento, cancelamento, "já importado"), diferente de "classificar mensagens" (Structure) e de "guardar o curso" (Catálogo). Ele **orquestra** os dois. Hoje parte desse estado está no renderer (`import-job.ts`), o que cria corridas entre a tela e o main.

**Contém:** `ImportService`, `LatestOnly`, o ciclo de vida do rascunho e a regra `ALREADY_IMPORTED`.

**Linguagem:** Chat escolhido, Análise, Rascunho (draftId), Prévia, Importar, Cancelar análise.

**Como conversa:** pede as mensagens ao **Telegram** pela porta `TelegramGateway`, passa-as ao **Structure** e entrega o curso pronto ao **Catálogo**.

### 4. CatalogContext: biblioteca (Supporting)

**O que é:** a **estante** de cursos: quais cursos existem, como cada um está organizado e em que ordem.

**Pergunta que responde:** *quais cursos eu tenho e como cada um está organizado?*

**Por que é separado:** é o "registro oficial" que os outros consultam. O Learning precisa saber a ordem das aulas, o Playback precisa saber qual arquivo tocar. Mas nenhum deles deveria mexer nas tabelas `nodes` e `lessons`. Hoje tudo isso está no `LibraryStore`, junto com progresso, cache e configurações.

**Contém:** as tabelas `courses`, `nodes`, `lessons` e `materials`; `saveImportedCourse`, `listCourses` e `getCourseTree`.

**Linguagem:** Curso, Card, Árvore, Módulo, Seção, Aula.

**Como conversa:** é **fornecedor** (Open Host) para Learning e Playback. Guarda a referência do Telegram (`peer_json`, `message_id`) como um dado opaco e não a interpreta.

### 5. PlaybackContext: reprodução e cache de mídia (Supporting)

**O que é:** a parte que faz o vídeo **tocar** sem baixar o arquivo inteiro.

**Pergunta que responde:** *como entrego os bytes desta aula ao player, rápido e sem encher o disco?*

**Por que é separado:** é engenharia pesada e autocontida: blocos de 1 MiB, cache LRU com limite, servidor HTTP local com Range e token, exportação para player externo e tratamento de falha de vídeo. Muda por motivos técnicos (desempenho, formatos), não por regra de curso.

**Contém:** `BlockCache`, `MediaServer`, `lessonResolver`, `LessonExports`, a tabela `cache_entries`, o limite de cache e a classificação da falha de vídeo (hoje com regex no `Player.tsx`).

**Linguagem:** Bloco, Cache, Limite de cache, Stream, Exportar, Formato não suportado.

**Como conversa:** lê o arquivo pela porta `MediaHandle` do **Telegram** e pergunta ao **Catálogo** qual mensagem corresponde a cada aula. Para o renderer entrega só uma URL.

### 6. TelegramContext: acesso ao Telegram (Generic, ACL)

**O que é:** o **tradutor** entre o mundo do Telegram/GramJS e o mundo do app.

**Pergunta que responde:** *como pego mensagens e arquivos do Telegram sem que o resto do app saiba que é o Telegram?*

**Por que é separado:** o Telegram tem um modelo próprio (peer, accessHash, FLOOD_WAIT, FILE_REFERENCE_EXPIRED, mensagens de serviço) e uma biblioteca com detalhes internos frágeis. Se esse vocabulário se espalhar, trocar ou atualizar o GramJS mexe no app inteiro. Por isso este contexto é uma **ACL** (camada anticorrupção): tudo entra aqui e sai já traduzido. Hoje os tipos `Api.*` ficam contidos, mas vazam strings de erro (`'FLOOD'`) e o `PeerRef` com `accessHash`.

**Contém:** `gateway.ts` (a porta), `gramjs-gateway.ts` (o adaptador), `connection.ts` (watchdog e reconexão) e `retry.ts`.

**Linguagem interna:** Peer, Message, Media, FloodWait. **Linguagem publicada:** `RawMessage`, `ChatSummary`, `MediaHandle`.

### 7. IdentityContext: conta e sessão (Generic)

**O que é:** quem está logado e como a sessão é guardada com segurança.

**Pergunta que responde:** *o usuário está autenticado? Qual é o próximo passo do login?*

**Por que é separado:** credenciais, código por SMS, senha 2FA e cofre do sistema são assunto de segurança, com regras próprias (sem cofre, a sessão não é gravada; quando a sessão expira, os cursos são mantidos). Hoje essas regras estão divididas entre o watchdog (`connection.ts:65-87`) e a tela de login (`Login.tsx` conhece `NO_SECRET_STORE`).

**Contém:** secrets, secure-storage, o fluxo de auth (status, sendCode, signIn, checkPassword) e a política de sessão.

**Linguagem:** Credenciais, Sessão, Código, Senha (2FA), Sessão expirada.

**Como conversa:** entrega a sessão ao **Telegram** e publica ao renderer o próximo passo do login, em vez de códigos de erro crus.

### E o `shared/`? (Published Language, hoje um Shared Kernel grande demais)

`shared/` é a **fronteira com o renderer**: o único lugar que a tela enxerga. Deveria conter só o **contrato publicado**: `AppApi`, os DTOs de tela e os códigos de erro de domínio.

Hoje `shared/types.ts` também guarda os tipos de ingestão (`RawMessage`, `PeerRef`), os de rascunho (`DraftNode`) e os de cache (`CacheEntry` com `Uint8Array`). Por isso a tela "sabe" coisas do Telegram. A sugestão é devolver esses tipos aos contextos donos.

## Mapa de contextos

Como ler: cada caixa é um contexto. A seta aponta de quem **usa** para quem **fornece**, e o rótulo diz o que passa por ela e o padrão de integração.

```mermaid
flowchart TB
  TG[("Telegram API<br/>(externo)")]
  UI["Renderer (React)"]

  subgraph core["Core"]
    STR["CourseStructureContext<br/><i>mensagens → árvore</i>"]
    LRN["LearningContext<br/><i>onde parei, o que vem agora</i>"]
  end

  subgraph supporting["Supporting"]
    IMP["ImportContext<br/><i>fluxo de importar</i>"]
    CAT["CatalogContext<br/><i>estante de cursos</i>"]
    PLY["PlaybackContext<br/><i>tocar sem baixar tudo</i>"]
  end

  subgraph generic["Generic"]
    TEL["TelegramContext<br/><i>tradutor (ACL)</i>"]
    IDN["IdentityContext<br/><i>conta e sessão</i>"]
  end

  TEL -- "ACL: traduz GramJS" --> TG
  TEL -- "usa sessão" --> IDN
  IMP -- "lê RawMessage<br/>(Published Language)" --> TEL
  IMP -- "classifica<br/>(função pura)" --> STR
  IMP -- "salva curso<br/>(Customer/Supplier)" --> CAT
  LRN -- "ids e ordem das aulas<br/>(Customer/Supplier)" --> CAT
  PLY -- "qual mensagem tocar<br/>(Open Host)" --> CAT
  PLY -- "bytes via MediaHandle" --> TEL

  UI -. "IPC: AppApi + DTOs<br/>(Published Language)" .-> IMP & CAT & LRN & PLY & IDN

  classDef coreS fill:#fde68a,stroke:#b45309,color:#000
  classDef supS fill:#bfdbfe,stroke:#1d4ed8,color:#000
  classDef genS fill:#e5e7eb,stroke:#4b5563,color:#000
  class STR,LRN coreS
  class IMP,CAT,PLY supS
  class TEL,IDN genS
```

### Exemplo: o caminho de "importar um chat"

```mermaid
sequenceDiagram
  actor U as Usuário
  participant UI as Renderer
  participant IMP as Import
  participant TEL as Telegram (ACL)
  participant STR as Structure
  participant CAT as Catalog

  U->>UI: escolhe o chat
  UI->>IMP: analyze(chat)
  IMP->>TEL: lê mensagens
  TEL-->>IMP: RawMessage[] (já traduzidas)
  IMP->>STR: classify(mensagens)
  STR-->>IMP: ClassifiedCourse
  IMP-->>UI: prévia (draftId, contagens)
  U->>UI: Importar
  UI->>IMP: save(draftId)
  IMP->>CAT: saveImportedCourse
  CAT-->>UI: curso na biblioteca
```

### Exemplo: o caminho de "continuar uma aula"

```mermaid
sequenceDiagram
  actor U as Usuário
  participant UI as Renderer (Player)
  participant LRN as Learning
  participant CAT as Catalog
  participant PLY as Playback
  participant TEL as Telegram (ACL)

  U->>UI: Continuar
  UI->>LRN: open(lessonId)
  LRN->>CAT: aula + próxima aula
  LRN->>PLY: URL de stream da aula
  PLY-->>LRN: http://127.0.0.1/... (token)
  LRN-->>UI: url + startAtSec + próxima
  UI->>PLY: GET Range (bytes)
  PLY->>TEL: blocos de 1 MiB (se não estão no cache)
  loop a cada 5 s
    UI->>LRN: saveProgress(posição)
  end
```

Repare que nos dois fluxos o renderer **nunca** vê `peer`, `accessHash` ou `messageId`. É esse o objetivo da fronteira. Hoje isso ainda não acontece no `player:open` (problema 1 abaixo).

## Matriz de coesão entre contextos

| A | B | Coesão | Problema | Recomendação |
| --- | --- | --- | --- | --- |
| Shared (contrato) | Telegram | 2/10 | ❌ `shared/api.ts:1` importa `ChatSummary` de `main/telegram/gateway` | Definir um `ChatOption` próprio em `shared` e traduzir no main |
| Renderer | Telegram | 2/10 | ❌ `LessonPlayback.peer` (com `accessHash`) e `messageId` vão ao renderer (`types.ts:97-105`); `errors/messages.ts` mapeia mais de 40 códigos do Telegram | Id opaco da aula; o main traduz os erros para códigos de domínio (`SESSION_LOST`, `OFFLINE`, `TELEGRAM_BUSY`) |
| Catalog | Learning | 5/10 | ⚠️ `saveProgress`, `readingOrder` e a regra de próxima aula vivem em `library-store.ts` | Separar o `ProgressRepository` e um serviço de Learning |
| Catalog | Playback | 4/10 | ❌ o índice de cache (`cache_entries`) e as settings estão no mesmo store; `BlockCache` importa o `LibraryStore` concreto | Criar `CacheIndexRepository` e `SettingsRepository` como portas |
| Import | Structure | 7/10 | ⚠️ a poda de módulos vazios (`import-service.ts:21-24`) é regra de estrutura | Mover para `structure/` |
| Telegram | Structure | 6/10 | ⚠️ a regra "vídeo, então aula" aparece em `gramjs-gateway.ts:53-56` e em `classify.ts:20` | A ACL só traduz o tipo de mídia; quem decide se é aula é o Structure |
| Import (main) | Import (renderer) | 5/10 | ⚠️ o ciclo do rascunho (cancelamento, descarte, corrida) está em `renderer/import-job.ts` | Uma `ImportSession` no main, e o renderer só envia comandos |
| Identity | Telegram | 5/10 | ⚠️ a política de auth fica no watchdog (`connection.ts:65-87`); `Login.tsx` conhece `NO_SECRET_STORE` | O main devolve o próximo passo do login |

## Problemas detectados

### Prioridade alta

1. **Identidade do Telegram vazando para o renderer.** `LessonPlayback` leva `peer: PeerRef` (com `accessHash`) e `messageId` (`shared/types.ts:97-105`). O renderer só precisa de `lessonId` e da URL do stream. Isso fere a ACL e expõe um dado sensível sem necessidade.
2. **Inversão de dependência em `shared`.** `shared/api.ts:1` importa de `main/telegram/gateway`, e `shared/errors.ts:8` conhece a string `'FLOOD'` do GramJS. O contrato publicado depende da infraestrutura.
3. **`db/library-store.ts` como god object (cerca de 380 linhas).** Mistura catálogo, progresso e regra de conclusão, regra de próxima aula, índice de cache, settings e plumbing SQL. Divisão sugerida: `CatalogRepository`, `ProgressRepository`, `CacheIndexRepository` e `SettingsRepository`.
4. **Erros de infraestrutura como contrato da UI.** `renderer/src/errors/messages.ts` decide texto e ação para códigos do Telegram (`AUTH_KEY_*`, `PHONE_CODE_*`, `FLOOD_WAIT`...). O `Player.tsx` (`failureOf`) aplica regex sobre a mensagem do Chromium. O main deveria publicar códigos de domínio com a ação recomendada.

### Prioridade média

5. **`ipc.ts` orquestra em vez de só rotear.** Valida velocidade (`INVALID_SPEED`), orquestra o cache no `player:open`, cria seu próprio `lessonResolver` (outra instância nasce em `index.ts`) e chama `connection.gateway` direto para auth.
6. **Regra de estrutura dentro da importação.** A poda de módulos vazios fica em `import-service.ts:21-24`, e as contagens do resumo dependem dela.
7. **Ciclo de vida do rascunho no renderer.** `import-job.ts` controla o cancelamento idempotente e o descarte. Como o rascunho vive no main, quem deve controlar o ciclo é o main.
8. **Duas fontes de verdade para o limite de cache.** `index.ts:20` (`CACHE_LIMIT_BYTES`) e `block-cache.ts:17` (`DEFAULT_LIMIT`) têm o mesmo valor, 5368709120.
9. **`gramjs-gateway.ts` com seis assuntos.** Ciclo de vida do cliente, acesso a campos privados do GramJS, login, tradução para o domínio, download por blocos e contagem de bytes. Separar ao menos `TelegramAuth`, `TelegramReader` (tradução) e `TelegramFiles` (download).
10. **Integridade do banco só na aplicação.** Nenhuma `FOREIGN KEY` e nenhum `UNIQUE(course_id, message_id)` em `migrations.ts`. Vai pesar no Plano 2, a sincronização.

### Prioridade baixa (linguagem)

11. **Grupo com dois nomes:** `PeerRef.kind = 'channel' | 'chat'` contra `ChatSummary.kind = 'channel' | 'group'`.
12. **"Lesson" com quatro formas:** `DraftLesson`, `LessonView`, `LessonPlayback` e a linha `lessons`. Aceitável se cada uma ficar no seu contexto. Hoje todas moram em `shared/types.ts`.
13. **"completed" com tipos diferentes:** número (contagem) em `NodeView` e booleano em `LessonView`. Sugestão: `completedCount` no nó.
14. **"Onde retomar" com três nomes:** `positionSec`, `startAtSec` e `resume.positionSec`, com ajuste em dois pontos.
15. **"Cache" com três sentidos:** cache de blocos, limite em settings e cópia temporária de exportação.
16. **Campos de nível mortos e divergentes:** `GuideNode.level` e `PathSegment.level` contam níveis de formas diferentes, e o `classify` não usa nenhum dos dois.
17. **Docs e código com nomes diferentes:**

    | Spec | Código |
    | --- | --- |
    | Revisão | Prévia |
    | Salvar | Importar |
    | Em andamento N% | N% assistido |
    | (não existe) | Organização (guia, legendas, cronológica) |

    Fixar um glossário.
18. **Colunas escritas e nunca lidas:** `lessons.status`, `lessons.classified_by`, `courses.last_synced_message_id` e a tabela `materials` (esta, desde o módulo `materials`, é lida pelo catálogo). Estão reservadas para os Planos 2 e 4. Vale documentar isso no schema.

## Glossário proposto (linguagem ubíqua)

| Termo | Contexto | Definição |
| --- | --- | --- |
| Chat | Import / Telegram | Canal ou grupo do Telegram que pode virar curso |
| Rascunho | Import | Curso classificado, ainda não salvo, só em memória |
| Guia | Structure | Mensagem-índice do chat que descreve módulos e aulas |
| Estratégia | Structure | Como a estrutura foi inferida: guia, legendas ou cronológica |
| Curso | Catalog | Chat importado e organizado em módulos e aulas |
| Módulo / Seção | Catalog | Nó da árvore (raiz / filho) |
| Aula | Catalog | Vídeo do curso, numa posição da árvore |
| Posição | Learning | Segundo onde o aluno parou |
| Concluída | Learning | Aula assistida até 90% ou marcada manualmente; não volta atrás |
| Retomar | Learning | Abrir na posição salva (volta a 0 se concluída e passou de 98%) |
| Bloco | Playback | Fatia de 1 MiB do arquivo de vídeo guardada no cache |
| Sessão | Identity | Login no Telegram, cifrado no cofre do sistema |

## Ordem sugerida de refatoração

1. Limpar `shared`: tirar o import de `main/telegram`, a string `'FLOOD'`, e `peer`/`messageId` do `LessonPlayback`. Barato e fecha a ACL.
2. Dividir o `LibraryStore` em repositórios por contexto.
3. Mover a poda para `structure/` e a regra "vídeo, então aula" para um só lugar.
4. Publicar erros de domínio com ação; reduzir `errors/messages.ts` a textos.
5. Mover o ciclo do rascunho e o estado de progresso para o main.
6. Antes do Plano 2: FKs, `UNIQUE(course_id, message_id)` e uma fronteira explícita entre a estrutura automática e a organização do usuário.
