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
 *
 * Os testes B-01 a B-06 exercem a lógica de filtro JS (normalizePlate) igual
 * à do componente MobileHomeSimples.tsx.
 * O teste B-04 verifica o isolamento a nível de banco via getSimpleWOQueue.
 *
 * Uso:
 *   node homolog/test_e019_wo_plate_search.mjs
 */

import { readFileSync }  from 'fs'
import { fileURLToPath } from 'url'
import { join, dirname } from 'path'
import { createClient }  from '@supabase/supabase-js'

const __filename = fileURLToPath(import.meta.url)
const __dirname  = dirname(__filename)
const envPath    = join(__dirname, '..', '.env.homolog')

// ─── Env ──────────────────────────────────────────────────────────────────────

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

if (url.includes('arikuodlfpjrtbwlxnvl')) {
  console.error('🚨 PARE: variável aponta para PRODUÇÃO! Abortando.')
  process.exit(1)
}
console.log(`\n🔗 ${url}\n   (confirmado: não é produção)\n`)

// ─── Clientes ─────────────────────────────────────────────────────────────────

const svc = createClient(url, serviceKey, {
  auth: { autoRefreshToken: false, persistSession: false },
})

const TS        = Date.now()
const TEST_PASS = `Hom@${TS}`.slice(0, 20)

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
    { id: uid, perfil, ativo: true, nome: `Test ${perfil} E019` },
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

// ─── Seed IDs ─────────────────────────────────────────────────────────────────

const CUSTOMER_ID = 'c0000000-0000-0000-0000-000000000001'  // seed 002

// Operações criadas por este teste
const OP_E019_A = 'e0190001-0000-0000-0000-000000000001'  // operação do técnico
const OP_E019_B = 'e0190002-0000-0000-0000-000000000001'  // outra operação

// Veículos com placas conhecidas
const VEHICLE_E019_A = 'd0190001-0000-0000-0000-000000000001'  // placa ABC-1234
const VEHICLE_E019_B = 'd0190002-0000-0000-0000-000000000002'  // placa XYZ-5678

// Cases e WOs
const CASE_E019_A  = 'f0190001-0000-0000-0000-000000000001'  // → OP_E019_A
const CASE_E019_B  = 'f0190002-0000-0000-0000-000000000002'  // → OP_E019_B

// ─── Setup ────────────────────────────────────────────────────────────────────

async function setup() {
  section('SETUP — Usuários e dados de teste E019')

  const tecnicoEmail = `tecnico_019_${TS}@test.dleon`
  const tecnicoId    = await createUser(tecnicoEmail, 'tecnico')

  // Técnico cadastrado
  const techId = `b0190000-0000-0000-${TS.toString().slice(-4)}-000000000001`
  await svc.from('technicians').upsert(
    { id: techId, name: 'Técnico E019', active: true, user_id: tecnicoId },
    { onConflict: 'id' }
  )

  // Operações
  await svc.from('operations').upsert([
    { id: OP_E019_A, name: 'Op E019-A (técnico)', status: 'active', tracking_mode: 'simple' },
    { id: OP_E019_B, name: 'Op E019-B (outra)',   status: 'active', tracking_mode: 'simple' },
  ], { onConflict: 'id' })

  // Vínculo técnico → OP_E019_A apenas (não OP_E019_B)
  await svc.from('operation_members').upsert(
    { technician_id: techId, operation_id: OP_E019_A, left_at: null },
    { onConflict: 'technician_id,operation_id' }
  )

  // Veículos
  await svc.from('vehicles').upsert([
    { id: VEHICLE_E019_A, make: 'Toyota', model: 'Corolla', year: 2022, plate: 'ABC-1234' },
    { id: VEHICLE_E019_B, make: 'Honda',  model: 'Civic',   year: 2021, plate: 'XYZ-5678' },
  ], { onConflict: 'id' })

  // Cases
  await svc.from('cases').upsert([
    { id: CASE_E019_A, case_number: 'E019-CASE-A', customer_id: CUSTOMER_ID,
      vehicle_id: VEHICLE_E019_A, operation_id: OP_E019_A, status: 'active' },
    { id: CASE_E019_B, case_number: 'E019-CASE-B', customer_id: CUSTOMER_ID,
      vehicle_id: VEHICLE_E019_B, operation_id: OP_E019_B, status: 'active' },
  ], { onConflict: 'id' })

  // Criar WOs
  const { data: woA, error: woAErr } = await svc
    .from('work_orders')
    .insert({ case_id: CASE_E019_A, tracking_mode: 'simple', qc_required: false })
    .select('id, wo_number')
    .single()
  if (woAErr) throw new Error('criar WO-A: ' + woAErr.message)

  const { data: woB, error: woBErr } = await svc
    .from('work_orders')
    .insert({ case_id: CASE_E019_B, tracking_mode: 'simple', qc_required: false })
    .select('id, wo_number')
    .single()
  if (woBErr) throw new Error('criar WO-B: ' + woBErr.message)

  console.log(`  Técnico: ${tecnicoEmail}`)
  console.log(`  WO-A: ${woA.wo_number} (placa ABC-1234, op E019-A)`)
  console.log(`  WO-B: ${woB.wo_number} (placa XYZ-5678, op E019-B)`)

  return { tecnicoEmail, tecnicoId, techId, woAId: woA.id, woBId: woB.id }
}

// ─── Simulação do getSimpleWOQueue (réplica para testes, COM guard) ───────────
//
// Replica o guard introduzido na versão com validação de vínculo ativo:
//   1. auth.getUser()           → usuário autenticado
//   2. technicians(user_id)     → técnico ativo
//   3. operation_members        → vínculo ativo (left_at IS NULL)
//   Se qualquer passo falhar → retorna [] sem consultar work_orders.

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

// ─── Testes ───────────────────────────────────────────────────────────────────

async function runTests({ tecnicoEmail, woAId, woBId }) {
  section('B — Busca por placa (lógica de filtro JS)')

  // Montar queue simulada como recebida pelo componente
  const fakeQueue = [
    { id: woAId, wo_number: 'WO-TEST-A', status: 'waiting', vehicle_plate: 'ABC-1234', customer_name: 'Cliente Teste' },
    // WO-B NÃO está na fila do técnico (outra operação) — confirmado em B-04
  ]

  // B-01: placa completa
  const r01 = filterByPlate(fakeQueue, 'ABC-1234')
  r01.length === 1 && r01[0].id === woAId
    ? pass('B-01  Placa completa "ABC-1234" encontra a OS')
    : fail('B-01  Placa completa "ABC-1234"', `resultado: ${JSON.stringify(r01)}`)

  // B-02: placa parcial (3 chars)
  const r02 = filterByPlate(fakeQueue, 'ABC')
  r02.length === 1 && r02[0].id === woAId
    ? pass('B-02  Placa parcial "ABC" encontra a OS')
    : fail('B-02  Placa parcial "ABC"', `resultado: ${JSON.stringify(r02)}`)

  // B-03: busca sem resultado
  const r03 = filterByPlate(fakeQueue, 'ZZZ')
  r03.length === 0
    ? pass('B-03  Placa inexistente "ZZZ" retorna array vazio')
    : fail('B-03  Placa inexistente "ZZZ"', `resultado: ${JSON.stringify(r03)}`)

  // B-05: com hífen vs sem hífen
  const r05a = filterByPlate(fakeQueue, 'ABC-1234')
  const r05b = filterByPlate(fakeQueue, 'ABC1234')
  r05a.length === 1 && r05b.length === 1 && r05a[0].id === r05b[0].id
    ? pass('B-05  "ABC-1234" e "ABC1234" encontram a mesma OS')
    : fail('B-05  Normalização hífen', `com: ${r05a.length}, sem: ${r05b.length}`)

  // B-06: maiúsculas vs minúsculas
  const r06a = filterByPlate(fakeQueue, 'abc-1234')
  const r06b = filterByPlate(fakeQueue, 'ABC-1234')
  r06a.length === 1 && r06b.length === 1 && r06a[0].id === r06b[0].id
    ? pass('B-06  Busca em minúsculas "abc-1234" encontra a OS')
    : fail('B-06  Normalização maiúsculas', `lower: ${r06a.length}, upper: ${r06b.length}`)

  section('B-04 — Isolamento: OS de outra operação não aparece na fila')

  // Autenticar técnico
  let tecnicoClient
  try {
    tecnicoClient = await signIn(tecnicoEmail)
  } catch (e) {
    fail('B-04  Login do técnico', e.message)
    return
  }

  // Fila da operação do técnico (OP_E019_A)
  const queueA = await getSimpleWOQueue(tecnicoClient, OP_E019_A)
  const queueAIds = queueA.map(w => w.id)

  // A WO da operação correta deve aparecer
  queueAIds.includes(woAId)
    ? pass('B-04a  WO da op do técnico aparece na fila (OP_E019_A)')
    : fail('B-04a  WO da op do técnico', `fila: ${JSON.stringify(queueAIds)}`)

  // A WO da outra operação NÃO deve aparecer
  !queueAIds.includes(woBId)
    ? pass('B-04b  WO de outra operação não aparece na fila (placa XYZ-5678 ausente)')
    : fail('B-04b  WO de outra op deveria estar fora da fila', `fila: ${JSON.stringify(queueAIds)}`)

  // Fila com técnico autenticado na OP_E019_B — guard bloqueia (sem vínculo)
  const queueB = await getSimpleWOQueue(tecnicoClient, OP_E019_B)
  const queueBIds = queueB.map(w => w.id)
  !queueBIds.includes(woAId)
    ? pass('B-04c  Guard bloqueia consulta a OP_E019_B (sem vínculo ativo)')
    : fail('B-04c  Guard deveria bloquear OP_E019_B', `queue B: ${JSON.stringify(queueBIds)}`)

  section('S — Guard de vínculo ativo em getSimpleWOQueue (perfil tecnico)')

  // S-01: técnico com perfil=tecnico consulta a operação autorizada → recebe WOs
  const sQueue1 = await getSimpleWOQueue(tecnicoClient, OP_E019_A)
  sQueue1.length > 0 && sQueue1.some(w => w.id === woAId)
    ? pass('S-01  Perfil tecnico, op autorizada: recebe a WO (guard passa)')
    : fail('S-01  Perfil tecnico, op autorizada', `fila: ${JSON.stringify(sQueue1.map(w=>w.id))}`)

  // S-02: técnico com perfil=tecnico consulta operação sem vínculo → [] (guard bloqueia)
  const sQueue2 = await getSimpleWOQueue(tecnicoClient, OP_E019_B)
  sQueue2.length === 0
    ? pass('S-02  Perfil tecnico, op sem vínculo: guard retorna [] sem expor WOs')
    : fail('S-02  Guard deveria retornar [] para OP sem vínculo', `fila: ${JSON.stringify(sQueue2.map(w=>w.id))}`)
}

// ─── Cleanup ──────────────────────────────────────────────────────────────────

async function cleanup(woAId, woBId) {
  section('CLEANUP')
  if (woAId) await svc.from('work_orders').delete().eq('id', woAId)
  if (woBId) await svc.from('work_orders').delete().eq('id', woBId)
  await svc.from('cases').delete().in('id', [CASE_E019_A, CASE_E019_B])
  await svc.from('vehicles').delete().in('id', [VEHICLE_E019_A, VEHICLE_E019_B])
  await svc.from('operation_members').delete().eq('operation_id', OP_E019_A)
  await svc.from('operations').delete().in('id', [OP_E019_A, OP_E019_B])
  console.log('  Dados de teste removidos.')
}

// ─── Main ─────────────────────────────────────────────────────────────────────

async function main() {
  const { tecnicoEmail, woAId, woBId } = await setup()

  try {
    await runTests({ tecnicoEmail, woAId, woBId })
  } finally {
    await cleanup(woAId, woBId)
  }

  console.log(`\n${'─'.repeat(48)}`)
  console.log(`  ${passed + failed} verificações — ✅ ${passed} aprovadas / ❌ ${failed} falhas`)
  console.log(`${'─'.repeat(48)}\n`)

  if (failed > 0) process.exit(1)
}

main().catch(e => { console.error('Erro inesperado:', e); process.exit(1) })
