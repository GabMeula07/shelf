# Plataforma de Cursos via Telegram (Self-Hosted Desktop)

## Status
**Veredito:** Construir (Confirmado pelo solicitante em 01/12/2026)  
**Estágio:** Não iniciado / Pré-construção  

## Situation
* **Onde o esforço está:** Ideia ainda não construída e não publicada; não há métricas de uso ativo.
* **Estado da decisão:** Confirmada para construção de um aplicativo desktop local (single-user / self-hosted) distribuível como executável/instalável.
* **Precedentes e contexto:** Substitutos atuais incluem assistir diretamente no chat linear do Telegram, criar grupos privados com Tópicos manualmente ou baixar todos os arquivos para assistir em players locais; este projeto substitui o consumo direto no chat sem exigir hospedagem em nuvem.
* **O que está em jogo:** Risco baixo e reversível (projeto pessoal e potencialmente open-source, sem custos fixos de infraestrutura).

## Problem
* **Tipo de problema:** Ausência (falta de estrutura de plataforma de ensino sobre acervos de vídeo já existentes no Telegram).
* **Quem sofre e como:** Estudantes autodidatas (incluindo o autor) que possuem cursos completos salvos em canais ou grupos do Telegram, mas perdem o ponto exato onde pararam, não têm visão clara de progresso e se perdem no fluxo linear de mensagens e arquivos misturados.
* **Evidência / Volume:** Mais de 3 cursos completos acumulados no Telegram aguardando consumo, volume que torna a organização manual por tópicos ou o download integral para o disco inviáveis.

## Journey
| Estado | O que deve acontecer |
| :--- | :--- |
| **Primeiro acesso (Setup)** | O usuário abre o aplicativo desktop pela primeira vez e insere suas credenciais pessoais do Telegram e código de verificação para vincular sua conta localmente. |
| **Importação de curso** | O usuário visualiza sua lista de canais e grupos, seleciona o chat desejado e o aplicativo importa os vídeos em ordem cronológica (do mais antigo ao mais novo) como uma lista sequencial de aulas. |
| **Organização sem padrão prévio** | Caso o chat não tenha marcações claras de capítulos, todas as aulas aparecem em uma lista única, permitindo ao usuário criar módulos manualmente e organizar as aulas dentro deles. |
| **Reprodução e continuidade** | Ao assistir a uma aula e fechar o aplicativo, o sistema salva localmente o último vídeo aberto, o minuto exato de parada e as aulas já concluídas para retomada imediata no retorno. |
| **Atualização de conteúdo** | Quando novos vídeos são postados no canal original do Telegram após a importação, o usuário pode acionar uma sincronização para adicionar apenas as novas aulas sem perder seu progresso atual. |
| **Estado vazio / erro de conexão** | Caso o canal selecionado não possua vídeos ou a sessão do Telegram expire, o aplicativo informa claramente o estado e permite reautenticar ou escolher outro chat sem perder os dados locais. |

## Boundary
* **O que este PRD responde:** O fluxo de um aplicativo desktop local (self-hosted) para um usuário conectar sua conta do Telegram, importar canais/grupos como cursos, organizar aulas em módulos, assistir aos vídeos sob demanda e acompanhar o progresso localmente.
* **O que fica de fora:** Versão web multiusuário na nuvem (SaaS), compartilhamento de progresso entre contas diferentes, download permanente em massa de todos os vídeos para o disco e recursos de edição de vídeo.
* **Caminhos mais baratos considerados:** Grupos com Tópicos no próprio Telegram (exige encaminhamento manual de centenas de mensagens e não oferece barra de progresso) e download local para players como VLC (consome dezenas de gigabytes de armazenamento e perde vínculo com novas postagens).

## What counts as worked
* **Worked if:** O usuário importar seus 3+ cursos existentes, organizá-los e concluir pelo menos o primeiro módulo de um deles nas primeiras 2 semanas de uso, sem precisar abrir o chat do Telegram para localizar a próxima aula.
* **Going wrong:** Nos primeiros dias de uso, lentidão no carregamento/avanço dos vídeos ou confusão na ordem das aulas fizerem o usuário abandonar o app e voltar a assistir diretamente pelo Telegram.
* **Review:** Ao concluir o primeiro curso completo dentro da plataforma, avaliando se a experiência está estável o suficiente para empacotar e compartilhar o instalador com outras pessoas.