# Organizar curso (Plano 2) — design

Data: 2026-12-06 · Status: aguardando aprovação

## Intenção e por quê

Hoje o catálogo só lê. Um curso importado com a estrutura errada, ou sem marcação de capítulos (tudo numa lista única), fica como está. O PRD pede que o usuário possa criar módulos e organizar as aulas dentro deles. O dono quer editar com a mão: ver a aula, clicar para renomear quando o título ficou feio e reorganizar arrastando e soltando, com acabamento polido.

## Objetivos

- Botão **Organizar** na tela do curso liga um modo de edição na própria árvore (módulos, seções, aulas).
- **Renomear** módulo, seção e aula: clicar no título (ou no lápis), Enter confirma, Esc cancela.
- **Mover** aula, seção ou módulo arrastando: reordena dentro do pai ou muda de pai. Arrastar uma seção para o nível dos módulos a promove; um módulo solto dentro de outro vira seção.
- **Criar módulo** novo. **Apagar módulo**: as aulas diretas vão para "Sem módulo", e as seções dele sobem a módulos.
- Toda edição salva na hora (sem botão Salvar) e sobrevive a fechar o app.
- Alternativa de teclado ao arrastar: menu "Mover para…" em cada item.
- Arrastar polido com anime.js: item levanta ao pegar, os vizinhos deslizam abrindo espaço, o item assenta ao soltar, sem salto de layout.

## Fora de escopo

- Apagar ou ocultar aula. Aulas nunca saem do curso, só mudam de lugar e de nome. Por isso não há limpeza de `progress` nem de `cache_entries`.
- "Incluir extras" (vídeos de propaganda deixados de fora na importação). O spec de capa e extras previa esse aviso nesta tela, mas as mensagens de extras provavelmente não ficam gravadas. O construtor confere; se não ficam, vira trabalho à parte.
- Sincronização de aulas novas, tela de Materiais, tela de Cache e conta, mini player.
- Desfazer/refazer.
- Mais de dois níveis (módulo > seção > aula). O tipo de dados é recursivo, mas a tela só oferece esses dois.

## Anti-objetivos (falha mesmo que "funcione")

- Perder progresso, posição de retomada ou cache de uma aula ao movê-la ou renomeá-la.
- Arrastar com tranco, salto de layout ou item que "pula" para outro lugar ao soltar.
- Soltar num ponto inválido e a tela ficar num estado diferente do banco. Se o comando falhar, a árvore volta ao que era e o erro aparece.
- Edição que desaparece ao reabrir o curso.
- Só funcionar com mouse.

## Restrições

- O app é offline-first: editar não depende de rede nem de Telegram.
- Sem FK nova entre módulos; mudanças só dentro de `catalog`. Fronteiras checadas pela regra automática de dependência continuam passando.
- `npm run typecheck`, lint e testes continuam passando.
- Respeitar `prefers-reduced-motion`: sem animação de levantar, deslizar e assentar, mas arrastar e soltar continua funcionando. Foco visível e alvos de 44 px, como no resto do front.

## Abordagens consideradas

**Arrastar e soltar**
1. **HTML5 nativo + menu "Mover para…"**: sem dependência, mas o feedback visual é limitado (a imagem fantasma do navegador). Recomendada na conversa.
2. **anime.js (`createDraggable`)**: **escolhida pelo dono**, que quer acabamento polido. O item arrastado é animado de verdade (levanta, segue o ponteiro, assenta). Custo: uma dependência nova, e o Draggable do anime.js só move o elemento. Não tem lista ordenável nem alvos de soltar prontos, então a detecção de onde soltar e o deslizar dos vizinhos são código nosso (confirmado na documentação: há `onGrab`, `onDrag`, `onRelease`, `onSettle` e os métodos `reset`, `revert`, `disable`).
3. **Eventos de ponteiro à mão**: controle total, muito código para o mesmo resultado.

**Gravação**
1. **Comandos pequenos**: **escolhida pelo dono**. Cada ação do usuário é um comando com transação própria.
2. Salvar a árvore inteira a cada edição: descartada (lenta em curso de 300 aulas e não diz o que mudou).

## Decidido

- **Biblioteca:** `animejs` (v4, importa `createDraggable` de `'animejs'`). Fixar a versão no plano e conferir a API no momento de instalar.
- **Comandos** (no módulo `catalog`, expostos pelo preload): `renameNode`, `renameLesson`, `moveNode(id, novoPaiId | null, posição)`, `moveLesson(id, nóId | null, posição)`, `createModule(cursoId, título)`, `deleteModule(id)`. `null` como destino da aula significa "Sem módulo".
- **Ordem:** `ord` é reescrita só dentro do pai afetado. Cada comando roda em transação única, para o banco nunca ficar com a árvore pela metade.
- **Marcas de edição:** migração adiciona `title_locked` e `position_locked` em `nodes` e `lessons` (padrão 0). Renomear liga `title_locked`; mover liga `position_locked`. Nada lê as marcas ainda; a sincronização futura vai respeitá-las.
- **Tela:** o botão Organizar já aparece no protótipo da tela do curso. A tela 7 do protótipo (`Organizar.dc.html`) não existe no repositório, então o visual segue a tela de Curso atual e o mesmo CSS puro e tokens.
- **Menu de teclado:** "Mover para…" lista módulos e seções do curso e "Sem módulo".

## Decisões minhas (o dono pode rever)

- Apagar módulo promove as seções dele a módulos em vez de apagá-las, para não perder estrutura. Pede confirmação quando o módulo tem seções ou aulas.
- Título vazio ou só espaços não é aceito; o título volta ao anterior.
- Sem animação de "desfazer" ao falhar um comando: a árvore volta ao estado anterior com a mesma animação de assentar.

## Deixado para quem for construir

- Como detectar a posição de soltura (ponto médio dos vizinhos é o caminho natural) e como animar o deslizar (técnica FLIP ou `animate()` do anime.js).
- Forma exata da API no preload e dos tipos em `src/shared`.
- Estrutura dos componentes e do CSS do modo Organizar.
- Cobertura de testes: comandos do catálogo com banco em memória (mover entre pais, ordem, promover seção, apagar módulo, marcas); a parte visual conferida na mão.
