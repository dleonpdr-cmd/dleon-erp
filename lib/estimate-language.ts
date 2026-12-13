export const estimateLanguages = { ja: '日本語', en: 'English', pt: 'Português' }
export type EstimateLanguage = keyof typeof estimateLanguages

export function isEstimateLanguage(value: unknown): value is EstimateLanguage {
  return typeof value === 'string' && Object.hasOwn(estimateLanguages, value)
}

const labels = {
  title: ['御見積書', 'Estimate', 'Orçamento'],
  number: ['見積番号', 'Estimate number', 'Número do orçamento'],
  date: ['発行日', 'Issue date', 'Data de emissão'],
  subject: ['件名', 'Subject', 'Assunto'],
  opening: ['平素は格別のご高配を賜り、厚く御礼申し上げます。下記の通りお見積り申し上げます。', 'Thank you for your business. Please find our estimate below.', 'Agradecemos a preferência. Segue nosso orçamento.'],
  estimateTotal: ['御見積金額（税込）', 'Estimate total (incl. tax)', 'Total do orçamento (com imposto)'],
  vehicle: ['御見積車両', 'Vehicle', 'Veículo'],
  model: ['車名', 'Vehicle name', 'Modelo do veículo'],
  modelCode: ['型式', 'Model code', 'Código do modelo'],
  plate: ['登録番号', 'Registration plate', 'Placa'],
  vin: ['車台番号', 'Chassis number', 'Chassi'],
  firstRegistration: ['初度登録', 'First registration', 'Primeiro registro'],
  mileage: ['走行距離', 'Mileage', 'Quilometragem'],
  damage: ['事故内容', 'Damage details', 'Descrição do dano'],
  pdr: ['デントリペア（PDR）作業工賃', 'Paintless dent repair (PDR)', 'Martelinho de ouro (PDR)'],
  pdrSubtotal: ['PDR作業工賃 小計', 'PDR subtotal', 'Subtotal de PDR'],
  part: ['部位', 'Part', 'Peça'],
  dents: ['凹み数', 'Dent count', 'Amassados'],
  dentSuffix: ['発', '', ''],
  exclTax: ['金額（税抜）', 'Amount (excl. tax)', 'Valor sem imposto'],
  inclTax: ['金額（税込）', 'Amount (incl. tax)', 'Valor com imposto'],
  ancillary: ['付帯費用', 'Additional charges', 'Despesas adicionais'],
  travel: ['遠方対応費', 'Travel charges', 'Despesas de deslocamento'],
  item: ['項目', 'Item', 'Item'],
  subtotal: ['小計', 'Subtotal', 'Subtotal'],
  summary: ['御見積合計', 'Estimate summary', 'Resumo do orçamento'],
  subtotalExclTax: ['税抜合計', 'Subtotal (excl. tax)', 'Subtotal sem imposto'],
  tax: ['消費税（10%）', 'Consumption tax (10%)', 'Imposto sobre consumo (10%)'],
  total: ['合計（税込）', 'Total (incl. tax)', 'Total com imposto'],
  issuer: ['発行者', 'Issued by', 'Emissor'],
  taxNumber: ['登録番号', 'Tax registration number', 'Número de registro fiscal'],
  contactPerson: ['担当者', 'Contact person', 'Responsável'],
  contact: ['連絡先', 'Contact', 'Contato'],
  seal: ['印', 'Seal', 'Carimbo'],
  issuerNote: ['住所・社印は正式版にて追記いたします。', 'Address and company seal will be added to the final version.', 'O endereço e o carimbo da empresa serão incluídos na versão final.'],
  notes: ['備考', 'Notes', 'Observações'],
  defaultSubject: ['雹害（ひょう害）修理費用 御見積', 'Hail damage repair estimate', 'Orçamento de reparo de danos por granizo'],
  inspectionSubject: ['車両状態確認 — 見積依頼', 'Vehicle condition assessment — estimate request', 'Avaliação do veículo — solicitação de orçamento'],
  conditions: ['有効期限：発行日より30日間 ／ 納期：ご協議の上決定', 'Valid for 30 days from issue. Turnaround to be agreed.', 'Válido por 30 dias a partir da emissão. Prazo de entrega a combinar.'],
  emailIntro: ['下記車両のお見積書をお送りいたします。', 'Please find attached our estimate for the vehicle below.', 'Segue em anexo o orçamento para o veículo abaixo.'],
  emailClosing: ['ご不明点や修正のご希望がございましたら、お気軽にご連絡ください。', 'Please contact us with any questions or changes.', 'Entre em contato se tiver dúvidas ou precisar de ajustes.'],
} satisfies Record<string, [string, string, string]>

type Label = keyof typeof labels
const index = { ja: 0, en: 1, pt: 2 } as const
const locale = { ja: 'ja-JP', en: 'en', pt: 'pt-BR' } as const

const parts: Record<string, [string, string, string]> = {
  roof: ['ルーフ', 'Roof', 'Teto'],
  hood: ['フード', 'Hood', 'Capô'],
  trunk: ['トランク', 'Trunk lid', 'Tampa do porta-malas'],
  front_door_rh: ['フロントドア右', 'Right front door', 'Porta dianteira direita'],
  front_door_lh: ['フロントドア左', 'Left front door', 'Porta dianteira esquerda'],
  rear_door_rh: ['リヤドア右', 'Right rear door', 'Porta traseira direita'],
  rear_door_lh: ['リヤドア左', 'Left rear door', 'Porta traseira esquerda'],
  front_fender_rh: ['フロントフェンダー右', 'Right front fender', 'Para-lama dianteiro direito'],
  front_fender_lh: ['フロントフェンダー左', 'Left front fender', 'Para-lama dianteiro esquerdo'],
  quarter_rh: ['クォーターパネル右', 'Right quarter panel', 'Lateral traseira direita'],
  quarter_lh: ['クォーターパネル左', 'Left quarter panel', 'Lateral traseira esquerda'],
  pillar_rh: ['ピラー右', 'Right pillar', 'Coluna direita'],
  pillar_lh: ['ピラー左', 'Left pillar', 'Coluna esquerda'],
  front_bumper: ['フロントバンパー', 'Front bumper', 'Para-choque dianteiro'],
  rear_bumper: ['リヤバンパー', 'Rear bumper', 'Para-choque traseiro'],
}

const mobilePartIds: Record<string, string> = {
  lf: 'front_fender_lh',
  rf: 'front_fender_rh',
  ld: 'front_door_lh',
  rd: 'front_door_rh',
  lrd: 'rear_door_lh',
  rrd: 'rear_door_rh',
  lq: 'quarter_lh',
  rq: 'quarter_rh',
  rear: 'rear_bumper',
}

function catalogPartKey(id: string | undefined) {
  const raw = id ?? ''
  return Object.hasOwn(mobilePartIds, raw) ? mobilePartIds[raw] : raw.replace(/^fender_/, 'front_fender_')
}

/** IDs do catálogo de peças, na ordem do dicionário. */
export const catalogPartIds: string[] = Object.keys(parts)

/** Converte o nome salvo em vehicle_parts ("Front Door RH", "Fender LH") para um part_id do catálogo. */
export function catalogIdFromPartName(name: string | null | undefined) {
  const key = (name ?? '').trim().toLowerCase().replace(/[\s-]+/g, '_').replace(/^fender_/, 'front_fender_')
  return Object.hasOwn(parts, key) ? key : null
}

/** Nome do catálogo no idioma pedido (ou null se o id não existir). */
export function catalogPartName(id: string, language: EstimateLanguage) {
  return Object.hasOwn(parts, id) ? parts[id][index[language]] : null
}

/** True quando o part_id é uma peça do catálogo (o nome sai traduzido no documento). */
export function isCatalogPart(item: { part_id?: string }) {
  return Object.hasOwn(parts, catalogPartKey(item.part_id))
}

export function estimateCopy(value: unknown) {
  const language = isEstimateLanguage(value) ? value : 'ja'
  const t = (key: Label) => labels[key][index[language]]
  return {
    t,
    money: (amount: number | null | undefined) => amount == null || !Number.isFinite(amount)
      ? '—' : '¥' + amount.toLocaleString(locale[language]),
    date: (value: string | null | undefined) => new Intl.DateTimeFormat(
      language === 'ja' ? 'ja-JP-u-ca-japanese' : locale[language],
      { dateStyle: 'long', timeZone: 'Asia/Tokyo' },
    ).format(value ? new Date(value) : new Date()),
    customer: (name: string | undefined) => language === 'ja' && name ? name + ' 様' : name || '—',
    part: (item: { part_id?: string; part_label?: string; description?: string }) => {
      const id = item.part_id ?? ''
      const key = Object.hasOwn(mobilePartIds, id) ? mobilePartIds[id] : id.replace(/^fender_/, 'front_fender_')
      return (Object.hasOwn(parts, key) ? parts[key][index[language]] : item.part_label || item.description) || '—'
    },
    subject: (text: string | null | undefined) => {
      if (!text || text === labels.defaultSubject[0]) return t('defaultSubject')
      return text === labels.inspectionSubject[0] ? t('inspectionSubject') : text
    },
    conditions: (text: string | null | undefined) =>
      !text || text === labels.conditions[0] || text === '有効期限：発行日よら30日間 ／ 納期：ご協議の上決定'
        ? t('conditions') : text,
  }
}
