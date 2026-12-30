# Kinotest

Plataforma para terapeutas: o propietario publica terapias (catálogos de remedios en JSON) e asígnaas aos
terapeutas, que as consultan nunha app onde tamén levan os seus pacientes e sesións.

## Modo de traballo
- Comunicación en **galego**. Priorizar a eficiencia e o menor consumo de IA, con suxestións ao longo do proceso.
- Para comparar ramas ou ficheiros, usar un script, non lectura manual.
- Ao mencionar un ficheiro do proxecto, usar a súa ruta relativa completa desde a raíz.
- Documentación do proxecto en `docs/` (versionada, o repo é **público**: nunca segredos nin datos persoais):
  - [docs/decisions.md](docs/decisions.md): decisións de deseño e de infraestrutura. Lelo antes de tocar un módulo.
  - [docs/todo.md](docs/todo.md): só o que está **pendente**. Ao rematar unha tarefa, borrala de aí e, se deixa
    unha decisión relevante, anotala en `docs/decisions.md`.
  - [docs/plan-merca.md](docs/plan-merca.md): plan (borrador) da merca de terapias na app Android. Postergado: hai que refacelo para a web.
  - [docs/plan-cifrado.md](docs/plan-cifrado.md): plan do cifrado de extremo a extremo de pacientes e
    sesións (fases 1 a 5 feitas) e o que queda por decidir.
  - Os cambios en `docs/` van na mesma PR que o código que os motiva.
- `backups/` (no `.gitignore`, só en local): Excel e JSON orixinais das terapias, imaxes do Par Biomagnético,
  scripts do xerador de JSON e unha copia da BD SQLite antiga. **Nunca se sube ao repo.**

## Monorepo (npm workspaces, TypeScript)
| Ruta | Que é |
|---|---|
| `apps/api` | Express + Prisma + PostgreSQL. Módulos `routes → service → repository` |
| `apps/admin` | Panel privado do propietario (Ionic + React, web) |
| `apps/mobile` | App do terapeuta (Ionic + React): web (PWA). Android con Capacitor, postergado |
| `apps/site` | Web pública (Astro; ver `apps/site/AGENTS.md`) |
| `packages/shared` | Esquemas Zod, roles e utilidades puras (contrato front/back) |
| `packages/ui` | Compoñentes React compartidos (`MarkdownEditor`) |
| `packages/crypto` | Cifrado de extremo a extremo (WebCrypto + Argon2id); ver `docs/plan-cifrado.md` |

## Comandos
```bash
npm run db:up                              # PostgreSQL, Garage (imaxes) e Adminer (:8080) en Docker/Podman
npm run dev:all                            # API, panel (:5174) e app (:5173); `-- api mobile` para elixir
npm run typecheck                          # todos os workspaces
npm test -w apps/api                       # Vitest + Supertest contra kinotest_test (precisa db:up)
npm test -w apps/admin                     # Testing Library + jsdom
npm test -w apps/mobile                    # lóxica pura de src/lib
npm test -w packages/crypto                # cifrado: formatos, chaves e exportación
npm run db:migrate -w @kinotest/api        # migracións en local
npm run android:apk -w @kinotest/mobile    # APK debug (postergada; SDK de Android e JDK 21)
```

## Git e PR
- Ramas `develop` (por defecto, Staging) e `main` (Production), protexidas: PR obrigatoria cos checks `check` e `test`.
- PR a `develop` con **squash**; a `main` só desde `develop`, con *merge commit*.
- Unha rama xa fusionada **non se reutiliza**. Despois de fusionar: `git fetch`, rama nova desde `origin/develop` e
  `git branch --unset-upstream`.
- Commits e títulos de PR en estilo *conventional* (`feat(mobile): …`, `fix(api): …`), en galego.

## Trampas coñecidas
- **Ionic**: un único `IonPage` por ruta que nunca se substitúa (se non, pantalla en branco); as páxinas anteriores
  seguen montadas (un `<Navigate>` oculto segue a executarse). Detalles en `docs/decisions.md`, «App do terapeuta».
- As variables `VITE_*` entran no *build*: ao cambialas en Railway hai que redesplegar. Sen barra final nas URL nin
  nas orixes de `CORS_ORIGINS`.
- `package-lock.json`: ao mover dependencias entre workspaces, npm pode duplicar `@tiptap/core` ou perder entradas
  opcionais. Revisar o diff do lock e comprobar con `npm ci`.
- O panel le as `VITE_*` do `.env` da **raíz** (`envDir: '../..'`).
- Os tests da API forzan `IMAGE_STORE=memory`; a BD de proba ten que acabar en `_test`.
