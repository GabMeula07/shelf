# Foto do chat e extras fora do curso — Plano de implementação

> **Para quem executa:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Passos usam checkbox (`- [ ]`).

**Meta:** mostrar a foto do chat nos cards (seletor, importação, biblioteca) e deixar fora do curso os vídeos de propaganda do fim do chat, com aviso para incluir.

**Arquitetura:** `classify` separa `extras` (cauda sem `#F` depois da última aula do guia). `ImportService` expõe extras e foto na análise e grava a foto em disco (`CoverStore`) com o curso. A biblioteca lê a foto como data URL. O seletor pede fotos sob demanda por IPC.

**Stack:** Electron + React, `node:sqlite`, GramJS, vitest.

**Spec:** `docs/superpowers/specs/2026-12-06-capa-e-extras-design.md`

## Restrições globais

- Textos de UI em português, no estilo das telas atuais. Código e comentários seguem o idioma do arquivo.
- Tipos IPC em `src/shared/api.ts` e `src/shared/types.ts`; preload só repassa (`invoke`).
- Migrações: só acrescentar ao fim de `MIGRATIONS`; nunca editar as existentes.
- Chamadas ao Telegram usam `withFloodWait`. Falha ao buscar foto nunca falha importação nem listagem (resulta em `null`).
- Sem coautoria do Claude nem rodapé "Generated with Claude Code" em commits. Não mexer em `package.json`.
- Verificação: `npm test`, `npm run typecheck`, `npm run lint`.

## Foco de revisão

- Guia sem nenhuma aula sua listada (só legendas): não há `lastListed`; nada vira extra.
- Vídeo sem `#F` *antes* da última aula do guia: continua como hoje (por legenda ou sem módulo).
- Chat só com extras e nenhuma aula: continua `NO_VIDEOS`.
- Foto vazia (`Buffer` de 0 bytes) ou erro do Telegram: `null`, capa gerada.
- Cursos antigos sem foto: tentativa registrada uma vez, não repete a cada abertura.

---

### Task 1: `classify` separa extras

**Arquivos:**
- Modificar: `src/main/modules/course-structure/types.ts`, `src/main/modules/course-structure/classify.ts`
- Teste: `tests/main/modules/course-structure/classify.test.ts`

**Interfaces:**
- Produz: `ClassifiedCourse.extras: DraftLesson[]` (ordenado por `messageId`; sempre presente, `[]` fora do caso). Aula dentro de `extras` mantém `classifiedBy: 'chronological'`.

- [ ] **Passo 1: testes que falham** (no `describe('classify')`)
  - `'sets aside uncoded videos after the last guide lesson as extras'`: `classify([textMsg(1, GUIDE_EXEMPLO), video(10, CAP_F001), video(11, CAP_F058), video(20, 'Black Friday 11.11 Liberada\n= Plataforma organizada')])` → `extras.map(l => l.messageId)` é `[20]`; nenhum nó tem título `'Plataforma organizada'` e `unassigned` está vazio.
  - `'keeps an uncoded video before the last guide lesson'`: vídeo 5 sem código e sem path, mais `video(10, CAP_F001)` → vídeo 5 em `unassigned`, `extras` `[]`.
  - `'has no extras without a guide'` e `'has no extras when the guide lists none of the videos'` (`[textMsg(1, GUIDE_EXEMPLO), video(20, 'promo')]` → `extras` `[]`, aula 20 em `unassigned`).
- [ ] **Passo 2:** `npx vitest run tests/main/modules/course-structure/classify.test.ts` → FALHA.
- [ ] **Passo 3:** em `classify`, depois de `fromGuide`, calcular `lastListed` = maior `messageId` entre as entradas cujo `code` está em `byCode` (as colocadas como `'guide'`). No laço de `entries`, uma entrada sem `code`, com `lesson.messageId > lastListed` e `guide.length > 0`, vai para `extras` (antes de olhar `path`). Retornar `extras` ordenado; os retornos antigos ganham `extras: []`. Adicionar o campo ao tipo.
- [ ] **Passo 4:** mesmo comando → PASSA; `npm run typecheck:node`.
- [ ] **Passo 5:** commit `feat: separa extras da cauda do chat em course-structure`.

### Task 2: Extras na análise, no `save` e no aviso

**Arquivos:**
- Modificar: `src/shared/types.ts` (`ImportSummary`), `src/shared/api.ts`, `src/preload/index.ts`, `src/main/ipc.ts`, `src/main/modules/import/import-service.ts`, `src/renderer/src/screens/ImportPreview.tsx`, `src/renderer/src/screens/ChatPicker.tsx`
- Teste: `tests/main/modules/import/import-service.test.ts`

**Interfaces:**
- Produz: `ImportSummary.extras: { messageId: number; title: string }[]`; `AppApi.import.save(draftId: string, options?: { includeExtras: boolean }): Promise<string>`; `ImportService.save(draftId, options?: { includeExtras?: boolean })`.
- Consome: `ClassifiedCourse.extras` (Task 1).

- [ ] **Passo 1: testes que falham** no import-service: com `history` + `video(20, 'Promo\n= Algo')`: `analyze` devolve `extras` `[{ messageId: 20, title: 'Promo' }]` e `lessons` não os conta; `save(draftId)` não grava a aula 20; `save(draftId, { includeExtras: true })` grava a aula 20 em "sem módulo" (`learning.getCourseTree(id).unassigned` contém título `'Promo'`).
- [ ] **Passo 2:** `npx vitest run tests/main/modules/import` → FALHA.
- [ ] **Passo 3:** `analyze` preenche `extras` (título = `lesson.title`) e inclui os extras só no `Draft`; `NO_VIDEOS` continua checando só aulas fora de `extras`. `save` com `includeExtras` acrescenta `course.extras` ao fim de `unassigned` antes de gravar. Ligar `ipc.ts` (`'import:save'` recebe `draftId, options`), `preload` e `api.ts`.
- [ ] **Passo 4:** `ImportPreview`: se `summary.extras.length > 0`, um `<section role="status">` abaixo dos números: "N mensagens fora do curso (provável propaganda)", lista de títulos e um checkbox "Incluir como aulas sem módulo", desmarcado por padrão; `save()` passa `{ includeExtras }`. Sem extras, nada aparece. Manter `ChatPicker` compilando com o novo tipo.
- [ ] **Passo 5:** `npm test && npm run typecheck`; commit `feat: aviso de mensagens fora do curso na importação`.

### Task 3: `chatPhoto` no gateway

**Arquivos:**
- Modificar: `src/main/modules/telegram/gateway.ts`, `src/main/modules/telegram/gramjs-reader.ts`
- Teste: `tests/main/modules/telegram/gramjs-gateway.test.ts`

**Interfaces:**
- Produz: `TelegramReader.chatPhoto(peer: PeerRef): Promise<Buffer | null>`.

- [ ] **Passo 1: testes que falham:** com `downloadProfilePhoto` do `TelegramClient` substituído (como os demais métodos de rede do arquivo): devolve `Buffer.from([1,2,3])` → o mesmo buffer; devolve `Buffer.alloc(0)` → `null`; rejeita com erro qualquer → `null`.
- [ ] **Passo 2:** `npx vitest run tests/main/modules/telegram/gramjs-gateway.test.ts` → FALHA.
- [ ] **Passo 3:** em `gramjsReader`: `chatPhoto` usa `withFloodWait(() => client.downloadProfilePhoto(toInputPeer(peer), { isBig: false }), undefined, onFloodWait)`; buffer vazio ou exceção → `null`. Atenção: `downloadProfilePhoto` com `InputPeer` sem entidade em cache pode não achar a foto; se o teste manual (Task 7) mostrar isso, resolver antes com `client.getEntity(inputPeer)` e passar a entidade.
- [ ] **Passo 4:** mesmo comando → PASSA; commit `feat: busca da foto do chat no leitor do Telegram`.

### Task 4: Colunas de capa e `CoverStore`

**Arquivos:**
- Criar: `src/main/modules/catalog/cover-store.ts`; exportar em `src/main/modules/catalog/index.ts`
- Modificar: `src/main/platform/db/migrations.ts`, `src/main/modules/catalog/catalog-repository.ts`, `src/main/modules/catalog/types.ts`, `src/main/platform/paths.ts`
- Teste: `tests/main/modules/catalog/cover-store.test.ts`, `tests/main/modules/catalog/catalog-repository.test.ts`, `tests/main/platform/paths.test.ts`

**Interfaces:**
- Produz:
  - `paths.coversDir(): string` = `<userData>/covers`.
  - Migração nova: `ALTER TABLE courses ADD COLUMN cover_path TEXT; ALTER TABLE courses ADD COLUMN cover_checked_at INTEGER;`.
  - `class CoverStore { constructor(dir: string); save(courseId: string, image: Buffer): string; dataUrl(path: string | null): string | null }`: `save` grava `<dir>/<courseId>.jpg` (cria a pasta) e devolve o caminho; `dataUrl` devolve `data:image/jpeg;base64,…` ou `null` se `path` é nulo ou o arquivo sumiu.
  - `CatalogRepository.saveImportedCourse(peer, title, c, lastMessageId, cover?: { path: string } | null)`; `CatalogRepository.setCover(courseId: string, path: string | null, checkedAt: number): void`; `CatalogRepository.coursesWithoutCover(): { id: string; peer: CoursePeer }[]` (sem `cover_path` e sem `cover_checked_at`); `CourseSummary.coverPath: string | null`.

- [ ] **Passo 1: testes que falham:** `CoverStore.save` + `dataUrl` roundtrip (começa com `data:image/jpeg;base64,`), `dataUrl(null)` e arquivo apagado → `null`; migração vai a v+1 com as colunas; `setCover` e `coursesWithoutCover` (curso com tentativa registrada não volta); `paths.coversDir()` termina em `covers`.
- [ ] **Passo 2:** `npx vitest run tests/main/modules/catalog tests/main/platform` → FALHA.
- [ ] **Passo 3:** implementar. `saveImportedCourse` grava `cover_path` quando recebido (e `cover_checked_at` = agora). `listCourses` devolve `coverPath`.
- [ ] **Passo 4:** PASSA, `npm run typecheck:node`; commit `feat: colunas e armazenamento da capa do curso`.

### Task 5: Foto na importação (`ImportSummary.coverDataUrl`)

**Arquivos:**
- Modificar: `src/shared/types.ts`, `src/main/modules/import/import-service.ts`, `src/main/index.ts` (injetar `CoverStore`), `src/renderer/src/screens/ImportPreview.tsx`
- Teste: `tests/main/modules/import/import-service.test.ts`

**Interfaces:**
- Consome: `TelegramReader.chatPhoto` (Task 3), `CoverStore`/`saveImportedCourse(..., cover)` (Task 4).
- Produz: `ImportSummary.coverDataUrl: string | null`; `ImportService` ganha o 3º parâmetro do construtor `covers: CoverStore`.

- [ ] **Passo 1: testes que falham:** gateway falso com `chatPhoto` devolvendo `Buffer.from('img')`: `analyze` traz `coverDataUrl` começando por `data:image/jpeg;base64,`; `save` cria `<dir>/<courseId>.jpg` e `learning.listCourses()` não perde nada; `chatPhoto` devolvendo `null` → `coverDataUrl` `null` e nenhum arquivo; `chatPhoto` rejeitando não falha a análise.
- [ ] **Passo 2:** `npx vitest run tests/main/modules/import` → FALHA.
- [ ] **Passo 3:** `analyze` chama `gw.chatPhoto(chat.peer)` (ignorando erro) depois do histórico e guarda o buffer no `Draft`; `save` usa `covers.save(courseId, buffer)` depois de gravar o curso, e `setCover` com o caminho. `coverDataUrl` = data URL do buffer.
- [ ] **Passo 4:** `ImportPreview` mostra a foto (`<img>` redondo/quadrado via classes existentes, `alt=""`) quando houver; senão, a capa gerada (`courseCover`).
- [ ] **Passo 5:** `npm test && npm run typecheck`; commit `feat: foto do chat na importação`.

### Task 6: Biblioteca e seletor com foto

**Arquivos:**
- Modificar: `src/shared/types.ts` (`CourseCard.coverUrl: string | null`), `src/shared/api.ts` (`chats.photo(chatId: string): Promise<string | null>`), `src/preload/index.ts`, `src/main/ipc.ts`, `src/main/modules/import/import-service.ts`, `src/main/modules/learning/learning.ts`, `src/renderer/src/screens/Library.tsx`, `src/renderer/src/screens/ChatPicker.tsx`, `src/renderer/src/styles/{library,import}.css`
- Teste: `tests/main/modules/learning/learning.test.ts`, `tests/main/modules/import/import-service.test.ts`

**Interfaces:**
- Consome: `CourseSummary.coverPath`, `CoverStore.dataUrl`.
- Produz: `ImportService.chatPhoto(chatId: string): Promise<string | null>`: busca na lista da última listagem; cache em memória por `chatId`; `null` sem foto; `Learning` ganha `covers: CoverStore` no construtor e preenche `coverUrl` em `listCourses`.

- [ ] **Passo 1: testes que falham:** `listCourses()` devolve `coverUrl` com a data URL de um curso com foto e `null` sem; `imports.chatPhoto('channel:123')` devolve data URL; segunda chamada não chama o gateway de novo; id desconhecido → `null`.
- [ ] **Passo 2:** `npx vitest run tests/main/modules` → FALHA.
- [ ] **Passo 3:** implementar o main e o IPC (`'chats:photo'`).
- [ ] **Passo 4:** `Library`: no `.cover`, `coverUrl` presente → `<img>` com `object-fit: cover` ocupando o card (com `alt=""`); senão o gradiente de hoje. `ChatPicker`: um componente de avatar que pede `window.api.chats.photo(chat.id)` quando a linha entra na viewport (`IntersectionObserver`), uma chamada por vez entre linhas, e troca as iniciais pela foto (`object-fit: cover`, círculo existente). Falha mantém iniciais.
- [ ] **Passo 5:** `npm test && npm run typecheck && npm run lint`; commit `feat: foto do chat na biblioteca e no seletor`.

### Task 7: Foto dos cursos já importados

**Arquivos:**
- Criar: `src/main/modules/import/cover-backfill.ts`; exportar em `src/main/modules/import/index.ts`
- Modificar: `src/main/ipc.ts` (acionar no `library:list` quando a conexão está pronta), `src/main/index.ts`
- Teste: `tests/main/modules/import/cover-backfill.test.ts`

**Interfaces:**
- Produz: `class CoverBackfill { constructor(gw: Pick<TelegramGateway, 'chatPhoto'>, catalog: CatalogRepository, covers: CoverStore, now?: () => number); run(): Promise<number> }`. `run` percorre `catalog.coursesWithoutCover()` um por vez, grava a foto (`covers.save` + `setCover(id, path, now())`) ou só registra a tentativa (`setCover(id, null, now())`), e devolve quantas fotos baixou. Execuções sobrepostas viram uma só.

- [ ] **Passo 1: testes que falham:** curso sem foto com `chatPhoto` devolvendo imagem → arquivo e `cover_path` gravados; devolvendo `null` → só `cover_checked_at`; segunda `run()` não chama o gateway de novo; duas `run()` simultâneas chamam o gateway uma vez por curso.
- [ ] **Passo 2:** `npx vitest run tests/main/modules/import/cover-backfill.test.ts` → FALHA.
- [ ] **Passo 3:** implementar; disparar `backfill.run()` sem aguardar (e sem propagar erro) depois do primeiro `library:list` bem-sucedido em sessão `ready`; ao terminar com fotos novas, o renderer não precisa de evento: a próxima abertura da biblioteca mostra.
- [ ] **Passo 4:** `npm test && npm run typecheck && npm run lint`; commit `feat: foto em segundo plano para cursos já importados`.
- [ ] **Passo 5 (manual):** `npm run dev`, abrir a biblioteca logado e confirmar fotos nos cursos com foto no Telegram; reimportar um chat de teste e ver o aviso de extras no curso "Hora de Codar - Claude Code" (exige apagá-lo antes).

---

## Auto-revisão

- Cobertura do spec: extras (T1–2), foto (T3–6), cursos antigos (T7), falha tolerada (T3, T5), sem migração para extras (T2).
- Nomes conferidos entre tarefas: `ClassifiedCourse.extras`, `ImportSummary.extras/coverDataUrl`, `TelegramReader.chatPhoto`, `CoverStore.save/dataUrl`, `CatalogRepository.setCover/coursesWithoutCover`, `CourseCard.coverUrl`, `chats.photo`.
