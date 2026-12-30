/** YYYY-MM-DD, local: for the names of the files. */
export const today = (): string => new Date().toLocaleDateString('sv')

/** Hands a file made in the app to the browser's downloads. */
export function downloadText(name: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type: `${type};charset=utf-8` }))
  Object.assign(document.createElement('a'), { href: url, download: name }).click()
  setTimeout(() => URL.revokeObjectURL(url), 60_000) // large files may take a while to be saved
}
