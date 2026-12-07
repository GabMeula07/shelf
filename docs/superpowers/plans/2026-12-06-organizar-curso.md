# Organizar curso (Plano 2) — Plano de implementação

> **Para quem executa:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development (recomendado) ou superpowers:executing-plans. Passos usam checkbox (`- [ ]`).

**Meta:** editar a estrutura de um curso já importado: renomear módulo, seção e aula, mover por arrastar e soltar (anime.js) ou pelo menu "Mover para…", criar e apagar módulo, tudo salvo na hora.

**Arquitetura:** uma classe `CourseOrganizer` em `modules/catalog` com comandos pequenos, cada um numa transação. O IPC expõe um namespace `organize`; a tela do curso ganha um modo Organizar e recarrega a árvore (`library.course`) depois de cada comando. A lógica de soltar (onde cai, quais destinos existem) fica em módulos puros do renderer, testados com vitest; o anime.js só cuida do movimento.

**Stack:** Electron + React 19, `node:sqlite`, vitest, `animejs` 4.5 (`createDraggable`, `animate`).

**Spec:** `docs/superpowers/specs/2026-12-06-organizar-curso-design.md`

## Restrições globais

- Textos de UI em português, no estilo das telas atuais. Código e comentários seguem o idioma do arquivo.
- Tipos do IPC em `src/shared/api.ts` e `src/shared/types.ts`; o preload só repassa (`invoke`). Só códigos de `src/shared/errors.ts` cruzam o IPC.
- Migrações: só acrescentar ao fim de `MIGRATIONS`; nunca editar as existentes.
- Escritas só no módulo `catalog` (dono de `nodes` e `lessons`, ver `tests/architecture/tables.test.ts`). Nenhuma FK nova entre módulos; `progress` e `cache_entries` não são tocados porque aula nunca é apagada.
- Máximo dois níveis na árvore: módulo (raiz) e seção (filha de módulo). Aula fica num módulo, numa seção ou em "Sem módulo" (`node_id` nulo).
- Dependência nova só `animejs`, fixada em `^4.5.0` (a API consultada na documentação é a 4.x; a 5.0.0 saiu em 2026-12-01 e não foi conferida). CSS puro, sem outra biblioteca.
- Respeitar `prefers-reduced-motion` (sem levantar, deslizar nem assentar; arrastar continua funcionando), foco visível e alvos de 44 px.
- Sem coautoria do Claude nem rodapé "Generated with Claude Code" em commits.
- Verificação a cada tarefa: `npm test`, `npm run typecheck`, `npm run lint`.

## Foco de revisão

- Mover aula ou seção nunca perde progresso, posição de retomada nem cache (o id não muda).
- Soltar na própria posição, ou depois do último item, não corrompe `ord` nem dá erro.
- Mover módulo que tem seções para dentro de outro módulo é recusado (`INVALID_MOVE`), e nada muda no banco.
- Título vazio, só espaços ou com mais de 200 caracteres é recusado (`INVALID_TITLE`); a tela volta ao título anterior.
- Comando que falha no meio não deixa a árvore pela metade (transação) e a tela volta ao que o banco tem.
- Apagar módulo com seções e aulas: as aulas diretas vão para "Sem módulo", as seções viram módulos na mesma posição, nada some.
- Curso aberto em dois cliques seguidos: dois comandos em sequência não se atropelam (a tela serializa).

## Estrutura de arquivos

| Arquivo | Responsabilidade |
|---|---|
| `src/shared/titles.ts` (novo) | `normalizeTitle`, usado por main e renderer |
| `src/main/modules/catalog/organizer.ts` (novo) | `CourseOrganizer`: os seis comandos |
| `src/renderer/src/organize/drop.ts` (novo) | lógica pura de soltar: índice, zona, comando |
| `src/renderer/src/organize/targets.ts` (novo) | lógica pura do menu "Mover para…" |
| `src/renderer/src/organize/InlineTitle.tsx` (novo) | título clicável que vira campo |
| `src/renderer/src/organize/OrganizeTree.tsx` (novo) | árvore editável do modo Organizar |
| `src/renderer/src/organize/drag-controller.ts` (novo) | liga anime.js à árvore (movimento e animações) |
| `src/renderer/src/styles/organize.css` (novo) | estilos do modo Organizar |
| `src/renderer/src/screens/Course.tsx` | botão Organizar e troca entre árvore normal e editável |

---

### Tarefa 1: Migração v4, marcas de edição e códigos de erro

**Arquivos:**
- Modificar: `src/main/platform/db/migrations.ts`, `src/shared/errors.ts`, `src/renderer/src/errors/messages.ts`
- Criar: `src/shared/titles.ts`
- Testes: `tests/main/platform/db/migrations.test.ts`, `tests/main/platform/db/database.test.ts`, `tests/shared/titles.test.ts`, `tests/renderer/messages.test.ts`

**Interfaces:**
- Produz: colunas `nodes.title_locked`, `nodes.position_locked`, `lessons.title_locked`, `lessons.position_locked` (`INTEGER NOT NULL DEFAULT 0`); códigos `INVALID_MOVE`, `INVALID_TITLE`, `NODE_NOT_FOUND` (ação `none`); `normalizeTitle(raw: string): string | null` e `MAX_TITLE_LENGTH = 200`.

- [ ] **Passo 1: testes que falham.** Em `titles.test.ts`: `normalizeTitle('  Aula 1  ')` é `'Aula 1'`; `''`, `'   '` e uma string de 201 caracteres dão `null`; uma de 200 passa. Em `messages.test.ts`: `describeError('INVALID_MOVE').message` não é a mensagem genérica, o mesmo para `INVALID_TITLE` e `NODE_NOT_FOUND`. Em `migrations.test.ts`: banco migrado tem as quatro colunas, todas com padrão 0 numa linha inserida sem elas. Em `database.test.ts`: `user_version` passa de 3 para 4 (linha 33).
- [ ] **Passo 2:** `npx vitest run tests/shared tests/renderer/messages.test.ts tests/main/platform/db` e conferir que falham.
- [ ] **Passo 3:** acrescentar a migração v4 ao fim de `MIGRATIONS` (quatro `ALTER TABLE … ADD COLUMN … INTEGER NOT NULL DEFAULT 0`). Acrescentar quatro entradas a `RESERVED_COLUMNS` (`reservedFor: 'sincronização: não desfazer o que o usuário editou'`), pois nada as lê ainda.
- [ ] **Passo 4:** `normalizeTitle` em `src/shared/titles.ts` (trim; `null` se vazio ou maior que 200). Os três códigos em `ERROR_ACTIONS` e as mensagens em `MESSAGES`: "Não dá para mover isso para lá.", "O título não pode ficar vazio nem passar de 200 caracteres.", "Este item não está mais no curso."
- [ ] **Passo 5:** `npm test && npm run typecheck && npm run lint`; commit `feat: marcas de edição e códigos de erro do organizar curso`.

---

### Tarefa 2: Comandos de renomear e criar módulo

**Arquivos:**
- Criar: `src/main/modules/catalog/organizer.ts`, `tests/main/modules/catalog/organizer.test.ts`
- Modificar: `src/main/modules/catalog/index.ts`

**Interfaces:**
- Consome: `Db` de `platform/db/database`; `normalizeTitle` de `shared/titles`.
- Produz: `class CourseOrganizer { constructor(db: Db); renameNode(nodeId: string, title: string): void; renameLesson(lessonId: string, title: string): void; createModule(courseId: string, title: string): string }`, exportada por `modules/catalog/index.ts`.

- [ ] **Passo 1: testes que falham** (banco `openDatabase(':memory:')` e curso do `classify`, como em `catalog-repository.test.ts`). Casos: `renameNode` troca o título, aplica `trim` e liga `title_locked`; `renameLesson` idem e não altera `code`, `number` nem `ord`; título vazio ou com 201 caracteres lança `INVALID_TITLE` e não grava; id inexistente lança `NODE_NOT_FOUND` / `lesson not found: <id>`; `createModule` devolve o id, cria nó `kind: 'module'`, `parent_id` nulo, `ord` igual ao número de módulos antes (vai para o fim), `title_locked` e `position_locked` ligados, e `getCourseStructure` o mostra vazio; `createModule` de curso inexistente lança `course not found: <id>`.
- [ ] **Passo 2:** rodar e ver falhar.
- [ ] **Passo 3:** implementar `CourseOrganizer`. Erros são `new Error('<CÓDIGO>')` para os três códigos novos; para aula e curso inexistentes use as mensagens `lesson not found: …` / `course not found: …` que `ipcErrorCode` já traduz. Cada comando valida antes de gravar.
- [ ] **Passo 4:** exportar `CourseOrganizer` em `modules/catalog/index.ts`. Rodar os testes (o de arquitetura de tabelas deve continuar passando) e commit `feat: comandos de renomear e criar módulo`.

---

### Tarefa 3: Comandos de mover e apagar módulo

**Arquivos:**
- Modificar: `src/main/modules/catalog/organizer.ts`, `tests/main/modules/catalog/organizer.test.ts`

**Interfaces:**
- Produz: `moveLesson(lessonId: string, nodeId: string | null, position: number): void`, `moveNode(nodeId: string, parentId: string | null, position: number): void`, `deleteModule(nodeId: string): void`. `nodeId`/`parentId` nulo significa "Sem módulo" (aula) ou raiz (nó). `position` é o índice de inserção entre os irmãos, contado antes de tirar o item; valores fora da faixa são limitados a `[0, tamanho]`.

- [ ] **Passo 1: testes que falham.** `moveLesson`: reordenar dentro do mesmo nó (aula 0 para a posição 2 em lista de 3 vira ordem 1, 2, 0 — sem erro de "contado antes de tirar"); mover para outro nó renumera `ord` dos dois nós sem buracos; mover para `null` coloca em "Sem módulo"; `position` 999 e -5 são limitados; nó de outro curso lança `INVALID_MOVE`; liga `position_locked` só na aula movida; `progress` e `cache_entries` da aula continuam intactos (semear linhas e conferir). `moveNode`: reordenar módulos; seção para a raiz vira `kind: 'module'` e `parent_id` nulo; módulo vazio para dentro de outro módulo vira `kind: 'section'`; módulo **com** seções para dentro de outro lança `INVALID_MOVE` e o banco fica igual (comparar um instantâneo); mover para dentro de seção, para dentro de si mesmo ou para outro curso lança `INVALID_MOVE`; as aulas do nó movido continuam nele. `deleteModule`: aulas diretas vão para o fim de "Sem módulo", seções viram módulos na posição do módulo apagado (ordem dos demais preservada e sem buracos), aulas das seções continuam nelas, o nó some, `position_locked` ligado nas seções promovidas e nas aulas deslocadas; apagar uma seção lança `INVALID_MOVE`; id inexistente lança `NODE_NOT_FOUND`.
- [ ] **Passo 2:** rodar e ver falhar.
- [ ] **Passo 3:** implementar. Um helper privado que, dado o pai e a lista final de ids irmãos, regrava `ord` em ordem (0..n-1) evita buracos; todo comando roda em `db.transaction`. A validação (curso igual, profundidade, ciclo) vem antes de qualquer `UPDATE`.
- [ ] **Passo 4:** `npm test && npm run typecheck && npm run lint`; commit `feat: comandos de mover e apagar módulo`.

---

### Tarefa 4: Ligar os comandos ao IPC e ao preload

**Arquivos:**
- Modificar: `src/main/index.ts`, `src/main/ipc.ts`, `src/shared/api.ts`, `src/preload/index.ts`, `tests/main/ipc.test.ts`

**Interfaces:**
- Consome: `CourseOrganizer` (tarefas 2 e 3).
- Produz em `AppApi`: `organize: { renameNode(id: string, title: string): Promise<void>; renameLesson(id: string, title: string): Promise<void>; createModule(courseId: string, title: string): Promise<string>; moveNode(id: string, parentId: string | null, position: number): Promise<void>; moveLesson(id: string, nodeId: string | null, position: number): Promise<void>; deleteModule(id: string): Promise<void> }`. Canais: `organize:renameNode`, `organize:renameLesson`, `organize:createModule`, `organize:moveNode`, `organize:moveLesson`, `organize:deleteModule`.

- [ ] **Passo 1: teste que falha** em `ipc.test.ts`: com um `organizer` simulado em `services`, cada canal chama o método certo com os argumentos na ordem; um erro `INVALID_MOVE` lançado pelo comando chega ao renderer como `Error('INVALID_MOVE')`.
- [ ] **Passo 2:** rodar e ver falhar.
- [ ] **Passo 3:** criar `new CourseOrganizer(db)` em `src/main/index.ts` e passá-lo em `registerIpc({ …, organizer })`; registrar os seis `handle` em `ipc.ts`; declarar `organize` em `AppApi` com um comentário de uma linha por método; implementar o namespace no preload só com `invoke`. `src/preload/index.d.ts` já deriva de `AppApi`: conferir.
- [ ] **Passo 4:** `npm test && npm run typecheck && npm run lint`; commit `feat: IPC do organizar curso`.

---

### Tarefa 5: Lógica pura de soltar e do menu "Mover para…"

**Arquivos:**
- Criar: `src/renderer/src/organize/drop.ts`, `src/renderer/src/organize/targets.ts`, `tests/renderer/organize-drop.test.ts`, `tests/renderer/organize-targets.test.ts`

**Interfaces:**
- Produz em `drop.ts`:
  - `type Rect = { left: number; top: number; right: number; bottom: number }`
  - `dropIndex(rects: Rect[], pointerY: number): number` — índice de inserção entre irmãos: o primeiro `i` cujo ponto médio vertical está abaixo do ponteiro; `rects.length` se nenhum.
  - `type Dragged = { type: 'lesson'; id: string } | { type: 'node'; id: string; kind: 'module' | 'section'; hasChildren: boolean }`
  - `type Zone = { parentId: string | null; holds: 'lessons' | 'nodes'; parentKind: 'module' | 'section' | 'root'; rect: Rect }` — `root` com `holds: 'lessons'` é "Sem módulo"; `root` com `holds: 'nodes'` é a lista de módulos.
  - `zoneAccepts(zone: Zone, dragged: Dragged): boolean` — aula só em zona `lessons`; nó só em zona `nodes`; zona de seções só aceita nó que não tem filhos e que não é módulo com seções; zona `section` não aceita nó.
  - `pickZone(zones: Zone[], dragged: Dragged, x: number, y: number): Zone | null` — entre as zonas que aceitam o item e contêm o ponto, a de menor área.
  - `type Command = { op: 'moveLesson'; id: string; nodeId: string | null; position: number } | { op: 'moveNode'; id: string; parentId: string | null; position: number }`
  - `toCommand(dragged: Dragged, zone: Zone, position: number): Command`
- Produz em `targets.ts`: `type MoveTarget = { label: string; parentId: string | null; kind: 'module' | 'section' | 'root' }` e `moveTargets(tree: CourseTree, dragged: Dragged): MoveTarget[]` — destinos válidos para o item, em ordem de leitura, com "Sem módulo" (aula) ou "Módulo (nível raiz)" (seção) quando aplicável; nunca inclui o pai atual nem o próprio item; seção de dentro de módulo aparece recuada no rótulo (`'   ' + heading`).

- [ ] **Passo 1: testes que falham.** `dropIndex`: ponteiro acima de tudo dá 0; entre dois itens dá o índice certo; abaixo de tudo dá `rects.length`; lista vazia dá 0. `zoneAccepts`/`pickZone`: aula em zona de aulas de seção sim, em zona de nós não; módulo com seções numa zona de seções não; módulo vazio numa zona de seções sim; seção na zona da raiz sim; com duas zonas aninhadas contendo o ponto (módulo e a seção dentro dele), vence a menor; ponto fora de tudo dá `null`. `toCommand` produz o comando certo para cada tipo. `moveTargets`: aula de uma seção lista os outros nós e "Sem módulo", sem a seção atual; módulo com seções não lista outros módulos como destino; seção lista os módulos (exceto o pai) e a raiz.
- [ ] **Passo 2:** `npx vitest run tests/renderer/organize-*.test.ts`, ver falhar.
- [ ] **Passo 3:** implementar os dois arquivos (funções puras, sem React nem DOM). `moveTargets` usa `heading` de `course-view.ts`.
- [ ] **Passo 4:** `npm test && npm run typecheck && npm run lint`; commit `feat: lógica de soltar e destinos do mover`.

---

### Tarefa 6: Modo Organizar sem arrastar (renomear, mover pelo menu, criar e apagar módulo)

**Arquivos:**
- Criar: `src/renderer/src/organize/InlineTitle.tsx`, `src/renderer/src/organize/OrganizeTree.tsx`, `src/renderer/src/styles/organize.css`
- Modificar: `src/renderer/src/screens/Course.tsx`, `src/renderer/src/main.tsx` (importar o CSS, como os demais)
- Teste: conferência manual (o renderer não tem testes de componente); a lógica já está coberta nas tarefas 1 e 5.

**Interfaces:**
- Consome: `window.api.organize.*` (tarefa 4), `moveTargets` e `Dragged` (tarefa 5), `normalizeTitle` (tarefa 1), `useRequest` (um pedido por vez, o que serializa os comandos), `ErrorBox`.
- Produz: `InlineTitle(props: { value: string; label: string; onCommit: (title: string) => Promise<void> })`; `OrganizeTree(props: { tree: CourseTree; onChange: () => Promise<void> })`, onde `onChange` recarrega a árvore. A árvore expõe `data-drag-item`, `data-drag-handle` e `data-drop-zone` nos elementos que a tarefa 7 usa.

- [ ] **Passo 1:** em `Course.tsx`, estado `organizing` e botão "Organizar" ao lado de "Continuar" (vira "Concluir" no modo). No modo, renderizar `OrganizeTree` no lugar da lista normal; sair do modo recarrega a árvore.
- [ ] **Passo 2:** `InlineTitle`: o título é um botão com ícone de lápis (lucide `Pencil`); clique ou Enter troca por `<input>` com o valor atual selecionado; Enter e perda de foco confirmam, Esc cancela. O valor passa por `normalizeTitle`; vazio ou igual ao atual não chama `onCommit`. Falha do comando restaura o título e mostra o erro no `ErrorBox` fixo no topo (o mesmo `sticky` da tela). Mostrar o número (`node.number`/`lesson.number`) como prefixo fraco fora do campo; só o título é editável.
- [ ] **Passo 3:** `OrganizeTree`: módulos, seções e aulas na mesma ordem da árvore normal, cada módulo recolhível por botão (não `<details>`), com alça (`GripVertical`, `data-drag-handle`) e `InlineTitle`. Cada item tem um botão "Mover…" que abre um `<select>` nativo com `moveTargets`; escolher um destino chama `moveLesson`/`moveNode` com a posição no fim do destino. Rodapé "＋ Novo módulo" (campo de título e Enter; chama `createModule`). Módulo tem "Apagar módulo": se tem seções ou aulas, pede confirmação com texto que diz que as aulas vão para "Sem módulo" e as seções viram módulos; módulo vazio apaga direto.
- [ ] **Passo 4:** `organize.css` com os tokens existentes (`--surface-*`, `--line`, `--accent`), alvos de 44 px, foco visível e estado "arrastável" (cursor). Importar no ponto onde os outros CSS são importados.
- [ ] **Passo 5:** conferir à mão com `npm run dev` num curso importado: renomear aula, seção e módulo (Enter, Esc, vazio); mover pelo menu entre módulo, seção e "Sem módulo"; criar e apagar módulo; fechar e reabrir o app e ver as edições; progresso das aulas movidas intacto; navegar só pelo teclado.
- [ ] **Passo 6:** `npm test && npm run typecheck && npm run lint`; commit `feat: modo Organizar com renomear, mover pelo menu e módulos`.

---

### Tarefa 7: Arrastar e soltar com anime.js

**Arquivos:**
- Criar: `src/renderer/src/organize/drag-controller.ts`
- Modificar: `package.json` e `package-lock.json` (via `npm install`), `src/renderer/src/organize/OrganizeTree.tsx`, `src/renderer/src/styles/organize.css`
- Teste: conferência manual; a decisão de onde soltar já está em `drop.ts` (tarefa 5).

**Interfaces:**
- Consome: `dropIndex`, `pickZone`, `toCommand`, `Zone`, `Dragged`, `Command` (tarefa 5).
- Produz: `createDragController(root: HTMLElement, onCommand: (command: Command) => Promise<void>): { refresh(): void; destroy(): void }`. `refresh` desfaz os draggables atuais e cria de novo para os `[data-drag-item]` presentes; `destroy` desfaz tudo.

- [ ] **Passo 1:** `npm install animejs@^4.5.0`. Conferir as exportações antes de escrever código: `node -e "import('animejs').then(m => console.log(typeof m.createDraggable, typeof m.animate, typeof m.spring))"` deve imprimir `function function function`. Se não, parar e reportar.
- [ ] **Passo 2:** `drag-controller.ts` com um `createDraggable` por item, usando a alça (`[data-drag-handle]`) como `trigger` (opção `trigger` do Draggable; confirmar o nome exato nos tipos do pacote instalado). Comportamento:
  - ao pegar (`onGrab`): ler as zonas (`[data-drop-zone]`, com `getBoundingClientRect`) e os retângulos dos irmãos de cada uma uma única vez; elevar o item (sombra, escala leve, `z-index`);
  - ao arrastar (`onDrag`): `pickZone` com o centro do item; `dropIndex` com o ponteiro Y; mostrar a linha indicadora do ponto de queda e deslizar os vizinhos com `animate()` (deslocamento vertical da altura do item) — só um `animate` por vizinho que muda, nunca a cada quadro;
  - ao soltar (`onRelease`): sem zona válida, `releaseEase` com `spring` devolve o item ao lugar e nada é chamado; com zona, chamar `onCommand(toCommand(...))`, e **só depois de resolvida** a promessa chamar `refresh()`. Se a promessa rejeitar, o item volta ao lugar com a mesma animação e `refresh()` roda mesmo assim;
  - posição de queda igual à de origem: não chamar `onCommand`.
- [ ] **Passo 3:** continuidade visual: antes do `onCommand`, guardar o retângulo do item; depois que o React re-renderiza com a árvore nova, animar o item do retângulo antigo ao novo (técnica FLIP com `animate`), para não haver salto. `prefers-reduced-motion: reduce`: pular elevação, deslize e FLIP (o movimento do próprio arrastar e o resultado continuam).
- [ ] **Passo 4:** em `OrganizeTree.tsx`, criar o controlador num `useEffect` sobre o elemento raiz, chamar `refresh()` quando `tree` mudar e `destroy()` na saída; `onCommand` chama a API certa e depois `onChange`. Marcar cada lista (`ul` de aulas, lista de seções, lista de módulos, "Sem módulo") com `data-drop-zone` e os atributos de zona; módulo recolhido continua zona só no cabeçalho e recebe no fim da lista. Mostrar o erro do comando no `ErrorBox` fixo.
- [ ] **Passo 5:** conferir à mão com `npm run dev` (curso de 80+ aulas): arrastar aula dentro do módulo, para outra seção, para outro módulo e para "Sem módulo"; arrastar seção para a raiz (vira módulo) e módulo vazio para dentro de outro (vira seção); tentar soltar módulo com seções dentro de outro e ver o item voltar ao lugar; soltar fora de qualquer zona; soltar na mesma posição; rolar a página durante o arrastar; ativar "reduzir movimento" no sistema e repetir; fechar e reabrir o app e ver a ordem; aula movida mantém o progresso. Anotar no commit qualquer parte que não ficou polida.
- [ ] **Passo 6:** `npm test && npm run typecheck && npm run lint`; commit `feat: arrastar e soltar no Organizar curso com anime.js`.

---

### Tarefa 8: Documentação e fechamento

**Arquivos:**
- Modificar: `README.md`, `docs/domain-analysis.md` (linha da tabela "Organização manual e sincronização" e item 10 dos riscos, se ainda os descrevem como futuros)

- [ ] **Passo 1:** README: acrescentar à lista "O que o Shelf faz hoje" um item "Organização manual: renomear, mover por arrastar e soltar e criar módulos"; atualizar `docs/domain-analysis.md` onde a organização manual aparece como "ainda não existe".
- [ ] **Passo 2:** rodar `npm test && npm run typecheck && npm run lint && npm run build`; commit `docs: organizar curso no README e na análise de domínio`.

---

## Autorrevisão

- **Cobertura da spec:** renomear (T2, T6), mover por arrastar (T5, T7), criar e apagar módulo (T2, T3, T6), promover/rebaixar por arrastar (T3, T5, T7), salvar na hora (todos os comandos), menu de teclado (T5, T6), marcas de edição (T1–T3), anime.js com levantar, deslizar e assentar (T7), reduced-motion (T7), fora de escopo respeitado (sem apagar aula, sem extras). **"Incluir extras" não tem tarefa**: a spec manda o construtor conferir se as mensagens de extras ficam gravadas; elas não são gravadas pela importação (`ImportedCourse` só tem módulos, aulas e materiais), então fica como trabalho à parte.
- **Consistência de tipos:** `Dragged`, `Zone`, `Command` e `moveTargets` definidos na T5 e consumidos nas T6 e T7; nomes dos comandos iguais em T2, T3, T4 e T6.
- **Pontos a conferir na execução:** o nome da opção `trigger` do Draggable nos tipos do pacote instalado (T7, passo 2); a API da 4.5 foi lida na documentação da 4.x.
