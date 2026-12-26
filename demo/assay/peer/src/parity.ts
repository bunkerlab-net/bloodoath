// Compares docs/parity.md with the two libraries: each public function of Credo's `*Api` classes has a row, and each
// function of Bloodoath that a row names exists.
import { globSync, readFileSync } from 'node:fs'

const root = new URL('../../../../', import.meta.url).pathname
const credo = new URL('../node_modules/@credo-ts/', import.meta.url).pathname
const packages = ['action-menu', 'anoncreds', 'core', 'didcomm', 'drpc', 'openid4vc', 'question-answer', 'tenants', 'webvh']

/** The public functions of each class in Credo's declarations. TypeScript marks the others as private or protected. */
function functionsOfCredo() {
  const found = new Set<string>()
  for (const name of packages) {
    for (const file of globSync('build/**/*Api.d.mts', { cwd: credo + name })) {
      let owner = ''
      for (const line of readFileSync(`${credo + name}/${file}`, 'utf8').split('\n')) {
        owner = /^(?:export )?(?:declare )?(?:abstract )?(?:class|interface) (\w+Api)\b/.exec(line)?.[1] ?? (line.startsWith('}') ? '' : owner)
        const own = /^ {2}(?:get )?(?!constructor\b)(\w+)(?=[<(])/.exec(line)?.[1]
        if (owner && own) found.add(`${owner}.${own}`)
      }
    }
  }
  return found
}

const rows = new Set<string>()
const named = new Set<string>()
for (const line of readFileSync(`${root}docs/parity.md`, 'utf8').split('\n')) {
  const [, left, right] = line.split(/(?<!\\)\|/)
  if (!line.startsWith('| `') || !left || !right) continue
  // After `DidsApi.create`, a bare `update` is of the same class.
  let owner = ''
  for (const [, name = ''] of left.matchAll(/`([\w.]+)`/g)) {
    if (name.includes('.')) owner = name.slice(0, name.lastIndexOf('.'))
    rows.add(name.includes('.') ? name : `${owner}.${name}`)
  }
  for (const [, name = ''] of right.matchAll(/`([a-z]\w*(?:\.\w+)+)/g)) if (!name.startsWith('std.')) named.add(name)
}

const sources = new Map<string, string>()
for (const file of globSync('packages/*/src/**/*.blood', { cwd: root })) {
  const name = file.split('/')[1] ?? ''
  sources.set(name, `${sources.get(name) ?? ''}\n${readFileSync(root + file, 'utf8')}`)
}
const isThere = (name: string) => {
  const parts = name.split('.')
  const own = new RegExp(`\\b(?:fn|struct|enum|service|layer|trait|bundle|const|namespace)\\s+(?:\\w+\\.)*${parts.at(-1)}\\b`)
  return own.test(sources.get(parts[0] ?? '') ?? '')
}

const functions = functionsOfCredo()
const problems = [
  ...[...functions].filter(own => !rows.has(own)).map(own => `${own} of Credo has no row`),
  ...[...rows].filter(own => !functions.has(own)).map(own => `Credo has no ${own}`),
  ...[...named].filter(own => !isThere(own)).map(own => `Bloodoath has no ${own}`),
]
for (const one of problems) console.log(one)
console.log(`${functions.size} functions of Credo, ${named.size} of Bloodoath, ${problems.length} problems`)
process.exit(problems.length || !functions.size ? 1 : 0)
