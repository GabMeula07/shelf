# Fase 3: Módulos de fluxo. Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Transformar `src/main/import/` e `src/main/media/` em módulos completos (`modules/import` e `modules/playback`) e deixar o `ipc.ts` só roteando: cada canal faz uma chamada a uma porta de módulo, sem regra nem orquestração. Nada muda de comportamento.

**Architecture:** A poda de nós vazios passa para `course-structure`, que é dono da forma da árvore. O `ImportService` passa a cuidar do "só a análise mais recente vale" (hoje o `LatestOnly` mora no `ipc.ts`). O `playback` ganha uma fachada, `Playback`, que monta o cache de blocos, o servidor de mídia, as exportações e um **único** `lessonResolver`. A validação de velocidade vai para o `learning`. O desligamento espera o servidor parar antes de fechar o banco. No fim, uma regra nova do teste de fronteiras garante que só `main/index.ts` e `main/ipc.ts` importam vários módulos.

**Tech Stack:** TypeScript, Electron 44, `node:sqlite`, `node:http`, vitest.

**Spec:** [`docs/domain-analysis.md`](../../domain-analysis.md) (problemas 5 e 6; contextos Import e Playback). Roadmap: [`2026-12-05-monolito-modular-roadmap.md`](2026-12-05-monolito-modular-roadmap.md) (fase 3 e as "Pendências herdadas").

**Branch:** `refactor/fase-3-modulos-de-fluxo`, empilhada sobre `refactor/fase-2-repositorios` em `be8a7e6` (a fase 2 ainda não está na `main`). Linha de base: 299 testes em 36 arquivos; typecheck e lint limpos.

## Global Constraints

- **Nenhuma mudança de comportamento visível.** Ficam iguais: os nomes dos canais IPC, o `AppApi`, os DTOs de `shared/types.ts` (inclusive `LessonPlayback` com `peer` e `messageId`), os caminhos em disco e o schema (`user_version` 1).
- **Códigos e mensagens exatos:** `CANCELLED`, `NO_VIDEOS`, `ALREADY_IMPORTED`, `DRAFT_NOT_FOUND`, `INVALID_SPEED`, `OPEN_FAILED`, `MEDIA_SERVER_NOT_STARTED`, `` `lesson not found: ${id}` `` e `` `course not found: ${id}` ``.
- **Fora do escopo (não "arrumar"):**
  - `import:floodWait` continua saindo por dois caminhos: o broadcast de `index.ts` e o emit por análise. Os dois ficam.
  - `auth:*` e `chats:list` continuam chamando `connection.gateway` direto. Isso é da fase 5 (identity).
  - `classify` não muda: a poda é uma função à parte.
- **Dentro de um módulo, arquivos irmãos se importam direto** (`./cache-index`), nunca pelo `index.ts` do próprio módulo.
- **Mover com `git mv`**, código e teste. Os testes espelham o código: `src/main/modules/X/y.ts` → `tests/main/modules/X/y.test.ts`. Ao mover um teste um nível abaixo, acrescente um `../` em cada import relativo (`src/` e `tests/fixtures/`).
- **Ao fim de toda tarefa** os quatro comandos passam: `npm test`, `npm run typecheck:node`, `npm run typecheck:web` e `npm run lint` (0 avisos).
- As catracas (`KNOWN_VIOLATIONS` e `KNOWN_TABLE_VIOLATIONS`) continuam vazias e só podem perder entradas.
- **Não commitar** a pasta `brand/` (não rastreada) nem `out/`. Use `git add` com caminhos, nunca `git add -A`.
- Commits em português, terminando com `Co-Authored-By: Claude <modelo> <noreply@anthropic.com>`.

## Review Focus

1. **Uma análise nova cancela a anterior em silêncio.** O progresso da análise velha não chega mais ao renderer, e ela rejeita com `CANCELLED` (Task 3, `a new analysis cancels the previous one and silences it`).
2. **Id de aula desconhecido no `player:open`** responde `LESSON_NOT_FOUND` e não marca nada como ativo no cache (Task 1 no IPC; Task 4 em `Playback.open`).
3. **Fechar o app no meio de um vídeo.** O banco só fecha depois do `server.stop()`, e o app sai de fato, sem laço de `will-quit` (Task 6, testes de `quitAfter`).
4. **Primeira execução e execuções seguintes do limite de cache.** O default é gravado só quando o setting não existe; um valor do usuário fica (Task 4).
5. **Velocidade inválida:** `NaN`, `0`, negativa e `Infinity` dão `INVALID_SPEED` e não gravam; curso desconhecido com velocidade válida continua sem erro (Task 5).

---

## Mapa de arquivos

| Arquivo | Responsabilidade |
| --- | --- |
| `tests/architecture/tables.test.ts` | T4 corrigida (Task 1) |
| `tests/main/ipc.test.ts` | Novo: caracteriza o roteamento do IPC (Task 1) |
| `src/main/modules/course-structure/prune.ts` | Novo: `pruneEmpty` (Task 2) |
| `src/main/modules/import/{index,import-service,latest-only}.ts` | Movido de `src/main/import/` (Task 3) |
| `src/main/modules/playback/{block-cache,media-server}.ts` | Movidos de `src/main/media/` (Task 4) |
| `src/main/modules/playback/lesson-exports.ts` | `lessonFileName` e `LessonExports`, de `media/lesson-media.ts` (Task 4) |
| `src/main/modules/playback/lesson-resolver.ts` | `lessonResolver`, de `media/lesson-media.ts` (Task 4) |
| `src/main/modules/playback/playback.ts` | Novo: fachada `Playback` (Task 4) |
| `src/main/modules/learning/learning.ts` | `INVALID_SPEED` e `listCourses` com uma consulta (Task 5) |
| `src/main/platform/shutdown.ts` | Novo: `quitAfter` (Task 6) |
| `tests/architecture/boundaries.test.ts` | R9 e R10 (Task 6) |
| `src/main/ipc.ts`, `src/main/index.ts` | Religados nas Tasks 3, 4, 5 e 6 |

---

### Task 1: Caracterizar o IPC e corrigir a regra T4

Duas redes de segurança antes de mexer: um teste do `ipc.ts` (hoje não há nenhum) e a pendência T4 do roadmap.

**Files:**
- Create: `tests/main/ipc.test.ts`
- Modify: `tests/architecture/tables.test.ts` (`hasOpaqueTableRef` e o caso sintético `T4`)

**Interfaces:**
- Consumes: `registerIpc(services: Services): void` de `src/main/ipc.ts`, como está hoje.
- Produces: em `tests/main/ipc.test.ts`, uma função `invoke(channel: string, ...args: unknown[]): Promise<unknown>` que chama o handler capturado com `{ sender }` como evento. Ela é reaproveitada pelas Tasks 3 a 5.

Mock do Electron no padrão de `tests/main/platform/paths.test.ts`, com `vi.hoisted` para o mapa de handlers:

```ts
const { handlers, openPath } = vi.hoisted(() => ({
  handlers: new Map<string, (event: unknown, ...args: unknown[]) => unknown>(),
  openPath: vi.fn()
}))
vi.mock('electron', () => ({
  ipcMain: { handle: (channel: string, fn: never) => handlers.set(channel, fn) },
  shell: { openPath },
  // o ipc.ts chega a modules/telegram (via ipc-errors), e secrets.ts importa estes dois
  app: { getPath: () => '/tmp/nao-usado' },
  safeStorage: {}
}))
```

Os serviços são objetos de `vi.fn()` com `as unknown as`. Não há banco real neste teste.

- [ ] **Step 1: Escrever os testes do IPC**
  - `registers exactly the channels of the AppApi`: as chaves de `handlers`, ordenadas, são iguais a `['auth:checkPassword', 'auth:sendCode', 'auth:setCredentials', 'auth:signIn', 'auth:status', 'chats:list', 'import:analyze', 'import:cancelAnalyze', 'import:discard', 'import:save', 'library:course', 'library:list', 'player:open', 'player:openExternally', 'player:saveProgress', 'player:setCompleted', 'player:setSpeed']`.
  - `player:open rejects an unknown lesson before touching the cache`: `learning.getLessonPlayback` lança `new Error('lesson not found: x')`. A chamada rejeita com mensagem `LESSON_NOT_FOUND`, e `cache.setActive` não é chamado.
  - `player:open joins the playback and the URL`: devolve `{ ...playback, url: 'http://u' }`, com `server.urlFor` devolvendo `'http://u'`.
  - `player:setSpeed refuses invalid speeds`: com `NaN`, `0`, `-1` e `Infinity`, rejeita com `INVALID_SPEED`, e `learning.setCourseSpeed` não é chamado.
  - `player:openExternally fails when the system cannot open the file`: `openPath` resolve `'no app'`, e a chamada rejeita com `OPEN_FAILED`.
  - `errors without a code cross as UNKNOWN`: `imports.save` lança `new Error('disk full')`, e a chamada rejeita com `UNKNOWN`.
  - `import:analyze sends progress to the sender while it is alive`: o `imports.analyze` falso chama `onProgress(3)`. Assert `sender.send` chamado com `('import:progress', 3)`. Com `sender.isDestroyed()` true, nada é enviado.
- [ ] **Step 2:** Run `npx vitest run tests/main/ipc.test.ts`. Expected: PASS. É caracterização: o código atual já se comporta assim. Se algum teste falhar, o teste está errado; corrija o teste, não o `ipc.ts`.
- [ ] **Step 3: Casos sintéticos novos no `it('T4')`**
  - `hasOpaqueTableRef("import type {\n  A,\n  B\n} from '../x'\nexport * from '../y'")` é `false`.
  - `hasOpaqueTableRef("import x, {\n  a\n} from './x'")` é `false`.
  - `hasOpaqueTableRef('export const x = 1\nconst q = 1\nconst s = \'select * from "courses"\'')` é `true`.
- [ ] **Step 4:** Run `npx vitest run tests/architecture/tables.test.ts`. Expected: o último caso FALHA, porque o `[^;]*?` atual atravessa linhas e apaga o SQL.
- [ ] **Step 5:** Corrija a remoção de imports em `hasOpaqueTableRef`. Entre a palavra `import`/`export` e o `from`, só pode haver texto de uma linha, com no máximo um bloco `{...}` (que pode ter várias linhas). Uma forma que atende:
  `/^\s*(?:import|export)\b[^\n;{}]*?(?:\{[^}]*\}[^\n;{}]*?)?\bfrom\s+['"][^'"]*['"]/gm`
- [ ] **Step 6:** Run os quatro comandos. Expected: tudo passa, inclusive T4 sobre o código real.
- [ ] **Step 7: Commit:** `test: caracteriza o roteamento do IPC e limita a remoção de imports da regra T4 a um import`

---

### Task 2: A poda de nós vazios vai para `course-structure`

**Files:**
- Create: `src/main/modules/course-structure/prune.ts`
- Create: `tests/main/modules/course-structure/prune.test.ts`
- Modify: `src/main/modules/course-structure/index.ts` (exporta `pruneEmpty`)
- Modify: `src/main/import/import-service.ts` (apaga o `prune` local e importa `pruneEmpty` de `../modules/course-structure`)

**Interfaces:**
- Produces: `export function pruneEmpty(nodes: DraftNode[]): DraftNode[]`. É pura: devolve nós novos, sem mutar a entrada, e remove todo nó sem aula na subárvore. A ordem dos que ficam não muda.

- [ ] **Step 1: Testes em `prune.test.ts`**
  - `drops nodes without a lesson in their subtree`: uma árvore com um módulo `A` (uma aula), um `B` vazio e um `C` cuja única seção está vazia vira só `[A]`.
  - `keeps a node whose lessons are only in a descendant`: módulo sem aulas próprias, com uma seção que tem aula, fica com a seção.
  - `does not mutate its input`: depois da chamada, a entrada continua com `B` e `C`.
  - `removes the branches a guide lists without videos`: `pruneEmpty(classify([textMsg(1, GUIDE_ASIMOV), video(2, CAP_F001)]).modules)` tem só um módulo, cujo título contém `Comece por aqui`.
- [ ] **Step 2:** Run `npx vitest run tests/main/modules/course-structure/prune.test.ts`. Expected: FAIL (`pruneEmpty` não existe).
- [ ] **Step 3:** Implemente `pruneEmpty` (é o `prune` de `import-service.ts:21-24`, movido) e troque as duas chamadas em `ImportService` por ele.
- [ ] **Step 4:** Run os quatro comandos. Expected: PASS. `summarizes the draft, counting only modules that have lessons` e `drops modules and sections without any lesson in their subtree` passam sem mudar nenhuma asserção.
- [ ] **Step 5: Commit:** `refactor: poda de nós vazios pertence a course-structure`

---

### Task 3: `modules/import` dono do fluxo de análise

**Files:**
- Move: `src/main/import/import-service.ts` → `src/main/modules/import/import-service.ts`
- Move: `src/main/import/latest-only.ts` → `src/main/modules/import/latest-only.ts`
- Create: `src/main/modules/import/index.ts`
- Move: `tests/main/import/*.test.ts` → `tests/main/modules/import/`
- Modify: `src/main/ipc.ts`, `src/main/index.ts`, `tests/main/ipc.test.ts`

**Interfaces:**
- Consumes: `pruneEmpty` (Task 2), `invoke` de `tests/main/ipc.test.ts` (Task 1).
- Produces (de `modules/import/index.ts`): `ImportService`, `type ImportSummary`, `type AnalysisListeners`.
  - `type AnalysisListeners = { onProgress(fetched: number): void; onFloodWait(seconds: number): void }`
  - `ImportService.analyzeLatest(chat: ChatSummary, listeners: AnalysisListeners): Promise<ImportSummary>`: cancela a análise em curso (se houver), roda `analyze` com o novo sinal e entrega os listeners embrulhados em `whileCurrent`, então nada é emitido depois do cancelamento.
  - `ImportService.cancelAnalysis(): void`: aborta a análise em curso. Sem análise em curso, não faz nada.
  - `analyze(chat, onProgress, signal?, onFloodWait?)`, `save` e `discard` ficam com as assinaturas de hoje. Os testes de cancelamento a partir de `describe('cancelling an analysis')` ficam literais.
  - `LatestOnly` e `whileCurrent` deixam de ser usados fora do módulo e não entram no `index.ts`.

Rota no `ipc.ts` depois da tarefa:

```ts
handle('import:analyze', (sender, ...[chat]: Args<AppApi['import']['analyze']>) =>
  imports.analyzeLatest(chat, {
    onProgress: toSender(sender, 'import:progress'),
    onFloodWait: toSender(sender, 'import:floodWait')
  }), true)
handle('import:cancelAnalyze', () => imports.cancelAnalysis())
```

`toSender(sender, channel)` é um helper local do `ipc.ts`. Ele devolve `(value: number) => void` e só envia se `!sender.isDestroyed()`.

- [ ] **Step 1:** `git mv` dos dois arquivos de código e dos dois testes. Crie o `index.ts` e acerte os imports relativos (`../../../shared/types`, `../catalog`, `../course-structure`, `../telegram`; nos testes, um `../` a mais). Por enquanto o `index.ts` também exporta `LatestOnly` e `whileCurrent`, para o `ipc.ts` importá-los pelo index (a regra R3 proíbe o caminho interno); eles saem no Step 5. Run os quatro comandos. Expected: PASS.
- [ ] **Step 2: Testes de `analyzeLatest` em `import-service.test.ts`, num `describe('only the latest analysis counts')`.** O `slowGateway` não serve: ele está dentro de outro `describe` e não pausa (o gerador não espera nada, então a primeira análise termina antes de a segunda começar). Crie um `gatedGateway()` em nível de arquivo cujo `iterHistory`, na primeira chamada, entrega uma mensagem, chama `onProgress(1)` e espera uma promessa que o teste resolve; nas chamadas seguintes entrega o `history` inteiro. Não comece a segunda análise de dentro de um callback do gateway: ele é compartilhado e o callback dispararia de novo.
  - `a new analysis cancels the previous one and silences it`: a primeira chamada fica parada na leitura; a segunda começa. A primeira rejeita com `CANCELLED`, a segunda resolve com um `draftId`, e o `onProgress` da primeira não é chamado depois que a segunda começou.
  - `cancelAnalysis rejects the running analysis with CANCELLED`.
  - `cancelAnalysis with nothing running does nothing`: não lança, e um `analyzeLatest` depois resolve normalmente.
  - `hands wrapped listeners to the history read`: `iterHistory` recebe funções que repassam para `onProgress` e `onFloodWait`.
- [ ] **Step 3:** Run `npx vitest run tests/main/modules/import`. Expected: FAIL (`analyzeLatest is not a function`).
- [ ] **Step 4:** Implemente `analyzeLatest` e `cancelAnalysis`, com um `LatestOnly` privado do `ImportService`.
- [ ] **Step 5:** Troque as rotas `import:analyze` e `import:cancelAnalyze` no `ipc.ts` como acima e tire `LatestOnly` e `whileCurrent` do import do `ipc.ts` e do `index.ts` do módulo. No `ipc.test.ts`, os fakes passam a ter `analyzeLatest` e `cancelAnalysis`. O teste `import:analyze sends progress to the sender while it is alive` continua com as mesmas asserções, e um teste novo verifica que `import:cancelAnalyze` chama `cancelAnalysis`.
- [ ] **Step 6:** Run os quatro comandos. Depois, `ls src/main/import tests/main/import` deve falhar (pastas removidas).
- [ ] **Step 7: Commit:** `refactor: módulo import dono do rascunho e da regra "só a análise mais recente vale"`

---

### Task 4: `modules/playback` com a fachada `Playback` e um único resolver

**Files:**
- Move: `src/main/media/block-cache.ts` → `src/main/modules/playback/block-cache.ts` (importa `./cache-index` e `./cache-limit` direto)
- Move: `src/main/media/media-server.ts` → `src/main/modules/playback/media-server.ts`
- Move: `src/main/media/lesson-media.ts` → `src/main/modules/playback/lesson-exports.ts`. O `lessonResolver` sai dele para `src/main/modules/playback/lesson-resolver.ts`.
- Create: `src/main/modules/playback/playback.ts`
- Modify: `src/main/modules/playback/index.ts`, `src/main/ipc.ts`, `src/main/index.ts`
- Move os testes de `tests/main/media/` para `tests/main/modules/playback/`. `lesson-media.test.ts` vira `lesson-exports.test.ts`, e o `describe('lessonResolver')` vai para `lesson-resolver.test.ts`.
- Create: `tests/main/modules/playback/playback.test.ts`

**Interfaces:**
- Consumes: `CatalogRepository.getLesson` (de `../catalog`), `TelegramGateway.openMedia` e `MediaHandle` (de `../telegram`), `Settings` (de `../../platform/settings`) e `Db` (de `../../platform/db/database`).
- Produces (de `modules/playback/index.ts`, que exporta **só** isto): `Playback` e `type PlaybackDeps`.

```ts
export type PlaybackDeps = {
  db: Db
  settings: Pick<Settings, 'get' | 'set'>
  catalog: Pick<CatalogRepository, 'getLesson'>
  gateway: Pick<TelegramGateway, 'openMedia'>
  cacheDir: string
  tmpRoot: string
}
export class Playback {
  static start(deps: PlaybackDeps): Promise<Playback>
  open(lessonId: string): string
  exportLesson(lessonId: string): Promise<string>
  stop(): Promise<void>
}
```

- `start`:
  - grava `CACHE_LIMIT_SETTING = String(CACHE_LIMIT_DEFAULT_BYTES)` só se o setting for `null`;
  - chama `LessonExports.removeLeftovers(tmpRoot)`;
  - cria **um** `lessonResolver(catalog, gateway)`, o `BlockCache`, o `MediaServer` (com esse resolver) e o `LessonExports`;
  - espera `server.start()`.

  Isto sai de `index.ts`.
- `open`: chama `catalog.getLesson(lessonId)` primeiro (um id desconhecido lança `lesson not found: …`). Depois `cache.setActive(lessonId)` e `cache.enforceLimit()`, e devolve `server.urlFor(lessonId)`.
- `exportLesson`: devolve `exports.export(cache, lessonId, await resolve(lessonId), catalog.getLesson(lessonId).title)`.
- `stop`: começa `server.stop()`, chama `exports.dispose()` na hora (síncrono, como hoje no `will-quit`) e devolve a promessa do servidor. Se o `dispose` esperasse o servidor, com o `void playback.stop()` provisório o processo sairia antes e a pasta de exportação vazaria até a próxima abertura.

Rotas no `ipc.ts` depois da tarefa (`Services = { learning, playback, connection, imports }`; `catalog` sai do `ipc.ts`):

```ts
handle('player:open', (lessonId: string) => ({
  ...learning.getLessonPlayback(lessonId), // primeiro: id desconhecido não chega ao cache
  url: playback.open(lessonId)
}))
handle('player:openExternally', async (lessonId: string) => {
  if (await shell.openPath(await playback.exportLesson(lessonId))) throw new Error('OPEN_FAILED')
})
```

- [ ] **Step 1:** `git mv` dos arquivos e dos testes, com a divisão de `lesson-media` e os imports acertados. Por enquanto o `index.ts` do playback exporta também `BlockCache`, `MediaServer`, `LessonExports` e `lessonResolver`, para `index.ts` e `ipc.ts` continuarem compilando. Run os quatro comandos. Expected: PASS.
- [ ] **Step 2: Testes em `playback.test.ts`**, com `openDatabase(':memory:')`, um curso salvo no `CatalogRepository`, um `openMedia` falso, `cacheDir` e `tmpRoot` em `mkdtempSync`, e `stop()` no `afterEach`:
  - `writes the default cache limit only when unset`: com o setting vazio, depois do `start` vale `'5368709120'`. Com `'1000'` gravado antes, continua `'1000'`.
  - `removes export leftovers from previous runs on start`: uma pasta `cursos-telegram-export-abc123` em `tmpRoot` some depois do `start`.
  - `opens a known lesson and returns a tokenized local URL`: `open(id)` casa com `/^http:\/\/127\.0\.0\.1:\d+\/v\/.+\?t=[0-9a-f]{64}$/`.
  - `refuses an unknown lesson before touching the cache`: com `vi.spyOn(BlockCache.prototype, 'setActive')`, `open('x')` lança `lesson not found: x`, e o spy não é chamado.
  - `exports a whole lesson through the cache`: o arquivo de `exportLesson(id)` tem `sizeBytes` bytes e nome terminado em `.mp4`.
  - `stop closes the server and removes the export folder`: depois de `stop()`, um `fetch` na URL antiga falha, e a pasta da exportação não existe mais.
- [ ] **Step 3:** Run `npx vitest run tests/main/modules/playback/playback.test.ts`. Expected: FAIL (`Playback` não existe).
- [ ] **Step 4:** Implemente `Playback`. Religue o `index.ts` (`const playback = await Playback.start({ db, settings, catalog, gateway: connection.gateway, cacheDir: paths.cacheDir(), tmpRoot: tmpdir() })`; no `will-quit`, `void playback.stop()` antes de `db.close()` por enquanto, porque a Task 6 faz a espera) e o `ipc.ts` como acima. Reduza o `index.ts` do playback a `Playback` e `PlaybackDeps`. Os testes que importavam `CacheIndex` ou `CACHE_LIMIT_*` pelo index passam a importar os arquivos internos. No `ipc.test.ts`, os fakes passam a ter `playback.open` e `playback.exportLesson`, e as asserções ficam iguais (`setActive` vira `playback.open`).
- [ ] **Step 5:** Run os quatro comandos. Depois:
  - `grep -rn "lessonResolver(" src` devolve uma chamada só, em `playback.ts`;
  - `grep -rn "media/" src tests` não devolve nada;
  - `npx electron-vite build` passa (não commitar `out/`).
- [ ] **Step 6: Commit:** `refactor: módulo playback com fachada própria e um único resolver de mídia`

---

### Task 5: `learning` valida a velocidade e lista os cursos com uma consulta

**Files:**
- Modify: `src/main/modules/learning/learning.ts`
- Modify: `tests/main/modules/learning/learning.test.ts`
- Modify: `src/main/ipc.ts` (a rota `player:setSpeed` só delega)

**Interfaces:**
- Produces:
  - `Learning.setCourseSpeed(courseId: string, speed: number): void` lança `new Error('INVALID_SPEED')` quando `!Number.isFinite(speed) || speed <= 0`. Valida antes de qualquer acesso ao catálogo. Curso desconhecido com velocidade válida continua sem erro e sem gravação.
  - `Learning.listCourses()` chama `progress.forLessons` **uma vez**, com os ids de aula de todos os cursos. A saída não muda.

- [ ] **Step 1: Testes**
  - `refuses invalid speeds without writing`: para `NaN`, `0`, `-1` e `Infinity`, lança `INVALID_SPEED`, e `getLessonPlayback(...).speed` continua o anterior.
  - `ignores a valid speed for an unknown course`: `setCourseSpeed('nope', 1.5)` não lança.
  - `reads the progress of every course at once`: com um segundo curso salvo na fixture (outro `peer`) e `vi.spyOn(progressRepository, 'forLessons')`, `listCourses()` chama o spy uma vez, e o resultado é igual ao de antes da mudança. Tire o snapshot com `toEqual` sobre os dois cards: totais, `completed` e `resume`.
- [ ] **Step 2:** Run `npx vitest run tests/main/modules/learning`. Expected: FAIL em `refuses invalid speeds without writing` e `reads the progress of every course at once`. `ignores a valid speed for an unknown course` já passa: é caracterização do comportamento de hoje.
- [ ] **Step 3:** Implemente as duas mudanças. A rota `player:setSpeed` do `ipc.ts` vira `learning.setCourseSpeed(courseId, speed)`, sem `if`. O teste `player:setSpeed refuses invalid speeds` do `ipc.test.ts` continua: agora o fake de `setCourseSpeed` lança `INVALID_SPEED`, e a asserção passa a ser sobre o código que atravessa o IPC.
- [ ] **Step 4:** Run os quatro comandos. Expected: PASS.
- [ ] **Step 5: Commit:** `refactor: learning valida a velocidade e lê o progresso da biblioteca numa consulta`

---

### Task 6: Desligamento ordenado, regras R9 e R10, roadmap

**Files:**
- Create: `src/main/platform/shutdown.ts` e `tests/main/platform/shutdown.test.ts`
- Modify: `src/main/index.ts` (`will-quit`)
- Modify: `tests/architecture/boundaries.test.ts`
- Modify: `docs/superpowers/plans/2026-12-05-monolito-modular-roadmap.md`

**Interfaces:**
- Produces: `export function quitAfter(cleanup: () => Promise<void>, quit: () => void): (event: { preventDefault(): void }) => void`. Não importa o Electron.
  - No primeiro evento: chama `preventDefault()` e roda `cleanup()`. Ao terminar, com sucesso ou falha, chama `quit()`. A falha é registrada com `console.error`.
  - Eventos que chegam enquanto a limpeza roda: `preventDefault()`, sem rodar `cleanup` de novo.
  - Eventos depois da limpeza: não fazem nada, e o app sai.

  No `index.ts`: `app.on('will-quit', quitAfter(async () => { await playback.stop(); db.close() }, () => app.quit()))`.
- Produces em `boundaries.test.ts`:
  - `export function multiModuleImporters(edges: Edge[]): string[]`: arquivos de unidade `legacy` com arestas para dois ou mais módulos distintos.
  - **R9:** `multiModuleImporters(edges)` ⊆ `['src/main/index.ts', 'src/main/ipc.ts']`.
  - **R10:** todo arquivo de `listSourceFiles` com unidade `legacy` e caminho sob `src/main/` está em `['src/main/index.ts', 'src/main/ipc.ts', 'src/main/ipc-errors.ts']`. Isso também fecha o ponto cego "arquivo solto direto em `src/main/modules/`".

- [ ] **Step 1: Testes de `quitAfter`**
  - `holds the first quit until the cleanup finishes, then quits`: `preventDefault` chamado; `quit` não é chamado antes de a promessa de `cleanup` resolver, e é chamado uma vez depois.
  - `runs the cleanup once when quit is requested again meanwhile`: dois eventos antes de resolver; `cleanup` uma vez, `preventDefault` duas.
  - `lets the quit through after the cleanup`: um terceiro evento depois de resolver não chama `preventDefault`.
  - `quits even when the cleanup fails`: `cleanup` rejeita; `quit` é chamado.
- [ ] **Step 2: Testes de R9 e R10**, com casos sintéticos:
  - `multiModuleImporters([edge('src/main/x.ts', m('catalog','index.ts')), edge('src/main/x.ts', m('learning','index.ts'))])` é `['src/main/x.ts']`;
  - um arquivo com duas arestas para o mesmo módulo não aparece;
  - um arquivo de módulo (`m('import','a.ts')`) com arestas para dois módulos não aparece.

  E as regras sobre o código real: `it('R9: só index.ts e ipc.ts importam vários módulos')` e `it('R10: em src/main, fora de modules/ e platform/, só index.ts, ipc.ts e ipc-errors.ts')`.
- [ ] **Step 3:** Run `npx vitest run tests/main/platform/shutdown.test.ts tests/architecture`. Expected: FAIL só em `quitAfter` (ainda não existe). R9 e R10 já passam, porque as Tasks 3 e 4 tiraram `import/` e `media/`. Se R9 ou R10 falharem, algo ficou fora do lugar: mova o arquivo, não afrouxe a regra.
- [ ] **Step 4:** Implemente `quitAfter` e religue o `will-quit` no `index.ts`.
- [ ] **Step 5:** Atualize o roadmap:
  - fase 3 ✅, com o link para este plano e a branch;
  - linha de base com a contagem de testes atual;
  - remova das "Pendências" as quatro resolvidas (regra de vários módulos, espera do `server.stop()`, `listCourses` com uma consulta e T4);
  - acrescente: "Fase 5: `auth:*` e `chats:list` ainda chamam `connection.gateway` direto no `ipc.ts`."
- [ ] **Step 6:** Run os quatro comandos e `npx electron-vite build`. Verificação manual **para o usuário** (precisa de login no Telegram e de um curso importado, que um subagente não tem): `npm run dev`, abrir uma aula, fechar a janela e conferir que o processo sai sem erro no terminal.
- [ ] **Step 7: Commit:** `refactor: desligamento espera o servidor de mídia; regras R9 e R10 fecham a fase 3`

---

## Ao terminar a fase

- `src/main/` contém só `index.ts`, `ipc.ts`, `ipc-errors.ts`, `platform/` e `modules/` (garantido por R10).
- `ipc.ts` importa `ImportService`, `Learning`, `Playback` e `TelegramConnection`, e cada canal faz uma chamada (o `player:open` junta duas: learning e playback).
- `KNOWN_VIOLATIONS` e `KNOWN_TABLE_VIOLATIONS` vazios.
- A fase 4 (linguagem publicada) será planejada a partir deste código.
