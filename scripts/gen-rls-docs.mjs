#!/usr/bin/env node
// Writes the README RLS table from web/src/lib/policies.generated.json (itself generated from
// pg_policy by scripts/gen-policies.sh). Usage: node scripts/gen-rls-docs.mjs [--check]
import { readFileSync, writeFileSync } from 'node:fs'
import { fileURLToPath, pathToFileURL } from 'node:url'

const START = '<!-- rls-policies:start -->\n'
const END = '<!-- rls-policies:end -->'

/** @param {{ name: string, schema: string, table: string, command: string, comment: string | null }[]} policies */
export function renderPolicyTable(policies) {
  const rows = policies.map((p) => {
    const table = p.schema === 'storage' ? 'storage.objects' : p.table
    const rule = p.comment === null ? '(no comment)' : p.comment.replaceAll('|', '\\|')
    return `| ${table} | ${p.command} | ${rule} | \`${p.name}\` |`
  })
  return ['| Table | Operation | Rule | Policy |', '|---|---|---|---|', ...rows].join('\n') + '\n'
}

export function replaceBetweenMarkers(text, content) {
  const start = text.indexOf(START)
  const end = start === -1 ? -1 : text.indexOf(END, start + START.length)
  if (start === -1 || end === -1) throw new Error('README markers not found')
  return text.slice(0, start + START.length) + content + text.slice(end)
}

function main() {
  const root = fileURLToPath(new URL('..', import.meta.url))
  const policies = JSON.parse(readFileSync(`${root}web/src/lib/policies.generated.json`, 'utf8'))
  const readmePath = `${root}README.md`
  const current = readFileSync(readmePath, 'utf8')
  const next = replaceBetweenMarkers(current, renderPolicyTable(policies))
  if (process.argv.includes('--check')) {
    if (next !== current) {
      console.error('README RLS table is out of date: run node scripts/gen-rls-docs.mjs')
      process.exit(1)
    }
    return
  }
  writeFileSync(readmePath, next)
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) main()
