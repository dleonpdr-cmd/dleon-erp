/**
 * test_e016_individual_pricing.mjs
 * Testes para a Etapa 016 — Avaliação individual sem preço pelo técnico.
 *
 * Uso:
 *   node homolog/test_e016_individual_pricing.mjs
 *
 * Requer:
 *   - Migration 016 aplicada em homologação (krvqidwcmbuhivnjzslf)
 *   - .env.homolog com SUPABASE_SERVICE_ROLE_KEY, NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY
 */

import { createClient } from '@supabase/supabase-js'
import { readFileSync } from 'fs'
import { resolve, dirname } from 'path'
import { fileURLToPath } from 'url'

const __dir = dirname(fileURLToPath(import.meta.url))

// ── Env ───────────────────────────────────────────────────────────────────────
function readEnv() {
  for (const name of ['../.env.homolog', '../.env.local']) {
    try {
      const raw = readFileSync(resolve(__dir, name), 'utf8')
      const env = {}
      for (const line of raw.split('\n')) {
        const m = line.match(/^([^=]+)=(.*)$/)
        if (m) env[m[1].trim()] = m[2].trim()
      }
      return env
    } catch {}
  }
  throw new Error('Arquivo .env.homolog não encontrado')
}

const env        = readEnv()
const URL        = env['NEXT_PUBLIC_SUPABASE_URL']
const ANON_KEY   = env['NEXT_PUBLIC_SUPABASE_ANON_KEY']
const SVC_KEY    = env['SUPABASE_SERVICE_ROLE_KEY']
const TEST_PASS  = 'Homolog@2024!'
const TS         = Date.now()

if (!URL || !ANON_KEY || !SVC_KEY) {
  console.error('Variáveis de ambiente faltando. Verifique .env.homolog')
  process.exit(1)
}

// ── Clientes ──────────────────────────────────────────────────────────────────
const sbAdmin = createClient(URL, SVC_KEY, {
  auth: { autoRefreshToken: false, persistSession: false },
})

async function signIn(email) {
  const c = createClient(URL, ANON_KEY, { auth: { autoRefreshToken: false, persistSession: false } })
  const { error } = await c.auth.signInWithPassword({ email, password: TEST_PASS })
  if (error) throw new Error('signIn ' + email + ': ' + error.message)
  return c
}

// ── Resultado ─────────────────────────────────────────────────────────────────
let pass = 0, fail = 0, skip = 0
const failures = []

function ok(id, desc)       { pass++; console.log(`  ✅ ${id}: ${desc}`) }
function ko(id, desc, det)  { fail++; failures.push({ id, desc, det }); console.log(`  ❌ ${id}: ${desc}`); if (det) console.log(`       ${det}`) }
function sk(id, desc, why)  { skip++; console.log(`  ⏭ ${id}: ${desc}${why ? ' — ' + why : ''}`) }

// ── Dados de teste ────────────────────────────────────────────────────────────
let emailAdmin, emailTech
let sbA, sbT          // clientes autenticados
let operationId, technicianId
let docId, docId2, docId3

// ── Setup: criar usuários e operação ─────────────────────────────────────────
async function setup() {
  emailAdmin = `e016-admin-${TS}@dleon-homolog.test`
  emailTech  = `e016-tech-${TS}@dleon-homolog.test`

  async function createUser(email, perfil) {
    const { data, error } = await sbAdmin.auth.admin.createUser({
      email, password: TEST_PASS, email_confirm: true,
    })
    if (error) throw new Error('createUser ' + email + ': ' + error.message)
    const uid = data.user.id
    // perfis: colunas corretas = id, perfil, ativo, nome (sem email/display_name)
    const { error: pe } = await sbAdmin.from('perfis').upsert({ id: uid, perfil, ativo: true, nome: perfil })
    if (pe) throw new Error('upsert perfil ' + email + ': ' + pe.message)
    return uid
  }

  const adminId = await createUser(emailAdmin, 'admin')
  const techId  = await createUser(emailTech,  'tecnico')

  // Operação
  const { data: op, error: opErr } = await sbAdmin
    .from('operations')
    .insert({ name: `Test016-${TS}`, status: 'active' })
    .select('id').single()
  if (opErr) throw new Error('insert operation: ' + opErr.message)
  operationId = op.id

  // Técnico (colunas: user_id, name, active, role)
  const { data: tech, error: tErr } = await sbAdmin
    .from('technicians')
    .insert({ user_id: techId, name: 'Tech016', active: true, role: 'pdr_tech' })
    .select('id').single()
  if (tErr) throw new Error('insert technician: ' + tErr.message)
  technicianId = tech.id

  // Vínculo ativo
  const { error: omErr } = await sbAdmin.from('operation_members').insert({
    technician_id: technicianId, operation_id: operationId,
    primary_function: 'pdr_tech', joined_at: new Date().toISOString(),
  })
  if (omErr) throw new Error('insert operation_member: ' + omErr.message)

  // Permissão individual estimate
  const { error: pErr } = await sbAdmin.from('technician_permissions').insert({
    technician_id: technicianId, permission: 'can_create_individual_estimate',
  })
  if (pErr) throw new Error('insert permission: ' + pErr.message)

  // Autenticar
  sbA = await signIn(emailAdmin)
  sbT = await signIn(emailTech)

  console.log(`  Setup OK — admin: ${emailAdmin.slice(0,30)}, tech: ${emailTech.slice(0,30)}`)
}

// ── Teardown ──────────────────────────────────────────────────────────────────
async function teardown() {
  // Limpar dados de teste
  for (const id of [docId, docId2, docId3].filter(Boolean)) {
    await sbAdmin.from('document_review_events').delete().eq('document_id', id)
    await sbAdmin.from('document_items').delete().eq('document_id', id)
    await sbAdmin.from('documents').delete().eq('id', id)
  }
  await sbAdmin.from('technician_permissions').delete().eq('technician_id', technicianId)
  await sbAdmin.from('operation_members').delete().eq('technician_id', technicianId)
  await sbAdmin.from('technicians').delete().eq('id', technicianId)
  await sbAdmin.from('operations').delete().eq('id', operationId)

  // Remover usuários auth
  for (const email of [emailAdmin, emailTech]) {
    const { data } = await sbAdmin.from('perfis').select('id').eq('email', email).single()
    if (data?.id) {
      await sbAdmin.from('perfis').delete().eq('id', data.id)
      await sbAdmin.auth.admin.deleteUser(data.id)
    }
  }
}

// ── Testes ────────────────────────────────────────────────────────────────────
async function runTests() {

  // ── T016-01: Schema — pricing_delegated existe em documents ───────────────
  {
    const { data, error } = await sbAdmin
      .from('documents')
      .select('pricing_delegated, vehicle_condition, vehicle_notes')
      .limit(1)
    if (!error) {
      ok('T016-01', 'Colunas pricing_delegated, vehicle_condition, vehicle_notes existem')
    } else {
      ko('T016-01', 'Colunas não encontradas em documents', error.message)
    }
  }

  // ── T016-02: Schema — dent_count e press_line em document_items ───────────
  {
    const { data, error } = await sbAdmin
      .from('document_items')
      .select('dent_count, press_line')
      .limit(1)
    if (!error) {
      ok('T016-02', 'Colunas dent_count e press_line existem em document_items')
    } else {
      ko('T016-02', 'Colunas não encontradas em document_items', error.message)
    }
  }

  // ── T016-03: Criar documento pricing_delegated=true (admin via service) ───
  {
    const { data: doc, error } = await sbAdmin
      .from('documents')
      .insert({
        doc_type: 'estimate', estimate_type: 'individual',
        doc_status: 'draft', approval_status: 'draft',
        operation_id: operationId, pricing_delegated: true, total_amount: 0,
      })
      .select('id').single()

    if (error) {
      ko('T016-03', 'Criar doc pricing_delegated=true', error.message)
    } else {
      docId = doc.id
      ok('T016-03', `Doc ${docId.slice(0,8)}… criado com pricing_delegated=true`)
    }
  }
  if (!docId) return

  // ── T016-04: save_panel_for_review sem preço — tech autenticado ───────────
  {
    const { error } = await sbT.rpc('save_panel_for_review', {
      p_document_id: docId, p_part_id: 'hood', p_part_label: 'Capô',
      p_state: 'light', p_damage_level: 'Leve', p_dent_count: 5, p_press_line: false,
    })
    if (error) {
      ko('T016-04', 'save_panel_for_review sem preço (dent_count=5)', error.message)
    } else {
      const { data: item } = await sbAdmin
        .from('document_items')
        .select('unit_price, dent_count, press_line')
        .eq('document_id', docId).eq('part_id', 'hood').single()
      if (item?.unit_price === null && item?.dent_count === 5) {
        ok('T016-04', 'hood: unit_price=NULL, dent_count=5 ✓')
      } else {
        ko('T016-04', 'Valores inesperados', JSON.stringify(item))
      }
    }
  }

  // ── T016-05: save_panel_for_review com press_line=true ────────────────────
  {
    const { error } = await sbT.rpc('save_panel_for_review', {
      p_document_id: docId, p_part_id: 'roof', p_part_label: 'Teto',
      p_state: 'severe', p_damage_level: 'Médio', p_dent_count: 12, p_press_line: true,
    })
    if (error) {
      ko('T016-05', 'save_panel_for_review press_line=true', error.message)
    } else {
      const { data: item } = await sbAdmin
        .from('document_items')
        .select('press_line, dent_count, unit_price')
        .eq('document_id', docId).eq('part_id', 'roof').single()
      if (item?.press_line === true && item?.dent_count === 12 && item?.unit_price === null) {
        ok('T016-05', 'teto: press_line=true, dent_count=12, unit_price=NULL ✓')
      } else {
        ko('T016-05', 'Valores inesperados', JSON.stringify(item))
      }
    }
  }

  // ── T016-06: submit_estimate COM vehicle_condition ─────────────────────────
  {
    const { error } = await sbT.rpc('submit_estimate', {
      p_document_id: docId, p_expected_version: 0,
      p_vehicle_condition: 'bom', p_vehicle_notes: null,
    })
    if (error) {
      ko('T016-06', 'submit_estimate com vehicle_condition=bom', error.message)
    } else {
      const { data: doc } = await sbAdmin
        .from('documents')
        .select('approval_status, vehicle_condition')
        .eq('id', docId).single()
      if (doc?.approval_status === 'submitted' && doc?.vehicle_condition === 'bom') {
        ok('T016-06', 'submitted + vehicle_condition=bom ✓')
      } else {
        ko('T016-06', 'Estado inesperado', JSON.stringify(doc))
      }
    }
  }

  // ── T016-07: submit_estimate SEM vehicle_condition → deve falhar ───────────
  {
    const { data: doc2tmp, error: e2 } = await sbAdmin
      .from('documents')
      .insert({
        doc_type: 'estimate', estimate_type: 'individual',
        doc_status: 'draft', approval_status: 'draft',
        operation_id: operationId, pricing_delegated: true, total_amount: 0,
      })
      .select('id').single()

    if (doc2tmp) {
      docId2 = doc2tmp.id
      await sbT.rpc('save_panel_for_review', {
        p_document_id: docId2, p_part_id: 'ld', p_part_label: 'Porta esq.',
        p_state: 'light', p_damage_level: 'Leve', p_dent_count: 2, p_press_line: false,
      })
      const { error } = await sbT.rpc('submit_estimate', {
        p_document_id: docId2, p_expected_version: 0,
        // sem vehicle_condition
      })
      if (error) {
        ok('T016-07', `submit sem vehicle_condition → erro esperado: "${error.message.slice(0,55)}" ✓`)
      } else {
        ko('T016-07', 'Deveria ter falhado sem vehicle_condition')
      }
    } else {
      sk('T016-07', 'Não foi possível criar doc2', e2?.message)
    }
  }

  // ── T016-08: process_estimate_review bloqueia approved de submitted (pricing_delegated) ──
  {
    const { data: curDoc } = await sbAdmin.from('documents').select('submission_version').eq('id', docId).single()
    const ver = curDoc?.submission_version ?? 0
    const { error } = await sbA.rpc('process_estimate_review', {
      p_document_id: docId, p_action: 'approved', p_expected_version: ver, p_note: null,
    })
    if (error) {
      ok('T016-08', `approved bloqueado de submitted (pricing_delegated): "${error.message.slice(0,55)}" ✓`)
    } else {
      ko('T016-08', 'Deveria ter bloqueado approved de submitted para pricing_delegated')
    }
  }

  // ── T016-09: start_pricing (submitted → pricing_pending) ──────────────────
  {
    const { error } = await sbA.rpc('start_pricing', { p_document_id: docId })
    if (error) {
      ko('T016-09', 'start_pricing', error.message)
    } else {
      const { data: doc } = await sbAdmin.from('documents').select('approval_status').eq('id', docId).single()
      if (doc?.approval_status === 'pricing_pending') {
        ok('T016-09', 'submitted → pricing_pending ✓')
      } else {
        ko('T016-09', 'Estado inesperado', doc?.approval_status)
      }
    }
  }

  // ── T016-10: set_item_price — NÃO multiplica por dent_count ───────────────
  {
    const { error } = await sbA.rpc('set_item_price', {
      p_document_id: docId, p_part_id: 'hood', p_price: 15000,
    })
    if (error) {
      ko('T016-10', 'set_item_price ¥15.000 para hood', error.message)
    } else {
      const { data: item } = await sbAdmin
        .from('document_items')
        .select('unit_price, subtotal')
        .eq('document_id', docId).eq('part_id', 'hood').single()
      // subtotal deve ser 15000 (não 15000 × 5 dents = 75000)
      if (item?.unit_price === 15000 && item?.subtotal === 15000) {
        ok('T016-10', 'hood: unit_price=15000, subtotal=15000 (não × dent_count=5) ✓')
      } else {
        ko('T016-10', 'Valores inesperados', JSON.stringify(item))
      }
    }
  }

  // ── T016-11: confirm_estimate_pricing falha com NULL restante ─────────────
  {
    const { data: curDoc } = await sbAdmin.from('documents').select('submission_version').eq('id', docId).single()
    const { error } = await sbA.rpc('confirm_estimate_pricing', {
      p_document_id: docId, p_expected_version: curDoc?.submission_version ?? 0,
    })
    if (error) {
      ok('T016-11', `confirm recusa com roof NULL: "${error.message.slice(0,60)}" ✓`)
    } else {
      ko('T016-11', 'Deveria ter falhado com NULL em roof')
    }
  }

  // ── T016-12: set_item_price ¥0 (isento) ───────────────────────────────────
  {
    const { error } = await sbA.rpc('set_item_price', {
      p_document_id: docId, p_part_id: 'roof', p_price: 0,
    })
    if (error) {
      ko('T016-12', 'set_item_price ¥0 (isento)', error.message)
    } else {
      const { data: item } = await sbAdmin
        .from('document_items')
        .select('unit_price, subtotal')
        .eq('document_id', docId).eq('part_id', 'roof').single()
      if (item?.unit_price === 0 && item?.subtotal === 0) {
        ok('T016-12', 'roof isento: unit_price=0, subtotal=0 ✓')
      } else {
        ko('T016-12', 'Valores inesperados', JSON.stringify(item))
      }
    }
  }

  // ── T016-13: confirm_estimate_pricing → approved ──────────────────────────
  {
    const { data: curDoc } = await sbAdmin.from('documents').select('submission_version').eq('id', docId).single()
    const { error } = await sbA.rpc('confirm_estimate_pricing', {
      p_document_id: docId, p_expected_version: curDoc?.submission_version ?? 0,
    })
    if (error) {
      ko('T016-13', 'confirm_estimate_pricing (todos com preço)', error.message)
    } else {
      const { data: doc } = await sbAdmin
        .from('documents')
        .select('approval_status, total_amount')
        .eq('id', docId).single()
      if (doc?.approval_status === 'approved') {
        ok('T016-13', `pricing_pending → approved, total=¥${Number(doc.total_amount).toLocaleString('ja-JP')} ✓`)
      } else {
        ko('T016-13', 'Estado inesperado', JSON.stringify(doc))
      }
    }
  }

  // ── T016-14: Devolução durante pricing_pending ────────────────────────────
  {
    const { data: d3tmp } = await sbAdmin
      .from('documents')
      .insert({
        doc_type: 'estimate', estimate_type: 'individual',
        doc_status: 'draft', approval_status: 'draft',
        operation_id: operationId, pricing_delegated: true, total_amount: 0,
      })
      .select('id').single()

    if (d3tmp) {
      docId3 = d3tmp.id
      await sbT.rpc('save_panel_for_review', {
        p_document_id: docId3, p_part_id: 'ld', p_part_label: 'Porta esq.',
        p_state: 'light', p_damage_level: 'Leve', p_dent_count: 3, p_press_line: false,
      })
      await sbT.rpc('submit_estimate', {
        p_document_id: docId3, p_expected_version: 0,
        p_vehicle_condition: 'regular',
      })
      await sbA.rpc('start_pricing', { p_document_id: docId3 })

      const { data: cur3 } = await sbAdmin.from('documents').select('submission_version').eq('id', docId3).single()
      const { error } = await sbA.rpc('process_estimate_review', {
        p_document_id: docId3, p_action: 'returned',
        p_expected_version: cur3?.submission_version ?? 0,
        p_note: 'Falta informação sobre dano no teto',
      })
      if (error) {
        ko('T016-14', 'Devolução de pricing_pending', error.message)
      } else {
        const { data: d3 } = await sbAdmin.from('documents').select('approval_status').eq('id', docId3).single()
        if (d3?.approval_status === 'revision_requested') {
          ok('T016-14', 'pricing_pending → revision_requested (devolvido) ✓')
        } else {
          ko('T016-14', 'Estado inesperado', d3?.approval_status)
        }
      }
    } else {
      sk('T016-14', 'Não foi possível criar doc3')
    }
  }

  // ── T016-15: Legado — pricing_delegated=false preserva preço ──────────────
  {
    const { data: legDoc } = await sbAdmin
      .from('documents')
      .insert({
        doc_type: 'estimate', estimate_type: 'individual',
        doc_status: 'draft', approval_status: 'draft',
        operation_id: operationId, pricing_delegated: false, total_amount: 0,
      })
      .select('id').single()

    if (legDoc) {
      const { error } = await sbT.rpc('save_panel_for_review', {
        p_document_id: legDoc.id, p_part_id: 'hood', p_part_label: 'Capô',
        p_state: 'light', p_damage_level: 'Leve', p_price: 20000,
        p_dent_count: 0, p_press_line: false,
      })
      if (error) {
        ko('T016-15', 'Legado: save_panel_for_review com preço', error.message)
      } else {
        const { data: item } = await sbAdmin
          .from('document_items')
          .select('unit_price')
          .eq('document_id', legDoc.id).eq('part_id', 'hood').single()
        if (item?.unit_price === 20000) {
          ok('T016-15', 'Legado: pricing_delegated=false preserva ¥20.000 ✓')
        } else {
          ko('T016-15', 'Legado: preço inesperado', JSON.stringify(item))
        }
      }
      await sbAdmin.from('document_items').delete().eq('document_id', legDoc.id)
      await sbAdmin.from('documents').delete().eq('id', legDoc.id)
    } else {
      sk('T016-15', 'Não foi possível criar legDoc')
    }
  }

  // ── T016-16: Doc aprovado (¥0 isento) → emissão permitida ────────────────
  {
    const { data: mainDoc } = await sbAdmin
      .from('documents')
      .select('approval_status, total_amount')
      .eq('id', docId).single()

    if (mainDoc?.approval_status === 'approved') {
      ok('T016-16', `Doc aprovado, total=¥${Number(mainDoc.total_amount).toLocaleString('ja-JP')} — emissão permitida ✓`)
    } else {
      ko('T016-16', 'Doc principal não está approved', mainDoc?.approval_status)
    }
  }

  // ── T016-17: Auditoria — price_modified_by e price_modified_at gravados ───
  {
    const { data: item } = await sbAdmin
      .from('document_items')
      .select('unit_price, price_modified_by, price_modified_at')
      .eq('document_id', docId)
      .eq('part_id', 'hood')
      .single()

    if (item?.price_modified_by && item?.price_modified_at) {
      ok('T016-17', `Auditoria: price_modified_by=${item.price_modified_by.slice(0,8)}…, price_modified_at gravado ✓`)
    } else {
      ko('T016-17', 'Auditoria de preço não gravada', JSON.stringify(item))
    }
  }

  // ── T016-18: Devolução + reenvio — painel alterado volta a NULL ───────────
  // Usa docId3 (já devolvido em T016-14 para revision_requested)
  {
    if (docId3) {
      // Tech altera painel 'ld' (delete+insert → preço NULL)
      await sbT.rpc('save_panel_for_review', {
        p_document_id: docId3, p_part_id: 'ld', p_part_label: 'Porta esq.',
        p_state: 'severe', p_damage_level: 'Grave', p_dent_count: 8, p_press_line: true,
      })
      // Adiciona painel novo 'hood' (também NULL)
      await sbT.rpc('save_panel_for_review', {
        p_document_id: docId3, p_part_id: 'hood', p_part_label: 'Capô',
        p_state: 'light', p_damage_level: 'Leve', p_dent_count: 2, p_press_line: false,
      })

      const { data: cur3 } = await sbAdmin.from('documents').select('submission_version').eq('id', docId3).single()
      // Reenvio
      const { error: reErr } = await sbT.rpc('submit_estimate', {
        p_document_id: docId3, p_expected_version: cur3?.submission_version ?? 0,
        p_vehicle_condition: 'bom',
      })
      if (reErr) {
        ko('T016-18', 'Reenvio após devolução', reErr.message)
      } else {
        // Verificar que o painel alterado tem unit_price NULL
        const { data: itemLd } = await sbAdmin
          .from('document_items')
          .select('unit_price, dent_count, damage_level')
          .eq('document_id', docId3).eq('part_id', 'ld').single()
        if (itemLd?.unit_price === null && itemLd?.dent_count === 8) {
          ok('T016-18', 'Painel alterado após reenvio: unit_price=NULL (volta a "A definir") ✓')
        } else {
          ko('T016-18', 'Painel alterado deveria ter unit_price=NULL', JSON.stringify(itemLd))
        }
      }
    } else {
      sk('T016-18', 'docId3 não disponível')
    }
  }

  // ── T016-19: Reconfirmação obrigatória mesmo com preço anterior ───────────
  // Admin inicia precificação, define preços, confirma na nova versão
  {
    if (docId3) {
      // start_pricing
      await sbA.rpc('start_pricing', { p_document_id: docId3 })

      // Definir preços de ambos os painéis
      await sbA.rpc('set_item_price', { p_document_id: docId3, p_part_id: 'ld',   p_price: 25000 })
      await sbA.rpc('set_item_price', { p_document_id: docId3, p_part_id: 'hood', p_price: 8000  })

      const { data: cur3 } = await sbAdmin.from('documents').select('submission_version').eq('id', docId3).single()
      const { error } = await sbA.rpc('confirm_estimate_pricing', {
        p_document_id: docId3, p_expected_version: cur3?.submission_version ?? 0,
      })
      if (error) {
        ko('T016-19', 'Confirmação após reenvio', error.message)
      } else {
        const { data: d3 } = await sbAdmin
          .from('documents')
          .select('approval_status, total_amount')
          .eq('id', docId3).single()
        if (d3?.approval_status === 'approved' && Number(d3.total_amount) > 0) {
          ok('T016-19', `Reconfirmação OK: approved, total=¥${Number(d3.total_amount).toLocaleString('ja-JP')} ✓`)
        } else {
          ko('T016-19', 'Estado inesperado após reconfirmação', JSON.stringify(d3))
        }
      }
    } else {
      sk('T016-19', 'docId3 não disponível')
    }
  }
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function run() {
  console.log('\n📋 Etapa 016 — Avaliação individual sem preço\n')
  console.log(`  Supabase: ${URL}\n`)

  try {
    await setup()
    console.log('')
    await runTests()
  } finally {
    console.log('\n  Limpando dados de teste…')
    try { await teardown() } catch (e) { console.warn('  Aviso teardown:', e.message) }
  }

  console.log('\n─────────────────────────────────────────')
  console.log(`  ✅ Passou: ${pass}`)
  console.log(`  ❌ Falhou: ${fail}`)
  console.log(`  ⏭ Pulado: ${skip}`)
  console.log('─────────────────────────────────────────\n')

  if (fail > 0) {
    console.log('Falhas:')
    for (const r of failures) {
      console.log(`  ${r.id}: ${r.desc}`)
      if (r.det) console.log(`         ${r.det}`)
    }
    process.exit(1)
  } else {
    console.log('🎉 Todos os testes passaram!\n')
  }
}

run().catch(e => { console.error('Erro fatal:', e.message); process.exit(1) })
