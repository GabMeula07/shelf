# Roadmap: refatoração para monolito modular

**Objetivo:** reorganizar o processo main do `course-platform` como um **monolito modular de baixo acoplamento**: um módulo por bounded context, cada um com uma porta pública (`index.ts`), dependências só nas direções permitidas e uma regra automática que impede regressões.

**Spec:** [`docs/domain-analysis.md`](../../domain-analysis.md). Os contextos, os problemas e a ordem de refatoração vêm de lá.

**Linha de base (main `a2aebb7`, 2026-12-05):** `npm test` com 252 testes passando em 27 arquivos; `npm run typecheck` e `npm run lint` sem erros. Ao fim da fase 3: 332 testes em 41 arquivos. Ao fim da fase 4: 397 testes em 44 arquivos. Ao fim da fase 5: 412 testes em 45 arquivos. Ao fim da fase 6: 432 testes em 46 arquivos.

## Arquitetura alvo

```
src/
  shared/                  Published Language: o único lugar que o renderer enxerga
  preload/                 window.api (inalterado)
  renderer/                React (só importa de shared/)
  main/
    index.ts               raiz de composição: cria e liga os módulos
    ipc.ts                 roteia canais para as portas dos módulos (fino)
    platform/              Electron e SO, sem regra de negócio
                           (paths, startup, navigation, sqlite, migrations)
    modules/
      course-structure/    Core. Mensagens viram a árvore do curso (função pura)
      learning/            Core. Progresso, retomada, próxima aula
      catalog/             Supporting. Cursos, nós e aulas (tabelas courses/nodes/lessons/materials)
      import/              Supporting. Fluxo e rascunho de importação
      playback/            Supporting. Cache de blocos, servidor de mídia, exportação
      telegram/            Generic. ACL do GramJS
      identity/            Generic. Credenciais, sessão e fluxo de login
```

### Regras de dependência (o que o teste de fronteiras impõe)

1. `shared/` não importa nada de `main/`, `preload/` nem `renderer/`.
2. `renderer/` só importa de `renderer/` e de `shared/`.
3. Quem está fora de `modules/<m>/` só importa `modules/<m>/index.ts`. Nada de importar arquivos internos.
4. `platform/` não importa `modules/`.
5. Um módulo só importa outro se a aresta estiver nesta tabela:

| Módulo | Pode depender de |
| --- | --- |
| course-structure | (nenhum) |
| catalog | (nenhum) |
| learning | catalog |
| telegram | identity *(a partir da fase 5)* |
| identity | (nenhum) |
| import | telegram, course-structure, catalog |
| playback | telegram, catalog |
| materials *(depois da fase 6)* | telegram, catalog, course-structure |

Todo módulo pode importar `shared/` e `platform/`. Só `main/index.ts` e `main/ipc.ts` importam vários módulos.

**Persistência:** continua um arquivo SQLite e um `migrate()` em `platform/`. Cada módulo é dono das suas tabelas e as acessa só pelo próprio repositório, que recebe o `DatabaseSync` compartilhado. Desde a fase 6 o schema é a v2:

- `FOREIGN KEY` só dentro do catalog (`nodes`, `lessons` e `materials` → `courses`, com `ON DELETE CASCADE`; `nodes.parent_id` e `lessons.node_id` → `nodes`, sem cascata) e `UNIQUE(course_id, message_id)` em `lessons` e `materials`;
- `progress` e `cache_entries` ficam sem FK de propósito: um módulo não apaga linhas de outro por cascata. Quem apagar uma aula (Plano 2) limpa progresso e cache;
- as colunas gravadas e nunca lidas estão em `RESERVED_COLUMNS` (`migrations.ts`), com um teste que falha se alguma sumir;
- uma migração que falha volta atrás e deixa o banco na versão anterior.

> **Depois da fase 6:** o módulo `materials` (spec `2026-12-07-materiais-design.md`) entrou na arquitetura, dono de `material_packages` e `material_files` (migração v6), com as arestas `telegram`, `catalog` e `course-structure`.

## Fases

Cada fase é um plano próprio, executável e testável sozinho. Só a fase 1 está detalhada. As seguintes serão escritas quando a anterior terminar, porque os caminhos e as assinaturas mudam a cada fase.

| # | Plano | Entrega | Problemas da análise resolvidos |
| --- | --- | --- | --- |
| 1 ✅ | [Fundação e fronteiras](2026-12-05-fase-1-fundacao-e-fronteiras.md) (concluída em `refactor/fase-1-fundacao`) | Teste de fronteiras (catraca); `shared` sem importar `main`; `modules/` com course-structure, learning e telegram; `platform/` | 2 (parcial), 16 (catraca), base para todos |
| 2 ✅ | Repositórios por contexto (concluída em `refactor/fase-2-repositorios`) | `LibraryStore` dividido em `catalog` (CatalogRepository), `learning` (ProgressRepository), `playback` (CacheIndex) e `platform/settings`; um `DatabaseSync` compartilhado; limite de cache com fonte única | 3, 8 |
| 3 ✅ | [Módulos de fluxo](2026-12-05-fase-3-modulos-de-fluxo.md) (concluída em `refactor/fase-3-modulos-de-fluxo`) | `modules/import` (ImportService, LatestOnly, poda de módulos vazios movida para course-structure); `modules/playback` (block-cache, media-server, lesson-resolver e lesson-exports, com um único resolver); `ipc.ts` só roteia; validação de velocidade vai para learning | 5, 6 |
| 4 ✅ | [Linguagem publicada](2026-12-06-fase-4-linguagem-publicada.md) (concluída em `refactor/fase-4-linguagem-publicada`) | `LessonPlayback` sem `peer`/`messageId`; erros de domínio com ação (`SESSION_LOST`, `OFFLINE`, `TELEGRAM_BUSY`...); `ImportSession` no main no lugar de `renderer/import-job.ts`; o estado de progresso vem pronto do main; `shared/types.ts` encolhe para os DTOs do renderer | 1, 2 (resto), 4, 7, 12–14 |
| 5 ✅ | [Telegram e Identity](2026-12-06-fase-5-telegram-e-identity.md) (concluída em `refactor/fase-5-telegram-e-identity`) | `identity` extraído de `connection.ts` e de `secrets.ts`; `gramjs-gateway.ts` dividido em auth, leitura e arquivos; a regra "vídeo, então aula" em um só lugar; `PeerRef.kind` e `ChatSummary.kind` alinhados | 9, 11, aresta Telegram→Structure |
| 6 ✅ | [Integridade do schema](2026-12-06-fase-6-integridade-do-schema.md) (concluída em `refactor/fase-6-integridade-do-schema`) | Migração v2: `FOREIGN KEY`, `UNIQUE(course_id, message_id)`, colunas reservadas documentadas; testes que abrem um banco v1 real | 10, 18 |

Fases 2 e 5 são independentes entre si. Todas as outras dependem da anterior.

## Restrições de todas as fases

- **Nenhuma fase de refatoração muda comportamento visível**, exceto a fase 4, que muda o contrato de propósito e atualiza o renderer na mesma tarefa.
- Os nomes dos canais IPC, o formato do `AppApi` e os códigos de erro que o renderer mapeia ficam iguais (até a fase 4).
- Use `git mv` para mover arquivos, assim o histórico continua.
- Os testes espelham o código: `src/main/X` → `tests/main/X`.
- Ao fim de cada tarefa, os quatro comandos passam: `npm test`, `npm run typecheck:node`, `npm run typecheck:web` e `npm run lint`.
- O teste de fronteiras é uma catraca: violações conhecidas só saem da lista, nunca entram.

## Backlog depois da refatoração

- O leitor de imports (`tests/architecture/import-graph.ts`) tem dois pontos cegos conhecidos (o terceiro, arquivo solto em `src/main/modules/`, é pego pela regra R10 desde a fase 3). Hoje nenhum ocorre no código:
  - um apóstrofo em comentário dentro das chaves de um import multilinha;
  - um especificador com `$`.
- Regra T4 (`tests/architecture/tables.test.ts`): um `export const` de uma linha com SQL em minúsculas e tabela entre aspas (`export const q = 'select * from "x"'`) ainda escapa, porque a remoção de imports engole a linha. A fase 3 tratou o caso de várias linhas, não este. Hoje nenhum código cai nele.
- Fase 4 (pontos menores da revisão final, antes só na descrição da PR #4):
  - um `CANCELLED` de uma análise que ainda é a atual deixaria a tela presa em "analisando" (`ChatPicker.tsx` retorna sem parar o `stall` nem limpar a espera). Hoje não acontece: a tela sempre invalida antes;
  - `ImportService.analyze()` continua público e cria rascunhos fora da regra "um por vez". Só os testes o chamam direto;
  - a ordem entre `errorMessage` e `message` em `telegramErrorCode` não tem teste;
  - não há teste automático da corrida no `ChatPicker`; ela depende da conferência manual.

## Vocabulário: dois nomes para "grupo", de propósito

`PeerRef.kind` (`channel` / `chat`, no módulo telegram) é como o Telegram **endereça** um chat: `chat` é o grupo básico, e canais e supergrupos são `channel`. É também o valor gravado em `courses.peer_json` (o catálogo o declara como `CoursePeer`). `ChatSummary.kind` (`channel` / `group`, em `shared/`) é o que a **tela** mostra: um supergrupo é `peer.kind: 'channel'` e `kind: 'group'`. Desde a fase 5 a tela só vê o segundo, com um `id` opaco (`<peer.kind>:<peer.id>`, sem `accessHash`), e as duas palavras não se misturam (problema 11 da análise).

