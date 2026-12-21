# Kinotest: plan da merca de terapias na app Android

> **Postergado (21-12-2026).** O cliente adiou as apps móbiles: a app do terapeuta publícase só como web (PWA). Este plan depende de Google Play Billing e **hai que refacelo para a web** (por exemplo, Stripe). Na web non hai a obriga de Play: pódese aproveitar o modelo de ofertas, paquetes, acceso e retiradas (fases 1 e 2); a sincronización con Play, RTDN e o plugin de Billing (fases 0 e 3 a 7) non valen.

Estado: **borrador para revisar**. Cando se acepte, as decisións pasan a `docs/decisions.md` e as fases a `docs/todo.md`.

## Decisións xa tomadas
- Cobro con **Google Play Billing**: as terapias son contido dixital que se usa na app, así que Play obriga a usar o seu sistema. Na app non pode haber ligazóns nin mencións a pagar fóra.
- **Validación na API propia** coa Google Play Developer API (conta de servizo). Non se usa RevenueCat. Vai detrás dun porto de pagamentos, como xa prevé `docs/decisions.md`.
- **Modelo mixto**: compras únicas e subscricións.
- O propietario crea **ofertas** no panel. Cada oferta ten un prezo e unha periodicidade (ningunha ou un período de subscrición), pode ter data de fin e aplícase a unha ou máis terapias e/ou **paquetes**.
- **Paquetes**: agrupacións de terapias (cada unha nun idioma concreto, é dicir, filas de `ContentItem`, igual que nas asignacións). **Créanse dentro dunha oferta**, pertencen só a ela e non se poden modificar.
- **As ofertas non se poden modificar**, só desactivar. Para cambiar o prezo ou o contido, desactívase a oferta e créase outra.
- **Unha compra única dá acceso para sempre.** O propietario pode **retirar** unha terapia comprada por incumprimento das condicións, que **están por definir** (ver a fase 8).
- **A tenda vai nunha tab propia.** A icona leva un indicador cando hai ofertas novas, que se apaga ao entrar na tab.

## Como encaixa con Google Play
- **Unha oferta de Kinotest corresponde a un produto de Play:**
  - Sen periodicidade: produto de compra única (*one-time product*), non consumible.
  - Con periodicidade: subscrición cun único *base plan*. Os períodos que admite Play son `P1W`, `P1M`, `P3M`, `P6M` e `P1Y`, así que o panel só ofrece eses.
- **Ollo co nome:** en Play, unha *offer* é un desconto ou unha proba gratuíta sobre un *base plan*. As nosas ofertas **non** son iso. No código chámanse `Offer`, cun comentario sobre esta diferenza. As *offers* de Play (probas gratuítas, prezos de lanzamento) quedan para máis adiante.
- **O panel é quen manda sobre o catálogo.** Ao crear unha oferta, a API créaa en Play (`monetization.onetimeproducts` / `monetization.subscriptions`). Despois só se pode **desactivar**. Como as ofertas non cambian, non hai actualizacións de prezo nin migracións de prezo en Play.
  - O `productId` xérase unha vez (`k_<id curto>`) e non cambia nunca. Play non deixa reutilizar un ID borrado.
  - O prezo introdúcese en EUR e os prezos dos demais países sácanse con `convertRegionPrices`.
  - A oferta garda o estado da sincronización (`storeSyncedAt` e `storeSyncError`), que se ve no panel e permite reintentar.
  - Non se vende (non aparece na tenda) ata que está sincronizada.
- **Desactivar ou chegar á data de fin:** a oferta desactívase en Play e deixa de venderse. As subscricións que xa existen seguen renovándose (ver a decisión aberta 2).

## Modelo de datos (Prisma, esbozo)
- `Offer`:
  - Campos: `name`, `description?`, `price` (`Decimal(10,2)`, EUR), `period` (`NONE | P1W | P1M | P3M | P6M | P1Y`), `startsAt?`, `endsAt?`, `deactivatedAt?`, `storeProductId` (único e inmutable), `storeSyncedAt?` e `storeSyncError?`.
  - Créase nunha soa transacción cos seus paquetes e terapias. A API non ten rutas para editala, só para desactivala.
- `TherapyPackage` (`offerId`, `name`, `description?`) e `TherapyPackageItem` (`packageId`, `contentItemId`; parella única). Cada paquete pertence a unha oferta e bórrase con ela, pero unha oferta con compras non se borra nunca.
- `OfferItem` (`offerId`, `contentItemId`): as terapias soltas da oferta. As dos paquetes van en `TherapyPackageItem`.
- `AccessRevocation` (`userId`, `contentItemId`, `purchaseId`, `reason` ata 500 caracteres, `revokedById`, `createdAt`): retirada dunha terapia comprada (ver «Retirada»).
- `Purchase`:
  - Campos: `userId`, `offerId`, `store` (`google`), `purchaseToken` (único), `orderId`, `kind` (`ONE_TIME | SUBSCRIPTION`), `state` (`PENDING | ACTIVE | GRACE | ON_HOLD | PAUSED | CANCELED | EXPIRED | REFUNDED`), `expiresAt?`, `acknowledgedAt?` e `raw` (`jsonb`, a última resposta de Google).
  - Unha subscrición cancelada segue `ACTIVE` ata `expiresAt`. Estado e caducidade gárdanse por separado.
- `BillingEvent`: rexistro das notificacións recibidas (id da mensaxe de Pub/Sub, único), para a idempotencia e a auditoría.
- `User.storeSeenAt?`: a última vez que o terapeuta entrou na tenda. Serve para o indicador.
- Borrar un `ContentItem` que estea nunha oferta devolve **409**, como xa pasa coas asignacións.

## Acceso á terapia
- Un terapeuta ve unha terapia se ten unha **asignación** sen caducar (como agora) **ou** unha **compra con acceso**:
  - unha compra única en `ACTIVE`, ou
  - unha subscrición en `ACTIVE`/`GRACE` con `expiresAt` no futuro,

  sempre que a oferta desa compra inclúa a terapia, directamente ou a través dun paquete, e que esa terapia **non estea retirada** para esa compra.
- Como as ofertas e os paquetes non cambian, o contido dunha compra é sempre o mesmo e pode calcularse no momento.
- Isto vive nun servizo `access` (`apps/api/src/access/`), que usan `GET /api/me/therapies`, `GET /api/me/therapies/:id` e a copia de remedios das sesións. Agora esas tres consultas miran só as asignacións.
- As sesións xa gardan unha copia dos remedios, así que perder o acceso non borra nada clínico.

## Retirada dunha terapia comprada
- O propietario retira **unha terapia concreta** a un terapeuta, indicando o motivo. Pode facelo tamén co paquete ou coa compra enteira, e entón crea unha `AccessRevocation` por cada terapia.
- Desfaise borrando a `AccessRevocation`. Cada retirada e cada restauración quedan rexistradas.
- **Por decidir** (decisión aberta 1): se a retirada dunha subscrición tamén a cancela en Play (`subscriptionsv2.revoke`, que pode reembolsar) ou só quita o acceso e deixa que o terapeuta a cancele.
- Os motivos válidos son os das **condicións de uso**, que están por definir (fase 8). Ata entón, o campo de motivo é texto libre.

## API
- **Panel** (permiso novo `sales:manage`, só `owner`):
  - `GET/POST /api/offers` (o `POST` leva os paquetes e as terapias) e `GET /api/offers/:id`.
  - `POST /api/offers/:id/deactivate` e `POST /api/offers/:id/sync` para reintentar a sincronización.
  - `GET /api/purchases?userId=`.
  - `POST/DELETE /api/purchases/:id/revocations` para retirar terapias ou restaurar o acceso.
- **App**:
  - `GET /api/me/store`: as ofertas activas, co `storeProductId`, as terapias que inclúen e se xa tes acceso a todas.
  - `POST /api/me/purchases/google` (`{ productId, purchaseToken }`):
    1. verifica a compra con Google (`purchases.productsv2` / `purchases.subscriptionsv2`),
    2. comproba que `obfuscatedExternalAccountId` corresponde ao usuario,
    3. garda a compra e faille o *acknowledge* (se non se fai en 3 días, Google reembolsa a compra).

    Se o mesmo token chega de novo, devolve o mesmo resultado sen repetir nada.
  - `POST /api/me/purchases/restore`: recibe a lista de tokens que a app atopa en Play ao abrir a tenda.
  - `GET /api/me/store/status` (`{ hasNew }`, unha consulta lixeira): hai algunha oferta á venda que empezase despois de `storeSeenAt`? Unha oferta empeza en `startsAt` ou, se non ten, ao sincronizarse.
  - `POST /api/me/store/seen` pon `storeSeenAt = now`.
- **Notificacións en tempo real (RTDN)**: `POST /api/billing/google/rtdn`, a subscrición *push* de Pub/Sub.
  - Valídase o JWT OIDC de Google.
  - Do contido só se colle o token: o estado vólvese pedir sempre á API de Google.
  - Cobre renovacións, cancelacións, `GRACE`/`ON_HOLD`, pausas, revogacións e reembolsos.
- **Respaldo**: unha tarefa periódica con `voidedpurchases.list` (reembolsos e *chargebacks*), por se se perde algunha notificación.
- **Portos** (`apps/api/src/billing/`):
  - `StoreBilling`: verificar, facer o *acknowledge* e listar compras anuladas.
  - `StoreCatalog`: publicar e desactivar produtos.

  Cada un ten un adaptador `GooglePlay*` e outro falso para os tests, igual que `Mailer` e `ImageStore`.
- **Variables novas** en `env.ts`: `GOOGLE_PLAY_PACKAGE_NAME` (`me.kinotest.app`), as credenciais da conta de servizo (JSON en base64) e a audiencia ou o email esperado no JWT de Pub/Sub.

## App (`apps/mobile`)
- **Plugin de Capacitor** que use Play Billing Library 8 (comprobar a versión mínima que esixe Google ao comezar). Hai dúas candidatas: `cordova-plugin-purchase` (CdvPurchase) e `@capgo/native-purchases`. Escóllese cunha proba curta.
- O que ten que permitir:
  - pasar `obfuscatedAccountId`,
  - subscricións con *base plan*,
  - consultar compras para restauralas,
  - compras pendentes.
- **Tab «Tenda»** (terceira tab, en `components/MainTabs.tsx`, rutas baixo `/store`). A icona leva un `IonBadge` (punto) cando `hasNew` é certo.
  - O estado pídese ao arrancar, ao volver a app ao primeiro plano (`App` `resume`) e ao cambiar de tab.
  - Ao entrar na tab: `POST /api/me/store/seen` e o punto apágase sen esperar á resposta.
  - Gárdase no servidor e non en `localStorage`, para que valla igual en todos os dispositivos.
- Fluxo da tenda:
  1. Le `GET /api/me/store` e pídelle a Play os prezos localizados.
  2. Mostra cada oferta coas súas terapias.
  3. Compra e envía o token á API.
  4. Recarga as terapias.
- Unha oferta que xa tes completa móstrase como «Xa a tes» e non se pode mercar.
- **Na web e no iOS**: a tenda non se mostra ou mostra só «Dispoñible na app Android». Sen ligazóns de pago.
- Compras **pendentes** (pagamento en efectivo, etc.): mostrar «Pendente». O acceso chega coa notificación RTDN.
- Requisito: tokens en almacenamento seguro (xa está en `docs/todo.md`) antes de distribuír a versión con compras.

## Fases
0. **Requisitos previos** (sen código de merca):
   - Conta de Play Console con **perfil de pagamentos** (datos fiscais; na UE, Google cobra e declara o IVA).
   - Chave *release* en *secrets* e workflow de AAB asinado (xa están en `docs/todo.md`).
   - App na pista de **probas internas** cun AAB que leve o permiso `BILLING`. Sen iso, Play non deixa crear produtos.
   - **Probadores con licenza**.
   - Proxecto de Google Cloud coa Android Publisher API activada.
   - Conta de servizo con permisos en Play Console (ver datos financeiros e xestionar pedidos e subscricións).
   - Tema de Pub/Sub ligado en Play Console.
1. **Ofertas e paquetes** (API, panel e tests), sen Play: crear, ver, desactivar. O adaptador falso de `StoreCatalog` marca as ofertas como sincronizadas.
2. **Servizo de acceso e retiradas**: asignacións e compras xuntas, con compras creadas a man nos tests. Tests de cada estado, da caducidade e das retiradas. Pantalla do panel para retirar e restaurar.
3. **Sincronización co catálogo de Play** (adaptador real): crear e desactivar. Probas contra a app de probas internas.
4. **Verificación das compras**: os dous endpoints de compra, o *acknowledge*, a idempotencia e a comprobación da conta.
5. **RTDN e respaldo de compras anuladas.**
6. **Tenda na app**: tab con indicador, plugin, fluxo de compra, restaurar e compras pendentes.
7. **Probas de punta a punta** con probadores con licenza: tarxetas de proba, renovacións aceleradas, reembolso desde Play Console e conta en `GRACE`/`ON_HOLD`.
8. **Legal e ficha de Play**:
   - condicións de venda e de uso, **incluídos os incumprimentos que permiten retirar unha terapia comprada** (pendente de definir; deben estar publicadas e aceptadas antes da primeira venda),
   - dereito de desistimento para contido dixital (consentimento expreso para empezar xa),
   - política de privacidade,
   - formulario de seguridade dos datos.

As fases 1 e 2 non dependen de Play Console e poden facerse mentres se prepara a fase 0.

## Decisións abertas
1. **Retirada dunha subscrición:** retirar unha terapia tamén cancela a subscrición en Play (con reembolso ou sen el), ou só quita o acceso?
2. **Fin dunha oferta con subscritores:** que sigan renovándose (o que fai Play por defecto) ou cancelalos?
3. **Varios idiomas:** unha oferta pode incluír a mesma terapia en varios idiomas, ou propoñemos o idioma da app por defecto?
4. **Venda na web** (Stripe) **e iOS** (StoreKit): fóra deste plan. Os portos deixan sitio para engadilos.
5. **Probas gratuítas e prezos de lanzamento** (*offers* de Play): máis adiante?

Resoltas o 18-11-2026: paquetes e ofertas non se poden modificar; a compra única dá acceso para sempre, coa retirada por incumprimento; a tenda vai nunha tab propia con indicador; a tenda marca como «Xa a tes» as ofertas que xa tes completas.
