'use server'

import { createSupabaseServerClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import { redirect } from 'next/navigation'
import { Resend } from 'resend'
import { renderToBuffer, Font, Document } from '@react-pdf/renderer'
import { createElement, type ComponentProps } from 'react'
import type { ReactElement } from 'react'
import path from 'path'
import EstimativaPDF from '@/components/estimativas/EstimativaPDF'
import { checkEstimativaAccess } from '@/lib/mobile-estimativa-auth'
import { docIsVisible, getOfficeAccess } from '@/lib/estimativa-access'
import { isEstimateLanguage } from '@/lib/estimate-language'

function registerFonts() {
  Font.register({
    family: 'NotoSansJP',
    fonts: [
      { src: path.join(process.cwd(), 'public/fonts/NotoSansJP-Regular.ttf'), fontWeight: 400 },
      { src: path.join(process.cwd(), 'public/fonts/NotoSansJP-Bold.ttf'),    fontWeight: 700 },
    ],
  })
}

const PART_LABEL_JA: Record<string, string> = {
  roof:            'ルーフ',
  front_fender_rh: 'フロントフェンダーRH',
  front_fender_lh: 'フロントフェンダーLH',
  front_door_rh:   'フロントドアRH',
  front_door_lh:   'フロントドアLH',
  pillar_rh:       'ピラーRH',
  pillar_lh:       'ピラーLH',
  rear_door_rh:    'リヤドアRH',
  rear_door_lh:    'リヤドアLH',
  quarter_rh:      'クォーターパネルRH',
  quarter_lh:      'クォーターパネルLH',
  front_bumper:    'フロントバンパー',
  hood:            'フード',
  trunk:           'トランク',
  rear_bumper:     'リヤバンパー',
}

export async function criarEstimativaAction(caseId: string) {
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Não autenticado')

  const { data: caso } = await supabase
    .from('cases')
    .select('*, customers(name, email, phone), vehicles(make, model, year, plate)')
    .eq('id', caseId)
    .single()
  if (!caso) throw new Error('Caso não encontrado')

  const { data: parts, error: partsError } = await supabase
    .from('vehicle_parts')
    .select('*')
    .eq('case_id', caseId)
  if (partsError) console.error('vehicle_parts query error:', partsError.message)

  const subtotal = (parts ?? []).reduce((s: number, p: any) => s + Number(p.subtotal), 0)
  const taxAmount = Math.round(subtotal * 0.1)
  const total = subtotal + taxAmount

  const { count } = await supabase
    .from('documents')
    .select('*', { count: 'exact', head: true })
    .eq('doc_type', 'estimate')
  const today = new Date()
  const ymd = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`
  const seq = String((count ?? 0) + 1).padStart(3, '0')
  const docNumber = `DLN-${ymd}-${seq}`

  const { data: doc, error: docError } = await supabase
    .from('documents')
    .insert({
      doc_type: 'estimate',
      doc_number: docNumber,
      case_id: caseId,
      customer_id: caso.customer_id,
      vehicle_id: caso.vehicle_id,
      doc_status: 'draft',
      send_status: 'pending',
      approval_status: 'pending',
      subject: '雹害（ひょう害）修理費用 御見積',
      conditions: '有効期限：発行日より30日間 ／ 納期：ご協議の上決定',
      tax_rate: 0.10,
      subtotal,
      tax_amount: taxAmount,
      total_amount: total,
      created_by: user.id,
    })
    .select()
    .single()

  if (docError || !doc) throw new Error(docError?.message ?? 'Erro ao criar documento')

  if (parts && parts.length > 0) {
    const items = parts.map((p: any, i: number) => {
      // part_name pode vir como "Front Door RH" ou "front_door_rh"
      const raw = (p.part_name ?? p.part_key ?? '')
      const partKey = raw.toLowerCase().replace(/\s+/g, '_').replace(/-/g, '_')
      return {
        document_id: doc.id,
        sort_order: i,
        section: 'pdr' as const,
        item_type: 'pdr_repair',
        part_id: partKey,
        part_label: PART_LABEL_JA[partKey] ?? raw,
        dent_count: parseInt(String(p.dent_count ?? 0), 10),
        unit_price: Math.round(Number(p.subtotal ?? 0)),
        quantity: 1,
        subtotal: Math.round(Number(p.subtotal ?? 0)),
        source_type: 'inspection',
        original_price: Math.round(Number(p.subtotal ?? 0)),
      }
    })
    const { error: itemsError } = await supabase.from('document_items').insert(items)
    if (itemsError) throw new Error('Erro ao inserir itens: ' + itemsError.message)
  }

  await supabase.from('document_events').insert({
    document_id: doc.id,
    event_type: 'created',
    user_id: user.id,
    payload: { case_id: caseId, doc_number: docNumber },
  })

  revalidatePath(`/cases/${caseId}`)
  redirect(`/estimativas/${doc.id}`)
}

export async function salvarRascunhoAction(
  docId: string,
  payload: {
    subject?: string
    notes?: string
    conditions?: string
    vehicle_km?: string
    vehicle_model_code?: string
    vehicle_vin?: string
    vehicle_first_reg?: string
    vehicle_accident?: string
    items?: any[]
  }
) {
  const supabase = await createSupabaseServerClient()

  const items = payload.items ?? []
  const subtotal = items.reduce((s: number, it: any) => s + (Number(it.subtotal) || 0), 0)
  const taxAmount = Math.round(subtotal * 0.1)
  const total = subtotal + taxAmount

  const meta = {
    vehicle_km: payload.vehicle_km,
    vehicle_model_code: payload.vehicle_model_code,
    vehicle_vin: payload.vehicle_vin,
    vehicle_first_reg: payload.vehicle_first_reg,
    vehicle_accident: payload.vehicle_accident,
  }

  // Em revisão/precificação/aprovado o conteúdo econômico (totais e itens) é protegido
  // por trigger e só muda pelas funções de precificação. O autosave salva só os textos.
  const { data: cur } = await supabase
    .from('documents').select('approval_status').eq('id', docId).maybeSingle()
  if (cur && ['submitted', 'pricing_pending', 'approved'].includes((cur as any).approval_status)) {
    const { data: textOnly, error: textErr } = await supabase
      .from('documents')
      .update({
        subject: payload.subject,
        notes: payload.notes,
        conditions: payload.conditions,
        snapshot: { meta },
        updated_at: new Date().toISOString(),
      })
      .eq('id', docId)
      .eq('doc_status', 'draft')
      .select('id, subtotal, tax_amount, total_amount')
    if (textErr) return { error: textErr.message }
    const row: any = textOnly?.[0]
    return row
      ? { error: null, subtotal: row.subtotal, taxAmount: row.tax_amount, total: row.total_amount }
      : { error: null, skipped: true as const }
  }

  const { data: updated, error } = await supabase
    .from('documents')
    .update({
      subject: payload.subject,
      notes: payload.notes,
      conditions: payload.conditions,
      subtotal,
      tax_amount: taxAmount,
      total_amount: total,
      snapshot: { meta },
      updated_at: new Date().toISOString(),
    })
    .eq('id', docId)
    .eq('doc_status', 'draft')
    .select('id')

  if (error) return { error: error.message }

  // Documento já emitido/fechado: não há rascunho para salvar. Não mexe nos itens
  // (antes, o autosave atrasado apagava e recriava os itens de orçamentos emitidos).
  if (!updated || updated.length === 0) return { error: null, skipped: true as const }

  if (payload.items !== undefined) {
    await supabase.from('document_items').delete().eq('document_id', docId)
    if (items.length > 0) {
      const rows = items.map((it: any, i: number) => ({
        document_id: docId,
        sort_order: i,
        section: it.section,
        item_type: it.item_type ?? 'pdr_repair',
        part_id: it.part_id,
        part_label: it.part_label,
        description: it.description,
        dent_count: it.dent_count ?? 0,
        unit_price: it.unit_price ?? it.subtotal ?? 0,
        quantity: it.quantity ?? 1,
        subtotal: it.subtotal ?? 0,
        source_type: it.source_type ?? 'manual',
        original_price: it.original_price,
        notes: it.notes,
        // Preserva o que o técnico registrou no celular (antes o autosave zerava esses campos)
        damage_level: it.damage_level ?? null,
        press_line: it.press_line ?? false,
      }))
      await supabase.from('document_items').insert(rows)
    }
  }

  return { error: null, subtotal, taxAmount, total }
}

export async function setEstimateLanguageAction(docId: string, language: string) {
  if (!isEstimateLanguage(language)) return { error: 'Idioma inválido' }

  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }
  const access = await getOfficeAccess(user.id)
  const { data: doc } = await supabase.from('documents')
    .select('operation_id, cases(operation_id)')
    .eq('id', docId).eq('doc_type', 'estimate').maybeSingle()
  const relatedCase = Array.isArray(doc?.cases) ? doc.cases[0] : doc?.cases
  if (!doc || !docIsVisible(access, doc.operation_id, relatedCase?.operation_id ?? null)) {
    return { error: 'Orçamento indisponível' }
  }

  const { data, error } = await supabase.from('documents')
    .update({ document_language: language })
    .eq('id', docId).eq('doc_type', 'estimate').eq('doc_status', 'draft')
    .select('id').maybeSingle()
  if (error || !data) return { error: error?.message ?? 'O idioma só pode ser alterado no rascunho' }

  revalidatePath(`/estimativas/${docId}`)
  return { error: null }
}

export async function emitirEstimativaAction(docId: string) {
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  const { data: doc } = await supabase
    .from('documents')
    .select('*, document_items(*)')
    .eq('id', docId)
    .single()
  if (!doc) return { error: 'Documento não encontrado' }
  if (doc.doc_status !== 'draft') return { error: 'Apenas rascunhos podem ser emitidos' }
  // Novo fluxo (pricing_delegated): exige confirmação pelo admin antes de emitir
  if ((doc as any).pricing_delegated && (doc as any).approval_status !== 'approved') {
    return { error: 'Confirme o orçamento antes de emitir (precificação pendente)' }
  }
  // ¥0 é permitido apenas para orçamentos pricing_delegated confirmados (isento confirmado pelo admin).
  // Orçamentos legados sem total continuam bloqueados.
  const isIsentoConfirmado = (doc as any).pricing_delegated && (doc as any).approval_status === 'approved'
  if (!isIsentoConfirmado && (!doc.total_amount || doc.total_amount === 0)) {
    return { error: 'Total não pode ser zero' }
  }

  const issuedAt = new Date().toISOString()
  const { error } = await supabase
    .from('documents')
    .update({
      doc_status: 'issued',
      issued_at: issuedAt,
      issued_by: user.id,
    })
    .eq('id', docId)

  if (error) return { error: error.message }

  await supabase.from('document_events').insert({
    document_id: docId,
    event_type: 'issued',
    user_id: user.id,
    payload: {},
  })

  revalidatePath(`/estimativas/${docId}`)
  return { error: null, issuedAt }
}

export async function enviarEmailAction(
  docId: string,
  params: {
    to: string[]
    cc: string[]
    subject: string
    body: string
  }
): Promise<{ error: string | null }> {
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }
  if (!process.env.RESEND_API_KEY) return { error: 'RESEND_API_KEY não configurada no servidor' }

  const toEmails = params.to.map(e => e.trim()).filter(Boolean)
  const ccEmails = params.cc.map(e => e.trim()).filter(Boolean)
  if (!toEmails.length) return { error: 'Destinatário obrigatório' }

  // Busca documento
  const { data: doc } = await supabase.from('documents').select('*').eq('id', docId).single()
  if (!doc) return { error: 'Documento não encontrado' }
  if (doc.doc_status === 'cancelled') return { error: '見積書 está cancelada' }
  // Novo fluxo (pricing_delegated): bloqueia envio ao cliente antes da confirmação
  if ((doc as any).pricing_delegated && (doc as any).approval_status !== 'approved') {
    return { error: 'Confirme o orçamento antes de enviar ao cliente (precificação pendente)' }
  }

  const [itemsRes, customerRes, vehicleRes] = await Promise.all([
    supabase.from('document_items').select('*').eq('document_id', docId).order('sort_order'),
    doc.customer_id ? supabase.from('customers').select('*').eq('id', doc.customer_id).single() : { data: null },
    doc.vehicle_id  ? supabase.from('vehicles').select('*').eq('id', doc.vehicle_id).single()  : { data: null },
  ])
  const items    = itemsRes.data    ?? []
  const customer = (customerRes as any).data ?? null
  const vehicle  = (vehicleRes as any).data  ?? null
  const meta     = (doc.snapshot as { meta?: Record<string, string> } | null)?.meta ?? {}

  // Gera PDF
  registerFonts()
  let pdfBuffer: Buffer
  try {
    const element = createElement(EstimativaPDF, { doc, items, customer, vehicle, meta })
    pdfBuffer = await renderToBuffer(element as unknown as ReactElement<ComponentProps<typeof Document>>)
  } catch (e: any) {
    return { error: 'Erro ao gerar PDF: ' + (e?.message ?? 'desconhecido') }
  }

  // Filename sanitizado
  const safeCustomer = (customer?.name ?? '').replace(/[<>:"/\\|?*\s]/g, '').slice(0, 20)
  const safeVehicle  = [(vehicle?.make ?? ''), (vehicle?.model ?? '')].filter(Boolean).join('').replace(/\s+/g, '')
  const filename = [
    safeCustomer ? `${safeCustomer}御中` : null,
    safeVehicle  || null,
    '見積書',
    doc.doc_number ?? docId,
  ].filter(Boolean).join('_') + '.pdf'

  // HTML do email
  const htmlBody = `
    <div style="font-family:'Helvetica Neue',Arial,sans-serif;color:#222;max-width:640px;margin:0 auto">
      <div style="background:#1B2744;padding:16px 28px">
        <span style="color:#fff;font-size:18px;font-weight:700">D'LEON</span>
      </div>
      <div style="padding:28px 28px 20px;border:1px solid #e5e7eb;border-top:none">
        <pre style="font-family:inherit;white-space:pre-wrap;font-size:14px;line-height:1.8;margin:0">${params.body.replace(/</g,'&lt;').replace(/>/g,'&gt;')}</pre>
        <hr style="border:none;border-top:1px solid #eee;margin:24px 0">
        <p style="font-size:12px;color:#888;margin:0">D'LEON — BARROS LEON GABRIEL<br>080-1586-0585</p>
      </div>
    </div>`

  // Envia via Resend
  const resend = new Resend(process.env.RESEND_API_KEY)
  const sendPayload: any = {
    from: "D'LEON <onboarding@resend.dev>",
    to: toEmails,
    subject: params.subject,
    html: htmlBody,
    attachments: [{ filename, content: Buffer.from(pdfBuffer) }],
  }
  if (ccEmails.length) sendPayload.cc = ccEmails

  const { error: sendError } = await resend.emails.send(sendPayload)
  const status = sendError ? 'failed' : 'sent'
  const now    = new Date().toISOString()

  // Registra histórico com snapshot
  await supabase.from('document_events').insert({
    document_id: docId,
    event_type:  status,
    user_id:     user.id,
    payload: {
      to:              toEmails,
      cc:              ccEmails,
      subject:         params.subject,
      body:            params.body,
      attachment_name: filename,
      status,
      error_message:   sendError?.message ?? null,
      doc_snapshot:    {
        doc_number:   doc.doc_number,
        total_amount: doc.total_amount,
        doc_status:   doc.doc_status,
        document_language: isEstimateLanguage(doc.document_language) ? doc.document_language : 'ja',
      },
    },
  })

  if (sendError) return { error: sendError.message }

  // Atualiza send_status
  await supabase.from('documents')
    .update({ send_status: 'sent', sent_at: now })
    .eq('id', docId)

  revalidatePath(`/estimativas/${docId}`)
  return { error: null }
}

// ─── VehicleMap — salvar avaliação de painel ─────────────────────────────────

// ─── createMobileIndividualEstimate ──────────────────────────────────────────
// Ponto de entrada para o novo fluxo (pricing_delegated = true).
// O técnico usa este action para criar um rascunho de avaliação individual;
// o preço fica NULL até o administrador precificar no ERP.
//
// ★ MARCAÇÃO DO NOVO FLUXO: aqui é onde pricing_delegated = true é gravado.
//   Documentos criados por criarEstimativaAction (desktop) ficam com
//   pricing_delegated = false (DEFAULT) → fluxo legado inalterado.

export async function createMobileIndividualEstimate(
  operationId: string,
  caseId?: string,
): Promise<{ documentId?: string; error?: string }> {
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  // Verificar permissão: técnico ativo + can_create_individual_estimate
  const { data: techPerm } = await supabase
    .from('technicians')
    .select(`
      id,
      operation_members!inner(operation_id, left_at),
      technician_permissions!inner(permission)
    `)
    .eq('user_id', user.id)
    .eq('operation_members.operation_id', operationId)
    .is('operation_members.left_at', null)
    .eq('technician_permissions.permission', 'can_create_individual_estimate')
    .maybeSingle()

  if (!techPerm) {
    return { error: 'Sem permissão para criar avaliação nesta operação' }
  }

  // O caso precisa pertencer à mesma operação; reaproveita rascunho existente do mesmo técnico
  let caseCustomerId: string | null = null
  let caseVehicleId: string | null = null
  if (caseId) {
    const { data: caseRow } = await supabase
      .from('cases').select('id, customer_id, vehicle_id').eq('id', caseId).eq('operation_id', operationId).maybeSingle()
    if (!caseRow) return { error: 'Caso não pertence a esta operação' }
    caseCustomerId = (caseRow as any).customer_id ?? null
    caseVehicleId  = (caseRow as any).vehicle_id ?? null

    const { data: openDraft } = await supabase
      .from('documents').select('id')
      .eq('case_id', caseId).eq('doc_type', 'estimate').eq('pricing_delegated', true)
      .eq('approval_status', 'draft').eq('created_by', user.id)
      .order('created_at', { ascending: false }).limit(1).maybeSingle()
    if (openDraft) return { documentId: openDraft.id }
  }

  // Gerar número do documento
  const { count } = await supabase
    .from('documents')
    .select('*', { count: 'exact', head: true })
    .eq('doc_type', 'estimate')
  const today = new Date()
  const ymd = `${today.getFullYear()}${String(today.getMonth() + 1).padStart(2, '0')}${String(today.getDate()).padStart(2, '0')}`
  const seq = String((count ?? 0) + 1).padStart(3, '0')
  const docNumber = `DLN-${ymd}-${seq}`

  const { data: doc, error: docError } = await supabase
    .from('documents')
    .insert({
      doc_type:          'estimate',
      doc_number:        docNumber,
      doc_status:        'draft',
      send_status:       'pending',
      approval_status:   'draft',
      estimate_type:     'individual',
      operation_id:      operationId,
      case_id:           caseId ?? null,
      customer_id:       caseCustomerId,  // cliente/carro do caso aparecem no orçamento
      vehicle_id:        caseVehicleId,
      pricing_delegated: true,            // ★ novo fluxo: admin precifica
      subject:           '車両状態確認 — 見積依頼',
      tax_rate:          0.10,
      subtotal:          0,
      tax_amount:        0,
      total_amount:      0,
      created_by:        user.id,
    })
    .select('id')
    .single()

  if (docError || !doc) return { error: docError?.message ?? 'Erro ao criar avaliação' }

  revalidatePath('/mobile')
  return { documentId: doc.id }
}

export async function saveVehicleMapPanel(params: {
  documentId: string
  partId: string
  partLabel: string
  state: 'none' | 'ok' | 'light' | 'severe'
  damageLevel: 'Leve' | 'Médio' | 'Grave' | null
  dentCount?: number
  pressLine?: boolean
  // price mantido para compatibilidade com docs pricing_delegated = false (legado)
  price?: number
}): Promise<{ error?: string }> {
  // Delega à função save_panel_for_review (SECURITY DEFINER):
  //   • FOR UPDATE no documento (serializa com submit_estimate)
  //   • Bloqueia edição em 'submitted', 'pricing_pending' e 'approved'
  //   • Após devolução ('revision_requested'): exige o responsável efetivo
  //   • Valida membro ativo + permissão can_create_individual_estimate
  //   • Para pricing_delegated = true: price é ignorado → NULL no banco
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc('save_panel_for_review', {
    p_document_id:  params.documentId,
    p_part_id:      params.partId,
    p_part_label:   params.partLabel,
    p_state:        params.state,
    p_price:        params.price ?? null,
    p_damage_level: params.damageLevel ?? null,
    p_dent_count:   params.dentCount  ?? 0,
    p_press_line:   params.pressLine  ?? false,
  })
  if (error) return { error: error.message }

  revalidatePath(`/mobile/estimativa/${params.documentId}`)
  return {}
}

// ─── VehicleMap — finalizar orçamento mobile ─────────────────────────────────
//
// Regras de elegibilidade por estado:
//   • approval_status = 'draft'   → rascunho mobile explícito, sempre elegível
//   • approval_status = 'pending' → elegível APENAS se o documento tem itens com
//                                   source_type = 'mobile_estimate' (identifica
//                                   orçamentos mobile criados antes do campo 'draft'
//                                   ser adotado como padrão)
//   • qualquer outro estado       → não elegível (já enviado, aprovado ou rejeitado)
//
// Regra de autorização (Opção A):
//   • O usuário autenticado deve ter um registro em 'technicians' (user_id = auth.uid)
//   • O técnico deve ser membro ativo (left_at IS NULL) da operação do orçamento
//   • A operação é resolvida por: documents.operation_id ?? cases.operation_id
//   • Se nenhum vínculo existir, o envio é bloqueado com mensagem ao administrador
//
// Garantias (Etapa 5 — via RPC submit_estimate):
//   • doc_type = 'estimate' é exigido pela RPC
//   • Regra de elegibilidade de 'pending' legado preservada no banco
//   • Reenvio após devolução: só o responsável efetivo (submitted_by ?? assigned_to)
//   • FOR UPDATE no documento: serializa com save_panel_for_review
//   • UPDATE + INSERT de evento em uma única transação (rollback automático)
//   • submission_version incrementado a cada envio (otimistic lock)

export async function finalizarEstimativaMobile(
  documentId: string,
  submissionVersion: number = 0,
  vehicleCondition?: string,
  vehicleNotes?: string,
): Promise<{ error?: string }> {
  // Delega à RPC submit_estimate (SECURITY DEFINER).
  // vehicleCondition e vehicleNotes: obrigatórios para docs pricing_delegated = true.
  // Para docs legado (pricing_delegated = false): parâmetros ignorados pelo banco.
  const supabase = await createSupabaseServerClient()
  const { error } = await supabase.rpc('submit_estimate', {
    p_document_id:        documentId,
    p_expected_version:   submissionVersion,
    p_vehicle_condition:  vehicleCondition ?? null,
    p_vehicle_notes:      vehicleNotes     ?? null,
  })
  if (error) return { error: error.message }

  revalidatePath(`/mobile/estimativa/${documentId}`)
  revalidatePath(`/mobile/estimativa/${documentId}/revisao`)
  return {}
}

// ─── Histórico de envios ──────────────────────────────────────────────────────

export async function getDeliveryHistoryAction(
  docId: string
): Promise<{ data: Array<{ id: string; event_type: string; created_at: string; payload: any }> }> {
  const supabase = await createSupabaseServerClient()
  const { data } = await supabase
    .from('document_events')
    .select('id, event_type, created_at, payload')
    .eq('document_id', docId)
    .in('event_type', ['sent', 'failed'])
    .order('created_at', { ascending: false })
  return { data: data ?? [] }
}
