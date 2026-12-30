# Kinotest: plan do cifrado de extremo a extremo de pacientes e sesións

Estado: **fases 1 a 6 feitas** (30-12-2026; a passkey, sen probar en dispositivos reais); o PIN (fase 7), postergado. O feito está en `docs/decisions.md` e o
pendente, en `docs/todo.md`; aquí quedan o plan completo e as decisións abertas.

## Obxectivo
Os pacientes e as sesións son datos de saúde (RGPD, art. 9). Cífranse no dispositivo do terapeuta, e a API e a BD só
gardan datos cifrados. **Só o terapeuta pode abrir os seus datos**: nin o propietario, nin lindæ (que programa e
mantén a aplicación), nin o hosting. Como a app é unha PWA con lectura offline, o que se garda no dispositivo é o mesmo
bloque cifrado que garda a API: un só formato, que só se descifra en memoria.

Faise **antes de ter usuarios reais**: agora non hai datos que migrar (só os de Staging).

## De que protexe e de que non
- Protexe das fugas da BD e das copias do servidor, de quen accede á BD, e de quen leva unha copia do disco do
  dispositivo ou das súas copias de seguridade (Time Machine, Historial de ficheiros, etc.).
- **Non** protexe dun XSS nin dunha extensión maliciosa (corren dentro da app), nin de quen controle o despregue do
  frontend: un JavaScript manipulado podería ler as chaves. Mitigacións: CSP, aviso de versión nova no service
  worker (as versións non cambian soas) e poucas persoas con permiso para despregar.
- O límite de intentos dun PIN que só aplica a app non protexe dunha copia do disco (o atacante proba sen a app): ver
  «PIN».

## Decisións xa tomadas
- **Cifrado de extremo a extremo** de pacientes e sesións. As terapias non se cifran: non son datos persoais e o
  terapeuta ten licenza para lelas.
- **Sen copia da chave en poder do propietario** nin de ninguén: se o terapeuta perde todas as súas formas de
  desbloqueo e o código de recuperación, os datos **pérdense para sempre**, agás
  que teña un ficheiro exportado (ver «Exportar e importar»).
- **A copia dos remedios dunha sesión faina a app** e gárdase cifrada coa sesión. O servidor xa non a valida (409/422):
  a app comproba contra a terapia descargada que está asignada e que o remedio existe. Unha app manipulada só podería
  estragar os rexistros do propio terapeuta.
- **Comprobación periódica do código de recuperación**, en principio cada **seis meses** (configurable sen tocar código).
- **Tres preguntas tipo test ao inscribirse** (PIN, correo e código de recuperación).
- **Exportar a información da conta** (nunca se fala de «copias de seguridade» nos textos para usuarios), con
  contrasinal ou, de xeito excepcional, sen cifrar; e **importar**, tamén nunha conta nova.
- O terapeuta pode **solicitar a cancelación** da súa conta en calquera momento (tamén a antiga, se restaurou noutra).
- **A data das sesións vai en claro** (só a data, sen notas nin remedios): o servidor segue ordenando e paxinando.
- **PIN co límite de intentos no servidor** (precisa conexión para desbloquear; sen conexión, passkey ou frase de paso).
  **Postergado** (30-12-2026): primeiro, a passkey.
- **Bloqueo tras 1 hora de inactividade** en todos os dispositivos, sen «Lembrar neste dispositivo» (30-12-2026).
- **Sen esperas tras varios erros** co contrasinal ou co código (30-12-2026; o porqué, en `docs/decisions.md`).
- **Varios identificadores** (segundo correo, teléfono): despois do lanzamento.
- **Palabra de confirmación:** a app escolle unha ao chou cada vez (listas en `apps/mobile/src/lib/confirmWord.ts`).

## Chaves
- Cada terapeuta ten unha **chave mestra** (`MK`, AES-GCM de 256 bits, WebCrypto, non exportable), xerada no primeiro
  dispositivo. Cifra cada rexistro (paciente, sesión) con IV propio.
- A `MK` gárdase **envolta**, unha copia por forma de desbloqueo:

| Forma de desbloqueo | Chave que envolve a `MK` | Onde se garda a copia envolta | Vale nun dispositivo novo |
|---|---|---|---|
| Passkey con PRF (WebAuthn) | Saída PRF + HKDF, unha por credencial | Servidor | Si (as passkeys sincronizadas dan a mesma saída) |
| Frase de paso | Argon2id (`hash-wasm`) | Servidor | Si |
| Código de recuperación | Chave aleatoria que se lle mostra ao terapeuta | Servidor | Si, como último recurso |
| PIN | Argon2id(PIN) + parte do servidor + segredo do dispositivo | Só no dispositivo | Non |

- Cambiar unha forma de desbloqueo só volve envolver a `MK`. **Retirar un dispositivo** de verdade obriga a xerar unha
  `MK` nova e volver cifrar todo desde o cliente (son textos curtos).

### PIN (postergado)
- Comodidade para desbloquear un dispositivo **xa dado de alta**. A chave que envolve a `MK` fórmase co PIN, cunha
  parte que garda a API e cun segredo que só garda o dispositivo: unha copia do disco non vale sen a parte do servidor,
  e o servidor non pode forzar o PIN sen o segredo do dispositivo.
- A API só entrega a súa parte se o PIN é correcto, conta os intentos e bloquea: con iso chega un PIN de 4–6 díxitos.
  **Precisa conexión para desbloquear.**
- Ademais, contra quen proba na pantalla: os dous primeiros intentos sen espera, despois 30 s, 1 min, 5 min, 15 min e
  1 h; borrado dos datos locais tras 10 erros (sen perda: o servidor é a fonte de verdade); o intento cóntase antes de
  comprobalo e as comprobacións van en serie (Web Locks).

### Desbloqueo e bloqueo
- Só se pide desbloquear para **pacientes e sesións**: consultar terapias non pide nada.
- A `MK` desbloqueada vive só en memoria e compártese entre pestanas (`BroadcastChannel`); o bloqueo tamén.
- Bloqueo tras 1 hora sen uso, tamén en segundo plano (compróbase ao volver).
- Ao saír, ou cando a sesión caduca (401 na renovación), bórranse os datos locais. O refresh token
  **non** se garda envolto (o porqué, en `docs/decisions.md`).

## Recuperación
- **Código de recuperación obrigatorio** ao configurar o cifrado: móstrase, ofrécese descargalo ou imprimilo, e
  pídese escribilo de novo para confirmar que se gardou. A app suxire gardalo **nun sitio distinto da conta do correo
  de acceso** (se esa conta cae, caerían o acceso e o código á vez).
- **Despois de usar o código de recuperación, hai que crear un contrasinal novo** antes de seguir; o anterior deixa de
  funcionar.
- Calquera forma de desbloqueo que funcione permite **xerar un código novo**: pídese desbloquear xusto antes, a
  copia envolta co código antigo bórrase e envíase un correo de aviso. Se se sospeita que o antigo foi usado, ademais
  renóvase a `MK`.
- **Comprobación periódica** (cada seis meses; **feita**):
  - faise ao entrar na lista de pacientes, cando toca; o código compróbase **no dispositivo** (tentando abrir a súa copia envolta) e
    nunca vai ao servidor, que só garda a data da última comprobación;
  - para saltala hai que teclear unha palabra ao chou; lémbrase cada semana ata facela, pero **nunca se bloquea o
    acceso** (ver «Avisos e calidade do contrasinal»);
  - se non o ten, xera un novo (como arriba);
  - lémbraselle que, sen as súas claves, os datos **só se poderán recuperar se gardou unha copia**, e móstranse as formas de
    desbloqueo activas, suxerindo engadir unha passkey ou frase de paso se só ten o PIN.
- O mesmo aviso aparece ao configurar o cifrado e nas condicións de uso.

## Empezar desde cero
**Feito** (ver `docs/decisions.md`). Para quen perdeu o contrasinal e o código pero segue entrando co correo:
- botón «Tampouco teño o código» na pantalla do código de recuperación;
- sen présa: buscar o código ou un dispositivo cos datos aínda abertos (e exportalos alí), e comprobar a copia;
- confirmar cunha palabra e cunha ligazón ao correo; aviso por correo ao rematar;
- configurar o cifrado outra vez e importar a copia na mesma conta;
- os datos vellos quedan apartados 30 días, cifrados, e recupéranse se aparece o contrasinal ou o código de antes.

## Avisos e calidade do contrasinal
**Feito** (30-12-2026; ver `docs/decisions.md`): rexistrar todas as exportacións, comprobar o código dúas veces ao ano,
ofrecer unha copia tras un mes sen exportación completa e avaliar a calidade do contrasinal en vez da lonxitude.

Matices:
- **Rexistro (feito):** gardar a `generation`, para que as copias de antes de empezar desde cero non conten. Se falla o rexistro
  dunha exportación con contrasinal, exportar igual. O rexistro di que se xerou o ficheiro, non que se conserve.
- **Avisos:** un só á vez, primeiro o do código, e nunca no medio dunha sesión. As datas, no servidor, para que valgan en
  todos os dispositivos. Saltar as primeiras veces cun botón e pedir a palabra só a partir da terceira.
- **Copia:** avisar só se hai pacientes e cambios desde a última exportación completa.
- **Contrasinal:** mínimo de 6 caracteres, que non se pode saltar; por riba, avalíase a calidade e un feble acéptase
  tecleando unha palabra ao chou. Non gardar no servidor que alguén aceptou un
  contrasinal feble: sería unha lista de contas fáciles de atacar.
- **Contrasinal dun ficheiro exportado:** os mesmos requisitos ca o da conta. Como tamén se pode exportar sen cifrar,
  esixir máis aquí non tería sentido.

## Inscrición: tres preguntas
Ao entrar por primeira vez na sección Pacientes, despois dunha **explicación curta** que enumera o necesario para acceder aos datos
(correo, contrasinal e código de recuperación). Unha pregunta
cada vez, con tres respostas; un erro non bloquea: explica o porqué e deixa intentalo de novo. O servidor garda a data
e a **versión dos textos** (se cambian, pódense pedir de novo; por exemplo, co PIN ou cando haxa máis formas de acceso
que o correo). Linguaxe sinxela: nos textos, a frase de paso chámase **«contrasinal»** e a chave de recuperación, **«código de recuperación»** («clave» confundiríase co contrasinal en boa parte de América). Textos da versión 2 en
`apps/mobile/src/lib/vaultQuiz.ts`, na **orde de uso da app** (entrar, ver os datos, recuperalos); a do PIN
substitúe á do contrasinal cando exista:

1. **Como entras en Kinotest?** Cun nome de usuario e un contrasinal / **Cunha ligazón que chega ao meu correo. Sen
   ese correo non podo entrar** ✔ / Chamando aos responsables de Kinotest.
2. **Para que serve o teu contrasinal?** Para entrar en Kinotest / **Para ver os datos dos teus pacientes** ✔ / Para
   cambiar o teu correo.
3. **Esqueciches o contrasinal e perdiches o código de recuperación. Que pasa cos datos dos teus pacientes?** Kinotest
   pode recuperalos / Recupéranse cunha ligazón nova ao correo / **Só poderei recuperalos se gardei unha copia** ✔

## Exportar e importar a información da conta
Faise na app, coa `MK` desbloqueada (o servidor só ten datos cifrados). Cubre tamén «exportar os datos dun terapeuta»
da tarefa «Datos de saúde» de `docs/todo.md`.

- **Con contrasinal (a opción que se ofrece primeiro):** sempre a **conta completa**. O ficheiro cífrase cunha chave
  sacada **do contrasinal da exportación** con Argon2id (parámetros altos), non coa `MK`: así ábrese en calquera conta.
  O contrasinal ten os mesmos requisitos ca o da conta (ver «Avisos e calidade do contrasinal»).
- **Sen cifrar (botón «Exportar sen cifrar»):**
  1. un diálogo lémbralle as súas obrigas como responsable dos datos dos seus pacientes e invítaa a usalo só de
     xeito excepcional;
  2. para continuar ten que **escribir unha palabra** que a app escolle cada vez dunha lista curta de sinónimos
     («exportar», «gardar», «continuar», «entendo»...);
  3. despois elixe exportar a **conta completa** ou os datos **dunha persoa**.

  O servidor rexistra a data, a versión do texto do diálogo e o alcance (conta ou o `id` do paciente), sen datos de
  saúde: serve para demostrar a dilixencia. Das exportacións con contrasinal garda só a data.
- **Formato:** JSON estruturado e pensado tamén para lelo unha persoa: con sangría, claves con nomes claros, datas
  lexibles e as notas en Markdown tal cal. Leva `formatVersion` e os `id` de orixe. O ficheiro con contrasinal leva o
  mesmo JSON cifrado, cunha cabeceira cos parámetros de Argon2id.
- **Importar:**
  - admite os dous formatos (con contrasinal e sen cifrar);
  - **engade** os datos aos que xa hai; se se importa de novo o mesmo ficheiro, recoñece o xa importado polos `id`
    de orixe e non duplica;
  - se a conta xa ten datos, **antes obriga a facer unha exportación** (con contrasinal) do que hai;
  - funciona nunha **conta nova**, para cando o terapeuta perde o acceso á súa. As sesións lense completas sen as
    terapias (os remedios son copias); as asignacións non se importan, dependen do propietario.

## Identificadores de acceso
O correo (ou un teléfono no futuro) só serve para entrar; os datos ábrense coa `MK`. Por iso cambiar o correo, engadir
outro ou un teléfono non obriga a cifrar nada de novo. Ao facelo:
- táboa propia de identificadores (`UserIdentifier`: tipo, valor, verificación, principal) en vez de `User.email`, e
  revisar o que hoxe busca polo correo (`OWNER_EMAILS`, convites e asignacións, login);
- para cambiar ou engadir un identificador hai que **ter a `MK` desbloqueada** (a app asina un desafío cunha chave
  derivada dela), avísase ao enderezo antigo e confírmase o novo;
- se o terapeuta perde todos os seus correos, o propietario pode cambiarllo a man: dálle acceso, pero os datos seguen
  precisando as súas chaves.

## Consecuencias na API e na app
- `VaultPatient` e `VaultSession` (substitúen a `Patient` e `TherapySession`, xa retiradas) gardan o bloque cifrado (`data`, co IV dentro), a `version` e os metadatos en claro
  imprescindibles (`id`, `therapistId`, `patientId` e a data da sesión). Novo modelo `KeyWrap` (tipo, `credentialId`, parámetros
  de Argon2id, copia envolta) e a parte do servidor do PIN cos seus intentos.
- Pasan á app: a orde dos pacientes por nome, o comezo das notas (`notesPreview`), os contadores, a busca (xa é local)
  e a copia dos remedios.
- Conflitos: cada rexistro leva `version`; se non coincide, a API responde 409 e a app resolve.
- Datos de exportación e preguntas: o servidor garda datas e versións dos textos, nunca contido.

## Fases e estimación
1. Núcleo criptográfico, formatos e tests (1 semana). **Feito**: `packages/crypto` (ver `docs/decisions.md`).
2. Frase de paso, código de recuperación, comprobación periódica e tres preguntas (1 semana).
   **Feito**; as esperas tras varios erros, descartadas.
3. API: bloques cifrados, `KeyWrap`, versións e 409 (4–5 días). **Feito**: `/api/me/vault` (ver `docs/decisions.md`).
4. App: pantallas sobre os datos descifrados, copia dos remedios, bloqueo e pestanas (1–1,5 semanas). **Feito**:
   configuración (preguntas, frase de paso e código de recuperación), desbloqueo e bloqueo por inactividade
   e entre pestanas (ver `docs/decisions.md`).
5. Exportar e importar (4–5 días). **Feito**: `/patients/transfer` (ver `docs/decisions.md`).
6. Passkey con PRF (3–4 días). **Feita**, falta probala en dispositivos reais (`/patients/passkeys`, ver
   `docs/decisions.md`):
   - soporte segundo fontes de terceiros: iOS 18.4+, macOS 15+, Android con Google Password Manager e Windows 11
     24H2/25H2 coa actualización de febreiro de 2026; Windows 10, non. Hai xestores que non dan PRF sen avisar;
   - por iso é **opcional e engadida** ao contrasinal e ao código, nunca no seu lugar, e só se garda despois de que un
     `get` devolva a chave e abra a copia envolta;
   - a passkey queda ligada ao **dominio** (`rpId`): se a app cambia de dominio, as passkeys deixan de valer e hai que
     crealas de novo (os datos non se perden).
7. PIN coa parte do servidor e o segredo do dispositivo (3–4 días). **Postergada.**
8. Sincronización offline de pacientes e sesións (PWA, 1 semana).
9. Revisión externa da criptografía antes de lanzar.

Total aproximado: 7–9 semanas, sen a revisión externa.

## Decisións abertas
Ningunha (30-12-2026).
