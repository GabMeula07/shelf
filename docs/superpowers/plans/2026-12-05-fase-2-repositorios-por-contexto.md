# Fase 2: Repositórios por contexto. Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Desfazer o god object `LibraryStore`. Cada tabela do SQLite passa a ter um único dono:

| Dono | Tabelas |
| --- | --- |
| `modules/catalog` | `courses`, `nodes`, `lessons`, `materials` |
| `modules/learning` | `progress` |
| `modules/playback` | `cache_entries` |
| `platform` | `settings` |

Um teste de arquitetura garante que nenhum outro código toca essas tabelas. Os read models do renderer (`CourseCard`, `CourseTree` e `LessonPlayback`) passam a ser compostos pelo `learning`. Nada muda de comportamento.

**Architecture:** Uma conexão SQLite por processo (`openDatabase` em `platform/db`) é injetada em todos os repositórios. O Catalog devolve a **estrutura** do curso sem progresso. O `ProgressRepository` lê o progresso por lista de ids de aula, sem JOIN com tabelas do catálogo. O serviço `Learning` junta os dois e monta os DTOs de hoje. A migração é estranguladora: o `LibraryStore` vai delegando aos repositórios novos tarefa a tarefa e só some na Task 6. Até lá, o teste de caracterização (`tests/main/db/library-store.test.ts`) segura o comportamento.

**Tech Stack:** TypeScript, Electron 44, `node:sqlite` (`DatabaseSync`), vitest.

**Spec:** [`docs/domain-analysis.md`](../../domain-analysis.md) (problemas 3 e 8; contextos Catalog, Learning e Playback). Roadmap: [`2026-12-05-monolito-modular-roadmap.md`](2026-12-05-monolito-modular-roadmap.md).

**Branch:** `refactor/fase-2-repositorios`, criada a partir da `main` em `cdbbff8`. Linha de base: 274 testes; typecheck e lint limpos.

## Global Constraints

- **Nenhuma mudança de comportamento visível.** Ficam iguais: os canais IPC, o `AppApi`, os DTOs em `shared/types.ts` (inclusive `LessonPlayback` com `peer` e `messageId` até a fase 4) e os caminhos em disco.
- **Schema congelado:** o `MIGRATIONS` não muda e o `user_version` continua 1. Um `library.db` v1 com dados reabre sem migração.
- **Uma só conexão:** um `DatabaseSync` por processo, aberto em `src/main/index.ts` com `openDatabase(paths.db())`, passado a todos os repositórios e fechado no `will-quit` depois de `server.stop()`. Nenhum repositório abre a própria conexão.
- **Mensagens de erro exatas:** `` `lesson not found: ${id}` `` e `` `course not found: ${id}` ``, porque `toErrorCode` as converte em `LESSON_NOT_FOUND` e `COURSE_NOT_FOUND`.
- **Invariantes preservadas:**
  - `setCompleted` verifica que a aula existe antes de gravar.
  - `setCourseSpeed` não faz nada, sem erro, quando o curso não existe.
  - `saveProgress` com posição não finita devolve `{ completed: <anterior> }` sem gravar nada.
  - `findCourseByPeer` ignora o `accessHash`.
  - `player:open` consulta o banco antes de `cache.setActive`.
  - `listCourses` ordena por `imported_at, rowid`.
  - `nextLessonId` segue a ordem: módulos em pré-ordem (as aulas do nó, depois os filhos) e, por último, as aulas sem módulo.
- **Mover com `git mv`**. Os testes espelham o código.
- **Ao fim de toda tarefa** os quatro comandos passam: `npm test`, `npm run typecheck:node`, `npm run typecheck:web` e `npm run lint` (0 avisos).
- As catracas (`KNOWN_VIOLATIONS` e `KNOWN_TABLE_VIOLATIONS`) só **perdem** entradas.
- Commits em português, terminando com uma linha `Co-Authored-By: Claude <modelo> <noreply@anthropic.com>`.

## Review Focus

1. **Banco v1 com dados reabre igual.** O teste "reopens an existing database file" continua, agora sobre `openDatabase` (Task 2).
2. **O cache já gravado continua valendo:** linhas de `cache_entries` e arquivos `.bin` gravados antes da mudança são lidos como cache (Task 3, teste `reads entries written before the split`).
3. **Ids desconhecidos geram os mesmos códigos.** `Learning` e `CatalogRepository` lançam as mensagens exatas (Tasks 4 e 5, testes `throws for unknown ids`).
4. **Contagens e encadeamento iguais:** `NodeView.total`/`completed` e `nextLessonId` iguais aos de hoje nos cursos da fixture. Os blocos `describe` de `library-store.test.ts` migram com as asserções **literais** (Task 5).
5. **O limite de cache tem uma única fonte:** `enforceLimit` lê o setting a cada chamada, e o default vem de uma única constante (Task 3).

---

## Mapa de arquivos

| Arquivo | Responsabilidade |
| --- | --- |
| `tests/architecture/tables.test.ts` | Catraca de posse de tabelas |
| `src/main/platform/db/database.ts` | `openDatabase` e `Db` (run/get/all/transaction/close) |
| `src/main/platform/db/migrations.ts` | Movido de `src/main/db/migrations.ts`, sem alteração |
| `src/main/platform/settings.ts` | `Settings`, dono de `settings` |
| `src/main/modules/playback/{index,cache-index,cache-limit}.ts` | Índice do cache e limite padrão |
| `src/main/modules/catalog/{index,catalog-repository,reading-order,types}.ts` | Estrutura dos cursos |
| `src/main/modules/learning/{progress-repository,learning}.ts` | Progresso e composição dos read models |
| `src/main/db/` | Removida na Task 6 |

---

### Task 1: Catraca de posse de tabelas (com a fase 1 marcada no roadmap)

O commit `b6dcf5d` (roadmap: fase 1 concluída) já está na branch. Nada a fazer com ele.

**Files:**
- Create: `tests/architecture/tables.test.ts`
- Modify: `tests/architecture/import-graph.ts` (exportar `listSourceFiles` se ainda não houver um equivalente)

**Interfaces:**
- Consumes: `unitOf(file: string): Unit` e o percurso de arquivos de `tests/architecture/import-graph.ts`.
- Produces:
  - `export function tableRefs(source: string): string[]`: nomes de tabela, em minúsculas e sem repetição, extraídos de `/\b(?:FROM|JOIN|INTO|UPDATE)\s+([a-z_]+)/gi`;
  - `const TABLE_OWNERS: Record<string, Unit>`;
  - `const KNOWN_TABLE_VIOLATIONS: string[]`, com entradas no formato `'<arquivo> -> <tabela>'`.

`TABLE_OWNERS`:

```ts
const TABLE_OWNERS: Record<string, Unit> = {
  courses: 'module:catalog',
  nodes: 'module:catalog',
  lessons: 'module:catalog',
  materials: 'module:catalog',
  progress: 'module:learning',
  cache_entries: 'module:playback',
  settings: 'platform'
}
```

Regras:
- **T1:** toda referência a uma tabela de `TABLE_OWNERS`, em arquivo `.ts` sob `src/main/`, vem de um arquivo cuja unidade é a dona. Exceção: `src/main/platform/db/migrations.ts` e o caminho antigo `src/main/db/migrations.ts`.
- **T2:** toda entrada de `KNOWN_TABLE_VIOLATIONS` ainda ocorre. Se não ocorre, falha com `remova de KNOWN_TABLE_VIOLATIONS: <entrada>`.
- **T3:** toda tabela criada em `MIGRATIONS` está em `TABLE_OWNERS`. Leia `CREATE TABLE (\w+)` do arquivo de migrações.

`KNOWN_TABLE_VIOLATIONS` inicial é exatamente o que o código de hoje faz:

```ts
const KNOWN_TABLE_VIOLATIONS = [
  'src/main/db/library-store.ts -> cache_entries',
  'src/main/db/library-store.ts -> courses',
  'src/main/db/library-store.ts -> lessons',
  'src/main/db/library-store.ts -> materials',
  'src/main/db/library-store.ts -> nodes',
  'src/main/db/library-store.ts -> progress',
  'src/main/db/library-store.ts -> settings'
]
```

- [ ] **Step 1: Escrever os testes de `tableRefs`**

```ts
it('extrai tabelas de SELECT, JOIN, INSERT, REPLACE, UPDATE e DELETE', () => {
  const sql = `SELECT l.* FROM lessons l LEFT JOIN progress p ON p.lesson_id = l.id;
    INSERT OR REPLACE INTO cache_entries (x) VALUES (?); UPDATE courses SET speed = ?;
    DELETE FROM settings WHERE key = ?`
  expect(tableRefs(sql).sort()).toEqual(['cache_entries', 'courses', 'lessons', 'progress', 'settings'])
})
it('ignora palavras que não são tabela conhecida', () => {
  expect(tableRefs("throw new Error('lesson not found: x')")).toEqual([])
})
```

O segundo caso passa porque a regra só considera tabelas de `TABLE_OWNERS`. Filtre na regra, não em `tableRefs`.

- [ ] **Step 2:** Run `npx vitest run tests/architecture/tables.test.ts`. Expected: FAIL (`tableRefs` não existe).
- [ ] **Step 3:** Implemente `tableRefs` e as regras T1 a T3 sobre o repositório real. Extraia as regras como funções puras e teste cada uma com casos sintéticos, um proibido e um permitido, como em `boundaries.test.ts`.
- [ ] **Step 4:** Run os quatro comandos. Expected: tudo passa.
- [ ] **Step 5: Commit:** `test: catraca de posse das tabelas do SQLite`

### Task 2: `platform/db` e `platform/settings`

**Files:**
- Move: `src/main/db/migrations.ts` → `src/main/platform/db/migrations.ts`
- Create: `src/main/platform/db/database.ts`, `src/main/platform/settings.ts`
- Create: `tests/main/platform/db/database.test.ts`, `tests/main/platform/settings.test.ts`
- Modify: `src/main/db/library-store.ts`. O construtor passa a ser `constructor(db: Db)`, sem `close()` próprio. `getSetting`/`setSetting` delegam a um `Settings` interno.
- Modify: `src/main/index.ts`. `const db = openDatabase(paths.db())`, depois `new LibraryStore(db)`, e `db.close()` no `will-quit` no lugar de `store.close()`.
- Modify: os testes que fazem `new LibraryStore(':memory:')` passam a fazer `new LibraryStore(openDatabase(':memory:'))` e a chamar `db.close()` no `afterEach`. São eles: `tests/main/db/library-store.test.ts`, `tests/main/media/*.test.ts` e `tests/main/import/import-service.test.ts`.
- Modify: `tests/architecture/tables.test.ts`. Remova `'src/main/db/library-store.ts -> settings'`.

**Interfaces:**
- Produces, em `platform/db/database.ts`:

```ts
export interface Db {
  run(sql: string, ...params: SQLInputValue[]): void
  get<T>(sql: string, ...params: SQLInputValue[]): T | undefined
  all<T>(sql: string, ...params: SQLInputValue[]): T[]
  /** BEGIN, work, COMMIT; ROLLBACK e relança se `work` lançar. */
  transaction(work: () => void): void
  close(): void
}
export function openDatabase(path: string): Db // abre DatabaseSync e roda migrate()
```

- Produces, em `platform/settings.ts`:

```ts
export class Settings {
  constructor(db: Db)
  get(key: string): string | null
  set(key: string, value: string): void
}
```

O SQL é o de hoje em `library-store.ts:339-346`.

- [ ] **Step 1: Escrever os testes**

Em `database.test.ts`, mova o teste `'reopens an existing database file'` de `library-store.test.ts:307` adaptado a `openDatabase`. Grave uma linha em `settings`, feche, reabra o mesmo arquivo e leia. Mantenha as asserções e acrescente esta:

```ts
expect(reopened.get<{ user_version: number }>('PRAGMA user_version')).toEqual({ user_version: 1 })
```

Teste também a transação:

```ts
it('desfaz a transação quando o trabalho lança', () => {
  expect(() => db.transaction(() => {
    db.run("INSERT INTO settings (key, value) VALUES ('a', '1')")
    throw new Error('boom')
  })).toThrow('boom')
  expect(db.get("SELECT * FROM settings WHERE key = 'a'")).toBeUndefined()
})
```

Em `settings.test.ts`, mova o teste `'stores settings'` (`library-store.test.ts:300`) com as asserções literais, trocando `store.getSetting`/`setSetting` por `settings.get`/`set`.

- [ ] **Step 2:** Run `npx vitest run tests/main/platform`. Expected: FAIL (módulos inexistentes).
- [ ] **Step 3:** `git mv` de `migrations.ts`, implemente `database.ts` e `settings.ts`, adapte o `LibraryStore` e os consumidores.
- [ ] **Step 4:** Run os quatro comandos. Expected: tudo passa.
- [ ] **Step 5: Commit:** `refactor: conexão única em platform/db e Settings como dono da tabela settings`

### Task 3: `modules/playback` com o índice do cache e uma fonte única do limite

**Files:**
- Create: `src/main/modules/playback/index.ts`, `cache-index.ts`, `cache-limit.ts`
- Create: `tests/main/modules/playback/cache-index.test.ts`
- Modify: `src/main/media/block-cache.ts`. O construtor passa a ser `constructor(dir: string, index: CacheIndex, settings: Pick<Settings, 'get'>)`. Remova `DEFAULT_LIMIT` e use `CACHE_LIMIT_DEFAULT_BYTES` e `CACHE_LIMIT_SETTING`.
- Modify: `src/main/index.ts`. Faça o seed com `CACHE_LIMIT_SETTING`/`CACHE_LIMIT_DEFAULT_BYTES`, remova a constante local `CACHE_LIMIT_BYTES` e use `new BlockCache(paths.cacheDir(), new CacheIndex(db), settings)`.
- Modify: `src/main/db/library-store.ts`. Remova `getCacheEntry`, `putCacheEntry`, `deleteCacheEntry`, `listCacheEntriesByLastAccess` e `toCacheEntry`/`CacheRow`.
- Modify: `tests/main/media/{block-cache,lesson-media,media-server}.test.ts` (construção do `BlockCache`).
- Modify: `tests/architecture/tables.test.ts`. Remova `'src/main/db/library-store.ts -> cache_entries'`.

**Interfaces:**
- Produces, em `modules/playback/index.ts`: `CacheIndex`, `CACHE_LIMIT_DEFAULT_BYTES` e `CACHE_LIMIT_SETTING`.

```ts
// cache-limit.ts
export const CACHE_LIMIT_SETTING = 'cache.limitBytes'
export const CACHE_LIMIT_DEFAULT_BYTES = 5368709120
// cache-index.ts. O SQL é o de hoje em library-store.ts:312-337.
export class CacheIndex {
  constructor(db: Db)
  get(lessonId: string): CacheEntry | null
  put(entry: CacheEntry): void
  delete(lessonId: string): void
  listByLastAccess(): CacheEntry[]
}
```

- `src/main/media/` continua legado e importa só `modules/playback` (o index). `BlockCache` só vai para dentro do módulo na fase 3.

- [ ] **Step 1: Escrever os testes**

Em `cache-index.test.ts`, mova o teste `'stores, updates, lists and deletes cache entries'` (`library-store.test.ts:288`) com as asserções literais. Acrescente:

```ts
it('reads entries written before the split', () => {
  // linha gravada com o SQL exato do LibraryStore antigo
  db.run(`INSERT OR REPLACE INTO cache_entries
    (lesson_id, size_bytes, total_blocks, present, bytes_cached, last_access)
    VALUES (?, ?, ?, ?, ?, ?)`, 'l1', 10, 1, new Uint8Array([1]), 10, 5)
  expect(index.get('l1')).toEqual({ lessonId: 'l1', sizeBytes: 10, totalBlocks: 1,
    present: new Uint8Array([1]), bytesCached: 10, lastAccess: 5 })
})
```

No `block-cache.test.ts`, acrescente:

```ts
it('usa o limite padrão único quando não há setting', () => {
  expect(CACHE_LIMIT_DEFAULT_BYTES).toBe(5368709120)
  // sem setting gravado, enforceLimit não remove uma entrada pequena
})
```

Complete a segunda asserção com uma entrada de 1 bloco que precisa continuar presente depois de `enforceLimit()`.

- [ ] **Step 2:** Run `npx vitest run tests/main/modules/playback tests/main/media`. Expected: FAIL.
- [ ] **Step 3:** Implemente e adapte os consumidores.
- [ ] **Step 4:** Run os quatro comandos. Também `grep -rn "5368709120" src` deve encontrar uma única ocorrência, em `cache-limit.ts`.
- [ ] **Step 5: Commit:** `refactor: módulo playback dono do índice do cache e do limite padrão`

### Task 4: `modules/catalog` com o `CatalogRepository`

**Files:**
- Create: `src/main/modules/catalog/index.ts`, `types.ts`, `reading-order.ts`, `catalog-repository.ts`
- Create: `tests/main/modules/catalog/catalog-repository.test.ts`, `reading-order.test.ts`
- Modify: `src/main/db/library-store.ts`. `saveImportedCourse`, `findCourseByPeer` e `setCourseSpeed` delegam ao `CatalogRepository`. As leituras com progresso (`listCourses`, `getCourseTree`, `getLessonPlayback`, `saveProgress`, `setCompleted`) ficam como estão até a Task 5, para não duplicar a composição que é dela.
- Modify: `tests/architecture/tables.test.ts`. Remova só `'src/main/db/library-store.ts -> materials'`. As outras tabelas ainda aparecem nas leituras que ficaram, e a catraca acusaria a remoção.

**Interfaces:**
- Produces, em `modules/catalog/types.ts`, exportados pelo index:

```ts
export type StructureLesson = {
  id: string; code: string | null; number: string | null; title: string; durationSec: number
}
export type StructureNode = {
  id: string; kind: 'module' | 'section'; number: string | null; title: string
  children: StructureNode[]; lessons: StructureLesson[]
}
export type CourseStructure = {
  id: string; title: string; strategy: string; speed: number
  modules: StructureNode[]; unassigned: StructureLesson[]
}
export type CourseSummary = { id: string; title: string; lessons: StructureLesson[] }
export type CatalogLesson = StructureLesson & {
  courseId: string; peer: PeerRef; messageId: number; sizeBytes: number; mimeType: string
}
```

- `reading-order.ts`: `export function readingOrder(c: Pick<CourseStructure, 'modules' | 'unassigned'>): StructureLesson[]`. Percorre os módulos em pré-ordem (as aulas do nó, depois os filhos) e põe `unassigned` no fim.
- `catalog-repository.ts`:

```ts
export class CatalogRepository {
  constructor(db: Db)
  saveImportedCourse(peer: PeerRef, title: string, c: ClassifiedCourse, lastMessageId: number): string
  findCourseByPeer(peer: PeerRef): string | null      // ignora accessHash
  listCourses(): CourseSummary[]                       // ORDER BY imported_at, rowid; aulas na ordem de leitura
  getCourseStructure(courseId: string): CourseStructure // lança `course not found: ${id}`
  getLesson(lessonId: string): CatalogLesson           // lança `lesson not found: ${id}`
  setLessonDuration(lessonId: string, durationSec: number): void
  setCourseSpeed(courseId: string, speed: number): void // id desconhecido: não faz nada
}
```

- `listCourses()` evita N+1: uma consulta de cursos e uma de todas as aulas, ordenadas como `getCourseStructure` as ordenaria.

- [ ] **Step 1: Escrever os testes**

Use a fixture `classify([...])` de `library-store.test.ts:16-22`. Testes:
- `'rolls back a failed import'` e `'find course by peer'` (ambos os `it`), movidos com as asserções literais e chamados no repositório.
- `'monta a estrutura com módulos, seções e aulas em ordem, sem progresso'`: a estrutura tem os mesmos títulos, números e `kind` que o `CourseTree` de hoje. `StructureLesson` **não** tem `positionSec` nem `completed`: `expect(Object.keys(lesson).sort()).toEqual(['code','durationSec','id','number','title'])`.
- `'throws for unknown ids'`: `getCourseStructure('x')` lança `'course not found: x'` e `getLesson('y')` lança `'lesson not found: y'`.
- `'setCourseSpeed ignora curso desconhecido'`: não lança.
- `reading-order.test.ts`: em uma estrutura sintética com o módulo A (aula a1, seção A.1 com a2) e o módulo B (aula b1), mais a aula u1 sem módulo, `readingOrder(...).map(l => l.id)` vale `['a1','a2','b1','u1']`.

- [ ] **Step 2:** Run `npx vitest run tests/main/modules/catalog`. Expected: FAIL.
- [ ] **Step 3:** Implemente com o SQL de hoje (`library-store.ts:91-174, 203-243, 308-310, 348-358`). Faça o `LibraryStore` delegar.
- [ ] **Step 4:** Run os quatro comandos. Expected: `library-store.test.ts` continua verde sem mudar uma asserção.
- [ ] **Step 5: Commit:** `refactor: módulo catalog dono de cursos, nós, aulas e materiais`

### Task 5: `learning` com o `ProgressRepository` e a composição dos read models

**Files:**
- Create: `src/main/modules/learning/progress-repository.ts`, `learning.ts`
- Modify: `src/main/modules/learning/index.ts` (exporta também `Learning` e `ProgressRepository`)
- Move: `tests/main/db/library-store.test.ts` → `tests/main/modules/learning/learning.test.ts` (`git mv`). Os `describe` `course tree`, `progress`, `durations` e `playback` passam a usar `Learning`. Os que já migraram nas Tasks 2 a 4 saem do arquivo.
- Modify: `src/main/db/library-store.ts`. Vira fachada fina que delega todos os métodos a `Learning` e `CatalogRepository`, sem SQL próprio.
- Modify: `tests/architecture/tables.test.ts`. `KNOWN_TABLE_VIOLATIONS = []`.

**Interfaces:**
- Consumes: `CatalogRepository`, `readingOrder` e os tipos da Task 4; `applyProgress`/`resumeAt` (já em `learning`); `Db`.
- Produces:

```ts
export type LessonProgress = { positionSec: number; completed: boolean; lastWatchedAt: number | null }
export class ProgressRepository {
  constructor(db: Db)
  forLessons(lessonIds: string[]): Map<string, LessonProgress> // só ids com linha em progress
  record(lessonId: string, positionSec: number, completed: boolean, now: number): void // upsert de library-store.ts:276-289
  mark(lessonId: string, completed: boolean, now: number): void // upsert de library-store.ts:296-305
}
export class Learning {
  constructor(catalog: CatalogRepository, progress: ProgressRepository, now?: () => number) // now padrão: Date.now
  listCourses(): CourseCard[]
  getCourseTree(courseId: string): CourseTree
  getLessonPlayback(lessonId: string): LessonPlayback
  saveProgress(lessonId: string, positionSec: number, durationSec: number): { completed: boolean }
  setCompleted(lessonId: string, completed: boolean): void
  setCourseSpeed(courseId: string, speed: number): void // delega a catalog.setCourseSpeed
}
```

Regras de composição. Os valores são os de hoje.
- `NodeView.total` e `completed` contam a subárvore inteira: as aulas do nó mais as dos filhos.
- `CourseCard.resume` é a aula do curso com o maior `lastWatchedAt` não nulo, com `positionSec: resumeAt(...)`. É `null` se não houver nenhuma.
- `LessonPlayback.nextLessonId` é a aula seguinte em `readingOrder(structure)`, ou `null`.
- Em `saveProgress`:
  - posição não finita devolve `{ completed: <anterior> }` sem gravar;
  - duração informada finita e maior que 0 vai para `catalog.setLessonDuration`; senão, usa a duração guardada;
  - `applyProgress` decide `completed`;
  - `record` grava.
- `setCompleted` chama `catalog.getLesson(id)` antes de `mark` para garantir `lesson not found`.

- [ ] **Step 1: Escrever os testes**

`git mv` o arquivo de teste. Troque o `beforeEach` para montar `openDatabase(':memory:')`, depois `CatalogRepository`, `ProgressRepository` e `Learning`. Use `catalog.saveImportedCourse` e `learning.getCourseTree`. Mantenha **todas** as asserções dos `describe` `course tree`, `progress`, `durations` e `playback` literalmente iguais, trocando só o receptor (`store.` → `learning.` ou `catalog.`). Acrescente um teste de `ProgressRepository.forLessons`:

```ts
expect(progress.forLessons(['nada'])).toEqual(new Map())
```

- [ ] **Step 2:** Run `npx vitest run tests/main/modules/learning`. Expected: FAIL (`Learning` não existe).
- [ ] **Step 3:** Implemente e reduza o `LibraryStore` a uma fachada.
- [ ] **Step 4:** Run os quatro comandos. Expected: tudo passa; `KNOWN_TABLE_VIOLATIONS` vazio.
- [ ] **Step 5: Commit:** `refactor: learning compõe biblioteca, curso e reprodução a partir do catálogo e do progresso`

### Task 6: Religar os consumidores e apagar o `LibraryStore`

**Files:**
- Modify: `src/main/import/import-service.ts`. Recebe `CatalogRepository` (de `modules/catalog`) no lugar de `LibraryStore`.
- Modify: `src/main/media/lesson-media.ts`. `lessonResolver(catalog: Pick<CatalogRepository, 'getLesson'>, gw)` lê `peer`, `messageId`, `sizeBytes` e `mimeType` de `catalog.getLesson`.
- Modify: `src/main/ipc.ts`. `Services` passa a ser `{ catalog, learning, cache, server, connection, imports, exports }`:

  | Canal | Chamada |
  | --- | --- |
  | `library:list` | `learning.listCourses()` |
  | `library:course` | `learning.getCourseTree` |
  | `player:open` | `learning.getLessonPlayback` antes de `cache.setActive` |
  | `player:saveProgress` | `learning.saveProgress` |
  | `player:setCompleted` | `learning.setCompleted` |
  | `player:setSpeed` | `learning.setCourseSpeed` (a validação `INVALID_SPEED` continua em `ipc.ts` até a fase 3) |
  | `player:openExternally` | `catalog.getLesson(id).title` |

- Modify: `src/main/index.ts`. Monta `db`, `settings`, `catalog`, `progress`, `learning` e `cacheIndex`, e passa cada um a quem precisa. Fecha `db` no `will-quit` depois de `server.stop()`.
- Delete: `src/main/db/library-store.ts` e a pasta `src/main/db/`.
- Modify: `tests/main/import/import-service.test.ts` e `tests/main/media/*.test.ts` para usar `CatalogRepository`.
- Modify: `docs/superpowers/plans/2026-12-05-monolito-modular-roadmap.md`. Marque a fase 2 como ✅.

**Interfaces:**
- Consumes: `CatalogRepository` (Task 4), `Learning`/`ProgressRepository` (Task 5), `CacheIndex`/`CACHE_LIMIT_*` (Task 3), `openDatabase`/`Settings` (Task 2).

- [ ] **Step 1:** Adapte os testes de `import` e `media` para construir `CatalogRepository` sobre `openDatabase(':memory:')`. Run: os testes falham na compilação porque os consumidores ainda esperam `LibraryStore`.
- [ ] **Step 2:** Religue os consumidores e apague o `LibraryStore`.
- [ ] **Step 3:** Run os quatro comandos. Depois:
  - `grep -rn "LibraryStore\|main/db/" src tests` sem resultados;
  - `npx electron-vite build` sem erros (não commitar `out/`).
- [ ] **Step 4: Commit:** `refactor: remove LibraryStore; consumidores usam catalog, learning e playback`

---

## Ao terminar a fase

- `KNOWN_VIOLATIONS` e `KNOWN_TABLE_VIOLATIONS` vazios.
- Um único `openDatabase` em `src/main` (`grep -rn "openDatabase(" src`: uma chamada em `index.ts`).
- Fase 3 (import e playback viram módulos completos; `ipc.ts` só roteia) será planejada a partir deste código.
