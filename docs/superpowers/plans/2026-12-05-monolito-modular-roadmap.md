# Roadmap: refatoração para monolito modular

**Objetivo:** reorganizar o processo main do `course-platform` como um **monolito modular de baixo acoplamento**: um módulo por bounded context, cada um com uma porta pública (`index.ts`), dependências só nas direções permitidas e uma regra automática que impede regressões.

**Spec:** [`docs/domain-analysis.md`](../../domain-analysis.md). Os contextos, os problemas e a ordem de refatoração vêm de lá.

**Linha de base (main `a2aebb7`, 2026-12-05):** `npm test` com 252 testes passando em 27 arquivos; `npm run typecheck` e `npm run lint` sem erros.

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

Todo módulo pode importar `shared/` e `platform/`. Só `main/index.ts` e `main/ipc.ts` importam vários módulos.

**Persistência:** continua um arquivo SQLite e um `migrate()` em `platform/`. Cada módulo é dono das suas tabelas e as acessa só pelo próprio repositório, que recebe o `DatabaseSync` compartilhado. Nenhuma fase de refatoração mexe no schema, exceto a fase 6.

## Fases

Cada fase é um plano próprio, executável e testável sozinho. Só a fase 1 está detalhada. As seguintes serão escritas quando a anterior terminar, porque os caminhos e as assinaturas mudam a cada fase.

| # | Plano | Entrega | Problemas da análise resolvidos |
| --- | --- | --- | --- |
| 1 ✅ | [Fundação e fronteiras](2026-12-05-fase-1-fundacao-e-fronteiras.md) (concluída em `refactor/fase-1-fundacao`) | Teste de fronteiras (catraca); `shared` sem importar `main`; `modules/` com course-structure, learning e telegram; `platform/` | 2 (parcial), 16 (catraca), base para todos |
| 2 ✅ | Repositórios por contexto (concluída em `refactor/fase-2-repositorios`) | `LibraryStore` dividido em `catalog` (CatalogRepository), `learning` (ProgressRepository), `playback` (CacheIndex) e `platform/settings`; um `DatabaseSync` compartilhado; limite de cache com fonte única | 3, 8 |
| 3 | Módulos de fluxo | `modules/import` (ImportService, LatestOnly, poda de módulos vazios movida para course-structure); `modules/playback` (block-cache, media-server, lesson-media com um único resolver); `ipc.ts` só roteia; validação de velocidade vai para learning | 5, 6 |
| 4 | Linguagem publicada | `LessonPlayback` sem `peer`/`messageId`; erros de domínio com ação (`SESSION_LOST`, `OFFLINE`, `TELEGRAM_BUSY`...); `ImportSession` no main no lugar de `renderer/import-job.ts`; o estado de progresso vem pronto do main; `shared/types.ts` encolhe para os DTOs do renderer | 1, 2 (resto), 4, 7, 12–14 |
| 5 | Telegram e Identity | `identity` extraído de `connection.ts` e de `secrets.ts`; `gramjs-gateway.ts` dividido em auth, leitura e arquivos; a regra "vídeo, então aula" em um só lugar; `PeerRef.kind` e `ChatSummary.kind` alinhados | 9, 11, aresta Telegram→Structure |
| 6 | Integridade do schema | Migração v2: `FOREIGN KEY`, `UNIQUE(course_id, message_id)`, colunas reservadas documentadas; testes que abrem um banco v1 real | 10, 18 |

Fases 2 e 5 são independentes entre si. Todas as outras dependem da anterior.

## Restrições de todas as fases

- **Nenhuma fase de refatoração muda comportamento visível**, exceto a fase 4, que muda o contrato de propósito e atualiza o renderer na mesma tarefa.
- Os nomes dos canais IPC, o formato do `AppApi` e os códigos de erro que o renderer mapeia ficam iguais (até a fase 4).
- Use `git mv` para mover arquivos, assim o histórico continua.
- Os testes espelham o código: `src/main/X` → `tests/main/X`.
- Ao fim de cada tarefa, os quatro comandos passam: `npm test`, `npm run typecheck:node`, `npm run typecheck:web` e `npm run lint`.
- O teste de fronteiras é uma catraca: violações conhecidas só saem da lista, nunca entram.

## Pendências herdadas da fase 1

- O teste de fronteiras ainda não cobre a regra "só `main/index.ts` e `main/ipc.ts` importam vários módulos". Ela entra na fase 3, quando `import/` e `media/` virarem módulos.
- O leitor de imports (`tests/architecture/import-graph.ts`) tem três pontos cegos conhecidos. Hoje nenhum ocorre no código:
  - um arquivo solto direto em `src/main/modules/` é classificado como `legacy`;
  - um apóstrofo em comentário dentro das chaves de um import multilinha;
  - um especificador com `$`.
- Fase 3: aguardar `server.stop()` antes de `db.close()` no `will-quit`.
- Fase 3: `Learning.listCourses` consulta o progresso uma vez por curso; pode ser uma consulta só.
- Fase 3: em `tables.test.ts`, a regra T4 remove imports com `[^;]*?`, e isso atravessa linhas. Num código sem ponto e vírgula, SQL em minúsculas depois de uma linha `export` pode escapar. A remoção precisa se limitar a uma linha, ou exigir `}` antes de `from`, e ganhar um teste sintético.
