# Rotina Visível · Gestão de Planos de Ação (PDCA)

Sistema de planos de ação com PDCA, 5 Porquês, Ishikawa, ações 5W2H, verificação de eficácia
separada da conclusão das ações, escalada de atrasos e trilha de auditoria encadeada por SHA-256.

Gravação no **SharePoint via Power Automate**, no mesmo padrão do Sistema 8D:

```
Página (React)  →  Servidor Node (login + regras)  →  Fluxo com gatilho HTTP  →  Lista do SharePoint
```

- **As regras de negócio ficam no servidor** (`shared/engine.js`). Os fluxos só repassam a chamada.
- **A URL de cada gatilho fica só nas variáveis do servidor.** Ela nunca vai ao navegador nem ao Git.
- **Sem servidor, a página abre em modo demonstração**, com dados no navegador e a barra de testes.

## Rodar no computador

```bash
npm install
npm run dev          # modo demonstração em http://localhost:5173
```

Para rodar com o servidor, gravando num arquivo local em vez do SharePoint:

```bash
npm run build
CARREGAR_EXEMPLOS=1 PERMITIR_TROCA_USUARIO=1 npm start   # http://localhost:10000
```

## Ligar no SharePoint

### 1. Criar a lista `RV_Registros`

| Coluna (nome interno) | Tipo |
|---|---|
| `Title` | Texto (já existe). É a chave única, por exemplo `plans:12` |
| `Tabela` | Linha única de texto |
| `RegistroId` | Número |
| `Dados` | Várias linhas de texto, **texto sem formatação**. Guarda o registro em JSON |

Pegue o GUID da lista em Configurações da lista: é o que vem depois de `List=` no endereço.

### 2. Criar 3 fluxos (gatilho HTTP → SharePoint → Resposta)

Todos usam a mesma receita do 8D:

1. **Gatilho:** Quando uma solicitação HTTP for recebida. POST, "Qualquer pessoa", esquema JSON vazio.
2. **Enviar uma solicitação HTTP para o SharePoint.** Cabeçalho `Accept: application/json;odata=nometadata`.
3. **Resposta:** código 200, com o corpo da etapa 2.

| Fluxo | Método | URI | Extra |
|---|---|---|---|
| `listar` | GET | `_api/web/lists(guid'{GUID}')/items?$top=5000&$select=Id,Title,Dados&$orderby=Id&$filter=Id gt @{coalesce(triggerOutputs()?['queries']?['aPartirDe'],'0')}` | — |
| `criar` | POST | `_api/web/lists(guid'{GUID}')/items` | `Content-Type: application/json;odata=nometadata` · corpo `@{triggerBody()}` |
| `atualizar` | POST | `_api/web/lists(guid'{GUID}')/items(@{triggerOutputs()?['queries']?['itemId']})` | `Content-Type: application/json;odata=nometadata`, `X-HTTP-Method: MERGE`, `IF-MATCH: *` · corpo `@{triggerBody()}` · Resposta `{"ok":true}` |

O `listar` lê de 5 000 em 5 000 itens: o servidor pede a próxima página com `aPartirDe`.

### 3. Publicar no Render (como o Sistema 8D)

1. No Render: **New → Blueprint** e escolha o repositório `rotina-visivel`. O `render.yaml` já traz o build, o start e a checagem de saúde.
2. Preencha as variáveis pedidas: `ACESSO_USUARIO`, `ACESSO_SENHA`, `FLUXO_LISTAR`, `FLUXO_CRIAR` e `FLUXO_ATUALIZAR`.
3. Use o plano **Starter**, que fica sempre ligado. O Free "dorme" e demora para acordar.

A cada push na `main`, o Render publica de novo sozinho.

## Estrutura

```
shared/engine.js        regras: PDCA, 5W2H, eficácia, permissões, escalada, auditoria
shared/catalog.js       áreas, usuários, papéis, KPIs (cadastros fixos por enquanto)
server/server.mjs       login, API /api/rpc/*, página compilada
server/storage-*.mjs    gravação: SharePoint via fluxos, ou arquivo local
src/                    telas React (tabela de planos, tabela de ações, painel lateral, novo plano)
```

## Limitações conhecidas

- **Identidade:** o login é único (usuário/senha da página, como no 8D). Para saber quem é quem, a
  homologação usa o seletor de usuário. Em produção, use o login Microsoft: o Azure App Service com
  "Autenticação" envia o cabeçalho `X-MS-CLIENT-PRINCIPAL-NAME`, que o servidor já lê. Depois
  desligue `PERMITIR_TROCA_USUARIO`.
- **Cadastros fixos:** áreas, papéis e KPIs estão em `shared/catalog.js`. A busca de pessoas do
  "Microsoft 365" ainda é simulada.
- **Um servidor só:** as gravações são feitas em fila numa única instância. Não rode réplicas.
