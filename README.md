# Rotina Visível · Gestão de Planos de Ação (PDCA)

Painel de planos de ação que **lê e grava direto na lista "Plano de Ações - ITM"**, a mesma que o
Sistema 8D usa. Nenhuma lista nova e nenhuma coluna nova.

```
Página (React)  →  Servidor Node (login + regras)  →  Fluxos do Power Automate  →  Lista "Plano de Ações - ITM"
```

- **O foco são as ações.** A página abre nas ações em aberto, com indicadores de atraso, vencimento e "minhas ações".
  O painel lateral mostra a ação em destaque (andamento, conclusão com evidência e histórico) e, abaixo, o plano a que ela pertence.
  Os planos ficam numa aba secundária.
- **Cada item da lista é uma ação.** O **plano** é o conjunto de ações com o mesmo **código de rastreio**.
  As ações de um 8D (código `RASP…`) aparecem como um plano; os planos abertos aqui recebem o código `RV-2026-0001`, `RV-2026-0002`…
- **Status, prazo e eficácia do plano são calculados das ações:**

  | Situação das ações | Status do plano |
  |---|---|
  | alguma pendente ou em andamento | Em execução |
  | todas concluídas, alguma sem eficácia marcada | Aguardando eficácia |
  | todas concluídas e marcadas eficazes | Concluído eficaz |
  | marcadas como não eficazes | Ineficaz · replanejar (inclua novas ações) |
  | todas canceladas | Cancelado |

- **A conclusão da ação e a eficácia são passos separados.** Concluir pede uma evidência. A eficácia só é liberada quando todas as ações forem concluídas.
- **O histórico vai para a coluna de observações da ação.** Cada linha leva a data e o nome de quem fez, por exemplo `[14/12/2026 · Ana Souza] Concluída. Evidência: OS 4471`.
- **A URL de cada gatilho fica só nas variáveis do servidor.** Ela nunca vai ao navegador, ao Git ou a e-mail.
- **Sem servidor, a página abre em modo demonstração**, com uma lista simulada que usa os mesmos nomes de coluna.

## Colunas usadas

Os nomes internos já conhecidos vêm do 8D (`CONFIG_8D.mapaAcoes`). O resto é achado pelo nome da coluna, com as mesmas regras do 8D.

| Papel | Coluna (nome interno) | Uso |
|---|---|---|
| código | `C_x00f3_digoderastreio` | agrupa as ações em planos |
| descrição | `Descri_x00e7__x00e3_odaA_x00e7__` | o que fazer |
| responsável | `Assignedto0` (pessoa) | quem; gravado como `Assignedto0Id` |
| problema | `Description` | título do plano |
| eficácia | `Eficacia_Acoes` | Eficaz / Não eficaz (ou Sim/Não, conforme as opções da coluna) |
| tipo, setor responsável, prazo, status, data de conclusão, observações, planta, setor de origem, origem da ação, linha do problema, linha de implementação, item/PN, solicitante | achados pelo nome | filtros, formulário e gravação |

O texto gravado no status (Pendente, Em andamento, Concluída, Cancelada) é escolhido entre **as opções que a coluna já tem**, lidas pelo fluxo `opcoes`.
Se alguma coluna não for achada, a página avisa no topo. Nesse caso, informe o nome interno em `MAPA_ACOES`, por exemplo `{"status":"Status0"}`.

## Rodar no computador

```bash
npm install
npm run dev          # modo demonstração em http://localhost:5173
npm test             # regras do núcleo
```

Com o servidor, mas usando uma lista simulada gravada em `dados-lista.json`:

```bash
npm run build
npm start            # http://localhost:10000
```

## Ligar no SharePoint

### 1. Fluxos

Do 8D, reaproveite os fluxos `criarAcao`, `atualizarAcao`, `opcoes`, `pessoas` e `garantirPessoa`, com as mesmas URLs.
Elas estão nas variáveis do serviço do 8D no Render.

Crie **um fluxo novo, só de leitura**, chamado `listarAcoes`. Ele segue a receita dos outros:

1. **Gatilho:** Quando uma solicitação HTTP for recebida. POST, "Qualquer pessoa", esquema JSON vazio.
2. **Enviar uma solicitação HTTP para o SharePoint**, no mesmo site do 8D:
   - Método: `GET`
   - URI:
     ```
     _api/web/lists(guid'27dd0d3c-f828-4210-ac91-03d1c4a56dd0')/items?$top=5000&$orderby=Id&$select=*,Assignedto0/Id,Assignedto0/Title,Assignedto0/EMail&$expand=Assignedto0&$filter=Id gt @{coalesce(triggerOutputs()?['queries']?['aPartirDe'],'0')}
     ```
   - Cabeçalho: `Accept: application/json;odata=nometadata`
3. **Resposta:** código 200, corpo = `body` da etapa 2.

O servidor lê de 5 000 em 5 000 itens, pedindo a próxima página com `&aPartirDe=<último Id>`.
O fluxo `acoes` do 8D não serve para isso, porque só devolve as ações de um código.

### 2. Publicar no Render (como o Sistema 8D)

1. Render → **New → Blueprint** → repositório **DSMont/RotinaVisivel**. O arquivo `render.yaml` já traz tudo.
2. O Render pede as variáveis secretas. Preencha:
   - `ACESSO_USUARIO` e `ACESSO_SENHA`: o login da página.
   - `FLUXO_LISTARACOES`: a URL do fluxo novo.
   - `FLUXO_CRIARACAO`, `FLUXO_ATUALIZARACAO`, `FLUXO_OPCOES`, `FLUXO_PESSOAS`, `FLUXO_GARANTIRPESSOA`: copie do serviço do 8D.
3. Abra a página, faça login e escolha quem você é no topo ("Você"). Esse nome vai para o histórico das ações.

O plano é `free`, como o do 8D: depois de um tempo parado, o primeiro acesso demora cerca de 1 minuto.
Os dados ficam no SharePoint, então nada se perde.

**Nunca coloque URL de gatilho no código, no Git, em e-mail ou na página.**

## Estrutura

```
shared/lista.js       núcleo: colunas, planos calculados, regras e gravação (servidor e navegador)
shared/lista-demo.js  lista simulada (demonstração e testes)
server/server.mjs     login, API /api/rpc/*, página
server/fluxos.mjs     chamadas aos fluxos do Power Automate
src/                  página React: indicadores, tabelas de planos e ações, painel lateral, novo plano
test/                 testes (npm test)
```

## Limitações conhecidas

- **"Você" é declarado, não autenticado.** O login é compartilhado, como no 8D. Quando o sistema for para um servidor na rede da empresa, dá para usar o login Microsoft: o servidor já lê o cabeçalho `X-MS-CLIENT-PRINCIPAL-NAME`.
- **Não há perfis de acesso.** Quem entra pode registrar andamento em qualquer plano, como na lista.
- **Faltam análise de causa (5 Porquês/Ishikawa), critério de eficácia com meta e trilha de auditoria à prova de alteração.** A lista não tem colunas para isso. O registro fica nas observações de cada ação.
- **Um servidor por vez.** O servidor guarda uma cópia da lista e a relê a cada `RECARREGAR_SEGUNDOS`, ou no botão ↻. Alterações feitas direto no SharePoint ou pelo 8D aparecem depois disso.
