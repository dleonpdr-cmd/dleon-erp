import ts from 'typescript'
import fs from 'node:fs'
import path from 'node:path'
import os from 'node:os'
import { pathToFileURL, fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const out = fs.mkdtempSync(path.join(os.tmpdir(), 'i18n-'))
const files = ['lib/mobile-language.ts', 'lib/app-language.ts', 'lib/office-language.ts', 'app/api/work-orders/constants.ts']
for (const f of files) {
  let code = fs.readFileSync(path.join(root, f), 'utf8')
  const js = ts.transpileModule(code, { compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 } }).outputText
    .replace(/from '@\/(.+?)'/g, (_, p) => `from '${pathToFileURL(path.join(out, p)).href}.mjs'`)
  const dest = path.join(out, f.replace(/\.ts$/, '.mjs'))
  fs.mkdirSync(path.dirname(dest), { recursive: true })
  fs.writeFileSync(dest, js)
}
const load = f => import(pathToFileURL(path.join(out, f.replace(/\.ts$/, '.mjs'))).href)
const { __dictionaries, officeCopy } = await load('lib/office-language.ts')
const { WO_STATUS_LABEL, ITEM_STATUS_LABEL, PAUSE_REASON_LABEL, WO_EVENT_LABEL, QC_CHECKS, getNextAction } = await load('app/api/work-orders/constants.ts')
let fail = 0
const check = (ok, msg) => { if (!ok) { fail++; console.log('FALHOU:', msg) } }

const tables = {
  labels: __dictionaries.labels,
  itemStatuses: __dictionaries.itemStatuses,
  pauseReasons: __dictionaries.pauseReasons,
  qcChecks: __dictionaries.qcChecks,
  events: __dictionaries.events,
}
for (const [name, table] of Object.entries(tables))
  for (const [k, v] of Object.entries(table))
    v.forEach((s, i) => check(typeof s === 'string' && s.trim().length > 0, `${name}.${k}[${i}] vazio`))
__dictionaries.errors.forEach(([p, v]) => v.forEach((s, i) => check(s.trim().length > 0, `erro "${p}"[${i}] vazio`)))

const covers = (name, source, table) =>
  source.forEach(k => check(k in table, `${name}: falta "${k}"`))
covers('item', Object.keys(ITEM_STATUS_LABEL), __dictionaries.itemStatuses)
covers('pausa', Object.keys(PAUSE_REASON_LABEL), __dictionaries.pauseReasons)
covers('evento', Object.keys(WO_EVENT_LABEL), __dictionaries.events)
covers('qc', QC_CHECKS.map(c => c.key), __dictionaries.qcChecks)

// Marcadores {n}/{name}/{done}/{total} presentes nas 3 línguas
for (const [k, v] of Object.entries(__dictionaries.labels)) {
  const m = (s) => [...s.matchAll(/\{(\w+)\}/g)].map(x => x[1]).sort().join(',')
  check(m(v[0]) === m(v[1]) && m(v[0]) === m(v[2]), `${k}: marcadores diferentes entre idiomas`)
}

for (const lang of ['pt', 'ja', 'en']) {
  const c = officeCopy(lang)
  for (const s of Object.keys(WO_STATUS_LABEL)) check(c.status(s) !== s, `${lang}: status "${s}" sem tradução`)
  // todas as chaves de próxima ação existem
  const samples = [
    { status: 'waiting' }, { status: 'paused' }, { status: 'in_progress', items: [{ status: 'pending' }] }, { status: 'in_progress' },
    { status: 'waiting_qc', tracking_mode: 'simple' }, { status: 'waiting_qc' }, { status: 'qc_rejected', items: [{ status: 'issue' }] },
    { status: 'qc_rejected' }, { status: 'completed' }, { status: 'ready_to_invoice' },
  ]
  for (const s of samples) {
    const a = getNextAction({ items: [], pauses: [], ...s })
    check(!!a.key && c.t(a.key, { n: a.count }).length > 0 && !c.t(a.key, { n: a.count }).includes('{'), `${lang}: próxima ação ${s.status}`)
  }
}
const pt = officeCopy('pt'), ja = officeCopy('ja'), en = officeCopy('en')
check(pt.status('qc_rejected') === 'Devolvida para correção', 'qc_rejected pt')
check(WO_STATUS_LABEL.qc_rejected === 'Devolvida para correção', 'constants qc_rejected')
check(ja.status('qc_rejected') === '手直し待ち' && en.status('qc_rejected') === 'Returned for correction', 'qc_rejected ja/en')
check(ja.error('Motivo da devolução é obrigatório') !== 'Motivo da devolução é obrigatório', 'erro conhecido traduz')
check(en.error('Mensagem desconhecida xyz') === 'Mensagem desconhecida xyz', 'erro desconhecido preservado')
check(ja.t('woCount', { n: 3 }) === '作業指示 3件', 'substituição de {n}')

console.log(fail === 0 ? 'OK: dicionário completo (pt/ja/en)' : `${fail} falha(s)`)
process.exit(fail ? 1 : 0)
