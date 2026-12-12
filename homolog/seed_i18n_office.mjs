/**
 * seed_i18n_office.mjs — dados FICTÍCIOS (somente HOMOLOGAÇÃO) para testar o idioma do escritório.
 *
 * Cria: 1 admin ativo, 1 técnico ativo, 2 operações (detalhada e simples),
 *   OS A (modo detalhado, aguardando conferência, com painéis e checklist de QC),
 *   OS B (modo simples, aguardando conferência),
 *   orçamento rascunho com idioma salvo = inglês.
 * Grava os IDs/logins em homolog/seed_i18n_office.out.json (arquivo local, não commitar).
 *
 * Uso (na pasta dleon-erp, com o .env.homolog):  node homolog/seed_i18n_office.mjs
 */
import { createClient } from '@supabase/supabase-js'
import { readFileSync, writeFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'
import { randomBytes } from 'crypto'

const dir = dirname(fileURLToPath(import.meta.url))
const env = Object.fromEntries(
  readFileSync(resolve(dir, '../.env.homolog'), 'utf8').split('\n')
    .filter(l => l && !l.startsWith('#') && l.includes('='))
    .map(l => { const [k, ...v] = l.split('='); return [k.trim(), v.join('=').trim()] })
)
const URL = env.NEXT_PUBLIC_SUPABASE_URL
const KEY = env.SUPABASE_SERVICE_ROLE_KEY
if (!URL || !KEY) throw new Error('.env.homolog sem URL/SERVICE_ROLE')
if (URL.includes('arikuodlfpjrtbwlxnvl')) throw new Error('ABORTADO: este é o Supabase de PRODUÇÃO')
if (!URL.includes('krvqidwcmbuhivnjzslf')) throw new Error('ABORTADO: URL não é a de homologação conhecida')

const sb = createClient(URL, KEY, { auth: { persistSession: false, autoRefreshToken: false } })
// Senha de teste gerada a cada execução (nada fixo no código); vai só para o .out.json local.
const PASS = `Hm-${randomBytes(9).toString('base64url')}!1`
const TS = Date.now()
const must = (r, what) => { if (r.error) throw new Error(`${what}: ${r.error.message}`); return r.data }

async function user(email, perfil, nome) {
  const { data, error } = await sb.auth.admin.createUser({ email, password: PASS, email_confirm: true })
  if (error) throw new Error('createUser ' + email + ': ' + error.message)
  must(await sb.from('perfis').upsert({ id: data.user.id, perfil, ativo: true, nome }), 'perfis')
  return data.user.id
}

const adminEmail = `i18n-admin-${TS}@dleon-homolog.test`
const techEmail  = `i18n-tech-${TS}@dleon-homolog.test`
const adminId = await user(adminEmail, 'admin', 'Admin i18n')
const techUserId = await user(techEmail, 'tecnico', 'Técnico i18n')

const tech = must(await sb.from('technicians')
  .insert({ user_id: techUserId, name: 'Técnico i18n 田中', active: true, role: 'pdr_tech' }).select('id').single(), 'technician')

const customer = must(await sb.from('customers').insert({ name: 'Cliente i18n 山田商事', email: 'i18n@dleon-homolog.test' }).select('id').single(), 'customer')
const vehicle  = must(await sb.from('vehicles').insert({ make: 'Toyota', model: 'Prius i18n', year: 2021, plate: `I18N-${String(TS).slice(-4)}` }).select('id').single(), 'vehicle')

async function operation(name, mode) {
  const op = must(await sb.from('operations').insert({ name, status: 'active', tracking_mode: mode, qc_required: true }).select('id').single(), 'operation ' + name)
  must(await sb.from('operation_members').insert({ technician_id: tech.id, operation_id: op.id, primary_function: 'pdr_tech', joined_at: new Date().toISOString() }), 'member')
  return op.id
}
const opD = await operation(`I18N detalhada ${TS}`, 'detailed')
const opS = await operation(`I18N simples ${TS}`, 'simple')

async function wo(label, operationId, mode) {
  const c = must(await sb.from('cases').insert({ case_number: `I18N-${label}-${TS}`, customer_id: customer.id, vehicle_id: vehicle.id, operation_id: operationId, status: 'open' }).select('id').single(), 'case')
  const now = new Date().toISOString()
  const w = must(await sb.from('work_orders').insert({
    wo_number: `OS-I18N-${TS}-${label}`, case_id: c.id, status: 'waiting_qc', tracking_mode: mode, qc_required: true,
    responsible_technician_id: tech.id, items_snapshot: [], notes: 'Observação digitada: 左フェンダー確認 / conferir para-choque',
    started_at: new Date(Date.now() - 3600e3).toISOString(), finished_at: now, created_by: adminId,
  }).select('id').single(), 'work_order')
  must(await sb.from('work_order_technicians').insert({ work_order_id: w.id, technician_id: tech.id, role: 'lead', added_by: adminId }), 'wo tech')
  return { caseId: c.id, id: w.id }
}

// OS A — detalhada, com painéis concluídos e checklist de QC pendente
const A = await wo('A', opD, 'detailed')
must(await sb.from('work_order_items').insert([
  { work_order_id: A.id, part_id: 'hood',  part_label: 'Capô 🔧 ボンネット', dent_count: 3, unit_price: 5000, subtotal: 5000, sort_order: 0, status: 'completed', completed_at: new Date().toISOString() },
  { work_order_id: A.id, part_id: 'roof',  part_label: 'Teto ルーフ',        dent_count: 5, unit_price: 8000, subtotal: 8000, sort_order: 1, status: 'completed', completed_at: new Date().toISOString() },
]), 'items')
const qc = must(await sb.from('quality_checks').insert({ work_order_id: A.id, status: 'pending' }).select('id').single(), 'qc')
const CHECKS = ['visual_finish','reflection','waviness','tool_marks','alignment','disassembly','cleaning','final_photos','additional_damage','final_note']
must(await sb.from('quality_check_items').insert(CHECKS.map((k, i) => ({ quality_check_id: qc.id, check_key: k, result: 'pending', sort_order: i }))), 'qc items')
must(await sb.from('work_order_events').insert({ work_order_id: A.id, event_type: 'qc_submitted', user_id: adminId, payload: { mode: 'detailed' } }), 'event')

// OS B — simples, aguardando conferência
const B = await wo('B', opS, 'simple')
must(await sb.from('quality_checks').insert({ work_order_id: B.id, status: 'pending' }), 'qc simple')

// Orçamento rascunho com idioma salvo = inglês
const doc = must(await sb.from('documents').insert({
  doc_type: 'estimate', estimate_type: 'individual', doc_status: 'draft', approval_status: 'draft',
  doc_number: `EST-I18N-${TS}`, case_id: A.caseId, operation_id: opD, customer_id: customer.id, vehicle_id: vehicle.id,
  subtotal: 13000, tax_amount: 1300, total_amount: 14300, document_language: 'en',
}).select('id').single(), 'document')
must(await sb.from('document_items').insert({
  document_id: doc.id, part_id: 'hood', part_label: 'Capô', item_type: 'pdr_repair', section: 'pdr', damage_level: 'Leve',
  unit_price: 13000, quantity: 1, subtotal: 13000, original_price: 13000, source_type: 'mobile_estimate', sort_order: 0,
}), 'doc item')

const out = {
  baseUrl: 'http://127.0.0.1:3000',
  admin: { email: adminEmail, password: PASS }, tecnico: { email: techEmail, password: PASS },
  osDetalhada: `/work-orders/${A.id}`, osSimples: `/work-orders/${B.id}`, orcamento: `/estimativas/${doc.id}`,
  orcamentoIdiomaSalvo: 'en',
}
writeFileSync(resolve(dir, 'seed_i18n_office.out.json'), JSON.stringify(out, null, 2))
console.log('✅ Seed i18n criado em HOMOLOGAÇÃO. Detalhes em homolog/seed_i18n_office.out.json')
