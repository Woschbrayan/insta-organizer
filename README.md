# Wosch Insta Organizer

Extensão Chrome (Manifest V3) da **Wosch Software** que organiza a **sua própria** conta do Instagram
direto do navegador: ela navega no Instagram que já está aberto, lê as listas e mostra tudo no painel
lateral. Não precisa exportar nem importar arquivo nenhum.

Layout no padrão do Sistema Wosch (Manrope, fundo `#F7F8FA`, cards brancos, menu lateral recolhido).
Cor principal `#0866FF` / suave `#EDF4FF` — troque só `--cor` e `--cor-suave` em `src/sidepanel/styles/wosch.css`.

## Instalar

```bash
npm install
npm run build
```

1. `chrome://extensions` → ative **Modo do desenvolvedor**.
2. **Carregar sem compactação** → pasta `dist/` (depois de mudanças: `npm run build` e o botão ↻ da extensão).
3. Abra `https://www.instagram.com` conectado e clique no ícone da extensão.

## Menu lateral

| Opção | O que mostra | Ação |
|---|---|---|
| Seguidores | Quem segue você | Proteger perfil |
| Seguindo | Quem você segue | Proteger perfil |
| Não me seguem | Você segue e não te seguem (lê as duas listas) | **Deixar de seguir** |
| Não sigo de volta | Te seguem e você não segue | **Remover seguidor** |
| Curtidas | Publicações curtidas (Sua atividade) | **Descurtir** as marcadas |
| Agente | Comandos em português | — |
| Execução | Andamento do lote, pausa/retomada e registro | — |
| Ajustes | Modo simulação, intervalo, perfis protegidos, apagar dados | — |

Em cada lista, **Ler do Instagram** faz a extensão abrir seu perfil, abrir a janela de Seguidores ou
Seguindo e rolar até o fim, lendo cada @ (com nome e foto). Curtidas são lidas em
*Sua atividade › Curtidas*. Dá para **Parar** a qualquer momento; o que já foi lido fica salvo.
Se o total lido for menor que o número do perfil, aparece o aviso de lista incompleta.

## Como as ações funcionam

- Toda ação abre uma **prévia** (conta ativa, critério, máximo, ponto inicial, primeiros itens) e exige
  **uma confirmação por lote**.
- **Modo simulação ligado por padrão**: confere tudo no Instagram sem clicar.
- Antes de cada ação o @ é pesquisado de novo no Instagram: **Remover seguidor** só age se o perfil
  ainda te segue e o Instagram mostra "Seguir" (você não segue); **Deixar de seguir** só age se o perfil
  não está entre seus seguidores e aparece "Seguindo". Em dúvida, o item é **ignorado** com o motivo.
- Perfis **protegidos** nunca são tocados. Remover seguidor nunca aciona Deixar de seguir.
- Concluído só com sinal claro do Instagram; senão, **não verificado**. Pausa automática em bloqueio,
  verificação, página travada, recarga da aba ou troca de conta. O andamento é salvo após cada ação e
  itens interrompidos são conferidos antes de repetir.

## Permissões e privacidade

`sidePanel`, `storage`, `unlimitedStorage` e acesso só a `https://www.instagram.com/*`.
Nada sai do navegador; não usa endpoints privados, não lê senha/cookies, não contorna bloqueios —
só lê e clica nos mesmos controles visíveis que você usaria.

## Desenvolvimento e testes

```bash
npm run dev    # interface em http://localhost:5173/sidepanel.html com dados fictícios
npm test       # comparação, proteção, comandos, limite e retomada
```

## Limites conhecidos

- O Instagram muda a tela com frequência; se algo não for reconhecido, a leitura ou a ação para com
  aviso e o botão **Abrir no Instagram** leva à tela oficial.
- Para contas muito grandes, o próprio Instagram às vezes não mostra todos os seguidores na janela;
  a extensão avisa quando o total lido fica abaixo do total do perfil.
- Curtidas lidas pela tela não trazem data.
