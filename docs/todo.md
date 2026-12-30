# Kinotest: pendente

Só tarefas pendentes. Ao rematar unha, bórrase de aquí e, se deixa unha decisión relevante, anótase en
`docs/decisions.md`.

**Seguinte:** a app do terapeuta publícase só como web (as apps móbiles quedan postergadas, 21-12-2026).
Primeiro a PWA, fase 1, e o login nunha PWA instalada (sección «PWA»); en paralelo, refacer o plan de merca para a
web (sección «Merca»). O cifrado xa funciona; o que queda está na súa sección. Empezar nunha rama nova desde `origin/develop`.

## Tenda de contidos e editor (`apps/admin`)
- [ ] Exportar o JSON dunha terapia desde a lista do panel (copia de seguridade e probas).
- [ ] `scripts/import-images.mjs` con `--dry-run`: migrar as imaxes de Google Drive a R2 e reescribir o JSON con claves.
- [ ] Editor: botón para pregar todos os contedores. Abrir o editor con todos os contedores pregados.
- [ ] Editor, proba a man no navegador: importar un JSON con notas, editar e desfacer na árbore; «Substituír» nunha
  terapia gardada mantén o `id`; gardar dúas terapias novas seguidas sen 409.
- [ ] Cambiar o valor por defecto de `IMAGE_STORE` a `s3` (Staging xa ten R2), para que unha configuración
  incompleta falle ao arrancar.
- [ ] Duplicar unha terapia noutro idioma: copia o `id` (o par `id` + `lang` liga as traducións; o UUID oculto non
  se pode reutilizar a man).

## Terapeutas, asignacións e contas
- [ ] Tests de compoñentes das pantallas de asignación (`AssignModal`, tamén o modo `emails`; `TherapistDetail`,
  `ContentAssignments`, `Therapists`) e avisos de `oxlint` neses ficheiros.
- [ ] Paxinación en `GET /api/users` (agora ata 200).
- [ ] Ciclo de vida das contas, parte 2: baixa lóxica (campo opcional coa data de baixa). Decidilo antes de ter
  usuarios reais.
- [ ] Solicitar a cancelación da conta desde a app, en calquera momento (tamén a antiga, se restaurou os datos noutra).
- [ ] Convites: reenviar en lote desde a lista de terapeutas (agora só desde a ficha de cada un).
- [ ] Baixa de propietarios: quitar un email de `OWNER_EMAILS` non degrada a conta. Decidir se debe degradala ou se
  se fai á man (Adminer).

## App do terapeuta (`apps/mobile`)
- [ ] Datos de saúde (pacientes e sesións): decidir a base legal e o consentimento (RGPD, art. 9), copias de
  seguridade da BD e borrar todos os datos dun terapeuta. O cifrado e a exportación van no plan de cifrado (abaixo).
  Antes de ter usuarios reais.
- [ ] Contrato de encargo do tratamento (RGPD, art. 28) entre o propietario e cada terapeuta, nas condicións de uso, e
  avaliación de impacto (EIPD, art. 35). Consultar cun avogado ou DPD. Antes de ter usuarios reais.
- [ ] Sesións: poder cambiar a data dunha sesión desde a app (a API xa o admite: `date` no `PUT`).
- [ ] Botón atrás do navegador (e xesto de volver) cun borrador sen gardar no editor de sesión ou nas notas do
  paciente: sae da páxina sen preguntar e pérdese o borrador. Recargar e pechar xa preguntan (`useLeaveGuard`).
  Opcións: protexer o historial (`pushState` + `popstate`, con coidado co router de Ionic) ou `experimentalCloseWatcher`
  de Ionic (só Chrome de Android). Probalo nun navegador real (Playwright).
- [ ] Busca dentro dunha terapia tamén no editor de sesión (agora só navegación por categorías).
- [ ] Zoom co dedo no visor de imaxes e fragmento da descrición nos resultados da busca. Quitar a puntuación que se
  mostra neles (`IonNote` en `apps/mobile/src/components/SearchResults.tsx`) cando o ranking se dea por bo.

## PWA (`apps/mobile`)
- [ ] Fase 1: `vite-plugin-pwa` (Workbox) co shell da app en caché, manifest (`lang: gl`, `display: standalone`,
  `start_url: /therapies`, iconas de 192 e 512 px e *maskable*), aviso de versión nova (`registerType: 'prompt'`) e
  `sw.js` servido sen caché (comprobar as cabeceiras do Caddy de Railpack).
- [ ] Instalación: botón propio con `beforeinstallprompt` (Android/Chrome) e pantalla de axuda para iOS («Compartir →
  Engadir á pantalla de inicio»), `apple-touch-icon` e iconas propias.
- [ ] Login nunha PWA instalada: en iOS a app instalada non comparte o almacenamento con Safari, e o enlace do correo
  ábrese en Safari (a sesión non chega á app). Proposta: a PWA pide o enlace e queda á espera; o enlace aproba esa
  petición desde calquera navegador e a PWA recolle os tokens. Alternativa: código curto no correo (revisar a
  decisión «sen códigos»). Probar en iOS e Android reais.
- [ ] Fase 2, lectura offline das terapias asignadas: datos en IndexedDB xestionados pola app (non na caché do
  service worker: van con `Authorization` e son de cada usuario), mostrar o gardado e refrescar despois, respectar
  `expiresAt`, purgar ao desasignar, ao saír e cando a sesión caduca, e `navigator.storage.persist()`.
- [ ] Imaxes offline: `GET` e a orixe da app no CORS dos buckets, `crossOrigin="anonymous"` en
  `apps/mobile/src/components/ImageStrip.tsx` (sen CORS a resposta é opaca e Chrome cóntaa como ~7 MB da cota),
  CacheFirst (as claves levan o hash) e `Cache-Control: immutable` en R2.
- [ ] Pacientes e sesións sen conexión: só co cifrado de extremo a extremo (fase 8 de `docs/plan-cifrado.md`).
  Editar sen conexión, como moito gardando o borrador en local, ata decidir como se resolven os conflitos sen conexión (con ela xa se
  resolven: ver `docs/decisions.md`, «Conflitos entre dispositivos»).

## Cifrado de extremo a extremo de pacientes e sesións
O feito está en `docs/decisions.md`; o plan, coas fases que quedan, en `docs/plan-cifrado.md`.
- [ ] Papeleira (postergada, 30-12-2026): poder recuperar durante 30 días os pacientes e as sesións borrados. Protexe
  dos erros propios e de quen roube unha sesión aberta, que hoxe pode borrar sen ter a chave.
- [ ] Passkey: probala en dispositivos reais (iPhone, Android, Mac e Windows 11), en Staging: activar, abrir, quitar e abrir
  noutro dispositivo coa mesma conta de Apple ou Google. Antes de Production, decidir o dominio da app (cambialo obriga
  a crealas de novo).
- [ ] **Próxima sesión.** Passkey, dúas tarefas coa mesma detección (`apps/mobile/src/lib/passkey.ts`):
  - se o navegador non a admite, **agochar todas as opcións relativas**, sen mensaxe ningunha: a do menú «⋮», o botón ao
    desbloquear, ao cambiar o contrasinal e ao crear un código novo, e o paso da configuración inicial. Agora só se mira
    se existe WebAuthn, e Firefox en Linux ofrécea pero só admite chaves físicas USB (pide premer unha). Idea:
    `PublicKeyCredential.getClientCapabilities()` (autenticador do dispositivo ou teléfono por QR); comprobar antes que
    responden Firefox e Chromium;
  - ofrecer activala ao rematar a configuración inicial (`VaultSetup`, despois do código de recuperación), cun botón para
    saltalo e sen volver pedir o contrasinal: a chave mestra acaba de crearse.
- [ ] O PIN (fase 7) queda postergado. A lectura sen conexión (fase 8) vai na sección «PWA».
- [ ] Renovar a chave mestra e volver cifrar todo desde a app, ao retirar un dispositivo ou se se sospeita que alguén
  usou o código de recuperación: cambiar o contrasinal ou o código non serve contra quen xa teña a chave. Antes da
  revisión externa.
- [ ] Revisión externa da criptografía antes de lanzar (fase 9).
- [ ] Condicións de uso: só o terapeuta pode abrir os seus datos; sen as súas claves só se recuperan se gardou unha copia;
  e as súas obrigas ao exportar sen cifrar.

## Postergado: apps Android e iOS (Capacitor)
Decisión do cliente (21-12-2026): as apps móbiles quedan para cando se avalíe a demanda. O código queda conxelado no
repo (ver `docs/decisions.md`, «App Android (Capacitor)»).
- [ ] Comprobar que os nomes en galego (datas) funcionan igual no WebView de Android e iOS (as tabs xa funcionan na APK).
- [ ] Almacenamento seguro dos tokens no dispositivo (non `localStorage`). Antes de distribuír a APK fóra das probas.
- [ ] Chave *release* (en *secrets* do repo), workflow de release asinada (AAB) e ficha na Play Store. Engadir a
  pegada da chave *release* ao `assetlinks.json`.
- [ ] App Links de Production: engadir o host da app de Production ao `AndroidManifest.xml` cando exista.
- [ ] Decidir se Staging e Production teñen `applicationId` / Bundle ID distintos (*product flavors*, para ter as dúas
  instaladas).
- [ ] iOS: proxecto Capacitor, Universal Links (`apple-app-site-association` en `apps/mobile/public/.well-known/`) e
  compilación (fai falta macOS ou un servizo na nube).
- [ ] Icona e pantalla de inicio propias da app (agora as de Capacitor por defecto).

## Staging (Railway)
- [ ] Decidir subdominios (por exemplo, `staging.kinotest.me`) e configurar DNS.
- [ ] Engadir `OWNER_EMAILS` en Railway (API) coa lista de propietarios e redesplegar.
- [ ] Despregar a web pública (`apps/site`, Astro). Astro esixe Node `>=22.23.4` e Railpack instalou 22.23.3: mirar
  `RAILPACK_NODE_VERSION`.
- [ ] API: aceptar en `CORS_ORIGINS` orixes separadas por comas **ou** saltos de liña (`apps/api/src/app.ts`), para
  evitar erros ao editar a variable en Railway.

## Production e lanzamento
- [ ] Segundo entorno en Railway ligado a `main`, con `JWT_SECRET` e BD distintos.
- [ ] Servizos do panel e da app (`apps/mobile`) en Production, con `VITE_API_URL` e `VITE_MEDIA_URL` de
  Production, e na API `APP_URL`, `ADMIN_URL` e `CORS_ORIGINS` de Production.
- [ ] R2, Production (repetir o que se fixo en Staging):
  - bucket `kinotest-prod` na mesma conta; dominio público `media.kinotest.me` (Settings → Public access → Custom
    domain; a zona DNS xa está en Cloudflare);
  - token S3 propio con *Object Read & Write* só sobre ese bucket;
  - política CORS (`PUT`, cabeceira `Content-Type`) coa orixe do panel de Production (sen barra final);
  - en Railway Production: na API `IMAGE_STORE=s3`, `R2_ENDPOINT` (o mesmo que en Staging),
    `R2_BUCKET=kinotest-prod` e as claves do token novo; no panel e na app `VITE_MEDIA_URL=https://media.kinotest.me`
    (a URL pública, nunca o endpoint S3; variable de *build*: redesplegar);
  - proba a man e anotar o resultado en `docs/decisions.md`.
- [ ] Copias de seguridade da BD e comprobar como se restauran.
- [ ] Dominio final en `kinotest.me` con HTTPS e `trust proxy` verificado (rate limit pola IP real). Decidir o da app
  do terapeuta **antes de publicala**: a PWA identifícase pola orixe e, se cambia, pérdense as instalacións e as
  sesións. Con app e API baixo `kinotest.me` sería posible a cookie `httpOnly` (`up.railway.app` é un sufixo público).
- [ ] Cabeceira `frame-ancestors 'none'` (contra o *clickjacking*) na app e no panel: a CSP vai nun `<meta>`, que non a
  admite. Precisa un `Caddyfile` propio en Railway; facelo xunto coas cabeceiras de `sw.js` (PWA, fase 1).
- [ ] Decidir se o rexistro aberto precisa protección extra (por exemplo, CAPTCHA) antes de lanzar.
- [ ] Endurecer o DMARC de `kinotest.me` en Cloudflare: pasalo a `p=none; sp=none; adkim=r; aspf=r` cun `rua`
  externo, revisar os informes (comprobando tamén un envío de Mailjet) e subir a `p=quarantine` e despois a
  `p=reject` cando saian limpos.
- [ ] Definir as condicións de venda e uso da merca de terapias, incluídos os incumprimentos que permiten ao
  propietario retirar unha terapia comprada (ver `docs/plan-merca.md`). Antes da primeira venda.

## Merca de terapias (postergada en Android: refacer para a web)
Plan en `docs/plan-merca.md` (borrador baseado en Google Play Billing). Cando se acepte, as decisións pasan a
`docs/decisions.md`. As fases de abaixo son as do plan Android; ao refacelo, substituílas.
- [ ] Refacer o plan para a web: provedor de pagamentos (por exemplo, Stripe Checkout con webhooks) detrás do porto
  de pagamentos, aproveitando ofertas, paquetes, acceso e retiradas, e a tab «Tenda» na PWA.
- [ ] Pechar as decisións abertas do plan (retirada dunha subscrición, fin dunha oferta con subscritores, idiomas,
  web/iOS, probas gratuítas).
- [ ] Fase 0, requisitos previos: Play Console con perfil de pagamentos, chave *release* e AAB asinado (sección
  «App Android»), pista de probas internas co permiso `BILLING`, probadores con licenza, proxecto de Google Cloud coa
  Android Publisher API, conta de servizo con permisos en Play Console e tema de Pub/Sub.
- [ ] Fase 1: ofertas e paquetes (non modificables, só desactivar) na API e no panel, co adaptador falso de `StoreCatalog`.
- [ ] Fase 2: servizo de acceso (asignacións + compras) e retiradas (`AccessRevocation`), con tests e pantalla no panel.
- [ ] Fase 3: sincronización co catálogo de Play (crear e desactivar produtos).
- [ ] Fase 4: verificación das compras (`POST /api/me/purchases/google`, restaurar, *acknowledge*).
- [ ] Fase 5: notificacións RTDN (Pub/Sub) e respaldo con `voidedpurchases`.
- [ ] Fase 6: tab «Tenda» na app con indicador de ofertas novas, plugin de Play Billing, compra, restaurar e compras pendentes.
- [ ] Fase 7: probas de punta a punta con probadores con licenza.
- [ ] Fase 8: legal e ficha de Play (condicións de venda e uso: ver «Production e lanzamento»).

## Dependencias
- [ ] Migrar a **Prisma 8** (agora 7.10.1). Prisma 8 xa non xera cliente: `prisma generate` desaparece e substitúeo
  `prisma contract emit` (escribe `contract.json` e `contract.d.ts`, que le o ORM). Revisar as notas de migración e
  cambiar `apps/api/package.json` (`build`, `typecheck`, `db:generate`), o paso `prisma generate` de
  `.github/workflows/ci.yml`, o build de Railway e os repositorios da API. Arranxa tamén a alerta de `mysql2`
  (Prisma 7.10.1 fixa a 3.24.4; só a usa a CLI con MySQL). A PR de Dependabot que o intentou (#54) fallaba no CI.

## Ideas e mellora continua
- [ ] Cookie `httpOnly` para a sesión do panel (CORS con credenciais e dominio da cookie).
- [ ] Perfil `editor` para a tenda de contidos.
- [ ] Plantillas de email máis coidadas e tradución.
- [ ] Se hai varias instancias da API, mover o borrado de tokens a un cron de Railway.
- [ ] Script `lint` na raíz (`npm run lint --workspaces --if-present`) e avisos de `oxlint` pendentes en
  `apps/admin/src/pages/Editor.tsx` (`saveRef.current` durante o render e `setLoadError(null)` dentro dun efecto).
- [ ] Dividir o código do panel con `import()` por ruta: o *chunk* principal de `apps/admin` pasou a 1,3 MB co editor
  e Tiptap.
- [ ] Quitar `react-markdown` de `apps/admin/package.json`: non se importa en ningún ficheiro do panel.
- [ ] Revisar `check-latest: true` do CI se algún día se fixa un Node concreto en `.nvmrc`.
- [ ] Correo entrante: Resend recibe o correo de `@kinotest.me` (MX de *Receiving*). Valorar `Reply-To` ou
  `no-reply@` nos enlaces e, se fai falta soporte, un buzón real.
- [ ] `CODEOWNERS` cando haxa colaboradores (con 0 revisións obrigatorias non impón nada).
