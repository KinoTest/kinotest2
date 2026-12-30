type Sources = {
  /** URLs the app fetches from (the API, the bucket images are uploaded to). Only their origin counts. */
  connect: (string | undefined)[]
  /** URLs of the images. */
  images: (string | undefined)[]
}

/** Scheme, host and port. A malformed URL stops the build: it would end up in the policy. */
function originOf(url: string): string {
  const origin = /^https?:\/\/[a-z0-9.-]+(:\d+)?(?=\/|$)/i.exec(url)?.[0]
  if (!origin) throw new Error(`CSP: URL non válida: ${url}`)
  return origin
}
const origins = (urls: (string | undefined)[]) => urls.filter((u) => u !== undefined && u !== '').map((u) => originOf(u!))

/**
 * Content-Security-Policy of the web apps: only their own scripts, and requests only to the origins given, so that
 * injected code neither runs nor sends data elsewhere. See docs/decisions.md, «CSP».
 */
export function contentSecurityPolicy({ connect, images }: Sources): string {
  const directives: Record<string, string[]> = {
    'default-src': ["'none'"],
    // WebAssembly: Argon2id (hash-wasm). It does not allow eval().
    'script-src': ["'self'", "'wasm-unsafe-eval'"],
    // Ionic and Tiptap add <style> elements at run time.
    'style-src': ["'self'", "'unsafe-inline'"],
    'img-src': ["'self'", 'data:', ...origins(images)],
    'font-src': ["'self'"],
    'connect-src': ["'self'", ...origins(connect)],
    'manifest-src': ["'self'"],
    'worker-src': ["'self'"],
    'base-uri': ["'none'"],
    'form-action': ["'self'"],
  }
  return Object.entries(directives)
    .map(([name, values]) => `${name} ${[...new Set(values)].join(' ')}`)
    .join('; ')
}

/** Vite plugin: adds the policy to index.html, only in the build (the dev server needs inline scripts). */
export const cspPlugin = (sources: Sources) => ({
  name: 'kinotest-csp',
  apply: 'build' as const,
  transformIndexHtml: () => [
    {
      tag: 'meta',
      attrs: { 'http-equiv': 'Content-Security-Policy', content: contentSecurityPolicy(sources) },
      injectTo: 'head-prepend' as const,
    },
  ],
})
