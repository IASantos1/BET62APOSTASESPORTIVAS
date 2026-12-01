# Integração Softbet

O site apresenta uma interface de sportsbook nativa em `/desporto` e `/live`, consulta o feed Softbet diretamente com sessões de visitante/jogador e envia os jogos de casino e movimentos financeiros pela API Softbet. As contas e o saldo BET62 continuam na base de dados local; as credenciais ficam só no servidor.

## Configuração do servidor

Defina estas variáveis no serviço web, por exemplo no Railway:

| Variável | Utilização |
| --- | --- |
| `SOFTBET_API_KEY` | Chave completa `bc_live_…`; apenas no servidor. |
| `SOFTBET_API_SECRET` | Segredo HMAC `bs_live_…`; apenas no servidor. |
| `SOFTBET_EUR_USD_RATE` | Referência EUR/USD atual que a operação fornece para emitir sessões de sportsbook em EUR. Atualize-a a partir da fonte de câmbio usada pela operação. |
| `SOFTBET_TEST_USER_ID` | ID numérico de uma conta BET62 reservada para o wallet-test Softbet, com saldo de teste. |
| `SOFTBET_CALLBACK_KEYS` | Opcional: objeto JSON `{ "bc_live_prefixo_antigo": "segredo_antigo" }` durante a rotação de chaves, enquanto houver apostas abertas. |

No painel Softbet:

1. Configure a callback HTTPS como `https://<domínio>/api/softbet/wallet`.
2. Autorize a origem HTTPS exata do site e adicione os IPs/CIDRs de saída do servidor à allowlist da chave.
3. Configure EUR e ative o sportsbook e os fornecedores de slots necessários.
4. Escolha o protocolo de carteira do sportsbook. A callback aceita os formatos `sportsbook.*` e os formatos `slots`.
5. Execute o teste da carteira com uma conta de teste dedicada, confirme a integração completa das slots e solicite a ativação comercial à Softbet.

`SOFTBET_EUR_USD_RATE` não tem um valor fixo no código: a Softbet exige uma taxa de referência válida para sessões não USD e compara-a com a taxa de mercado. Não use uma cotação antiga. A ativação, aprovação e saldo pré-pago do operador são feitos no painel Softbet.

## Fluxos ligados

- O sportsbook usa sessões de jogador autenticado e tokens de visitante emitidos no servidor. O browser consulta os endpoints de leitura documentados pela Softbet com o bearer token; o segredo HMAC nunca segue para o browser.
- A interface própria mostra eventos, odds, mercados, placar e boletim de apostas. Os detalhes e estatísticas dependem da cobertura existente em cada evento; a integração não inventa posições da bola.
- O casino lista `/api/v1/games/catalog`; visitantes iniciam jogos demo e jogadores autenticados iniciam jogos reais em EUR.
- `/api/softbet/wallet` verifica HMAC, timestamp, prefixo da chave e nonce antes de mudar saldos. Os movimentos ficam idempotentes em PostgreSQL, as apostas concorrentes bloqueiam a conta e rollbacks são tratados pela referência original.
- A autoexclusão existente também é enviada ao endpoint Softbet. A carteira recusa novos débitos enquanto a exclusão estiver ativa.
- Os feeds anteriores BETBY/WinHouse já não arrancam no servidor nem alimentam as páginas de desporto. As rotas antigas de eventos encaminham para o sportsbook.

## O que continua no painel Softbet

As chaves, allowlists, planos e faturação, aprovação/go-live, seleção de estúdios, limites, branding e controlos operacionais são configurados no painel. O catálogo, interface própria, carteira, sessões e autoexclusão estão ligados no código. Funcionalidades opcionais do Operator API, como campanhas/grants de free bets, free spins, relatórios, override de limites e gestão de equipas, ainda precisam de uma interface e regras de negócio específicas se forem usadas pelo BET62.
