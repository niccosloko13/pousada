# PMS administrativo — Pousada Paraíso das Pedrinhas

## Fonte de verdade

- O PostgreSQL é a fonte de verdade para quartos, tarifas, reservas, bloqueios e pagamentos.
- O catálogo JSON é usado somente no primeiro seed, quando a tabela `Room` está vazia.
- Edições feitas no administrativo não podem ser sobrescritas por inicializações de funções serverless.

## Proteção de inventário

- Toda operação que consome ou libera uma acomodação usa o mesmo advisory lock PostgreSQL por `roomId`.
- A criação pelo site, a importação de Booking.com, a recepção, os bloqueios e as confirmações passam pela mesma regra de disponibilidade.
- Pré-reservas expiradas são liberadas dentro da transação antes da checagem de conflito.
- Uma exclusion constraint GiST no PostgreSQL impede períodos sobrepostos para o mesmo quarto nos estados `PENDING_PAYMENT`, `CONFIRMED` e `CHECKED_IN`.
- Períodos são tratados como intervalo semiaberto [check-in, check-out), permitindo check-out e check-in adjacentes quando as regras operacionais permitirem.

## Operação da recepção

- `/admin/acomodacoes`: cadastrar, editar, ativar e desativar quartos; alterações persistem no banco.
- `/admin/reservas/nova`: criar reserva manual, registrar hóspede, tarifa, valor recebido e saldo.
- `/admin/calendario`: bloquear ou desbloquear uma diária; a ação falha se houver reserva conflitante.
- Reservas manuais confirmadas bloqueiam o inventário mesmo quando existe saldo pendente.
- Pagamentos manuais só entram como recebidos quando a equipe marca que conferiu o crédito no banco ou caixa.

## Pix

- A configuração fica em Configurações e oferece chave Pix ou BR Code Copia e Cola estático.
- Chaves e códigos são criptografados com AES-256-GCM usando `ADMIN_CONFIG_SECRET`.
- O BR Code é montado com valor e TXID por reserva, com CRC16.
- O Copia e Cola estático é validado e personalizado; códigos dinâmicos reutilizáveis são recusados.
- O QR Code representa o mesmo payload apresentado no campo Copia e Cola.
- Pix manual fica pendente até a recepção conferir o crédito. Comprovante enviado pelo hóspede não aprova pagamento.
- O checkout Mercado Pago continua sendo o padrão quando Pix manual está desativado.

## Testes

- `npm test`: valida BR Code, CRC, atualização de valor/TXID e semântica de intervalos.
- `npm run lint`: valida regras estáticas.
- `npm run build`: executa geração Prisma, testes, lint e build Next.js.
- A migration `20261204100000_pms_admin_core` adiciona provedores manuais, o payload Pix e a proteção de não sobreposição.

## Limites de integração externa

A rota autenticada de importação de Booking.com valida conflitos e capacidade, mas a sincronização automática de disponibilidade e a API pull/webhook do canal ainda dependem de credenciais e acesso de parceiro Booking.com. Não tratar a importação manual como sincronização bidirecional concluída.
