# Novo front do app — plano de implementação

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Trocar o visual de todas as telas existentes do renderer pelo do protótipo, sem mudar a lógica nem o back-end.

**Architecture:** CSS puro em camadas: `styles/tokens.css` (variáveis), `styles/base.css` (reset e elementos), `styles/effects.css` (orbs, bordas giratórias, barra de progresso) e um CSS por tela. Um componente `Shell` (sidebar + área de conteúdo) envolve as telas de dentro do app. As telas React atuais mantêm estado, chamadas a `window.api` e tratamento de erro; só o JSX e as classes mudam.

**Tech Stack:** React 19, electron-vite, TypeScript, vitest (ambiente `node`, só `tests/**/*.test.ts`), fontes IBM Plex empacotadas.

**Spec:** `docs/superpowers/specs/2026-12-06-front-novo-design.md`

**Protótipo (fonte da verdade visual):** artefato `f8100b4c-606b-4691-ab62-f5afa21bbc04` (link do dono: https://claude.ai/artifact/XdeVrNFtAZryoa7bHSGPj1). Arquivos `project/*.dc.html`. A Task 1 guarda uma cópia local em `docs/prototype/`.

## Global Constraints

- Tema escuro único; valores copiados do protótipo: texto `#e8ecef` e `#a8b3bc`, texto discreto `#9aa6b0`, destaque `#6fd3b0`, âmbar `#e8b45a`, superfícies `#1b2025`, `#232a30`, `#283038`.
- Fontes: IBM Plex Sans (400, 500, 600) e IBM Plex Mono (400, 500), empacotadas, sem rede.
- Sem Tailwind nem biblioteca de componentes. Única dependência nova permitida: pacotes de fonte (`@fontsource/ibm-plex-sans`, `@fontsource/ibm-plex-mono`) em `devDependencies`.
- Sidebar com 216 px; vira barra superior em largura ≤ 720 px; grade bento 4 colunas, 2 em ≤ 900 px, 1 em ≤ 560 px.
- Respeitar `prefers-reduced-motion` e `prefers-reduced-transparency`; foco visível `outline: 2px solid #e8ecef`; alvos de clique com `min-height: 44px`.
- CSP de `src/renderer/index.html` não muda: nada de fonte ou imagem vinda da rede.
- Fora de escopo: telas Organizar, Cache e conta, Materiais; cores e logo da marca Shelf; mudanças em `src/main`, `src/preload`, `src/shared`.
- Sidebar mostra só "Biblioteca" e "Importar curso". Textos de interface continuam em português.
- Dados de exemplo e controles de demonstração do protótipo não entram no código.
- Onde o protótipo tem duas regras CSS para o mesmo efeito (ex.: `.gb::before` com brilho que segue o ponteiro e depois com `conic-gradient` giratório), vale a **última** — a que de fato vence na cascata.

## Review Focus

1. Título de curso ou aula muito longo (nomes de canal do Telegram): não pode estourar o cartão nem a sidebar (`overflow-wrap: anywhere`, truncar com reticências onde o protótipo trunca).
2. Biblioteca vazia e curso com `total` 0: mostra estado vazio e barra a 0 %, sem `NaN` nem barra quebrada.
3. Janela estreita (≤ 720 px e ≤ 560 px): sidebar vira topo, grade colapsa, nada rola na horizontal.
4. `prefers-reduced-motion` e `prefers-reduced-transparency`: sem animação de borda/barra, sem `backdrop-filter`, e a tela continua legível.
5. Player em tela cheia (`main.player:fullscreen`), com contagem regressiva e mensagens de falha: continuam visíveis e operáveis por teclado.
6. Tempos de aula: segundos fracionários, `0`, mais de 1 hora e valores inválidos formatam sem quebrar (coberto por teste na Task 2).

## Como verificar telas (vale para as Tasks 3 a 9)

O vitest roda em `node`, sem DOM: não há teste automático de aparência. Cada tarefa de tela termina com:

1. `npm run typecheck && npm run lint && npm test` — tudo passa (inclui `tests/architecture/*`).
2. `npm run dev`, abrir a tela e compará-la com o artboard correspondente do protótipo, lado a lado, nas larguras 1280, 720 e 560 px. Console do DevTools sem erro de CSP nem aviso do React.

---

## File Structure

- Create `docs/prototype/*.dc.html` — cópia local do protótipo (Task 1).
- Create `src/renderer/src/styles/tokens.css`, `base.css`, `effects.css` — variáveis, elementos base, efeitos compartilhados.
- Create `src/renderer/src/styles/shell.css`, `library.css`, `course.css`, `player.css`, `auth.css`, `import.css`, `feedback.css` — um por área.
- Create `src/renderer/src/format.ts` — `formatClock`.
- Create `src/renderer/src/components/Shell.tsx` — sidebar, orbs e conteúdo.
- Modify `src/renderer/src/main.tsx` (imports de fonte e CSS), `App.tsx` (Shell e tela de carregamento), `ErrorBox.tsx`, `FloodNotice.tsx`, e as telas em `screens/`.
- Delete `src/renderer/src/styles.css` (Task 10).
- Test `tests/renderer/format.test.ts`.

---

### Task 1: Cópia local do protótipo e fundação de estilo

**Files:**
- Create: `docs/prototype/<nome>.dc.html` para Entrar, Chats, Importar, Main, Curso, Player, Estados (as 7 telas em escopo) e `docs/prototype/canvas.json`
- Create: `src/renderer/src/styles/tokens.css`, `base.css`, `effects.css`
- Modify: `package.json` (devDependencies), `src/renderer/src/main.tsx`

**Interfaces:**
- Produces: variáveis CSS em `:root` — `--text`, `--text-dim`, `--text-faint`, `--accent`, `--amber`, `--surface-1`, `--surface-2`, `--surface-3`, `--radius-card`, `--font-sans`, `--font-mono`; classes de `effects.css` — `.orb`, `.gb` (borda giratória, aceita `--acc`), `.bento` com `.b2`, `.b22`, `.b1r`, `.fill` (barra que cresce), `.cc` (cartão que sobe no hover), `.track` (rolagem sem barra).

- [ ] **Step 1: Salvar o protótipo.** Ler os arquivos do artefato `f8100b4c-606b-4691-ab62-f5afa21bbc04` com `read_file` (`paths`) e copiar cada um, sem editar, para `docs/prototype/`. Essa pasta é só referência: não entra no build.
- [ ] **Step 2: Instalar as fontes.** `npm install -D @fontsource/ibm-plex-sans @fontsource/ibm-plex-mono`.
- [ ] **Step 3: Escrever `tokens.css`** com as variáveis acima, usando os valores de Global Constraints; extrair raios, espaçamentos e tamanhos de fonte repetidos dos `<style>`/`style=""` do protótipo e nomeá-los em variáveis.
- [ ] **Step 4: Escrever `base.css`:** reset (`box-sizing`, margens), `body` com fundo escuro, `font-family: var(--font-sans)`, `a`, `button`, `input`, foco visível, `min-height: 44px` em `a, button, input`, `::placeholder`. Copiar do `<helmet>` do protótipo.
- [ ] **Step 5: Escrever `effects.css`** copiando do protótipo as regras de `.orb`, `.bento`, `.gb`, `.fill`, `.cc`, `.track` (só a versão vencedora de cada) e os blocos `@media (prefers-reduced-motion)` e `(prefers-reduced-transparency)`.
- [ ] **Step 6: Em `main.tsx`,** importar `@fontsource/ibm-plex-sans/400.css`, `/500.css`, `/600.css`, `@fontsource/ibm-plex-mono/400.css`, `/500.css` e depois `tokens.css`, `base.css`, `effects.css`, nessa ordem, **antes** do `./styles.css` antigo (que continua até a Task 10).
- [ ] **Step 7: Verificar.** `npm run typecheck && npm run lint && npm test` passam; `npm run dev` abre sem erro de CSP e a fonte IBM Plex aparece (DevTools › Network mostra os `.woff2` carregados do próprio app).
- [ ] **Step 8: Commit** — `git add docs/prototype src/renderer/src/styles src/renderer/src/main.tsx package.json package-lock.json && git commit -m "feat(front): tokens, base e efeitos do protótipo; fontes empacotadas"`

---

### Task 2: `formatClock`

**Files:**
- Create: `src/renderer/src/format.ts`
- Test: `tests/renderer/format.test.ts`

**Interfaces:**
- Produces: `formatClock(seconds: number): string` — `"m:ss"` abaixo de 1 hora, `"h:mm:ss"` a partir de 1 hora.

- [ ] **Step 1: Escrever `format.test.ts`** com `it` para: `formatClock(0)` → `"0:00"`; `formatClock(754)` → `"12:34"`; `formatClock(1210)` → `"20:10"`; `formatClock(3723)` → `"1:02:03"`; `formatClock(59.9)` → `"0:59"` (trunca, não arredonda); `formatClock(-5)` e `formatClock(NaN)` e `formatClock(Infinity)` → `"0:00"`.
- [ ] **Step 2: Rodar** `npx vitest run tests/renderer/format.test.ts` — falha (módulo não existe).
- [ ] **Step 3: Implementar `formatClock(seconds: number): string`** em `format.ts`.
- [ ] **Step 4: Rodar** o mesmo comando — passa.
- [ ] **Step 5: Commit** — `git add tests/renderer/format.test.ts src/renderer/src/format.ts && git commit -m "feat(front): formatClock"`

---

### Task 3: Shell com sidebar

**Files:**
- Create: `src/renderer/src/components/Shell.tsx`, `src/renderer/src/styles/shell.css`
- Modify: `src/renderer/src/App.tsx`, `src/renderer/src/main.tsx` (import de `shell.css`)

**Interfaces:**
- Produces: `Shell(props: { active: 'library' | 'import' | null; onLibrary: () => void; onImport: () => void; children: ReactNode }): React.JSX.Element`. Renderiza `<nav>` com dois itens (`aria-current="page"` no ativo), marca "Cursos do Telegram" no topo e `children` na área de conteúdo, mais os `.orb` de fundo.
- Consumes: classes `.orb`, `.track` da Task 1.

- [ ] **Step 1: Implementar `Shell`** conforme a sidebar do artboard "4 · Biblioteca" (`docs/prototype/Main.dc.html`): largura 216 px, item ativo "recortado" (`.nt[aria-current]` com cantos invertidos), versão em barra superior em ≤ 720 px. Sem os itens "Configurações" e "Conta conectada" nem o rodapé de cache.
- [ ] **Step 2: Em `App.tsx`,** envolver as views `library`, `import` e `course` em `<Shell>`, com `active` = `'library'` (library, course), `'import'` (import). A view `player` fica fora do Shell se o artboard "6 · Player" não tiver sidebar; seguir o artboard.
- [ ] **Step 3: Verificar** (ver "Como verificar telas"): a navegação entre Biblioteca e Importar funciona, o item ativo muda, e em 720 px a sidebar vira topo.
- [ ] **Step 4: Commit** — `git commit -am "feat(front): shell com sidebar"` (incluir arquivos novos com `git add`).

---

### Task 4: Biblioteca

**Files:**
- Modify: `src/renderer/src/screens/Library.tsx`
- Create: `src/renderer/src/styles/library.css`

**Interfaces:**
- Consumes: `Shell` (Task 3), `formatClock` (Task 2), `CourseCard` de `src/shared/types.ts`. Props de `Library` não mudam.

- [ ] **Step 1: Refazer o JSX** como o artboard "4 · Biblioteca": cartão grande "Continue de onde parou" para o curso com `resume` mais relevante (o primeiro da lista que tiver `resume`), cartões bento para os cursos com título, barra `.fill`, "X/Y aulas · Z %" e botão "Continuar" quando houver `resume`. O botão "Importar curso" sai do corpo (já está na sidebar).
- [ ] **Step 2: No cartão "Continue de onde parou"** mostrar título do curso, `resume.title` e `formatClock(resume.resumeAtSec)`. A duração total ("de 20:10") não existe em `CourseCard.resume`: omitir, sem mexer em `src/shared`.
- [ ] **Step 3: Estados:** carregando, vazio ("Nenhum curso ainda." com ação para importar, como o protótipo) e erro (`ErrorBox`, Task 9).
- [ ] **Step 4: Verificar** com `total` 0 e título de 120 caracteres (Review Focus 1 e 2): sem `NaN`, sem estouro. Rodar os checks de tela.
- [ ] **Step 5: Commit** — `feat(front): biblioteca`.

---

### Task 5: Curso

**Files:**
- Modify: `src/renderer/src/screens/Course.tsx`
- Create: `src/renderer/src/styles/course.css`

**Interfaces:**
- Consumes: `Shell`, `CourseTree`/`NodeView`/`LessonView` de `src/shared/types.ts`, `lessonLabel` de `progress-view.ts`.

- [ ] **Step 1: Refazer o JSX** como o artboard "5 · Curso": cabeçalho com título e progresso do curso, módulos em cartões com barra e contagem, seções recolhíveis, linhas de aula com estado (não iniciada, em andamento com %, concluída) e a caixa de marcar concluída.
- [ ] **Step 2: Manter** a lógica: `openSections` (módulo-level), `toggle`, `lastMark`, `useRequest` para a marcação, `ErrorBox` com `onRetry`, e o `<input type="checkbox">` com `aria-label`. O botão "Voltar" vira o que o artboard mostrar (breadcrumb ou botão), chamando `onBack`.
- [ ] **Step 3: Verificar** com um curso real: abrir/fechar seção, voltar do player e ver a seção ainda aberta, marcar e desmarcar concluída e ver a contagem atualizar. Rodar os checks de tela.
- [ ] **Step 4: Commit** — `feat(front): tela do curso`.

---

### Task 6: Player

**Files:**
- Modify: `src/renderer/src/screens/Player.tsx`
- Create: `src/renderer/src/styles/player.css`

**Interfaces:**
- Consumes: `formatClock` (Task 2). Props e comportamento (`ProgressSaver`, `keyToAction`, atalhos, `COUNTDOWN_SEC`, `FAILURES`) não mudam.

- [ ] **Step 1: Refazer o JSX** como o artboard "6 · Player": moldura do vídeo, título da aula, barra de controles (velocidade, próxima aula, tela cheia, concluída) e painel de aulas/estado, conforme o artboard. O `main` continua com `ref={stage}` e a classe `player`, para o `:fullscreen` seguir valendo.
- [ ] **Step 2: Estilizar os três estados de falha** (`network`, `load`, `unsupported`) e a contagem regressiva como no artboard (variações "formato não suportado" e "sem internet"), mantendo os botões "Tentar de novo" e "Abrir no player do sistema".
- [ ] **Step 3: Mover para `player.css`** a regra `main.player:fullscreen` adaptada ao novo fundo (sem `Canvas`).
- [ ] **Step 4: Verificar** reproduzindo uma aula: espaço, setas, `N` e `F` ainda funcionam; entrar em tela cheia mantém controles e contagem visíveis (Review Focus 5); uma aula com formato não suportado mostra a mensagem estilizada. Rodar os checks de tela.
- [ ] **Step 5: Commit** — `feat(front): player`.

---

### Task 7: Primeiro acesso (Setup e Login)

**Files:**
- Modify: `src/renderer/src/screens/Setup.tsx`, `src/renderer/src/screens/Login.tsx`
- Create: `src/renderer/src/styles/auth.css`

**Interfaces:**
- Consumes: `ErrorBox`, `useRequest`, `useRefocus`. Props e fluxo (`phone` → `code` → `password`, `restart`, `finishing`, `NO_SECRET_STORE`) não mudam.

- [ ] **Step 1: Refazer o JSX** de `Login` e `Setup` como o artboard "1 · Primeiro acesso" (cartão central com marca, passo atual, campo, botão e links secundários). `Setup` usa o mesmo layout, com os campos `api_id` e `api_hash` e o link para `my.telegram.org`.
- [ ] **Step 2: Manter** `id="login"`/`id="setup"` nos formulários (o "Tentar de novo" do `ErrorBox` reenvia por `form=`), `autoFocus`, `useRefocus` e a mensagem de telefone inválido.
- [ ] **Step 3: Verificar** o fluxo: telefone vazio e inválido mostram erro, voltar para o telefone com "Trocar número", ir para credenciais e voltar. Rodar os checks de tela.
- [ ] **Step 4: Commit** — `feat(front): primeiro acesso`.

---

### Task 8: Escolher chat e prévia da importação

**Files:**
- Modify: `src/renderer/src/screens/ChatPicker.tsx`, `src/renderer/src/screens/ImportPreview.tsx`, `src/renderer/src/FloodNotice.tsx`
- Create: `src/renderer/src/styles/import.css`

**Interfaces:**
- Consumes: `Shell`, `FloodNotice`, `ErrorBox`. Props e lógica (`latest`, `watchStall`, `filterByTitle`, `leaveImport`) não mudam.

- [ ] **Step 1: Refazer o JSX de `ChatPicker`** como o artboard "2 · Escolher chat": busca, lista de chats em linhas, estado de análise com contagem de mensagens lidas.
- [ ] **Step 2: Refazer `ImportPreview`** como o artboard "3 · Prévia da importação": título, números (módulos, aulas, sem módulo, materiais), estratégia usada (`STRATEGY`) e botões Importar/Cancelar (ou "Voltar à lista" quando `dead`).
- [ ] **Step 3: Estilizar `FloodNotice`** como aviso (`role="status"`) no estilo do protótipo, sem mudar o texto nem as props.
- [ ] **Step 4: Verificar** buscando por parte do nome, escolhendo um chat, vendo a prévia, cancelando e importando. Rodar os checks de tela.
- [ ] **Step 5: Commit** — `feat(front): chats e prévia da importação`.

---

### Task 9: Estados e erros

**Files:**
- Modify: `src/renderer/src/ErrorBox.tsx`, `src/renderer/src/App.tsx` (tela `loading`)
- Create: `src/renderer/src/styles/feedback.css`

**Interfaces:**
- Consumes: classes de erro nas Tasks 4 a 8. `ErrorBox` mantém exatamente as props atuais (`request`, `formId`, `onRetry`, `onLogin`, `onRestart`, `onSetup`).

- [ ] **Step 1: Refazer o visual de `ErrorBox`** e da tela de carregamento/falha de `App.tsx` como o artboard "10 · Estados e erros" (cartão de erro com `role="alert"`, ação principal, mensagem de `describeError`). Texto das mensagens não muda.
- [ ] **Step 2: Conferir cada estado** listado no artboard contra o app real e anotar no commit os que o app não produz (os que só existem como demonstração ficam de fora).
- [ ] **Step 3: Verificar** forçando erros: telefone inválido, código incorreto, credenciais ruins, falha de rede no player. Rodar os checks de tela.
- [ ] **Step 4: Commit** — `feat(front): estados e erros`.

---

### Task 10: Limpeza e verificação final

**Files:**
- Delete: `src/renderer/src/styles.css` (e o import em `main.tsx`)
- Modify: `README.md` (trocar a menção a "refatoração completa de frontend" por "front novo concluído", sem mudar o resto)

- [ ] **Step 1: Remover** `styles.css` e seu import; procurar classes antigas sem uso (`main.wide`, `.courses`, `.sticky`, `.link`, etc.) com `grep` em `src/renderer` e apagar o que sobrar.
- [ ] **Step 2: Rodar** `npm run typecheck && npm run lint && npm test && npm run build` — tudo passa.
- [ ] **Step 3: Passar pelas 7 telas** em 1280, 720 e 560 px e com `prefers-reduced-motion` e `prefers-reduced-transparency` ligados no DevTools (Rendering), conferindo os itens 1 a 5 de Review Focus.
- [ ] **Step 4: Commit** — `chore(front): remove CSS antigo e fecha o front novo`.
