// Injects server-rendered markup into dist/index.html so crawlers see real content.
import { readFile, writeFile, rm } from 'node:fs/promises'
import { pathToFileURL } from 'node:url'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')
const { renderApp } = await import(pathToFileURL(resolve(root, 'dist-ssr/entry-server.js')).href)
const { body, head } = renderApp()

const file = resolve(root, 'dist/index.html')
const html = await readFile(file, 'utf8')
const out = html
  .replace('<!--app-head-->', head)
  .replace('<div id="app"></div>', `<div id="app">${body}</div>`)

if (out === html) throw new Error('prerender: placeholders not found in dist/index.html')
await writeFile(file, out)
await rm(resolve(root, 'dist-ssr'), { recursive: true, force: true })
console.log('prerendered dist/index.html')
