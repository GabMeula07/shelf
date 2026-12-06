# Fase 6: Integridade do schema. Plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** O banco passa a garantir sozinho a integridade do agregado do catálogo (curso, nós, aulas, materiais), com uma migração v2 que abre bibliotecas v1 reais sem perder nada, e o app para de escrever no banco depois de fechá-lo.

**Architecture:**
- **Runner de migração seguro:** o `migrate()` passa a desligar as FKs fora da transação, conferir `PRAGMA foreign_key_check` antes do `COMMIT`, fazer `ROLLBACK` em qualquer erro e religar as FKs. Uma migração que falha deixa o banco exatamente na versão anterior.
- **Migração v2 (reconstrução de tabela):** o SQLite não adiciona `FOREIGN KEY` com `ALTER`. `nodes`, `lessons` e `materials` são recriadas pelo procedimento oficial (criar `x_new`, copiar com `rowid`, `DROP`, `RENAME`, recriar índices). `courses`, `progress`, `cache_entries` e `settings` não mudam.
- **FKs só dentro do catalog** (decisão desta fase): `progress` (learning) e `cache_entries` (playback) **não** ganham FK para `lessons`. Um módulo não apaga dados de outro por cascata, e os testes de learning e playback continuam sem precisar semear o catálogo. Quem apaga uma aula (Plano 2, sincronização) decide como limpar progresso e cache.
- **Colunas reservadas documentadas** numa constante `RESERVED_COLUMNS` em `migrations.ts`, com um teste que falha se a coluna sumir do schema.
- **Encerramento:** o `BlockCache` ganha `close()`. Depois dele nenhum download em curso escreve no disco nem no índice, e `enforceLimit` não lê o banco. A corrida do `will-quit` some sem esperar a rede.

**Tech Stack:** TypeScript, Electron 44, `node:sqlite` (SQLite 3.51 no Node 22 do vitest), vitest.

**Spec:** [`docs/domain-analysis.md`](../../domain-analysis.md), problemas 10 e 18. Modelo de dados em [`specs/2026-12-01-plataforma-cursos-telegram-design.md`](../specs/2026-12-01-plataforma-cursos-telegram-design.md) §6, §8.7 (materiais) e §8.8 (sincronização).

Roadmap: [`2026-12-05-monolito-modular-roadmap.md`](2026-12-05-monolito-modular-roadmap.md).

**Branch:** `refactor/fase-6-integridade-do-schema`, a partir da ponta da fase 5 (`4200747`, PR ainda em validação). Depois do merge da fase 5, rebase na `main`. Linha de base: 412 testes em 45 arquivos; typecheck, lint e build limpos.

## Global Constraints

- **Nada muda para o usuário:** biblioteca, ordem dos cursos, progresso, retomada, cache e importação iguais.
- **`user_version` 1 → 2.** O texto de `MIGRATIONS[0]` fica **byte a byte congelado**: é a definição do banco v1 que os usuários têm.
- **Nenhum dado se perde na migração:** contagem de linhas, `id`s, `rowid`s e valores das sete tabelas iguais antes e depois.
- **Banco v1 inconsistente** (órfão ou `message_id` repetido no mesmo curso): a migração falha, faz `ROLLBACK` e o arquivo fica em v1 intacto. Nada é apagado para "consertar". O banco real conferido em 2026-12-06 (4 cursos, 1064 aulas) não tem nenhum dos dois casos.
- **Políticas de `ON DELETE`:** `course_id → courses(id)` é `CASCADE` (o curso é a raiz do agregado). `nodes.parent_id` e `lessons.node_id → nodes(id)` são `NO ACTION`: apagar um nó com filhos ou aulas falha; o Plano 2 decide o que fazer. Hoje nenhum código apaga curso, nó ou aula.
- **`PRAGMA foreign_keys = ON` explícito** no `openDatabase`. Não confie no padrão do `node:sqlite`: ele foi conferido no Node 22, não no Node do Electron 44.
- **`ALLOWED_MODULE_DEPS`, `KNOWN_VIOLATIONS` e `KNOWN_TABLE_VIOLATIONS` não mudam.** `TABLE_OWNERS` continua com as mesmas sete tabelas.
- **Não commitar o `library.db` real** nem cópia dele: o `peer_json` guarda `accessHash`. O banco v1 dos testes é montado com `MIGRATIONS[0]` e linhas sintéticas.
- **Ao fim de toda tarefa** passam `npm test`, `npm run typecheck:node`, `npm run typecheck:web`, `npx eslint --max-warnings 0 .` e `npx electron-vite build`.
- **Fora do escopo** (viram backlog no roadmap, Task 4): os pontos cegos do leitor de imports, o caso de uma linha da T4, o `CANCELLED` do `ChatPicker`, o `ImportService.analyze()` público, o teste da ordem `errorMessage`/`message` e o teste automático da corrida do `ChatPicker`.
- **Não commitar** `brand/` nem `out/`. Use `git add` com caminhos.
- Commits em português, terminando com `Co-Authored-By: Claude <modelo> <noreply@anthropic.com>`.

## Review Focus

1. **Empate na ordem dos cursos.** `listCourses` ordena por `imported_at, rowid`. `courses` não é reconstruída, mas `nodes` e `lessons` são; copie com `rowid` para que nenhum desempate mude. Pinado pelo teste `preserva ids, rowids e a leitura do catálogo` (Task 2).
2. **Migração que falha no meio não deixa o banco aberto em transação nem em versão intermediária.** Pinado por `desfaz uma migração que falha e mantém a versão` (Task 1) e `banco v1 com aula órfã não migra e fica intacto` (Task 2).
3. **FKs desligadas por engano depois da migração.** O runner religa as FKs mesmo quando a migração falha. Pinado por `as FKs continuam ligadas depois de migrar e depois de falhar` (Task 1).
4. **Reimportar e retomar um curso v1.** Depois da migração, o mesmo `findCourseByPeer` (inclusive `kind: 'chat'`) acha o curso e o `progress` antigo continua ligado às mesmas aulas. Pinado em `migra um curso v1 com progresso e cache` (Task 2).
5. **Download que termina depois do `db.close()`.** Não lança, não escreve no índice e não deixa `.bin` parcial novo. Pinado em `depois de close, um download em curso não toca disco nem índice` (Task 3).

---

## Mapa de arquivos

| Arquivo | Tarefa | Mudança |
| --- | --- | --- |
| `src/main/platform/db/migrations.ts` | 1, 2 | Runner seguro, `migrate(db, target?)`, `MIGRATIONS` exportado; v2; `RESERVED_COLUMNS` |
| `src/main/platform/db/database.ts` | 1 | `PRAGMA foreign_keys = ON` explícito |
| `tests/main/platform/db/migrations.test.ts` | 1, 2 | Novo: runner, v1 → v2, colunas reservadas |
| `tests/main/platform/db/database.test.ts` | 1, 2 | `user_version` 2; FKs ligadas |
| `tests/architecture/tables.test.ts` | 2 | T3 lê as tabelas do `sqlite_master` de um banco migrado |
| `src/main/modules/playback/{block-cache,playback}.ts` | 3 | `BlockCache.close()`; `Playback.stop()` o chama primeiro |
| `src/main/index.ts` | 3 | Comentário do `will-quit` corrigido |
| `docs/superpowers/plans/2026-12-05-monolito-modular-roadmap.md` | 4 | Fase 6 ✅, linha de base final, pendências viram backlog |

---

### Task 1: Runner de migração seguro e FKs ligadas

Hoje `migrate()` faz `db.exec('BEGIN; …; COMMIT;')` numa string só: se um comando falha, a transação fica aberta e nada desfaz. E `PRAGMA foreign_keys` é ignorado dentro de transação, o que a v2 vai precisar.

**Files:**
- Modify: `src/main/platform/db/migrations.ts`, `src/main/platform/db/database.ts`
- Create: `tests/main/platform/db/migrations.test.ts`
- Modify: `tests/main/platform/db/database.test.ts`

**Interfaces:**
- Produces (`migrations.ts`):
  - `export const MIGRATIONS: readonly string[]` (o mesmo array; `MIGRATIONS[0]` sem mudar um byte);
  - `export function migrate(db: DatabaseSync, target = MIGRATIONS.length, migrations: readonly string[] = MIGRATIONS): void`. O terceiro parâmetro existe só para os testes injetarem uma migração que falha.
- Algoritmo, por versão de `current` até `target`:
  1. `PRAGMA foreign_keys = OFF` (fora da transação);
  2. `BEGIN`; `exec(migrations[v])`;
  3. `PRAGMA foreign_key_check`: se devolve linhas, lança `Error('migração ${v + 1}: chave estrangeira quebrada em <tabela>')`;
  4. `PRAGMA user_version = v + 1`; `COMMIT`;
  5. em qualquer erro do passo 2 ao 4: `ROLLBACK` (só se `db.isTransaction`) e relança;
  6. `finally`: `PRAGMA foreign_keys = ON`.
- `openDatabase` roda `PRAGMA foreign_keys = ON` depois do `migrate`.

- [ ] **Step 1: Testes em `migrations.test.ts`** (banco `new DatabaseSync(':memory:')`, sem `openDatabase`):
  - `migrate(db, 1)` deixa `user_version` 1 e cria as sete tabelas;
  - `desfaz uma migração que falha e mantém a versão`: `migrate(db, 2, [MIGRATIONS[0], 'CREATE TABLE t (x); INSERT INTO nope VALUES (1)'])` lança; `user_version` continua 1, a tabela `t` não existe e `db.isTransaction` é `false`;
  - `recusa migração que quebra chave estrangeira`: uma migração sintética que cria `p (id PRIMARY KEY)` e `c (p_id REFERENCES p(id))` e insere `c` órfão lança com `chave estrangeira`; `user_version` não muda;
  - `as FKs continuam ligadas depois de migrar e depois de falhar`: `PRAGMA foreign_keys` é 1 nos dois casos.
- [ ] **Step 2: Teste em `database.test.ts`:** `liga as chaves estrangeiras`: `db.get('PRAGMA foreign_keys')` é `{ foreign_keys: 1 }`.
- [ ] **Step 3:** Run `npx vitest run tests/main/platform/db`. Expected: FAIL (`migrate` não aceita `target`, não desfaz).
- [ ] **Step 4:** Implemente o runner e o `PRAGMA` no `openDatabase`.
- [ ] **Step 5:** Run os cinco comandos. Expected: PASS, 412 + 5 testes.
- [ ] **Step 6: Commit:** `refactor: migrações desfazem o que falha e conferem as chaves estrangeiras`

---

### Task 2: Migração v2

**Files:**
- Modify: `src/main/platform/db/migrations.ts` (entra `MIGRATIONS[1]` e `RESERVED_COLUMNS`)
- Modify: `tests/main/platform/db/migrations.test.ts`, `tests/main/platform/db/database.test.ts` (`user_version` 2)
- Modify: `tests/architecture/tables.test.ts` (T3)

**Interfaces:**
- `MIGRATIONS[1]` recria, nesta ordem, `nodes`, `lessons` e `materials` com as colunas, tipos, `NOT NULL` e `DEFAULT` de hoje, mais:
  - `nodes`: `course_id … REFERENCES courses(id) ON DELETE CASCADE`, `parent_id … REFERENCES nodes(id)`;
  - `lessons`: `course_id … REFERENCES courses(id) ON DELETE CASCADE`, `node_id … REFERENCES nodes(id)`, `UNIQUE (course_id, message_id)`;
  - `materials`: `course_id … REFERENCES courses(id) ON DELETE CASCADE`, `UNIQUE (course_id, message_id)`.
  - Cópia: `INSERT INTO x_new (rowid, <colunas>) SELECT rowid, <colunas> FROM x`. Depois `DROP TABLE x` e `ALTER TABLE x_new RENAME TO x`.
  - Índices: recrie `nodes_by_course` e `lessons_by_course`; crie `nodes_by_parent ON nodes (parent_id)` e `lessons_by_node ON lessons (node_id)` (as colunas filhas das FKs).
- Produces: `export const RESERVED_COLUMNS: readonly { table: string; column: string; reservedFor: string }[]` com exatamente:
  - `courses.last_synced_message_id`: "sincronização (spec §8.8): ponto de onde buscar mensagens novas";
  - `lessons.status`: "aula indisponível no Telegram (spec §6: ok | unavailable)";
  - `lessons.classified_by`: "reorganização manual e sincronização (spec §6, §8.8)";
  - `materials` (coluna `*`): "materiais (spec §8.7)".
  
  Comentário acima da constante: são gravadas e nunca lidas de propósito; não apague.
- T3 (`tables.test.ts`): `unownedTables` passa a receber a lista de tabelas de um banco `:memory:` migrado (`SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'`). O regex sobre o texto pegaria `nodes_new`. O teste sintético de T3 muda para a nova assinatura `unownedTables(tables: string[], owners)`.

- [ ] **Step 1: Helper de teste `seedV1(db)`** em `migrations.test.ts`: `migrate(db, 1)` e `INSERT`s literais (não o `CatalogRepository`, que vai mudar no futuro) de dois cursos com o mesmo `imported_at`, um `peer_json` com `kind: 'chat'`, um módulo com seção filha, três aulas (uma sem nó), um material, `progress` de uma aula, uma `cache_entries` e uma `settings`.
- [ ] **Step 2: Testes:**
  - `migra um curso v1 com progresso e cache`: depois de `migrate(db)`, `user_version` 2; contagem das sete tabelas igual; `SELECT rowid, * FROM <t> ORDER BY rowid` igual ao de antes para cada tabela; `PRAGMA foreign_key_check` vazio;
  - `preserva ids, rowids e a leitura do catálogo`: `new CatalogRepository(db)` sobre o banco migrado devolve em `listCourses()` e `getCourseStructure()` o mesmo que devolvia antes da migração, e `findCourseByPeer({ kind: 'chat', id })` acha o curso;
  - `recusa aula repetida no mesmo curso`: inserir uma segunda aula com o mesmo `(course_id, message_id)` lança `UNIQUE constraint failed`; o mesmo `message_id` em outro curso passa. Idem para `materials`;
  - `recusa aula de curso inexistente` e `nó com pai inexistente`: lança `FOREIGN KEY constraint failed`;
  - `apagar um curso leva nós, aulas e materiais, e não toca progress nem cache_entries`;
  - `banco v1 com aula órfã não migra e fica intacto`: `seedV1` + uma aula com `course_id` inexistente; `migrate(db)` lança; `user_version` 1 e a aula órfã continua lá. Idem para `message_id` repetido;
  - `toda coluna reservada existe no schema`: para cada item de `RESERVED_COLUMNS`, `PRAGMA table_info(<table>)` tem a coluna (ou a tabela existe, no caso de `*`).
- [ ] **Step 3:** Run `npx vitest run tests/main/platform/db`. Expected: FAIL.
- [ ] **Step 4:** Escreva a v2 e `RESERVED_COLUMNS`. Ajuste T3 e o `user_version` esperado em `database.test.ts`.
- [ ] **Step 5:** Run os cinco comandos. Se algum teste de módulo falhar com `UNIQUE` ou `FOREIGN KEY`, é fixture com `messageId` repetido no mesmo curso: corrija a fixture, não a migração, e registre no commit.
- [ ] **Step 6: Conferência manual com o banco real** (não commitar nada dele):

  ```bash
  cp ~/.config/course-platform/library.db /tmp/fase6-v1.db
  ```

  Escreva um teste vitest descartável (fora de `tests/`, não commitado) que abre `/tmp/fase6-v1.db` com `new DatabaseSync`, lê as contagens e `SELECT id FROM courses ORDER BY imported_at, rowid`, fecha, chama `openDatabase('/tmp/fase6-v1.db')` e lê de novo. Rode com `npx vitest run <arquivo> --dir .` e apague o arquivo e a cópia no fim. Expected: `user_version` 2, contagens iguais (4 / 186 / 1064 / 5 / 3 / 5 cursos, nós, aulas, progress, materiais, cache), mesma ordem de cursos, `foreign_key_check` vazio.
- [ ] **Step 7: Commit:** `refactor: migração v2 com chaves estrangeiras no catálogo, aula única por mensagem e colunas reservadas documentadas`

---

### Task 3: Nada escreve no banco depois do `will-quit`

Hoje `Playback.stop()` para o servidor de mídia e apaga as exportações, e o `index.ts` fecha o banco. Um prefetch ou uma exportação em curso termina depois: `write` (engolido) e `enforceLimit` (lança no `finally` da exportação) tocam um `DatabaseSync` fechado. Esperar a rede atrasaria a saída; em vez disso, o cache se fecha.

**Files:**
- Modify: `src/main/modules/playback/block-cache.ts`, `src/main/modules/playback/playback.ts`, `src/main/index.ts` (só o comentário)
- Modify: `tests/main/modules/playback/block-cache.test.ts`, `tests/main/modules/playback/playback.test.ts`

**Interfaces:**
- Produces: `BlockCache.close(): void`. Depois dele:
  - `getBlock` rejeita com `Error('CACHE_CLOSED')` sem ler o índice;
  - `prefetch` não faz nada;
  - um `download` que termina devolve o buffer a quem já esperava, mas não chama `write` (nem disco, nem índice);
  - `enforceLimit` retorna sem ler `settings` nem o índice.
- `Playback.stop()` chama `cache.close()` antes de `server.stop()` e `exports.dispose()`.
- Comentário do `will-quit` em `index.ts`: "o cache se fecha antes: downloads e exportações que terminarem depois não tocam o banco".

- [ ] **Step 1: Testes em `block-cache.test.ts`:**
  - `depois de close, um download em curso não toca disco nem índice`: um `MediaHandle` cujo `fetchBlock` só resolve quando o teste manda; `getBlock` começa; `close()`; `db.close()`; o teste resolve o bloco. Expected: a promessa resolve com os bytes, `existsSync(<dir>/<lesson>.bin)` é `false` e nada lança (use um `CacheIndex` falso que registra chamadas se o `Db` fechado dificultar a asserção);
  - `getBlock depois de close rejeita com CACHE_CLOSED`;
  - `enforceLimit depois de close não lê o banco`: com `db.close()` antes, não lança.
- [ ] **Step 2: Teste em `playback.test.ts`:** `stop fecha o cache antes do banco`: uma exportação em curso, `await playback.stop()`, `db.close()`, a exportação termina. Expected: nenhuma rejeição não tratada (`process.on('unhandledRejection')` espiado) e o erro da exportação, se houver, é `CACHE_CLOSED`.
- [ ] **Step 3:** Run `npx vitest run tests/main/modules/playback`. Expected: FAIL.
- [ ] **Step 4:** Implemente `close()` (um campo `private closed = false`) e a ordem no `stop()`.
- [ ] **Step 5:** Run os cinco comandos. Expected: PASS.
- [ ] **Step 6: Commit:** `fix: cache de blocos fecha antes do banco; nada escreve depois do will-quit`

---

### Task 4: Fechar o roadmap

**Files:**
- Modify: `docs/superpowers/plans/2026-12-05-monolito-modular-roadmap.md`

- [ ] **Step 1:** Fase 6 vira ✅ com link para este plano e a branch. A linha de base ganha "Ao fim da fase 6: N testes em M arquivos" (números do `npm test` desta branch).
- [ ] **Step 2:** "Persistência" passa a dizer: schema v2; FKs só dentro do catalog; `progress` e `cache_entries` sem FK de propósito (quem apaga aula limpa os outros contextos); colunas reservadas em `RESERVED_COLUMNS`.
- [ ] **Step 3:** "Pendências herdadas" vira "Backlog depois da refatoração": tire a corrida do `will-quit` (resolvida na Task 3) e mantenha as outras seis, uma linha cada, sem mudar o texto.
- [ ] **Step 4:** Run os cinco comandos (só para fechar a branch verde).
- [ ] **Step 5: Commit:** `docs: roadmap fecha a fase 6 e registra o backlog`
