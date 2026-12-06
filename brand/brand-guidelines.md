# Shelf — Guia de Uso da Marca

> Guia rápido e prático para aplicar a identidade visual do **Shelf** no aplicativo desktop, repositório, site e materiais gráficos.

## 1. O conceito
- **Ideia:** Dois módulos verticais e um volume suavemente inclinado (15°) repousam sobre uma prateleira horizontal calma — estrutura organizada com foco no curso em andamento.
- **Versões:** principal (`shelf-horizontal-color`) · empilhada (`shelf-stacked-color`) · apenas símbolo (`shelf-symbol-color`) · apenas wordmark (`shelf-wordmark-color`) · ícone do app (`shelf-app-icon-color`).
- **Arquivos:**
  - `source/*.svg` — matrizes vetoriais editáveis (incluindo `shelf-symbol-small.svg` para tamanhos ≤ 24 px e `shelf-symbol-white-thinned.svg` para fundo escuro).
  - `digital/symbol/*` e `digital/lockups/*` — SVGs e PNGs prontos para tela, web, favicon (`favicon.ico`, `favicon-*.png`, `site.webmanifest`) e ícone de aplicativo desktop (`512px` / `1024px`).

## 2. Área de respiro (Clear Space)
Mantenha uma zona livre mínima de **1 × `u`** em todos os lados da marca, onde `u` equivale à **largura de um volume do símbolo** (`36` unidades no grid de `256`, ou aproximadamente metade da altura da prateleira + espaçamento). A área de respiro sempre acompanha a escala do logo.

## 3. Tamanhos mínimos
| Versão | Tela | Impressão |
|---|---|---|
| Lockup horizontal | `112 px` de largura | `30 mm` de largura |
| Lockup empilhado | `72 px` de largura | `20 mm` de largura |
| Símbolo isolado | `16 px` *(usar `shelf-symbol-small.svg` ou `favicon.svg`)* | `6 mm` |

## 4. Paleta de cores
A paleta foge intencionalmente do azul padrão de ferramentas de educação e do próprio Telegram, combinando um verde-pinho profundo e estável com um âmbar terracota reservado ao volume inclinado (o curso ativo).

| Nome | HEX | RGB | CMYK (aprox.) | Pantone (aprox.) | Uso |
|---|---|---|---|---|---|
| **Pine Ink** *(Primária)* | `#1B3B36` | `27, 59, 54` | `82, 42, 60, 58` | `5535 C` | Prateleira, volumes verticais, wordmark, fundo do app icon, versão 1 cor |
| **Study Amber** *(Destaque)* | `#C86D3B` | `200, 109, 59` | `14, 62, 78, 6` | `7578 C` | Volume inclinado ativo (fundos claros) e acentos de progresso na UI |
| **Soft Amber** *(Modo escuro)* | `#E58752` | `229, 135, 82` | `4, 52, 70, 0` | `7411 C` | Volume inclinado ativo sobre `Pine Ink` ou fundos escuros |
| **Paper Cream** *(Neutra clara)* | `#F6F3EC` | `246, 243, 236` | `3, 3, 7, 0` | `Warm Gray 1 C` | Fundos claros calmos e símbolo sobre o tile `Pine Ink` |
| **Charcoal Ink** *(Neutra escura)* | `#111615` | `17, 22, 21` | `76, 64, 66, 82` | `Black 7 C` | Textos de corpo e superfícies escuras |

*(Valores Pantone são aproximados — confirme em escala física antes de impressão offset/serigrafia).*

**Combinações aprovadas:**
- Versão colorida (`#1B3B36` + `#C86D3B`) sobre branco `#FFFFFF` ou `Paper Cream` `#F6F3EC`.
- Versão escura (`#F6F3EC` + `#E58752`) sobre `Pine Ink` `#1B3B36` ou `Charcoal Ink` `#111615`.
- Versão monocromática preta (`#000000`) sobre fundos claros; versão branca afinada (`shelf-symbol-white-thinned.svg` / `-white.svg`) sobre fundos escuros ou fotos calmas.

## 5. Tipografia
- **Wordmark (`Shelf`):** desenhado geometricamente em curvas vetoriais proprietárias — nunca tente recriar o wordmark digitando em uma fonte padrão.
- **Interface e títulos (UI / Docs):** família geométrica/humanista limpa como *Inter* ou *Plus Jakarta Sans* (pesos 400, 500, 600, 700), ou stack de sistema (`system-ui, -apple-system, sans-serif`) no app desktop leve.
- **Licença:** caso adote *Inter* ou *Plus Jakarta Sans*, ambas utilizam licença aberta *SIL Open Font License (OFL)*.

## 6. O que não fazer
- Não estique, achate ou rotacione o símbolo ou o lockup.
- Não altere as cores fora da paleta aprovada nem troque a cor dos volumes verticais separadamente.
- Não adicione sombras, brilhos, contornos externos ou gradientes no símbolo.
- Não rearranje ou redimensione separadamente o símbolo e o wordmark dentro de um lockup.
- Não aplique o símbolo aberto diretamente sobre fotos movimentadas sem o container/tile `Pine Ink`.

## 7. Notas de entrega e próximos passos
- **Testes realizados:** auditoria vetorial (`svg_audit.py`: 99–100/100 em todas as matrizes, sem `<text>` ou filtros), testes de legibilidade em 16/32/64 px, contraste em modo claro/escuro, teste espelhado/180° e teste de prateleira na categoria `education`.
- **Pendências recomendadas antes de publicação externa:** realizar busca de anterioridade em bases de marcas (INPI/WIPO) e busca reversa de imagem.
- **Integração no Electron:** se desejar aplicar imediatamente no app, `digital/symbol/shelf-app-icon-512.png` (e `1024.png`) pode substituir `course-platform/resources/icon.png`.
