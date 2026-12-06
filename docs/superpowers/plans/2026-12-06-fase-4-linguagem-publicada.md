# Fase 4: Linguagem publicada. Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O contrato entre main e renderer (`shared/`) passa a falar a língua do domínio:
- erros de domínio com ação;
- `LessonPlayback` sem identidade do Telegram;
- progresso já calculado pelo main;
- o ciclo do rascunho de importação no main;
- `shared/types.ts` só com os DTOs que o renderer usa.

A tela não muda: os mesmos textos, botões e números.

**Architecture:** É a única fase em que o contrato muda de propósito. Cada tarefa muda o main, o `shared/`, o preload e o renderer **no mesmo commit**, e o `const api: AppApi` do preload faz o compilador apontar o que faltar. Nenhuma tela tem teste de componente, então:
- cada regra que sai do renderer leva junto os casos de teste dela, com os números literais;
- os erros ganham um teste de caracterização de ponta a ponta antes de mudarem.

**Tech Stack:** TypeScript, Electron 44, React 19, vitest.

**Spec:** [`docs/domain-analysis.md`](../../domain-analysis.md) (problemas 1, 2 (resto), 4, 7, 12, 13 e 14). Roadmap: [`2026-12-05-monolito-modular-roadmap.md`](2026-12-05-monolito-modular-roadmap.md).

**Branch:** `refactor/fase-4-linguagem-publicada`, a partir da `main` em `4c2ec19`. Linha de base: 332 testes em 41 arquivos; typecheck e lint limpos.

## Global Constraints

- **O que o usuário vê não muda:** os textos em português, as ações dos botões (`Tentar de novo`, `Entrar de novo`, `Recomeçar`, `Corrigir credenciais`), os números e as porcentagens.
- **O schema não muda** (`user_version` 1), nem os caminhos em disco.
- **Ao fim de toda tarefa** passam os quatro comandos (`npm test`, `npm run typecheck:node`, `npm run typecheck:web` e `npx eslint --max-warnings 0 .`), e também `npx electron-vite build`.
- **Catracas:** `KNOWN_VIOLATIONS` e `KNOWN_TABLE_VIOLATIONS` continuam vazias. `ALLOWED_MODULE_DEPS` não muda.
- **Fora do escopo:**
  - `ChatSummary` e `PeerRef` ficam como estão (alinhar os `kind` é da fase 5);
  - `auth:*` e `chats:list` continuam chamando o gateway;
  - o `failureOf` do `Player.tsx` fica: ele lê erros de mídia do Chromium, não um contrato do IPC, e o main não tem nada a publicar sobre eles.
- **Mover com `git mv`.** Os testes espelham o código.
- **Não commitar** `brand/` nem `out/`. Use `git add` com caminhos.
- Commits em português, terminando com `Co-Authored-By: Claude <modelo> <noreply@anthropic.com>`.

## Review Focus

1. **Cada erro mostra o mesmo texto e o mesmo botão de antes.** Isso vale inclusive para erros do GramJS (`errorMessage` + `message` longa), `FLOOD` com `seconds`, códigos desconhecidos (`CHANNEL_PRIVATE`) e códigos internos (`INVALID_SPEED`, `INCOMPLETE_BLOCK`). Pinado pelo teste de caracterização da Task 1.
2. **Voltar da análise e escolher outro chat.** Nenhum "Algo deu errado" aparece por causa do `CANCELLED` da análise anterior, e nenhuma prévia velha toma o lugar da nova (Task 4, `latest` no renderer e as corridas no main).
3. **Rascunhos não sobram nem somem cedo.** Cancelar depois de a análise terminar descarta o rascunho. Salvar e sair da tela não apaga o curso salvo (Task 4).
4. **As porcentagens e contagens são as mesmas** na biblioteca, no curso, nos módulos e em cada aula, inclusive com duração desconhecida (0) e posição além do fim (Task 3, com os números do teste antigo).
5. **A aula retoma onde parou.** `resumeAtSec` tem o mesmo valor que o `startAtSec` de hoje, inclusive para aula concluída, que recomeça do zero (Task 2).

---

## Mapa de arquivos

| Arquivo | Tarefa | Mudança |
| --- | --- | --- |
| `src/shared/errors.ts` | 1 | Publica `ERROR_ACTIONS`, `ErrorCode` e `ErrorAction`. `toErrorCode` sai daqui |
| `src/main/modules/telegram/errors.ts` | 1 | Tabela código bruto → código de domínio |
| `src/main/ipc-errors.ts` | 1 | `ipcErrorCode` devolve só códigos publicados |
| `src/renderer/src/errors/messages.ts` | 1 | Só textos, por `ErrorCode` |
| `tests/main/error-pipeline.test.ts` | 1 | Novo: caracterização de ponta a ponta |
| `src/shared/types.ts`, `modules/learning/*` | 2, 3 | `LessonPlayback`, `LessonView`, `NodeView`, `CourseTree` e `CourseCard` |
| `src/renderer/src/progress-view.ts` | 3 | Só o texto do estado da aula |
| `src/main/modules/import/import-service.ts`, `src/shared/api.ts`, preload, `ipc.ts` | 4 | Sessão de importação no main |
| `src/renderer/src/latest.ts` | 4 | Novo: guarda contra resultado velho. `import-job.ts` é apagado |
| `src/main/modules/{course-structure,catalog,telegram,playback}/types.ts` | 5 | Tipos que saem de `shared/types.ts` |
| `tests/architecture/shared-types.test.ts` | 5 | Nova catraca: `shared/types.ts` só exporta o que o renderer usa |

---

### Task 1: Erros de domínio com ação

Hoje o renderer conhece os códigos do Telegram (`AUTH_KEY_*`, `PHONE_CODE_*`, `FLOOD_WAIT`...) e decide texto e ação. Depois desta tarefa:
- o main publica um código de domínio;
- `shared/` publica a ação de cada código;
- o renderer só guarda os textos.

Só cruza o IPC uma string, então a ação viaja numa tabela publicada em `shared/`, e não num objeto.

**Files:**
- Create: `tests/main/error-pipeline.test.ts`
- Modify: `src/shared/errors.ts`, `tests/shared/errors.test.ts`
- Modify: `src/main/modules/telegram/errors.ts` (e o teste dele, se houver; senão crie `tests/main/modules/telegram/errors.test.ts`)
- Modify: `src/main/ipc-errors.ts`, `tests/main/ipc-errors.test.ts`
- Modify: `src/renderer/src/errors/messages.ts`, `tests/renderer/messages.test.ts`
- Modify: `tests/main/ipc.test.ts` (o teste de velocidade)

**Interfaces:**
- Produces (`src/shared/errors.ts`):
  - `export type ErrorAction = 'retry' | 'restart' | 'setup' | 'login' | 'none'` (sai de `messages.ts`);
  - `export const ERROR_ACTIONS = { ... } as const satisfies Record<string, ErrorAction>`, com exatamente as chaves da tabela abaixo;
  - `export type ErrorCode = keyof typeof ERROR_ACTIONS`;
  - `export function isErrorCode(code: string): code is ErrorCode`;
  - `fromInvokeError(error: unknown): Error`: tira o prefixo do Electron. Se o resto não for um `ErrorCode`, devolve `Error('UNKNOWN')`.
  - `toErrorCode` **sai** de `shared/`.
- Produces (`modules/telegram/errors.ts`): `telegramErrorCode(error: unknown): ErrorCode | null`. Lê `errorMessage` e depois `message`, e traduz pela tabela de códigos brutos. Devolve `null` para o que não é do Telegram.
- Produces (`main/ipc-errors.ts`): `ipcErrorCode(error: unknown): ErrorCode`. A ordem é:
  1. `telegramErrorCode`;
  2. `lesson|course not found:` → `LESSON_NOT_FOUND` / `COURSE_NOT_FOUND` (a regex sai de `shared/errors.ts`);
  3. `message` ou `errorMessage` que já seja `ErrorCode`;
  4. `'UNKNOWN'`.
- Produces (`renderer/src/errors/messages.ts`): `MESSAGES: Record<ErrorCode, string>`, e `describeError(code: string): ErrorInfo` com `action: ERROR_ACTIONS[code]`. Um código fora da tabela cai em `UNKNOWN`. `errorCode` e `normalizePhone` ficam.

Códigos publicados (coluna 1), o que vira cada um (coluna 2) e a ação (coluna 3). Os textos são os de hoje.

| Código de domínio | Códigos de hoje | Ação |
| --- | --- | --- |
| `OFFLINE` | `TELEGRAM_CONNECT_FAILED`, `TIMEOUT` | retry |
| `SESSION_LOST` | `AUTH_KEY_UNREGISTERED`, `SESSION_REVOKED`, `SESSION_EXPIRED`, `USER_DEACTIVATED`, `AUTH_KEY_DUPLICATED` | login |
| `CODE_EXPIRED` | `PHONE_CODE_EXPIRED`, `CODE_NOT_REQUESTED` | restart |
| `CODE_INVALID` | `PHONE_CODE_INVALID`, `PHONE_CODE_EMPTY` | none |
| `TELEGRAM_BUSY` | `FLOOD` (GramJS), `FLOOD_WAIT`, `PHONE_PASSWORD_FLOOD` | none |
| `NO_SECRET_STORE` | igual | retry |
| `PASSWORD_HASH_INVALID`, `PHONE_NUMBER_INVALID`, `PHONE_NUMBER_BANNED`, `INVALID_CREDENTIALS` | iguais | none |
| `SIGN_UP_REQUIRED` | igual | restart |
| `API_ID_INVALID`, `NOT_CONFIGURED` | iguais | setup |
| `COURSE_NOT_FOUND`, `LESSON_NOT_FOUND`, `NO_VIDEOS`, `ALREADY_IMPORTED`, `DRAFT_NOT_FOUND` | iguais | none |
| `OPEN_FAILED` | igual | retry |
| `CANCELLED` | igual (o renderer o ignora; texto genérico) | retry |
| `UNKNOWN` | todo o resto (`CHANNEL_PRIVATE`, `INVALID_SPEED`, `INCOMPLETE_BLOCK`...) | retry |

Só se juntam códigos que hoje já mostram o mesmo `ErrorInfo`. `Login.tsx` compara `'NO_SECRET_STORE'` e chama `describeError('PHONE_NUMBER_INVALID')`, e por isso esses dois nomes ficam.

- [ ] **Step 1: Teste de caracterização (`tests/main/error-pipeline.test.ts`), escrito contra o código de hoje.**
  - Copie literalmente para o teste a tabela `MESSAGES` de `src/renderer/src/errors/messages.ts` (em `4c2ec19`), junto com o `GENERIC`, como `EXPECTED: Record<string, { message: string; action: string }>`.
  - Defina `pipeline(error: unknown) = describeError(fromInvokeError(new Error(\`Error invoking remote method 'x': Error: ${ipcErrorCode(error)}\`)).message)`.
  - Para cada chave `k` de `EXPECTED`, `pipeline(new Error(k))` é igual a `EXPECTED[k]`.
  - `pipeline({ errorMessage: 'PHONE_CODE_INVALID', message: '400: PHONE_CODE_INVALID (caused by auth.SignIn)' })` é igual a `EXPECTED.PHONE_CODE_INVALID`.
  - `pipeline({ errorMessage: 'FLOOD', seconds: 5 })` é igual a `EXPECTED.FLOOD_WAIT`.
  - `pipeline(new Error('lesson not found: x'))` é igual a `EXPECTED.LESSON_NOT_FOUND`.
  - Para `CHANNEL_PRIVATE`, `INVALID_SPEED`, `INCOMPLETE_BLOCK`, `CANCELLED`, `new Error('falhou para +55 11 9999')` e `null`, o resultado é o `GENERIC`.
- [ ] **Step 2:** Run `npx vitest run tests/main/error-pipeline.test.ts`. Expected: PASS. É caracterização; se falhar, o teste está errado.
- [ ] **Step 3: Testes do contrato novo**
  - `shared/errors`: todo valor de `ERROR_ACTIONS` é uma `ErrorAction`; `fromInvokeError` com `CHANNEL_PRIVATE` devolve `UNKNOWN`.
  - `telegramErrorCode`: cada código bruto da tabela vira o código de domínio dela; `{ errorMessage: 'FLOOD' }` vira `TELEGRAM_BUSY`; `new Error('NO_VIDEOS')` dá `null`.
  - `ipcErrorCode`: `new Error('CHANNEL_PRIVATE')` dá `UNKNOWN`; `new Error('NO_VIDEOS')` dá `NO_VIDEOS`.
  - `messages`: `describeError('SESSION_LOST')` dá `{ action: 'login', message: <texto de hoje> }`, e `describeError('AUTH_KEY_UNREGISTERED')` cai no genérico (o renderer não conhece mais códigos brutos).
- [ ] **Step 4:** Run `npx vitest run tests/shared tests/main/ipc-errors.test.ts tests/main/modules/telegram tests/renderer/messages.test.ts`. Expected: FAIL nos testes novos.
- [ ] **Step 5:** Implemente. No `ipc.test.ts`, o teste `player:setSpeed refuses invalid speeds` passa a se chamar `player:setSpeed passes the learning rejection through` e espera `UNKNOWN`: `INVALID_SPEED` não é um código publicado, e a tela mostra o texto genérico, como hoje. Os testes antigos de `toErrorCode` em `tests/shared/errors.test.ts` vão para `tests/main/ipc-errors.test.ts` como testes de `ipcErrorCode`, com os códigos de domínio. Por exemplo, `FLOOD` passa a dar `TELEGRAM_BUSY`.
- [ ] **Step 6:** Run os quatro comandos e o build. Expected: PASS, e `error-pipeline.test.ts` passa sem mudar nada, a não ser o import de `toErrorCode`, que agora vem de `ipcErrorCode`.
- [ ] **Step 7: Commit:** `refactor: main publica erros de domínio com ação; renderer só guarda os textos`

---

### Task 2: `LessonPlayback` sem identidade do Telegram e um nome só para "onde retomar"

**Files:**
- Modify: `src/shared/types.ts`, `src/main/modules/learning/learning.ts`, `tests/main/modules/learning/learning.test.ts`, `src/renderer/src/screens/Player.tsx`

**Interfaces:**
- Produces:
  - `LessonPlayback = { lessonId; courseId; mimeType; sizeBytes; durationSec; resumeAtSec; speed; nextLessonId; title }`: saem `peer` e `messageId`, e `startAtSec` vira `resumeAtSec`.
  - `CourseCard.resume = { lessonId; title; resumeAtSec } | null`: `positionSec` vira `resumeAtSec`.
  - `LessonView.positionSec` continua (é a posição assistida, outro conceito) até a Task 3.

- [ ] **Step 1:** Em `learning.test.ts`, o teste `describes how to play a lesson` passa a esperar o objeto sem `peer` e `messageId`, e com `resumeAtSec: 42`. Acrescente `expect(Object.keys(learning.getLessonPlayback(f001))).not.toContain('peer')`. O teste `restarts a finished lesson in both playback and the course card` passa a ler `resumeAtSec` nos dois lugares, com os mesmos valores. No teste `reads the progress of every course at once`, `positionSec: 0` e `positionSec: 30` do `resume` viram `resumeAtSec`.
- [ ] **Step 2:** Run `npx vitest run tests/main/modules/learning`. Expected: FAIL.
- [ ] **Step 3:** Mude os tipos e o `Learning`. No `Player.tsx`, `playback.startAtSec` vira `playback.resumeAtSec`.
- [ ] **Step 4:** Run os quatro comandos. Depois, `grep -rn "startAtSec\|messageId\|peer" src/renderer src/shared/api.ts` só encontra `chat.peer` no `ChatPicker.tsx`.
- [ ] **Step 5: Commit:** `refactor: LessonPlayback sem peer e messageId; "onde retomar" se chama resumeAtSec`

---

### Task 3: O progresso chega pronto do main

**Files:**
- Modify: `src/main/modules/learning/progress.ts` (ou um `progress-view.ts` novo no módulo), `learning.ts` e os testes
- Modify: `src/shared/types.ts`
- Modify: `src/renderer/src/progress-view.ts`, `tests/renderer/progress-view.test.ts`, `src/renderer/src/screens/Course.tsx`, `src/renderer/src/screens/Library.tsx`

**Interfaces:**
- Produces (`modules/learning`):
  - `percentOf(part: number, total: number): number`, movida do renderer: inteiro de 0 a 100, arredondado para baixo, 0 sem total;
  - `lessonStatus(positionSec: number, completed: boolean): LessonStatus`:
    - `'completed'` se `completed`;
    - `'not-started'` se `!(positionSec > 0)`;
    - `'in-progress'` nos outros casos;
  - `watchedPercent(positionSec: number, durationSec: number, status: LessonStatus): number | null`: só para `'in-progress'` com `durationSec > 0`. Vale `min(99, max(1, percentOf(positionSec, durationSec)))`. Nos outros casos, `null`.
- Produces (`shared/types.ts`):
  - `export type LessonStatus = 'not-started' | 'in-progress' | 'completed'`;
  - `LessonView = { id; code; number; title; durationSec; status: LessonStatus; watchedPercent: number | null }`: saem `positionSec` e `completed`;
  - `NodeView`: `completed` vira `completedCount`;
  - `CourseTree`: ganha `total`, `completedCount` e `percent` (o curso inteiro, aulas sem módulo incluídas);
  - `CourseCard`: `completed` vira `completedCount`, e ganha `percent`.
- Produces (renderer): `lessonLabel(lesson: Pick<LessonView, 'status' | 'watchedPercent'>): string`:
  - `'completed'` → `'concluída ✓'`;
  - `'not-started'` → `'não vista'`;
  - `'in-progress'` sem percentual → `'em andamento'`;
  - `'in-progress'` com percentual → `` `${p}% assistido` ``.

  `percentOf` e `lessonState` saem do renderer.

- [ ] **Step 1: Testes no learning, com os números do teste antigo do renderer:**
  - `percentOf`: 7/22 → 31; 199/200 → 99; 4/4 → 100; 0/0 → 0; 5/0 → 0; 130/100 → 100.
  - `lessonStatus` e `watchedPercent`:
    - (0, 600) → not-started, `null`;
    - (0, 0) → not-started;
    - (150, 600) → in-progress, 25;
    - (1, 7200) → 1;
    - (700, 600) → 99;
    - (30, 0) → in-progress, `null`;
    - concluída com (0, 600) ou (30, 0) → completed, `null`.
  - `getCourseTree`: `total` e `completedCount` iguais à soma que o `countLessons` do `Course.tsx` faz hoje sobre a fixture (módulos mais aulas sem módulo), e `percent` igual a `percentOf` deles. Escreva os números literais.
  - `listCourses`: `completedCount` e `percent` literais nos dois cards.
- [ ] **Step 2:** Run `npx vitest run tests/main/modules/learning`. Expected: FAIL.
- [ ] **Step 3:** Implemente no main. No renderer:
  - `progress-view.ts` fica só com `lessonLabel`, e seu teste cobre as quatro frases;
  - `Course.tsx` apaga `countLessons` e lê `tree.total`, `tree.completedCount`, `tree.percent`, `node.completedCount` e `lesson.status === 'completed'` (o checkbox);
  - `Library.tsx` lê `course.completedCount` e `course.percent`.
- [ ] **Step 4:** Run os quatro comandos e o build. Depois, `grep -rn "percentOf\|countLessons\|positionSec" src/renderer` não devolve nada.
- [ ] **Step 5: Commit:** `refactor: estado e porcentagens do progresso vêm prontos do learning`

---

### Task 4: A sessão de importação mora no main

Hoje `renderer/src/import-job.ts` controla o cancelamento idempotente e o descarte do rascunho. Como o rascunho vive no main, o main passa a manter **um rascunho por vez**, e o renderer só pede "cancelar".

**Files:**
- Modify: `src/main/modules/import/import-service.ts` e o teste dele
- Modify: `src/shared/api.ts`, `src/preload/index.ts`, `src/main/ipc.ts`, `tests/main/ipc.test.ts`
- Create: `src/renderer/src/latest.ts`, `tests/renderer/latest.test.ts`
- Delete: `src/renderer/src/import-job.ts`, `tests/renderer/import-job.test.ts`
- Modify: `src/renderer/src/screens/ChatPicker.tsx`

**Interfaces:**
- Produces (`AppApi['import']`): `analyze(chat)`, `cancel(): Promise<void>`, `save(draftId)`, `onProgress` e `onFloodWait`. Saem `cancelAnalyze` e `discard`. Canais: `import:analyze`, `import:cancel` e `import:save`; saem `import:cancelAnalyze` e `import:discard`. O doc do `cancel`: "Interrompe a análise em curso e descarta o rascunho que houver. Sem nada em curso, não faz nada."
- Produces (`ImportService`):
  - `analyzeLatest(chat, listeners)`: cancela a análise anterior e **descarta o rascunho atual** antes de começar. Ao terminar, o rascunho novo vira o atual.
  - `cancel(): void`: aborta a análise em curso e descarta o rascunho atual. Substitui `cancelAnalysis`.
  - `save(draftId)`: depois de salvar, o rascunho atual fica vazio.
  - `discard` deixa de ser público.
- Produces (renderer, `latest.ts`): `export function latest(): { begin(): () => boolean; invalidate(): void }`. `begin()` devolve um predicado que é `true` até o próximo `begin()` ou `invalidate()`.

O `ChatPicker` passa a fazer:
- `analyze`: `const isCurrent = picks.begin()`. Na resolução, só usa o resumo se `isCurrent()`. Na rejeição, só mostra o erro se `isCurrent()` e se o código não for `CANCELLED`.
- `toList` e a limpeza do efeito: `picks.invalidate()` e `void window.api.import.cancel().catch(() => {})`.
- `onSaved` não precisa mais de `release`.

O StrictMode desmonta o efeito uma vez em desenvolvimento. Nessa hora não há análise em curso (ela começa no clique), então o `cancel` não faz nada.

- [ ] **Step 1: Testes no main (`describe('one draft at a time')`)**, com o `gatedGateway`:
  - `cancel after the analysis resolved discards its draft`: depois de `cancel()`, `save(draftId)` lança `DRAFT_NOT_FOUND`.
  - `a new analysis discards the previous draft`: `save(primeiro.draftId)` lança `DRAFT_NOT_FOUND`, e `save(segundo.draftId)` funciona.
  - `cancel with nothing in flight does nothing`.
  - `cancel after save leaves the saved course alone`: depois de salvar e cancelar, `catalog.listCourses()` tem o curso.
  - Os testes de `analyzeLatest` da fase 3 continuam, com `cancelAnalysis` renomeado para `cancel`.
- [ ] **Step 2: Testes de `latest`:**
  - o predicado é `true` logo depois do `begin()`;
  - ele fica `false` depois de outro `begin()`;
  - ele fica `false` depois de `invalidate()`;
  - o predicado do `begin()` mais novo continua `true`.
- [ ] **Step 3:** Run `npx vitest run tests/main/modules/import tests/renderer/latest.test.ts`. Expected: FAIL.
- [ ] **Step 4:** Implemente o main, o contrato, o preload, o `ipc.ts` e o `ChatPicker`, e apague `import-job.ts` e o teste dele. No `ipc.test.ts`:
  - a lista de canais muda (`import:cancel` entra; `import:cancelAnalyze` e `import:discard` saem);
  - acrescente as asserções que faltavam desde a fase 3: `import:analyze` envia `('import:floodWait', 5)` ao `sender`; `player:openExternally` chama `playback.exportLesson('l1')` e `openPath('/tmp/aula.mp4')`.
- [ ] **Step 5:** Run os quatro comandos e o build. Depois, `grep -rn "cancelAnalyze\|import:discard\|import-job" src tests` não devolve nada.
- [ ] **Step 6: Commit:** `refactor: sessão de importação no main; renderer só cancela e ignora resultado velho`

---

### Task 5: `shared/types.ts` só com os DTOs do renderer

Esta tarefa é a mais mecânica e pode virar uma PR própria se crescer demais. As outras não dependem dela.

**Files:**
- Create: `src/main/modules/course-structure/types.ts`. Recebe `PathSegment`, `ParsedCaption`, `RawMessage`, `ClassifiedBy`, `DraftLesson`, `DraftNode`, `DraftMaterial` e `ClassifiedCourse`, e o `index.ts` exporta os tipos que outros módulos usam.
- Modify: `src/main/modules/catalog/types.ts`. Declara a entrada do `saveImportedCourse` com os campos que o catálogo grava (`ImportedCourse`, `ImportedNode`, `ImportedLesson`, `ImportedMaterial`). O catálogo não pode importar `course-structure`, e a compatibilidade estrutural fica a cargo do compilador na chamada em `modules/import`.
- Modify: `src/main/modules/telegram/gateway.ts`. Declara a mensagem que o gateway devolve (`TelegramMessage`), com a forma de `RawMessage`, pelo mesmo motivo.
- Modify: `src/main/modules/playback/cache-index.ts`. Recebe `CacheEntry`.
- Modify: `src/shared/types.ts`. Fica com `PeerRef`, `ChatSummary`, `LessonStatus`, `LessonView`, `NodeView`, `CourseTree`, `CourseCard`, `LessonPlayback`, `ImportSummary` e `CourseStrategy = 'guide' | 'captions' | 'chronological'` (usado por `ImportSummary` e `CourseTree`).
- Create: `tests/architecture/shared-types.test.ts`
- Modify: os imports nos testes. Use `git grep -l "shared/types"` para achá-los.
- Modify: `docs/superpowers/plans/2026-12-05-monolito-modular-roadmap.md`

**Interfaces:**
- Produces (`shared-types.test.ts`): `export function unusedSharedTypes(sharedSource: string, consumers: string[]): string[]`. São os nomes de `export type X` em `shared/types.ts` que não aparecem como palavra (`\bX\b`) em nenhum consumidor. Os consumidores são os arquivos de `src/renderer/`, `src/preload/` e `src/shared/api.ts`, mais o próprio `shared/types.ts` **sem a linha que declara `X`**.
  - Regra S1: `unusedSharedTypes(...)` é `[]`.
  - Casos sintéticos: um tipo só declarado aparece; um tipo usado por outro tipo exportado não aparece.

- [ ] **Step 1:** Escreva `shared-types.test.ts`. Run. Expected: S1 FALHA, listando `PathSegment`, `ParsedCaption`, `RawMessage`, `ClassifiedBy`, `DraftLesson`, `DraftNode`, `DraftMaterial`, `ClassifiedCourse` e `CacheEntry`.
- [ ] **Step 2:** Mova os tipos e acerte os imports em `src` e `tests`.
- [ ] **Step 3:** Run os quatro comandos e o build. Expected: PASS, com S1 verde. Os testes das regras de fronteira continuam verdes sem tocar em `ALLOWED_MODULE_DEPS`.
- [ ] **Step 4:** Atualize o roadmap:
  - fase 4 ✅, com o link e a branch;
  - corrija a linha da fase 3, que fala em `lesson-media` (hoje são `lesson-resolver.ts` e `lesson-exports.ts`);
  - recoloque nas pendências o ponto cego da T4: um `export const` de uma linha com SQL em minúsculas e tabela entre aspas ainda escapa da regra. A fase 3 o deu por resolvido, mas não está.
  - acrescente nas pendências a frase: "o comentário do `will-quit` em `index.ts` diz que o servidor parou de ler do banco; na verdade ele fechou as conexões, e um prefetch em curso pode terminar depois".
- [ ] **Step 5: Commit:** `refactor: shared/types só com os DTOs do renderer; catraca S1`

---

## Ao terminar a fase

**Verificação manual, que fica com o usuário**, porque nenhum teste enxerga as telas. Rode `npm run dev` e confira:
- [ ] Um erro de login de cada ação: código errado (sem botão), código expirado (`Recomeçar`), `api_id` recusado (`Corrigir credenciais`) e, sem internet, `Tentar de novo`.
- [ ] Importar: começar a análise de um chat, voltar antes de terminar e escolher outro. Não pode aparecer erro, e a prévia tem que ser a do segundo chat.
- [ ] Importar e salvar: o curso aparece na biblioteca.
- [ ] Biblioteca e curso: as porcentagens e as contagens são as de antes, e o texto de cada aula também (`não vista`, `N% assistido`, `concluída ✓`).
- [ ] Player: a aula retoma da posição salva, e uma concluída recomeça do zero.
