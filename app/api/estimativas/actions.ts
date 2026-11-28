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

  const { error } = await supabase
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

  if (error) return { error: error.message }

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
      }))
      await supabase.from('document_items').insert(rows)
    }
  }

  return { error: null, subtotal, taxAmount, total }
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
  if (!doc.total_amount || doc.total_amount === 0) return { error: 'Total não pode ser zero' }

  const { error } = await supabase
    .from('documents')
    .update({
      doc_status: 'issued',
      issued_at: new Date().toISOString(),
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
  return { error: null }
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

export async function saveVehicleMapPanel(params: {
  documentId: string
  partId: string
  partLabel: string
  state: 'none' | 'ok' | 'light' | 'severe'
  price: number
  damageLevel: 'Leve' | 'Médio' | 'Grave' | null
}): Promise<{ error?: string }> {
  // Autorização: técnico com permissão e membro ativo da operação
  const auth = await checkEstimativaAccess(params.documentId)
  if (!auth.authorized) return { error: auth.reason }

  const supabase = await createSupabaseServerClient()

  // Remove linha existente para este painel (upsert manual)
  await supabase
    .from('document_items')
    .delete()
    .eq('document_id', params.documentId)
    .eq('part_id', params.partId)

  // Insere nova linha apenas se o painel foi avaliado
  if (params.state !== 'none') {
    const { error } = await supabase.from('document_items').insert({
      document_id: params.documentId,
      part_id: params.partId,
      part_label: params.partLabel,
      item_type: 'pdr_repair',
      section: 'pdr',
      damage_level: params.damageLevel,
      unit_price: params.price,
      quantity: 1,
      subtotal: params.price,
      original_price: params.price,
      source_type: 'mobile_estimate',
      sort_order: 0,
    })
    if (error) return { error: error.message }
  }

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
// Garantias:
//   • doc_type = 'estimate' é exigido — outros tipos de documento são bloqueados
//   • Avaliação sem dano (unit_price = 0) é aceita — exige ao menos 1 painel avaliado
//   • submitted_at e submitted_by são gravados junto com approval_status = 'submitted'
//   • o UPDATE usa .in('approval_status', [...]) como segundo filtro para garantir
//     atomicidade — um segundo clique após o primeiro envio retorna 0 linhas e
//     exibe mensagem clara ao usuário, sem sobrescrever os dados do primeiro envio
//   • document_events: fora do escopo desta etapa (a ser definido separadamente)

export async function finalizarEstimativaMobile(
  documentId: string
): Promise<{ error?: string }> {
  const supabase = await createSupabaseServerClient()

  // 1. Autenticação
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  // 2. Buscar o documento (somente estimativas; inclui fallback de operação via case)
  const { data: doc } = await supabase
    .from('documents')
    .select('id, approval_status, doc_type, operation_id, case_id, cases(operation_id)')
    .eq('id', documentId)
    .eq('doc_type', 'estimate')
    .single()

  if (!doc) return { error: 'Orçamento não encontrado' }

  // 3. Verificar elegibilidade por estado
  const estadosElegiveis: string[] = ['draft', 'pending']

  if (!estadosElegiveis.includes(doc.approval_status)) {
    if (doc.approval_status === 'submitted') {
      return { error: 'Este orçamento já foi enviado para revisão' }
    }
    return { error: 'Este orçamento não pode ser enviado no estado atual' }
  }

  // 4. Resolver operação do documento (documents.operation_id ?? cases.operation_id)
  //    O PostgREST retorna a relação como array; pegamos o primeiro elemento se existir.
  const rawCases = doc.cases as unknown
  const caseOpId: string | null =
    Array.isArray(rawCases)
      ? ((rawCases[0] as { operation_id: string | null } | undefined)?.operation_id ?? null)
      : ((rawCases as { operation_id: string | null } | null)?.operation_id ?? null)
  const operationId: string | null = (doc as any).operation_id ?? caseOpId ?? null

  if (!operationId) {
    return { error: 'Este orçamento não está vinculado a uma operação. Contate o administrador.' }
  }

  // 5. Autorização: o usuário deve ser técnico e membro ativo da operação do orçamento
  const { data: tech } = await supabase
    .from('technicians')
    .select('id')
    .eq('user_id', user.id)
    .single()

  if (!tech) {
    return { error: 'Usuário não cadastrado como técnico' }
  }

  const { data: member } = await supabase
    .from('operation_members')
    .select('id')
    .eq('technician_id', tech.id)
    .eq('operation_id', operationId)
    .is('left_at', null)
    .single()

  if (!member) {
    return { error: 'Você não é membro ativo da operação deste orçamento' }
  }

  // 6. Verificar permissão can_create_individual_estimate
  const { data: estimPerm } = await supabase
    .from('technician_permissions')
    .select('permission')
    .eq('technician_id', tech.id)
    .eq('permission', 'can_create_individual_estimate')
    .single()

  if (!estimPerm) {
    return { error: 'Você não tem permissão para enviar orçamentos individuais' }
  }

  // 7. Para 'pending': confirmar que é um orçamento mobile legado (source_type check)
  //    (tem ao menos um item com source_type = 'mobile_estimate')
  if (doc.approval_status === 'pending') {
    const { count } = await supabase
      .from('document_items')
      .select('*', { count: 'exact', head: true })
      .eq('document_id', documentId)
      .eq('source_type', 'mobile_estimate')

    if (!count || count === 0) {
      return { error: 'Este orçamento não foi criado pelo app mobile e não pode ser enviado por aqui' }
    }
  }

  // 8. Verificar que há ao menos um painel mobile avaliado (qualquer preço, incluindo ¥0 — sem dano é aceito)
  const { count: itemCount } = await supabase
    .from('document_items')
    .select('*', { count: 'exact', head: true })
    .eq('document_id', documentId)
    .eq('source_type', 'mobile_estimate')

  if (!itemCount || itemCount === 0) {
    return { error: 'Avalie ao menos um painel antes de enviar' }
  }

  // 9. UPDATE atômico: o segundo filtro .in() garante que só altera se
  //    ainda estiver em estado elegível — protege contra envio duplo.
  //    submitted_at e submitted_by do primeiro envio são preservados:
  //    se o status já saiu dos estados elegíveis, o UPDATE não executa.
  const now = new Date().toISOString()

  const { data: updated, error } = await supabase
    .from('documents')
    .update({
      approval_status: 'submitted',
      submitted_at: now,
      submitted_by: user.id,
    })
    .eq('id', documentId)
    .in('approval_status', estadosElegiveis)
    .select('id')

  if (error) return { error: error.message }

  // 10. Confirmar que exatamente 1 linha foi alterada
  if (!updated || updated.length === 0) {
    return { error: 'O orçamento foi alterado por outro processo. Recarregue e tente novamente.' }
  }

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
