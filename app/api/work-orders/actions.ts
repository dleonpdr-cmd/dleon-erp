'use server'

import { createSupabaseServerClient } from '@/lib/supabase/server'
import { createServerClient } from '@supabase/ssr'
import { revalidatePath } from 'next/cache'
import { QC_CHECKS } from './constants'
import { getUsuarioPerfil } from '@/lib/auth'
import { catalogPartName } from '@/lib/estimate-language'
import { isSimpleQCReturnReason, simpleQCReturnNoteLimit, type SimpleQCReturn } from '@/lib/simple-qc-return'

// ─── Types ────────────────────────────────────────────────────────────────────

export type WOStatus =
  | 'waiting' | 'in_progress' | 'paused' | 'waiting_qc'
  | 'qc_rejected' | 'completed' | 'ready_to_invoice' | 'invoiced' | 'cancelled'

export type TrackingMode = 'detailed' | 'simple'

export type ItemStatus = 'pending' | 'in_progress' | 'completed' | 'issue'

export type WorkOrderItem = {
  id: string
  work_order_id: string
  source_item_id: string | null
  part_id: string
  part_label: string
  dent_count: number
  unit_price: number
  subtotal: number
  sort_order: number
  status: ItemStatus
  notes: string | null
  completed_at: string | null
}

export type WorkOrderTechnician = {
  id: string
  work_order_id: string
  technician_id: string
  role: 'lead' | 'assistant'
  added_at: string
  removed_at: string | null
  technicians: { id: string; name: string; role: string | null } | null
}

export type WorkOrderPause = {
  id: string
  reason: string
  reason_notes: string | null
  started_at: string
  ended_at: string | null
}

export type WorkOrderEvent = {
  id: string
  event_type: string
  user_id: string | null
  payload: any
  created_at: string
}

export type QualityCheck = {
  id: string
  status: 'pending' | 'approved' | 'rejected'
  reviewer_id: string | null
  reviewed_at: string | null
  notes: string | null
  rejection_reason: string | null
  items: { check_key: string; result: string; notes: string | null; sort_order: number }[]
}

export type WorkOrder = {
  id: string
  wo_number: string
  case_id: string
  document_id: string | null
  status: WOStatus
  tracking_mode: TrackingMode
  qc_required: boolean
  fatura_id: string | null
  responsible_technician_id: string | null
  items_snapshot: any
  notes: string | null
  notes_client: string | null
  notes_qc: string | null
  started_at: string | null
  finished_at: string | null
  qc_approved_at: string | null
  ready_to_invoice_at: string | null
  invoice_document_id: string | null
  created_at: string
  updated_at: string
  // joined
  items: WorkOrderItem[]
  technicians: WorkOrderTechnician[]
  pauses: WorkOrderPause[]
  events: WorkOrderEvent[]
  quality_check: QualityCheck | null
  // case data
  case: {
    case_number: string
    total_amount: number
    customer: { name: string; phone: string | null }
    vehicle: { make: string; model: string; year: number; plate: string }
  } | null
  responsible: { id: string; name: string } | null
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

async function logEvent(
  supabase: any,
  workOrderId: string,
  eventType: string,
  userId: string,
  payload: object = {}
) {
  await supabase.from('work_order_events').insert({
    work_order_id: workOrderId,
    event_type: eventType,
    user_id: userId,
    payload,
  })
}

function computeWorkedMinutes(
  startedAt: string | null,
  finishedAt: string | null,
  pauses: WorkOrderPause[]
): number {
  if (!startedAt) return 0
  const end = finishedAt ? new Date(finishedAt) : new Date()
  const total = (end.getTime() - new Date(startedAt).getTime()) / 60000
  const pausedMin = pauses.reduce((acc, p) => {
    const ps = new Date(p.started_at).getTime()
    const pe = p.ended_at ? new Date(p.ended_at).getTime() : Date.now()
    return acc + (pe - ps) / 60000
  }, 0)
  return Math.max(0, Math.round(total - pausedMin))
}


// ─── getWorkOrder ─────────────────────────────────────────────────────────────

export async function getWorkOrder(workOrderId: string): Promise<WorkOrder | null> {
  const supabase = await createSupabaseServerClient()

  const { data: wo } = await supabase
    .from('work_orders')
    .select(`
      *,
      cases!inner(case_number, total_amount,
        customers(name, phone),
        vehicles(make, model, year, plate)
      )
    `)
    .eq('id', workOrderId)
    .single()

  if (!wo) return null

  const [itemsRes, techsRes, pausesRes, eventsRes, qcRes, responsibleRes] = await Promise.all([
    supabase.from('work_order_items').select('*').eq('work_order_id', workOrderId).order('sort_order'),
    supabase.from('work_order_technicians').select('*, technicians(id, name, role)').eq('work_order_id', workOrderId).is('removed_at', null),
    supabase.from('work_order_pauses').select('*').eq('work_order_id', workOrderId).order('started_at'),
    supabase.from('work_order_events').select('*').eq('work_order_id', workOrderId).order('created_at'),
    supabase.from('quality_checks').select('*, quality_check_items(*)').eq('work_order_id', workOrderId).order('created_at', { ascending: false }).limit(1),
    wo.responsible_technician_id
      ? supabase.from('technicians').select('id, name').eq('id', wo.responsible_technician_id).single()
      : Promise.resolve({ data: null }),
  ])

  const qc = qcRes.data?.[0] ?? null

  return {
    ...wo,
    items: itemsRes.data ?? [],
    technicians: techsRes.data ?? [],
    pauses: pausesRes.data ?? [],
    events: eventsRes.data ?? [],
    quality_check: qc ? { ...qc, items: qc.quality_check_items ?? [] } : null,
    case: wo.cases ? {
      case_number: wo.cases.case_number,
      total_amount: Number(wo.cases.total_amount),
      customer: wo.cases.customers,
      vehicle: wo.cases.vehicles,
    } : null,
    responsible: responsibleRes.data ?? null,
  }
}

// ─── getWorkOrderByCaseId ─────────────────────────────────────────────────────

export async function getWorkOrderByCaseId(caseId: string) {
  const supabase = await createSupabaseServerClient()
  const { data } = await supabase
    .from('work_orders')
    .select('id, wo_number, status, started_at, responsible_technician_id')
    .eq('case_id', caseId)
    .single()
  return data ?? null
}

// ─── listWorkOrders ───────────────────────────────────────────────────────────

export async function listWorkOrders(filters?: {
  status?: string
  technician_id?: string
}) {
  const supabase = await createSupabaseServerClient()

  let q = supabase
    .from('v_work_orders')
    .select('*')
    .order('created_at', { ascending: false })

  if (filters?.status)       q = q.eq('status', filters.status)
  if (filters?.technician_id) q = q.eq('responsible_technician_id', filters.technician_id)

  const { data } = await q
  return data ?? []
}

// ─── createWorkOrder ──────────────────────────────────────────────────────────

export async function createWorkOrder(
  caseId: string,
  payload: {
    documentId?: string
    responsibleTechnicianId?: string
    notes?: string
    /** Com orçamento: ids dos itens do orçamento que entram nesta OS (omitido = todos). */
    itemIds?: string[]
    /** Sem orçamento: peças escolhidas do catálogo; preço opcional (vazio = "A definir"). */
    customItems?: { partId: string; dentCount: number; unitPrice?: number | null }[]
  }
): Promise<{ id: string | null; error: string | null }> {
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { id: null, error: 'Não autenticado' }

  // Validar peças escolhidas sem orçamento (nome vem do catálogo; nada digitado é gravado como id)
  let customItems: any[] = []
  if (!payload.documentId && payload.customItems) {
    if (payload.customItems.length === 0) return { id: null, error: 'Selecione ao menos uma peça' }
    const seen = new Set<string>()
    for (const ci of payload.customItems) {
      const label = catalogPartName(ci.partId, 'ja')
      if (!label || seen.has(ci.partId)) return { id: null, error: 'Peça inválida ou repetida' }
      seen.add(ci.partId)
      if (!Number.isInteger(ci.dentCount) || ci.dentCount < 1 || ci.dentCount > 999) {
        return { id: null, error: 'Informe a quantidade de amassados (1 a 999)' }
      }
      const price = ci.unitPrice == null ? null : ci.unitPrice
      if (price !== null && (!Number.isFinite(price) || price < 0 || price > 10_000_000)) {
        return { id: null, error: 'Preço inválido' }
      }
      customItems.push({
        part_id: ci.partId, part_label: label, dent_count: ci.dentCount,
        unit_price: Math.round(price ?? 0), subtotal: Math.round(price ?? 0),
        section: 'pdr', item_type: 'pdr_repair',
        // Preço em branco ≠ zero: a coluna é NOT NULL, então o "A definir" fica marcado no snapshot
        ...(price === null ? { price_tbd: true } : {}),
      })
    }
  }

  // Verificar que não existe OS já
  const { data: existing } = await supabase
    .from('work_orders')
    .select('id')
    .eq('case_id', caseId)
    .not('status', 'eq', 'cancelled')
    .single()
  if (existing) return { id: null, error: 'Já existe uma OS para este caso' }

  // Gerar número da OS
  const { count } = await supabase
    .from('work_orders')
    .select('*', { count: 'exact', head: true })
  const year = new Date().getFullYear()
  const seq  = String((count ?? 0) + 1).padStart(6, '0')
  const woNumber = `OS-${year}-${seq}`

  // Buscar configuração de modo da operação associada ao caso
  let trackingMode: TrackingMode = 'detailed'
  let qcRequired = true
  const { data: caseData } = await supabase
    .from('cases')
    .select('operation_id')
    .eq('id', caseId)
    .single()
  if (caseData?.operation_id) {
    const { data: op } = await supabase
      .from('operations')
      .select('tracking_mode, qc_required')
      .eq('id', caseData.operation_id)
      .single()
    if (op) {
      trackingMode = (op.tracking_mode ?? 'detailed') as TrackingMode
      qcRequired   = op.qc_required ?? true
    }
  }

  // Buscar itens do documento aprovado para snapshot
  let itemsSnapshot: any[] = customItems
  if (payload.documentId) {
    // O orçamento precisa ser deste caso
    const { data: doc } = await supabase
      .from('documents')
      .select('id')
      .eq('id', payload.documentId)
      .eq('case_id', caseId)
      .maybeSingle()
    if (!doc) return { id: null, error: 'Orçamento não pertence a este caso' }

    const { data: docItems } = await supabase
      .from('document_items')
      .select('*')
      .eq('document_id', payload.documentId)
      .order('sort_order')
    itemsSnapshot = docItems ?? []
    if (payload.itemIds) {
      const chosen = new Set(payload.itemIds)
      itemsSnapshot = itemsSnapshot.filter((it: any) => chosen.has(it.id))
      const hasPdr = itemsSnapshot.some((it: any) => it.section === 'pdr' || it.item_type === 'pdr_repair')
      if (!hasPdr) return { id: null, error: 'Selecione ao menos uma peça' }
    }
  }

  // Criar OS
  const { data: wo, error } = await supabase
    .from('work_orders')
    .insert({
      wo_number:                  woNumber,
      case_id:                    caseId,
      document_id:                payload.documentId ?? null,
      status:                     'waiting',
      tracking_mode:              trackingMode,
      qc_required:                qcRequired,
      responsible_technician_id:  payload.responsibleTechnicianId ?? null,
      items_snapshot:             itemsSnapshot,
      notes:                      payload.notes ?? null,
      created_by:                 user.id,
    })
    .select('id')
    .single()

  if (error || !wo) return { id: null, error: error?.message ?? 'Erro ao criar OS' }

  // Criar work_order_items a partir do snapshot (modo detalhado)
  // No modo simples, itens são criados mas o técnico não os marca individualmente
  if (itemsSnapshot.length > 0) {
    const items = itemsSnapshot
      .filter((it: any) => it.section === 'pdr' || it.item_type === 'pdr_repair')
      .map((it: any, i: number) => ({
        work_order_id:  wo.id,
        source_item_id: it.id ?? null,
        part_id:        it.part_id ?? '',
        part_label:     it.part_label ?? it.part_id ?? '',
        dent_count:     it.dent_count ?? 0,
        unit_price:     Number(it.unit_price ?? 0),
        subtotal:       Number(it.subtotal ?? 0),
        sort_order:     i,
        status:         'pending',
      }))
    if (items.length > 0) {
      await supabase.from('work_order_items').insert(items)
    }
  }

  // Adicionar técnico responsável como lead
  if (payload.responsibleTechnicianId) {
    await supabase.from('work_order_technicians').insert({
      work_order_id: wo.id,
      technician_id: payload.responsibleTechnicianId,
      role: 'lead',
      added_by: user.id,
    })
  }

  await logEvent(supabase, wo.id, 'created', user.id, {
    wo_number: woNumber,
    case_id: caseId,
    tracking_mode: trackingMode,
    qc_required: qcRequired,
  })

  revalidatePath(`/cases/${caseId}`)
  revalidatePath('/work-orders')
  return { id: wo.id, error: null }
}

// ─── getSimpleWOQueue ─────────────────────────────────────────────────────────
// Retorna WOs não-terminais de uma operação (modo simples — sem checklist).
// Usa cases.operation_id como elo entre work_orders e operações.

export type SimpleWOQueueItem = {
  id: string
  wo_number: string
  status: string
  tracking_mode: string
  qc_required: boolean
  case_number: string
  customer_name: string
  vehicle_make: string
  vehicle_model: string
  vehicle_year: number
  vehicle_plate: string
}

export async function getSimpleWOQueue(operationId: string): Promise<SimpleWOQueueItem[]> {
  const supabase = await createSupabaseServerClient()

  // ── Guard: técnico autenticado com vínculo ativo nesta operação ────────────
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return []

  const { data: tech } = await supabase
    .from('technicians')
    .select('id')
    .eq('user_id', user.id)
    .eq('active', true)
    .maybeSingle()
  if (!tech) return []

  const { data: member } = await supabase
    .from('operation_members')
    .select('technician_id')
    .eq('technician_id', tech.id)
    .eq('operation_id', operationId)
    .is('left_at', null)
    .maybeSingle()
  if (!member) return []
  // ── /Guard ──────────────────────────────────────────────────────────────────

  const { data } = await supabase
    .from('work_orders')
    .select(`
      id, wo_number, status, tracking_mode, qc_required,
      cases!inner(case_number, operation_id, customers(name), vehicles(make, model, year, plate))
    `)
    .eq('cases.operation_id', operationId)
    .not('status', 'in', '("completed","ready_to_invoice","invoiced","cancelled")')
    .order('created_at')

  return (data ?? []).map((wo: any) => ({
    id:            wo.id,
    wo_number:     wo.wo_number,
    status:        wo.status,
    tracking_mode: wo.tracking_mode,
    qc_required:   wo.qc_required,
    case_number:   wo.cases?.case_number ?? '',
    customer_name: wo.cases?.customers?.name ?? '',
    vehicle_make:  wo.cases?.vehicles?.make ?? '',
    vehicle_model: wo.cases?.vehicles?.model ?? '',
    vehicle_year:  wo.cases?.vehicles?.year ?? 0,
    vehicle_plate: wo.cases?.vehicles?.plate ?? '',
  }))
}

// ─── checkWOOperationAccess ───────────────────────────────────────────────────
// Regras de autorização para Iniciar / Finalizar uma OS:
//
//  Escritório (admin | staff | orcamentista):
//    → perfil verificado explicitamente via service role na tabela "perfis".
//    → Autorizado mesmo em OS sem operação vinculada.
//
//  Técnico (perfil = 'tecnico'):
//    → Exige cadastro em "technicians" + vínculo ativo em "operation_members".
//    → Qualquer falha (sem cadastro, sem vínculo, erro de consulta) → bloqueia.
//
//  Qualquer outro perfil ou conta inativa → bloqueia.

const OFFICE_PERFIS = new Set(['admin', 'staff', 'orcamentista'])

async function checkWOOperationAccess(
  supabase: any,
  userId: string,
  caseId: string,
): Promise<string | null> {
  // 1. Buscar perfil via service role (bypass RLS na tabela perfis)
  const serviceSupabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.SUPABASE_SERVICE_ROLE_KEY!,
    { cookies: { getAll: () => [], setAll: () => {} } },
  )
  const { data: perfilRow, error: perfilError } = await serviceSupabase
    .from('perfis')
    .select('perfil, ativo')
    .eq('id', userId)
    .single()

  // Sem perfil ou conta inativa → bloqueia
  if (perfilError || !perfilRow?.ativo) return 'Acesso negado'

  const perfil: string = perfilRow.perfil ?? 'tecnico'

  // 2. Escritório / admin → autorizado (preserva acesso a OS sem operação)
  if (OFFICE_PERFIS.has(perfil)) return null

  // 3. Apenas técnicos seguem para verificação de vínculo
  if (perfil !== 'tecnico') return 'Perfil sem autorização para operar OS'

  // 3a. Exige cadastro em technicians
  const { data: tech, error: techError } = await supabase
    .from('technicians')
    .select('id')
    .eq('user_id', userId)
    .single()
  if (techError || !tech) return 'Técnico não cadastrado no sistema'

  // 3b. Buscar operation_id do caso
  const { data: caseData, error: caseError } = await supabase
    .from('cases')
    .select('operation_id')
    .eq('id', caseId)
    .single()
  if (caseError || !caseData) return 'Caso não encontrado'
  if (!caseData.operation_id) return 'OS sem operação vinculada'

  // 3c. Exige membership ativo — qualquer erro ou ausência → bloqueia
  const { data: member, error: memberError } = await supabase
    .from('operation_members')
    .select('id')
    .eq('technician_id', tech.id)
    .eq('operation_id', caseData.operation_id)
    .is('left_at', null)
    .maybeSingle()
  if (memberError || !member) return 'Técnico não autorizado para esta OS'

  return null
}

// ─── startRepair ──────────────────────────────────────────────────────────────

export async function startRepair(workOrderId: string): Promise<{ error: string | null }> {
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  const { data: wo } = await supabase.from('work_orders').select('status, started_at, case_id').eq('id', workOrderId).single()
  if (!wo) return { error: 'OS não encontrada' }
  if (!['waiting', 'paused', 'in_progress'].includes(wo.status)) return { error: `Não é possível iniciar OS com status ${wo.status}` }

  const accessError = await checkWOOperationAccess(supabase, user.id, wo.case_id)
  if (accessError) return { error: accessError }

  const now = new Date().toISOString()

  // Se estava pausada, encerrar pausa ativa
  if (wo.status === 'paused') {
    await supabase
      .from('work_order_pauses')
      .update({ ended_at: now, ended_by: user.id })
      .eq('work_order_id', workOrderId)
      .is('ended_at', null)
    await logEvent(supabase, workOrderId, 'resumed', user.id, {})
  } else if (wo.status === 'waiting') {
    await logEvent(supabase, workOrderId, 'started', user.id, {})
  }

  await supabase.from('work_orders').update({
    status: 'in_progress',
    started_at: wo.started_at ?? now,
    updated_at: now,
  }).eq('id', workOrderId)

  revalidatePath(`/work-orders/${workOrderId}`)
  revalidatePath(`/cases/${wo.case_id}`)
  return { error: null }
}

// ─── pauseRepair ──────────────────────────────────────────────────────────────

export async function pauseRepair(
  workOrderId: string,
  reason: string,
  reasonNotes?: string
): Promise<{ error: string | null }> {
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  const { data: wo } = await supabase.from('work_orders').select('status, case_id').eq('id', workOrderId).single()
  if (!wo) return { error: 'OS não encontrada' }
  if (wo.status !== 'in_progress') return { error: 'Só é possível pausar OS em andamento' }

  const now = new Date().toISOString()

  await supabase.from('work_order_pauses').insert({
    work_order_id: workOrderId,
    reason,
    reason_notes: reasonNotes ?? null,
    started_at: now,
    created_by: user.id,
  })

  await supabase.from('work_orders').update({ status: 'paused', updated_at: now }).eq('id', workOrderId)
  await logEvent(supabase, workOrderId, 'paused', user.id, { reason, reason_notes: reasonNotes })

  revalidatePath(`/work-orders/${workOrderId}`)
  revalidatePath(`/cases/${wo.case_id}`)
  return { error: null }
}

// ─── updateItemStatus ─────────────────────────────────────────────────────────

export async function updateItemStatus(
  itemId: string,
  workOrderId: string,
  status: ItemStatus,
  notes?: string
): Promise<{ error: string | null }> {
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  const now = new Date().toISOString()
  const { data: item } = await supabase.from('work_order_items').select('part_label').eq('id', itemId).single()

  await supabase.from('work_order_items').update({
    status,
    notes: notes ?? null,
    completed_at: status === 'completed' ? now : null,
    completed_by: status === 'completed' ? user.id : null,
    updated_at: now,
  }).eq('id', itemId)

  const eventType = status === 'completed' ? 'item_completed' : status === 'issue' ? 'item_issue' : 'item_started'
  await logEvent(supabase, workOrderId, eventType, user.id, { item_id: itemId, part_label: item?.part_label, status })

  revalidatePath(`/work-orders/${workOrderId}`)
  return { error: null }
}

// ─── finishRepair ─────────────────────────────────────────────────────────────
// Comportamento depende de tracking_mode e qc_required:
//
//  detailed                → waiting_qc + quality_checks com 10 itens (comportamento original)
//  simple + qc_required    → waiting_qc + quality_checks sem itens (conferência de um clique)
//  simple + !qc_required   → completed diretamente (sem QC)

export async function finishRepair(workOrderId: string): Promise<{ error: string | null }> {
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  const { data: wo } = await supabase
    .from('work_orders')
    .select('status, case_id, tracking_mode, qc_required')
    .eq('id', workOrderId)
    .single()
  if (!wo) return { error: 'OS não encontrada' }
  if (wo.status !== 'in_progress') return { error: 'Somente OS em andamento pode ser finalizada' }

  const accessError = await checkWOOperationAccess(supabase, user.id, wo.case_id)
  if (accessError) return { error: accessError }

  const now = new Date().toISOString()

  if (wo.tracking_mode === 'simple') {
    // ── Modo simples: não verifica painéis pendentes ──────────────────────────
    if (wo.qc_required) {
      // Simples com conferência → waiting_qc (admin confere com um clique)
      await supabase.from('work_orders').update({
        status: 'waiting_qc',
        finished_at: now,
        updated_at: now,
      }).eq('id', workOrderId)

      // quality_checks sem itens (quality_check_items vazio)
      await supabase.from('quality_checks').insert({
        work_order_id: workOrderId,
        status: 'pending',
      })

      await logEvent(supabase, workOrderId, 'qc_submitted', user.id, {
        mode: 'simple', qc_required: true, finished_at: now,
      })
    } else {
      // Simples sem conferência → completed diretamente
      await supabase.from('work_orders').update({
        status: 'completed',
        finished_at: now,
        updated_at: now,
      }).eq('id', workOrderId)

      await logEvent(supabase, workOrderId, 'qc_approved', user.id, {
        mode: 'simple_no_qc', finished_at: now,
      })
    }
  } else {
    // ── Modo detalhado: comportamento original ────────────────────────────────
    const { data: items } = await supabase
      .from('work_order_items')
      .select('status')
      .eq('work_order_id', workOrderId)
    const pending = (items ?? []).filter(i => i.status === 'pending').length
    if (pending > 0) {
      return { error: `${pending} painel(is) ainda pendente(s). Conclua ou marque como issue antes de finalizar.` }
    }

    await supabase.from('work_orders').update({
      status: 'waiting_qc',
      finished_at: now,
      updated_at: now,
    }).eq('id', workOrderId)

    // QC com checklist completo de 10 itens
    const { data: qc } = await supabase.from('quality_checks').insert({
      work_order_id: workOrderId,
      status: 'pending',
    }).select('id').single()

    if (qc) {
      const qcItems = QC_CHECKS.map((c, i) => ({
        quality_check_id: qc.id,
        check_key: c.key,
        result: 'pending',
        sort_order: i,
      }))
      await supabase.from('quality_check_items').insert(qcItems)
    }

    await logEvent(supabase, workOrderId, 'qc_submitted', user.id, {
      mode: 'detailed', finished_at: now,
    })
  }

  revalidatePath(`/work-orders/${workOrderId}`)
  revalidatePath(`/cases/${wo.case_id}`)
  return { error: null }
}

// ─── approveSimpleQC ─────────────────────────────────────────────────────────
// Conferência de um clique para modo simples.
// A RPC cuida da auth, do lock, do registro em quality_checks e do qc_approved_at.

export async function approveSimpleQC(workOrderId: string): Promise<{ error: string | null }> {
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  // Guard de perfil (camada servidor) — a RPC também verifica no banco
  const { perfil, ativo } = await getUsuarioPerfil()
  if (!ativo || perfil !== 'admin') {
    return { error: 'Acesso negado: somente administradores podem conferir OS' }
  }

  const { error } = await supabase.rpc('aprovar_qc_simples', {
    p_work_order_id: workOrderId,
  })
  if (error) return { error: error.message }

  revalidatePath(`/work-orders/${workOrderId}`)
  return { error: null }
}

// ─── rejectSimpleQC ───────────────────────────────────────────────────────────
// Devolução com motivo para modo simples.
// A RPC exige motivo não vazio, registra em quality_checks e volta para in_progress.

export async function rejectSimpleQC(
  workOrderId: string,
  request: string | SimpleQCReturn
): Promise<{ error: string | null }> {
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  // Guard de perfil (camada servidor) — a RPC também verifica no banco
  const { perfil, ativo } = await getUsuarioPerfil()
  if (!ativo || perfil !== 'admin') {
    return { error: 'Acesso negado: somente administradores podem devolver OS para reparo' }
  }

  if (typeof request === 'string') {
    if (!request.trim()) return { error: 'Motivo da devolução é obrigatório' }
  } else {
    if (!isSimpleQCReturnReason(request?.reason)) return { error: 'Selecione um motivo de devolução válido' }
    if (typeof request.note !== 'string') return { error: 'Descreva o motivo ao selecionar Outro' }
    if (request.reason === 'other' && !request.note.trim()) return { error: 'Descreva o motivo ao selecionar Outro' }
    if (request.note.trim().length > simpleQCReturnNoteLimit) return { error: 'A observação deve ter até 1000 caracteres' }
    if (!Array.isArray(request.itemIds) || request.itemIds.some(id => typeof id !== 'string')) {
      return { error: 'Selecione apenas peças desta ordem de serviço' }
    }
  }

  const { error } = await supabase.rpc('devolver_qc_simples', typeof request === 'string'
    ? { p_work_order_id: workOrderId, p_motivo: request }
    : {
        p_work_order_id: workOrderId,
        p_reason_code: request.reason,
        p_item_ids: request.itemIds,
        p_note: request.note.trim() || null,
      })
  if (error) return { error: error.message }

  revalidatePath(`/work-orders/${workOrderId}`)
  revalidatePath(`/mobile/os/${workOrderId}`)
  return { error: null }
}

// ─── submitQC ─────────────────────────────────────────────────────────────────
// QC completo (modo detalhado). Inalterado.

export async function submitQC(
  workOrderId: string,
  qcId: string,
  items: { check_key: string; result: string; notes?: string }[],
  approved: boolean,
  rejectionReason?: string,
  notes?: string
): Promise<{ error: string | null }> {
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  const { data: wo } = await supabase.from('work_orders').select('status, case_id').eq('id', workOrderId).single()
  if (!wo) return { error: 'OS não encontrada' }
  if (wo.status !== 'waiting_qc') return { error: 'QC só pode ser submetido em OS aguardando QC' }
  if (!approved && !rejectionReason) return { error: 'Motivo da reprovação é obrigatório' }

  const now = new Date().toISOString()
  const newWoStatus = approved ? 'completed' : 'qc_rejected'
  const qcStatus    = approved ? 'approved' : 'rejected'

  // Atualizar itens do QC
  for (const item of items) {
    await supabase.from('quality_check_items')
      .update({ result: item.result, notes: item.notes ?? null })
      .eq('quality_check_id', qcId)
      .eq('check_key', item.check_key)
  }

  // Atualizar QC
  await supabase.from('quality_checks').update({
    status: qcStatus,
    reviewer_id: user.id,
    reviewed_at: now,
    notes: notes ?? null,
    rejection_reason: rejectionReason ?? null,
    updated_at: now,
  }).eq('id', qcId)

  // Atualizar OS
  await supabase.from('work_orders').update({
    status: newWoStatus,
    qc_approved_at: approved ? now : null,
    updated_at: now,
  }).eq('id', workOrderId)

  await logEvent(supabase, workOrderId, approved ? 'qc_approved' : 'qc_rejected', user.id, {
    qc_id: qcId,
    rejection_reason: rejectionReason,
  })

  revalidatePath(`/work-orders/${workOrderId}`)
  revalidatePath(`/cases/${wo.case_id}`)
  return { error: null }
}

// ─── returnToRepair ───────────────────────────────────────────────────────────

export async function returnToRepair(workOrderId: string): Promise<{ error: string | null }> {
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  const { data: wo } = await supabase.from('work_orders').select('status, case_id').eq('id', workOrderId).single()
  if (!wo) return { error: 'OS não encontrada' }
  if (wo.status !== 'qc_rejected') return { error: 'Somente OS reprovada no QC pode retornar para reparo' }

  const now = new Date().toISOString()
  await supabase.from('work_orders').update({ status: 'in_progress', finished_at: null, updated_at: now }).eq('id', workOrderId)
  await logEvent(supabase, workOrderId, 'returned_to_repair', user.id, {})

  // Resetar painéis com issue para pending
  await supabase.from('work_order_items').update({ status: 'pending', completed_at: null }).eq('work_order_id', workOrderId).eq('status', 'issue')

  revalidatePath(`/work-orders/${workOrderId}`)
  revalidatePath(`/cases/${wo.case_id}`)
  return { error: null }
}

// ─── markReadyToInvoice ───────────────────────────────────────────────────────
// Se qc_required=false, a conferência é pulada (modo simples sem QC).
// Se qc_required=true,  exige qc_approved_at (ambos os modos com conferência).

export async function markReadyToInvoice(workOrderId: string): Promise<{ error: string | null }> {
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  const { data: wo } = await supabase
    .from('work_orders')
    .select('status, qc_approved_at, qc_required, case_id')
    .eq('id', workOrderId)
    .single()
  if (!wo) return { error: 'OS não encontrada' }
  if (wo.status !== 'completed') return { error: 'Somente OS concluída pode ser marcada para faturar' }

  // Exigir QC aprovado apenas quando configurado
  if (wo.qc_required && !wo.qc_approved_at) {
    return { error: 'Conferência não aprovada. Não é possível faturar sem conferência.' }
  }

  const now = new Date().toISOString()
  await supabase.from('work_orders').update({
    status: 'ready_to_invoice',
    ready_to_invoice_at: now,
    updated_at: now,
  }).eq('id', workOrderId)
  await logEvent(supabase, workOrderId, 'ready_to_invoice', user.id, { qc_required: wo.qc_required })

  revalidatePath(`/work-orders/${workOrderId}`)
  revalidatePath(`/cases/${wo.case_id}`)
  revalidatePath('/work-orders')
  return { error: null }
}

// ─── addTechnician ────────────────────────────────────────────────────────────

export async function addTechnician(
  workOrderId: string,
  technicianId: string,
  role: 'lead' | 'assistant' = 'assistant'
): Promise<{ error: string | null }> {
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  const { data: tech } = await supabase.from('technicians').select('name').eq('id', technicianId).single()
  const { error } = await supabase.from('work_order_technicians').upsert({
    work_order_id: workOrderId,
    technician_id: technicianId,
    role,
    added_by: user.id,
    removed_at: null,
  }, { onConflict: 'work_order_id,technician_id' })

  if (error) return { error: error.message }
  await logEvent(supabase, workOrderId, 'technician_added', user.id, { technician_id: technicianId, name: tech?.name, role })

  revalidatePath(`/work-orders/${workOrderId}`)
  return { error: null }
}
