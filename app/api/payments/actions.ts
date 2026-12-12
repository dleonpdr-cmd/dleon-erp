'use server'

import { createSupabaseServerClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'

// ─── Types ────────────────────────────────────────────────────────────────────

export type Payment = {
  id:             string
  case_id:        string
  amount:         number
  paid_at:        string
  method:         string
  account:        string | null
  reference:      string | null
  notes:          string | null
  attachment_url: string | null
  status:         'confirmed' | 'cancelled'
  created_by:     string | null
  created_at:     string
  // joined
  profiles?: { email: string } | null
}

export type PaymentStatus = 'pending' | 'partial' | 'paid' | 'overdue'

// ─── Helpers ─────────────────────────────────────────────────────────────────

function computeStatus(total: number, received: number): PaymentStatus {
  if (received <= 0)         return 'pending'
  if (received >= total)     return 'paid'
  return 'partial'
}

// ─── getPaymentsForCase ───────────────────────────────────────────────────────

export async function getPaymentsForCase(caseId: string): Promise<{
  data: Payment[]
  received: number
  balance: number
  status: PaymentStatus
  total: number
}> {
  const supabase = await createSupabaseServerClient()

  const [caseRes, paymentsRes] = await Promise.all([
    supabase.from('cases').select('total_amount, payment_status').eq('id', caseId).single(),
    supabase.from('payments')
      .select('*')
      .eq('case_id', caseId)
      .order('paid_at', { ascending: false }),
  ])

  const total    = Number(caseRes.data?.total_amount ?? 0)
  const payments = paymentsRes.data ?? []
  const received = payments
    .filter(p => p.status === 'confirmed')
    .reduce((s, p) => s + Number(p.amount), 0)

  return {
    data:     payments,
    received,
    balance:  total - received,
    status:   computeStatus(total, received),
    total,
  }
}

// ─── createPayment ────────────────────────────────────────────────────────────

export async function createPayment(
  caseId: string,
  payload: {
    amount:     number
    paid_at:    string
    method:     string
    account?:   string
    reference?: string
    notes?:     string
  }
): Promise<{ error: string | null }> {
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  if (!payload.amount || payload.amount <= 0) return { error: 'Valor inválido' }

  // Fetch current case
  const { data: caso } = await supabase
    .from('cases')
    .select('total_amount')
    .eq('id', caseId)
    .single()
  if (!caso) return { error: 'Caso não encontrado' }

  // Insert payment
  const { error: insertErr } = await supabase.from('payments').insert({
    case_id:    caseId,
    amount:     payload.amount,
    paid_at:    payload.paid_at,
    method:     payload.method,
    account:    payload.account   ?? null,
    reference:  payload.reference ?? null,
    notes:      payload.notes     ?? null,
    status:     'confirmed',
    created_by: user.id,
  })
  if (insertErr) return { error: insertErr.message }

  // Recalculate payment_status
  const { data: allPayments } = await supabase
    .from('payments')
    .select('amount')
    .eq('case_id', caseId)
    .eq('status', 'confirmed')

  const received = (allPayments ?? []).reduce((s, p) => s + Number(p.amount), 0)
  const total    = Number(caso.total_amount)
  const newStatus = computeStatus(total, received)

  await supabase.from('cases').update({ payment_status: newStatus }).eq('id', caseId)

  revalidatePath(`/cases/${caseId}`)
  revalidatePath('/pagamentos')
  return { error: null }
}

// ─── cancelPayment ────────────────────────────────────────────────────────────

export async function cancelPayment(
  paymentId: string,
  caseId:    string
): Promise<{ error: string | null }> {
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { error: 'Não autenticado' }

  // Soft delete: mark as cancelled
  const { error } = await supabase
    .from('payments')
    .update({ status: 'cancelled' })
    .eq('id', paymentId)
  if (error) return { error: error.message }

  // Recalculate payment_status
  const [caseRes, paymentsRes] = await Promise.all([
    supabase.from('cases').select('total_amount').eq('id', caseId).single(),
    supabase.from('payments').select('amount').eq('case_id', caseId).eq('status', 'confirmed'),
  ])

  const total    = Number(caseRes.data?.total_amount ?? 0)
  const received = (paymentsRes.data ?? []).reduce((s, p) => s + Number(p.amount), 0)
  const newStatus = computeStatus(total, received)

  await supabase.from('cases').update({ payment_status: newStatus }).eq('id', caseId)

  revalidatePath(`/cases/${caseId}`)
  revalidatePath('/pagamentos')
  return { error: null }
}

// ─── listarWorkOrdersParaFaturar ──────────────────────────────────────────────
// Retorna work_orders com status 'ready_to_invoice' e sem fatura vinculada.
// Lidas diretamente de work_orders para incluir fatura_id (não presente na view).

export type WorkOrderParaFaturar = {
  id: string
  wo_number: string
  ready_to_invoice_at: string | null
  qc_required: boolean
  tracking_mode: string
  invoice_amount: number | null
  case: {
    case_number: string
    customer_id: string
    customer_name: string
    vehicle_make: string
    vehicle_model: string
    vehicle_plate: string
  }
}

export async function listarWorkOrdersParaFaturar(): Promise<{
  data: WorkOrderParaFaturar[]
  error: string | null
}> {
  const supabase = await createSupabaseServerClient()

  const { data, error } = await supabase
    .from('work_orders')
    .select(`
      id, wo_number, ready_to_invoice_at, qc_required, tracking_mode,
      estimate:documents!document_id(doc_type, total_amount),
      cases!inner(
        case_number, total_amount, customer_id,
        customers!inner(name),
        vehicles!inner(make, model, plate)
      )
    `)
    .eq('status', 'ready_to_invoice')
    .is('fatura_id', null)
    .order('ready_to_invoice_at')

  if (error) return { data: [], error: error.message }

  const mapped = (data ?? []).map((wo: any) => ({
    id:                  wo.id,
    wo_number:           wo.wo_number,
    ready_to_invoice_at: wo.ready_to_invoice_at,
    qc_required:         wo.qc_required,
    tracking_mode:       wo.tracking_mode,
    invoice_amount:      wo.estimate?.doc_type === 'estimate' && wo.estimate.total_amount != null
      ? Number(wo.estimate.total_amount)
      : Number(wo.cases.total_amount) > 0 ? Number(wo.cases.total_amount) : null,
    case: {
      case_number:   wo.cases.case_number,
      customer_id:   wo.cases.customer_id,
      customer_name: wo.cases.customers?.name ?? '—',
      vehicle_make:  wo.cases.vehicles?.make ?? '',
      vehicle_model: wo.cases.vehicles?.model ?? '',
      vehicle_plate: wo.cases.vehicles?.plate ?? '',
    },
  }))

  return { data: mapped, error: null }
}

// ─── criarFaturaWorkOrders ────────────────────────────────────────────────────
// Chama a RPC faturar_work_orders (atômica, à prova de concorrência).
// Validações de negócio (perfil, lista vazia, duplicatas, cliente) são feitas
// na RPC. Aqui apenas passamos os parâmetros e tratamos o retorno.

export async function criarFaturaWorkOrders(params: {
  workOrderIds: string[]
  customerId: string
  valorTotal: number
  dataVencimento: string
  observacoes?: string
}): Promise<{ faturaId: string | null; error: string | null }> {
  const supabase = await createSupabaseServerClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return { faturaId: null, error: 'Não autenticado' }

  if (!params.workOrderIds.length) return { faturaId: null, error: 'Nenhuma OS selecionada' }
  if (params.valorTotal <= 0)      return { faturaId: null, error: 'Valor deve ser maior que zero' }

  const { data, error } = await supabase.rpc('faturar_work_orders', {
    p_work_order_ids:  params.workOrderIds,
    p_customer_id:     params.customerId,
    p_valor_total:     params.valorTotal,
    p_data_vencimento: params.dataVencimento,
    p_observacoes:     params.observacoes ?? null,
  })

  if (error) return { faturaId: null, error: error.message }

  revalidatePath('/pagamentos')
  revalidatePath('/work-orders')
  return { faturaId: data as string, error: null }
}

// ─── getAllPaymentSummaries (for /pagamentos overview) ────────────────────────

export async function getAllPaymentSummaries() {
  const supabase = await createSupabaseServerClient()

  const { data: cases } = await supabase
    .from('cases')
    .select('id, case_number, total_amount, payment_status, customers(name)')
    .order('created_at', { ascending: false })

  const { data: payments } = await supabase
    .from('payments')
    .select('case_id, amount, status')
    .eq('status', 'confirmed')

  const byCase = new Map<string, number>()
  for (const p of payments ?? []) {
    byCase.set(p.case_id, (byCase.get(p.case_id) ?? 0) + Number(p.amount))
  }

  return (cases ?? []).map((c: any) => ({
    id:             c.id,
    case_number:    c.case_number,
    total_amount:   Number(c.total_amount ?? 0),
    received:       byCase.get(c.id) ?? 0,
    balance:        Number(c.total_amount ?? 0) - (byCase.get(c.id) ?? 0),
    payment_status: c.payment_status,
    customer_name:  c.customers?.name ?? '—',
  }))
}
