# Fase 1: Fundação e fronteiras do monolito modular. Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Criar a estrutura `src/main/modules/` e `src/main/platform/`, mover para ela os três contextos que já estão isolados (course-structure, learning, telegram) e instalar um teste de fronteiras que torna o baixo acoplamento verificável e impede regressões. Tudo isso sem mudar comportamento.

**Architecture:** Cada módulo é uma pasta com um `index.ts` que é sua única porta pública. Um teste de arquitetura em vitest lê os `import` de `src/`, classifica cada arquivo numa unidade (shared, renderer, preload, platform, módulo, legado) e falha em qualquer aresta proibida. Violações que já existem ficam numa lista de exceções conhecidas, e cada tarefa que as resolve remove a entrada (catraca). `db/`, `import/`, `media/`, `ipc.ts` e `index.ts` continuam como **legado** nesta fase. As fases 2 e 3 os convertem.

**Tech Stack:** TypeScript, Electron 44 (electron-vite 6), vitest, node:sqlite, GramJS (`telegram`).

**Spec:** [`docs/domain-analysis.md`](../../domain-analysis.md), com o [roadmap](2026-12-05-monolito-modular-roadmap.md) (arquitetura alvo e regras de dependência).

**Branch:** criada pelo usuário a partir da `main` em `a2aebb7`. Linha de base: 252 testes passando; typecheck e lint limpos.

## Global Constraints

- Nenhuma mudança de comportamento. Ficam iguais: os canais IPC, o formato do `AppApi`, o `window.api` exposto pelo preload, os códigos de erro que chegam ao renderer, os caminhos em disco (`library.db`, `cache/`, `secrets.bin`) e o schema (`user_version` continua 1).
- Mover arquivos sempre com `git mv`. O teste acompanha o código: `src/main/X/...` → `tests/main/X/...`.
- Nenhuma dependência nova no `package.json`.
- Comentários e mensagens de commit em português, como no resto do repositório.
- Ao fim de **toda** tarefa, os quatro comandos passam: `npm test`, `npm run typecheck:node`, `npm run typecheck:web`, `npm run lint`.
- O teste de fronteiras é catraca. Uma tarefa só **remove** entradas de `KNOWN_VIOLATIONS`. Adicionar uma entrada é falha de revisão.
- Toda mensagem de commit termina com a linha `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.

## Review Focus

1. **Erro `FLOOD` do GramJS ainda chega ao renderer como `FLOOD_WAIT`** depois que o mapeamento sai de `shared/errors.ts`. A Task 6 testa `ipcErrorCode`.
2. **O app empacotado ainda sobe:** o bundler do electron-vite resolve os novos caminhos de `src/main` e o asset `?asset` do ícone. A Task 6 roda `npx electron-vite build`.
3. **O teste de fronteiras não deixa passar imports que fogem da regex simples:** `import type` multilinha, `export * from`, `import()` dinâmico e import de pasta (resolvido para `index.ts`). A Task 1 cobre isso com uma fixture.
4. **A catraca acusa exceção obsoleta:** uma entrada em `KNOWN_VIOLATIONS` que não ocorre mais faz o teste falhar. A Task 1 testa isso.
5. **Os caminhos de dados do usuário não mudam com o `git mv` de `paths.ts`:** o `paths.test.ts` existente continua a assertar `library.db`, `cache` e `secrets.bin`. A Task 2 só move o teste, sem editar as asserções.

---

## Mapa de arquivos

| Depois | Antes | Responsabilidade |
| --- | --- | --- |
| `tests/architecture/import-graph.ts` | (novo) | Lê `src/` e devolve as arestas de import resolvidas |
| `tests/architecture/import-graph.test.ts` | (novo) | Testa o leitor de imports numa fixture temporária |
| `tests/architecture/boundaries.test.ts` | (novo) | Regras de dependência e `KNOWN_VIOLATIONS` |
| `src/main/platform/{paths,startup,navigation}.ts` | `src/main/*.ts` | Electron e SO |
| `src/main/modules/course-structure/*` | `src/main/structure/*` | Core: mensagens viram a árvore |
| `src/main/modules/learning/progress.ts` | `src/main/progress.ts` | Core: regras de progresso |
| `src/main/modules/telegram/*` | `src/main/telegram/*` | ACL do GramJS |
| `src/main/modules/telegram/errors.ts` | (novo) | `FLOOD` do GramJS vira `FLOOD_WAIT` |
| `src/main/ipc-errors.ts` | (novo) | Código de erro que cruza o IPC |
| `src/main/modules/*/index.ts` | (novo) | Porta pública de cada módulo |

---

### Task 1: Teste de fronteiras (catraca)

**Files:**
- Create: `tests/architecture/import-graph.ts`
- Create: `tests/architecture/import-graph.test.ts`
- Create: `tests/architecture/boundaries.test.ts`

**Interfaces:**
- Produces:
  - `export type Edge = { from: string; to: string }`. Os dois caminhos são relativos à raiz do repositório, com `/`, por exemplo `src/shared/api.ts`.
  - `export function collectImports(rootDir: string, srcDir?: string): Edge[]`, com `srcDir` padrão `'src'`.
  - `export type Unit = 'shared' | 'renderer' | 'preload' | 'platform' | 'legacy' | \`module:${string}\``
  - `export function unitOf(file: string): Unit`
  - Em `boundaries.test.ts`: `const ALLOWED_MODULE_DEPS: Record<string, string[]>` e `const KNOWN_VIOLATIONS: string[]`, com entradas no formato `'<from> -> <to>'`.

Regras do leitor (`collectImports`):
- Varre recursivamente `.ts` e `.tsx` de `srcDir`, incluindo `.d.ts`.
- Captura especificadores de `import ... from '<x>'` (também `import type` e as formas multilinha), `export ... from '<x>'`, `import '<x>'` e `import('<x>')`. Uma regex sobre o arquivo inteiro basta. Não precisa parser.
- Só especificadores relativos (começam com `.`). Remove o sufixo de query (`?asset`). Resolve na ordem: o caminho exato, `+'.ts'`, `+'.tsx'`, `+'.d.ts'`, `+'/index.ts'`, `+'/index.tsx'`.
- Descarta destinos fora de `srcDir`, como `resources/icon.png`.
- Normaliza separadores para `/`, para o teste passar também no Windows.

`unitOf` por prefixo:

| Prefixo | Unidade |
| --- | --- |
| `src/shared/` | `shared` |
| `src/renderer/` | `renderer` |
| `src/preload/` | `preload` |
| `src/main/platform/` | `platform` |
| `src/main/modules/<m>/` | `module:<m>` |
| qualquer outro em `src/main/` | `legacy` |

Regras em `boundaries.test.ts`. Cada `it` falha listando as arestas que violam a regra e não estão em `KNOWN_VIOLATIONS`:

| # | Regra |
| --- | --- |
| R1 | `shared` só importa `shared` |
| R2 | `renderer` só importa `renderer` ou `shared` |
| R3 | Aresta para `module:<m>` vinda de fora de `module:<m>` aponta exatamente para `src/main/modules/<m>/index.ts` |
| R4 | `platform` só importa `platform` ou `shared` |
| R5 | `module:<a>` → `module:<b>` exige que `b` esteja em `ALLOWED_MODULE_DEPS[a]` |
| R6 | `module:*` não importa `legacy`, `renderer` nem `preload` |
| R7 | Toda entrada de `KNOWN_VIOLATIONS` ainda ocorre. Se não ocorre, falha com a mensagem `remova de KNOWN_VIOLATIONS: <entrada>` |

`ALLOWED_MODULE_DEPS` inicial, copiado do roadmap:

```ts
const ALLOWED_MODULE_DEPS: Record<string, string[]> = {
  'course-structure': [],
  catalog: [],
  learning: ['catalog'],
  telegram: ['identity'],
  identity: [],
  import: ['telegram', 'course-structure', 'catalog'],
  playback: ['telegram', 'catalog']
}
```

`KNOWN_VIOLATIONS` inicial: `['src/shared/api.ts -> src/main/telegram/gateway.ts']`

- [ ] **Step 1: Escrever os testes do leitor**

Em `import-graph.test.ts`, crie numa pasta `mkdtempSync` uma fixture com `src/a.ts` contendo:
- `import type {\n  X\n} from './b'`
- `export * from './c'`
- `const m = import('./d')`
- `import icon from '../res/i.png?asset'`
- `import { y } from 'vitest'`

Crie também `src/b.ts`, `src/c.tsx` e `src/d/index.ts`. Asserções:

```ts
it('resolve import type multilinha, export from, import() e pasta com index', () => {
  expect(collectImports(dir).sort(byTo)).toEqual([
    { from: 'src/a.ts', to: 'src/b.ts' },
    { from: 'src/a.ts', to: 'src/c.tsx' },
    { from: 'src/a.ts', to: 'src/d/index.ts' }
  ])
})
it('classifica arquivos em unidades', () => {
  expect(unitOf('src/shared/api.ts')).toBe('shared')
  expect(unitOf('src/main/modules/telegram/gateway.ts')).toBe('module:telegram')
  expect(unitOf('src/main/platform/paths.ts')).toBe('platform')
  expect(unitOf('src/main/ipc.ts')).toBe('legacy')
  expect(unitOf('src/renderer/src/App.tsx')).toBe('renderer')
})
```

- [ ] **Step 2: Rodar e ver falhar**

Run: `npx vitest run tests/architecture/import-graph.test.ts`
Expected: FAIL porque `collectImports` não existe.

- [ ] **Step 3: Implementar `collectImports` e `unitOf` em `tests/architecture/import-graph.ts`**

Use `readdirSync(..., { recursive: true })`, `path.resolve` e `existsSync` para a ordem de resolução descrita acima.

- [ ] **Step 4: Rodar e ver passar**

Run: `npx vitest run tests/architecture/import-graph.test.ts`
Expected: PASS (2 testes)

- [ ] **Step 5: Escrever `boundaries.test.ts` com R1 a R7 sobre o repositório real**

Use `collectImports(resolve(__dirname, '../..'))`. Para provar que R7 funciona, extraia uma função pura `staleViolations(edges: Edge[], known: string[]): string[]` no próprio arquivo de teste e teste-a direto:

```ts
expect(staleViolations([{ from: 'src/a.ts', to: 'src/b.ts' }], ['src/x.ts -> src/y.ts']))
  .toEqual(['src/x.ts -> src/y.ts'])
```

- [ ] **Step 6: Rodar os quatro comandos**

Run: `npm test && npm run typecheck:node && npm run typecheck:web && npm run lint`
Expected: tudo passa. `boundaries.test.ts` passa porque a única violação real está em `KNOWN_VIOLATIONS`.

- [ ] **Step 7: Commit**

```bash
git add tests/architecture
git commit -m "test: teste de fronteiras entre módulos (catraca)"
```

### Task 2: `platform/` para paths, startup e navigation

**Files:**
- Move: `src/main/{paths,startup,navigation}.ts` → `src/main/platform/`
- Move: `tests/main/{paths,startup,navigation}.test.ts` → `tests/main/platform/`
- Modify: `src/main/index.ts` (imports), `src/main/telegram/secrets.ts:4` (`'../paths'` → `'../platform/paths'`)

**Interfaces:**
- Consumes: Task 1 (o teste de fronteiras passa a validar a unidade `platform`).
- Produces: `src/main/platform/paths.ts` (`paths`), `platform/startup.ts` (`startOrQuit`) e `platform/navigation.ts` (`isAppUrl`, `isExternalUrlAllowed`), com as mesmas assinaturas de hoje. Não há `index.ts` em `platform/`: ela não é módulo de negócio.

- [ ] **Step 1:** `git mv` os três fontes e os três testes. Corrija os imports relativos nos testes (`'../../src/main/paths'` → `'../../../src/main/platform/paths'`) e nos dois consumidores.
- [ ] **Step 2:** Run: `npm test && npm run typecheck:node && npm run typecheck:web && npm run lint`. Expected: tudo passa, com as asserções de `paths.test.ts` intactas (Review Focus 5) e R4 verde.
- [ ] **Step 3: Commit**

```bash
git add -A src/main tests/main
git commit -m "refactor: move paths, startup e navigation para main/platform"
```

### Task 3: Módulo `course-structure`

**Files:**
- Move: `src/main/structure/{classify,guide,caption,normalize}.ts` → `src/main/modules/course-structure/`
- Move: `tests/main/structure/*.test.ts` → `tests/main/modules/course-structure/`
- Create: `src/main/modules/course-structure/index.ts`
- Modify: `src/main/import/import-service.ts:10`, `tests/main/db/library-store.test.ts:6` (que importa `classify`)

**Interfaces:**
- Produces: `index.ts` exporta só `export { classify } from './classify'`, com a assinatura `classify(msgs: RawMessage[]): ClassifiedCourse`. `parseGuide`, `parseCaption` e `normalize` ficam internos. Os testes do próprio módulo podem importá-los direto, porque `tests/` não é verificado pelo teste de fronteiras.

- [ ] **Step 1:** `git mv` os fontes e os testes. Crie o `index.ts`. Faça os consumidores fora do módulo importarem de `modules/course-structure` (o `index`), nunca de `/classify`.
- [ ] **Step 2:** Run os quatro comandos. Expected: tudo passa; R3 verde (nenhum import profundo).
- [ ] **Step 3: Commit:** `git commit -m "refactor: módulo course-structure com porta pública"`

### Task 4: Módulo `learning` (regras de progresso)

**Files:**
- Move: `src/main/progress.ts` → `src/main/modules/learning/progress.ts`
- Move: `tests/main/progress.test.ts` → `tests/main/modules/learning/progress.test.ts`
- Create: `src/main/modules/learning/index.ts`
- Modify: `src/main/db/library-store.ts:15`

**Interfaces:**
- Produces: `index.ts` exporta `applyProgress(prevCompleted: boolean, positionSec: number, durationSec: number): { positionSec: number; completed: boolean }` e `resumeAt(positionSec: number, durationSec: number, completed: boolean): number`. As constantes `COMPLETE_RATIO = 0.9` e `FINISHED_RATIO = 0.98` continuam internas e com esses valores.
- Nota: `db/library-store.ts` (legado) importar `modules/learning` é permitido. A fase 2 move o progresso persistido para dentro do módulo.

- [ ] **Step 1:** `git mv`, crie o `index.ts` e aponte `library-store.ts` para `'../modules/learning'`.
- [ ] **Step 2:** Run os quatro comandos. Expected: tudo passa.
- [ ] **Step 3: Commit:** `git commit -m "refactor: módulo learning com as regras de progresso"`

### Task 5: Módulo `telegram` (ACL)

**Files:**
- Move: `src/main/telegram/{gateway,gramjs-gateway,connection,retry,secrets,secure-storage}.ts` → `src/main/modules/telegram/`
- Move: `tests/main/telegram/*.test.ts` → `tests/main/modules/telegram/`
- Create: `src/main/modules/telegram/index.ts`
- Modify (imports): `src/main/index.ts`, `src/main/ipc.ts`, `src/main/import/import-service.ts`, `src/main/media/{block-cache,lesson-media,media-server}.ts`, `src/shared/api.ts:1` e os testes de `tests/main/{import,media}` que importam `telegram/gateway`. Os imports internos do módulo para `platform/paths` passam a ser `'../../platform/paths'`.

**Interfaces:**
- Produces: `index.ts` exporta exatamente o que o código de fora usa hoje:
  - tipos: `TelegramGateway`, `MediaHandle`, `ChatSummary`
  - valores: `TelegramConnection`, `createGramjsGateway`, `secrets`
  - `retry`, `secure-storage`, `CALL_TIMEOUT_MS` e `Secrets` ficam internos
- `KNOWN_VIOLATIONS`: troque `'src/shared/api.ts -> src/main/telegram/gateway.ts'` por `'src/shared/api.ts -> src/main/modules/telegram/index.ts'`. A violação é a mesma com o caminho novo, e a Task 6 a remove. Essa troca é a única edição permitida na lista que não é remoção.

- [ ] **Step 1:** `git mv` os fontes e os testes, crie o `index.ts` e atualize os consumidores para `modules/telegram` (o `index`).
- [ ] **Step 2:** Run os quatro comandos. Expected: tudo passa; R3 e R6 verdes.
- [ ] **Step 3: Commit:** `git commit -m "refactor: módulo telegram como camada anticorrupção"`

### Task 6: `shared/` sem depender de `main/`

**Files:**
- Modify: `src/shared/types.ts`: passa a definir `export type ChatSummary = { peer: PeerRef; title: string; kind: 'channel' | 'group' }`
- Modify: `src/shared/api.ts:1-4`: importa `ChatSummary` de `'./types'` e mantém o `export type { ChatSummary }`
- Modify: `src/main/modules/telegram/gateway.ts:3`: importa `ChatSummary` de `shared/types` e a reexporta, sem redefinir o tipo
- Modify: `src/shared/errors.ts:7-8`: remove o caso `'FLOOD'`
- Create: `src/main/modules/telegram/errors.ts` e a exportação em `modules/telegram/index.ts`
- Create: `src/main/ipc-errors.ts`
- Modify: `src/main/ipc.ts:39`: `throw new Error(ipcErrorCode(error))`
- Move test: o caso `FLOOD` de `tests/shared/errors.test.ts:18` sai do arquivo. Ele passa a ser testado em `tests/main/ipc-errors.test.ts`.
- Modify: `tests/architecture/boundaries.test.ts`: `KNOWN_VIOLATIONS = []`

**Interfaces:**
- Produces:
  - `telegramErrorCode(error: unknown): string | null` em `modules/telegram/errors.ts`. Devolve `'FLOOD_WAIT'` quando `(error as { errorMessage?: unknown })?.errorMessage === 'FLOOD'` e `null` em todos os outros casos.
  - `ipcErrorCode(error: unknown): string` em `src/main/ipc-errors.ts`, igual a `telegramErrorCode(error) ?? toErrorCode(error)`.
  - `toErrorCode` e `fromInvokeError` em `shared/errors.ts` mantêm a assinatura.

- [ ] **Step 1: Escrever o teste que falha**

```ts
// tests/main/ipc-errors.test.ts
it('FLOOD do GramJS chega ao renderer como FLOOD_WAIT', () => {
  expect(ipcErrorCode(Object.assign(new Error(), { errorMessage: 'FLOOD', seconds: 90 }))).toBe('FLOOD_WAIT')
})
it('mantém o mapeamento de shared/errors', () => {
  expect(ipcErrorCode(new Error('NO_VIDEOS'))).toBe('NO_VIDEOS')
  expect(ipcErrorCode(new Error('lesson not found: x'))).toBe('LESSON_NOT_FOUND')
  expect(ipcErrorCode(new Error('falhou com dado pessoal'))).toBe('UNKNOWN')
})
```

E, em `tests/shared/errors.test.ts`, troque a asserção da linha 18 por:

```ts
expect(toErrorCode(Object.assign(new Error(), { errorMessage: 'FLOOD' }))).toBe('FLOOD')
```

(`'FLOOD'` já tem o formato de código `^[A-Z][A-Z0-9_]+$`. Sem o caso especial, ele passa como está. Por isso `ipcErrorCode` consulta `telegramErrorCode` **antes** de `toErrorCode`.)

- [ ] **Step 2:** Run `npx vitest run tests/main/ipc-errors.test.ts tests/shared/errors.test.ts`. Expected: FAIL, porque `ipcErrorCode` não existe e `toErrorCode` ainda mapeia `FLOOD`.
- [ ] **Step 3:** Implemente `telegramErrorCode`, `ipcErrorCode`, as mudanças em `shared/` e use `ipcErrorCode` no `handle` de `ipc.ts`. Esvazie `KNOWN_VIOLATIONS`.
- [ ] **Step 4:** Run os quatro comandos. Expected: tudo passa; R1 verde sem exceções.
- [ ] **Step 5:** Run `npx electron-vite build`. Expected: build de main, preload e renderer sem erros (Review Focus 2). Não commite `out/`, que é ignorado.
- [ ] **Step 6: Commit**

```bash
git add -A src tests
git commit -m "refactor: shared não depende de main; mapeamento de FLOOD fica no módulo telegram"
```

---

## Ao terminar a fase

- `grep -rn "src/main/\(structure\|telegram\)/\|main/progress\|main/paths" src tests` sem resultados.
- `KNOWN_VIOLATIONS` vazio.
- Atualize o roadmap: marque a fase 1 como concluída e escreva o plano da fase 2 a partir do código novo.
