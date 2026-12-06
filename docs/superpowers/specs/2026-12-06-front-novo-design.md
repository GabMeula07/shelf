# Novo front do app — design

Data: 2026-12-06 · Status: aguardando aprovação

## Intenção e por quê

O app (Electron + React 19) funciona, mas o front é quase cru: `src/renderer/src/styles.css` tem 180 linhas e as telas usam HTML sem estilo. O dono do projeto fez um protótipo de 10 telas e quer que o front real fique **igual a ele**. A primeira refatoração (back-end em módulos) já terminou; esta é a do front.

Fonte da verdade visual: o protótipo "Cursos do Telegram — protótipo de telas"
(https://claude.ai/artifact/XdeVrNFtAZryoa7bHSGPj1; slug `f8100b4c-606b-4691-ab62-f5afa21bbc04`, arquivos `project/*.dc.html`). Em caso de dúvida, vale o que o protótipo mostra, não o que este texto descreve.

## Objetivos

- Cada tela do app que já existe fica visualmente igual à sua tela do protótipo: layout, medidas, cores, tipografia, animações e estados.
- Sidebar fixa de 216 px com o item ativo "recortado" (como no protótipo), responsiva a partir de 720 px.
- Tema escuro único, com os mesmos valores do protótipo (texto `#e8ecef`/`#a8b3bc`, destaque `#6fd3b0`, âmbar `#e8b45a`, superfícies `#1b2025`–`#283038`).
- Respeitar o que o protótipo já respeita: `prefers-reduced-motion`, `prefers-reduced-transparency`, foco visível, alvos de toque de 44 px.
- A lógica atual não muda: login, importação, player com retomada, cache.

## Fora de escopo (decidido com o dono)

- As telas **Organizar curso** (Plano 2), **Cache e conta** (Plano 3) e **Materiais** (Plano 4). Não há back-end para elas e ficam para depois.
- As cores e o logo da marca Shelf (`brand/`). O dono escolheu seguir o protótipo, não a paleta da marca. A troca de nome ("Cursos do Telegram" para "Shelf") não faz parte desta etapa.
- Qualquer mudança no processo principal, no banco ou na API do preload.

## Anti-objetivos (seria falha mesmo que "funcione")

- Uma tela que "lembra" o protótipo mas difere em espaçamento, cor ou comportamento.
- Botões ou itens de menu que não levam a lugar nenhum.
- Regressão de comportamento: perder a retomada do player, os atalhos de teclado ou o tratamento de erros.

## Restrições

- Sem dependências de UI novas (sem Tailwind nem biblioteca de componentes). CSS puro, como o protótipo.
- O app é offline-first: nada pode depender de rede para renderizar.
- Testes e `npm run typecheck`/`lint` continuam passando.

## Abordagens consideradas

1. **Portar à mão para React + CSS puro** — escolhida (caminho recomendado; o dono aceitou ao seguir com o escopo). Mesmo markup e medidas do protótipo, variáveis e classes num CSS global, componentes React reaproveitando a lógica atual.
2. Tailwind ou biblioteca de componentes — descartada: o protótipo tem CSS sob medida (bordas cônicas, recorte da sidebar) que brigaria com o framework, e adiciona dependências.
3. Copiar o HTML do protótipo quase direto — descartada: perde a estrutura de componentes e obriga a religar a lógica de cada tela.

## O que está decidido

- Telas a refazer, na ordem: tokens e shell (sidebar) → Biblioteca → Curso → Player → Primeiro acesso, Chats e Prévia da importação → Estados e erros.
- Mapa protótipo → código: Entrar → `Login`/`Setup`; Chats → `ChatPicker`; Importar → `ImportPreview`; Biblioteca → `Library`; Curso → `Course`; Player → `Player`; Estados → `ErrorBox`, `FloodNotice` e tela de carregamento do `App`.
- Os controles de demonstração do protótipo (tweaks, nota "como testar os erros", valores como `11111` ou senha "cofre") não entram no produto. Os estados que eles simulam (erro de código, cofre indisponível, formato de vídeo não suportado, sem internet) entram, ligados aos erros reais de `errors/messages.ts`.

## Decisões minhas (o dono pode rever)

- **Fontes:** o protótipo usa IBM Plex Sans/Mono via Google Fonts. No app, empacotar localmente (offline) em vez de buscar na rede.
- **Sidebar:** mostra só "Biblioteca" e "Importar curso". "Configurações" e "Conta conectada" ficam de fora até as telas existirem.
- **Estilo:** um CSS global com variáveis (tokens) mais um arquivo de CSS por tela, em vez de estilos inline como no protótipo.
- **Dados de exemplo** do protótipo (cursos, aulas, "2,3 GB de 5 GB") não vão para o código; as telas usam os dados reais. O que o protótipo mostra e o app ainda não calcula (como o cache usado) é omitido ou deixado como estado vazio, e anotado no plano.

## Deixado para quem for construir

- Estrutura de pastas do CSS, nomes das classes e dos componentes compartilhados (sidebar, cartão bento, barra de progresso).
- Como cobrir as telas com testes (a lógica já tem; o visual pode ser conferido na mão contra o protótipo).
- Tamanho mínimo da janela do Electron, se o layout pedir.
