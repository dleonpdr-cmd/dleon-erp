/**
 * D'LEON ERP — Testes E019: Busca por placa na fila mobile (modo simples)
 * Arquivo: homolog/test_e019_wo_plate_search.mjs
 *
 * Verifica:
 *   B-01  Placa completa encontra a OS
 *   B-02  Placa parcial (3 chars) encontra a OS
 *   B-03  Busca por placa inexistente retorna array vazio
 *   B-04  OS de outra operação não aparece na fila do técnico
 *   B-05  Normalização: busca com hífen e sem hífen encontra a mesma OS
 *   B-06  Normalização: busca em maiúsculas encontra a mesma OS
 *   B-04a WO da operação autorizada aparece na fila
 *   B-04b WO de outra operação não aparece na fila
 *   B-04c Guard bloqueia consulta à operação sem vínculo
 *   S-01  Perfil tecnico, op autorizada: guard passa → recebe WOs
 *   S-02  Perfil tecnico, op sem vínculo: guard retorna []
 *
 * URL travada: krvqidwcmbuhivnjzslf (homologação)
 * Limpeza: remove apenas os registros criados nesta execução (IDs por randomUUID).
 *
 * Uso:
 *   node homolog/test_e019_wo_plate_search.mjs
 */

import { randomUUID }    from 'crypto'
import { readFileSync }  from 'fs'
import { fileURLToPath } from 'url'
import { join, dirname } from 'path'
import { createClient }  from '@supabase/supabase-js'

const __filename = fileURLToPath(import.meta.url)
const __dirname  = dirname(__filename)
const envPath    = join(__dirname, '..', '.env.homolog')

// ─── Env ──────────────────────────────────────────────────────────────────────

const HOMOLOG_PROJECT = 'krvqidwcmbuhivnjzslf'
const PROD_PROJECT    = 'arikuodlfpjrtbwlxnvl'

let url, serviceKey, anonKey
try {
  const env = Object.fromEntries(
    readFileSync(envPath, 'utf8').split('\n')
      .filter(l => l && !l.startsWith('#'))
      .map(l => { const [k, ...v] = l.split('='); return [k.trim(), v.join('=').trim()] })
      .filter(([k]) => k)
  )
  url        = env['NEXT_PUBLIC_SUPABASE_URL']
  serviceKey = env['SUPABASE_SERVICE_ROLE_KEY']
  anonKey    = env['NEXT_PUBLIC_SUPABASE_ANON_KEY']
} catch {
  console.error('❌ .env.homolog não encontrado em ' + envPath)
  process.exit(1)
}

if (url.includes(PROD_PROJECT)) {
  console.error('🚨 PARE: variável aponta para PRODUÇÃO! Abortando.')
  process.exit(1)
}
if (!url.includes(HOMOLOG_PROJECT)) {
  console.error(`🚨 PARE: URL não corresponde ao projeto de homologação (${HOMOLOG_PROJECT}).`)
  console.error(`   URL lida: ${url}`)
  process.exit(1)
}
console.log(`\n🔗 ${url}\n   (confirmado: projeto homologação ${HOMOLOG_PROJECT})\n`)

// ─── Clientes ─────────────────────────────────────────────────────────────────

const svc = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const TS        = Date.now()
const TEST_PASS = `Hom@${TS}`.slice(0, 20)

// IDs exclusivos desta execução — cada run é completamente isolado
const OP_A_ID      = randomUUID()
const OP_B_ID      = randomUUID()
const VEHICLE_A_ID = randomUUID()
const VEHICLE_B_ID = randomUUID()
const CASE_A_ID    = randomUUID()
const CASE_B_ID    = randomUUID()

// Cliente seed (criado pelo seed 002, sempre presente em homolog)
const CUSTOMER_ID = 'c0000000-0000-0000-0000-000000000001'

async function signIn(email) {
  const c = createClient(url, anonKey, { auth: { autoRefreshToken: false, persistSession: false } })
  const { error } = await c.auth.signInWithPassword({ email, password: TEST_PASS })
  if (error) throw new Error('signIn ' + email + ': ' + error.message)
  return c
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

let passed = 0, failed = 0
function pass(label)         { console.log(`  ✅ PASS  ${label}`); passed++ }
function fail(label, detail) {
  console.log(`  ❌ FAIL  ${label}`)
  if (detail) console.log(`         → ${detail}`)
  failed++
}
function section(title) { console.log(`\n── ${title} ──`) }

async function createUser(email, perfil) {
  const { data: existing } = await svc.auth.admin.listUsers()
  const found = existing?.users?.find(u => u.email === email)
  let uid
  if (found) {
    uid = found.id
    await svc.auth.admin.updateUserById(uid, { password: TEST_PASS })
  } else {
    const { data, error } = await svc.auth.admin.createUser({
      email, password: TEST_PASS, email_confirm: true,
    })
    if (error) throw new Error('createUser ' + email + ': ' + error.message)
    uid = data.user.id
  }
  await svc.from('perfis').upsert(
    { id: uid, perfil, ativo: true, nome: `Test ${perfil} E019 ${TS}` },
    { onConflict: 'id' }
  )
  return uid
}

// ─── normalizePlate — replica exata do componente ─────────────────────────────

function normalizePlate(value) {
  return value.toLowerCase().replace(/[\s-]/g, '')
}

function filterByPlate(queue, query) {
  const q = normalizePlate(query)
  if (!q) return queue
  return queue.filter(wo => normalizePlate(wo.vehicle_plate).includes(q))
}

// ─── Simulação do getSimpleWOQueue (réplica para testes, COM guard) ───────────

async function getSimpleWOQueue(client, operationId) {
  // ── Guard ──────────────────────────────────────────────────────────────────
  const { data: { user } } = await client.auth.getUser()
  if (!user) return []

  const { data: tech } = await client
    .from('technicians')
    .select('id')
    .eq('user_id', user.id)
    .eq('active', true)
    .maybeSingle()
  if (!tech) return []

  const { data: member } = await client
    .from('operation_members')
    .select('technician_id')
    .eq('technician_id', tech.id)
    .eq('operation_id', operationId)
    .is('left_at', null)
    .maybeSingle()
  if (!member) return []
  // ── /Guard ─────────────────────────────────────────────────────────────────

  const { data } = await client
    .from('work_orders')
    .select(`
      id, wo_number, status, tracking_mode, qc_required,
      cases!inner(case_number, operation_id, customers(name), vehicles(make, model, year, plate))
    `)
    .eq('cases.operation_id', operationId)
    .not('status', 'in', '("completed","ready_to_invoice","invoiced","cancelled")')
    .order('created_at')

  return (data ?? []).map(wo => ({
    id:            wo.id,
    wo_number:     wo.wo_number,
    status:        wo.status,
    vehicle_plate: wo.cases?.vehicles?.plate ?? '',
    customer_name: wo.cases?.customers?.name ?? '',
  }))
}

// ─── Setup ────────────────────────────────────────────────────────────────────

async function setup() {
  section('SETUP — Usuários e dados de teste E019')

  const tecnicoEmail = `tecnico_019_${TS}@test.dleon`
  const tecnicoId    = await createUser(tecnicoEmail, 'tecnico')
  const techId       = randomUUID()

  // Técnico ativo vinculado ao usuário
  const { error: techErr } = await svc.from('technicians').insert(
    { id: techId, name: `Técnico E019 ${TS}`, active: true, user_id: tecnicoId }
  )
  if (techErr) throw new Error('insert technician: ' + techErr.message)

  // Duas operações em modo simples — exclusivas desta run
  const { error: opErr } = await svc.from('operations').insert([
    { id: OP_A_ID, name: `Op E019-A ${TS}`, status: 'active', tracking_mode: 'simple' },
    { id: OP_B_ID, name: `Op E019-B ${TS}`, status: 'active', tracking_mode: 'simple' },
  ])
  if (opErr) throw new Error('insert operations: ' + opErr.message)

  // Vínculo técnico → OP_A apenas (não OP_B)
  const { error: memErr } = await svc.from('operation_members').insert(
    { technician_id: techId, operation_id: OP_A_ID, left_at: null }
  )
  if (memErr) throw new Error('insert operation_member: ' + memErr.message)

  // Veículos com placas fixas e conhecidas
  const { error: vErr } = await svc.from('vehicles').insert([
    { id: VEHICLE_A_ID, make: 'Toyota', model: 'Corolla', year: 2022, plate: 'ABC-1234' },
    { id: VEHICLE_B_ID, make: 'Honda',  model: 'Civic',   year: 2021, plate: 'XYZ-5678' },
  ])
  if (vErr) throw new Error('insert vehicles: ' + vErr.message)

  // Cases — um por operação
  const { error: cErr } = await svc.from('cases').insert([
    { id: CASE_A_ID, case_number: `E019A-${TS}`, customer_id: CUSTOMER_ID,
      vehicle_id: VEHICLE_A_ID, operation_id: OP_A_ID, status: 'active' },
    { id: CASE_B_ID, case_number: `E019B-${TS}`, customer_id: CUSTOMER_ID,
      vehicle_id: VEHICLE_B_ID, operation_id: OP_B_ID, status: 'active' },
  ])
  if (cErr) throw new Error('insert cases: ' + cErr.message)

  // Work orders com wo_number explícito
  const { data: woA, error: woAErr } = await svc
    .from('work_orders')
    .insert({ case_id: CASE_A_ID, wo_number: `WO-E019A-${TS}`,
              tracking_mode: 'simple', qc_required: false, status: 'waiting' })
    .select('id, wo_number')
    .single()
  if (woAErr) throw new Error('insert WO-A: ' + woAErr.message)

  const { data: woB, error: woBErr } = await svc
    .from('work_orders')
    .insert({ case_id: CASE_B_ID, wo_number: `WO-E019B-${TS}`,
              tracking_mode: 'simple', qc_required: false, status: 'waiting' })
    .select('id, wo_number')
    .single()
  if (woBErr) throw new Error('insert WO-B: ' + woBErr.message)

  console.log(`  Técnico : ${tecnicoEmail}`)
  console.log(`  WO-A    : ${woA.wo_number}  (placa ABC-1234, op OP_A)`)
  console.log(`  WO-B    : ${woB.wo_number}  (placa XYZ-5678, op OP_B — sem vínculo)`)

  return { tecnicoEmail, tecnicoId, techId, woAId: woA.id, woBId: woB.id }
}

// ─── Testes ───────────────────────────────────────────────────────────────────

async function runTests({ tecnicoEmail, woAId, woBId }) {

  // ── B-01..B-06: lógica de filtro JS (normalizePlate) ──────────────────────
  section('B — Busca por placa (filtro JS, sem hit ao banco)')

  const fakeQueue = [
    { id: woAId, wo_number: `WO-E019A-${TS}`, status: 'waiting',
      vehicle_plate: 'ABC-1234', customer_name: 'Cliente Teste' },
  ]

  const r01 = filterByPlate(fakeQueue, 'ABC-1234')
  r01.length === 1 && r01[0].id === woAId
    ? pass('B-01  Placa completa "ABC-1234" encontra a OS')
    : fail('B-01  Placa completa "ABC-1234"', JSON.stringify(r01))

  const r02 = filterByPlate(fakeQueue, 'ABC')
  r02.length === 1 && r02[0].id === woAId
    ? pass('B-02  Placa parcial "ABC" encontra a OS')
    : fail('B-02  Placa parcial "ABC"', JSON.stringify(r02))

  const r03 = filterByPlate(fakeQueue, 'ZZZ')
  r03.length === 0
    ? pass('B-03  Placa inexistente "ZZZ" retorna array vazio')
    : fail('B-03  Placa inexistente "ZZZ"', JSON.stringify(r03))

  const r05a = filterByPlate(fakeQueue, 'ABC-1234')
  const r05b = filterByPlate(fakeQueue, 'ABC1234')
  r05a.length === 1 && r05b.length === 1 && r05a[0].id === r05b[0].id
    ? pass('B-05  "ABC-1234" e "ABC1234" encontram a mesma OS')
    : fail('B-05  Normalização hífen', `com: ${r05a.length}, sem: ${r05b.length}`)

  const r06a = filterByPlate(fakeQueue, 'abc-1234')
  const r06b = filterByPlate(fakeQueue, 'ABC-1234')
  r06a.length === 1 && r06b.length === 1 && r06a[0].id === r06b[0].id
    ? pass('B-06  Busca em minúsculas "abc-1234" encontra a OS')
    : fail('B-06  Normalização maiúsculas', `lower: ${r06a.length}, upper: ${r06b.length}`)

  // ── B-04 / S: guard + isolamento de banco ─────────────────────────────────
  section('B-04 + S — Isolamento DB e guard de vínculo (técnico autenticado)')

  let tecnicoClient
  try {
    tecnicoClient = await signIn(tecnicoEmail)
  } catch (e) {
    fail('Login do técnico (bloqueia B-04 e S)', e.message)
    return
  }

  // Fila da operação autorizada
  const queueA    = await getSimpleWOQueue(tecnicoClient, OP_A_ID)
  const queueAIds = queueA.map(w => w.id)

  queueAIds.includes(woAId)
    ? pass('B-04a  WO da op autorizada aparece na fila (OP_A)')
    : fail('B-04a  WO da op autorizada', `fila: ${JSON.stringify(queueAIds)}`)

  !queueAIds.includes(woBId)
    ? pass('B-04b  WO de outra op não aparece na fila (placa XYZ-5678 ausente)')
    : fail('B-04b  WO de outra op deveria estar fora da fila', JSON.stringify(queueAIds))

  // Consulta à operação sem vínculo — guard deve bloquear
  const queueB    = await getSimpleWOQueue(tecnicoClient, OP_B_ID)
  const queueBIds = queueB.map(w => w.id)

  queueB.length === 0
    ? pass('B-04c  Guard bloqueia consulta a OP_B (sem vínculo ativo) → []')
    : fail('B-04c  Guard deveria bloquear OP_B', JSON.stringify(queueBIds))

  section('S — Guard de vínculo ativo (perfil tecnico)')

  const sQ1 = await getSimpleWOQueue(tecnicoClient, OP_A_ID)
  sQ1.length > 0 && sQ1.some(w => w.id === woAId)
    ? pass('S-01  Perfil tecnico, op autorizada: guard passa → recebe WO')
    : fail('S-01  Perfil tecnico, op autorizada', JSON.stringify(sQ1.map(w => w.id)))

  const sQ2 = await getSimpleWOQueue(tecnicoClient, OP_B_ID)
  sQ2.length === 0
    ? pass('S-02  Perfil tecnico, op sem vínculo: guard retorna [] sem expor WOs')
    : fail('S-02  Guard deveria retornar []', JSON.stringify(sQ2.map(w => w.id)))
}

// ─── Cleanup — remove apenas registros criados nesta execução ─────────────────

async function cleanup({ woAId, woBId, techId, tecnicoId }) {
  section('CLEANUP — registros desta execução')

  // FK order: work_orders → cases → vehicles / operation_members → technicians → operations
  const steps = [
    () => [woAId, woBId].some(Boolean)
            ? svc.from('work_orders').delete().in('id', [woAId, woBId].filter(Boolean))
            : null,
    () => svc.from('cases').delete().in('id', [CASE_A_ID, CASE_B_ID]),
    () => svc.from('vehicles').delete().in('id', [VEHICLE_A_ID, VEHICLE_B_ID]),
    () => techId ? svc.from('operation_members').delete().eq('technician_id', techId) : null,
    () => techId ? svc.from('technicians').delete().eq('id', techId) : null,
    () => svc.from('operations').delete().in('id', [OP_A_ID, OP_B_ID]),
    () => tecnicoId ? svc.from('perfis').delete().eq('id', tecnicoId) : null,
    () => tecnicoId ? svc.auth.admin.deleteUser(tecnicoId) : null,
  ]

  for (const step of steps) {
    const result = await step()
    if (result?.error) console.warn('  ⚠️  cleanup aviso:', result.error.message)
  }

  console.log('  Registros desta run removidos.')
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  let ctx = {}
  try {
    ctx = await setup()
    await runTests(ctx)
  } finally {
    await cleanup(ctx)
  }

  console.log(`\n${'─'.repeat(48)}`)
  console.log(`  ${passed + failed} verificações — ✅ ${passed} aprovadas / ❌ ${failed} falhas`)
  console.log(`${'─'.repeat(48)}\n`)

  if (failed > 0) process.exit(1)
}

main().catch(e => { console.error('Erro inesperado:', e); process.exit(1) })
