import { estimateCopy } from '@/lib/estimate-language'
import {
  Document, Page, View, Text, StyleSheet,
} from '@react-pdf/renderer'

const NAVY = '#1B2744'
const CYAN = '#00B8CF'
const BORD = '#D1D5DB'
const LBKG = '#F5F6F7'

const s = StyleSheet.create({
  page: { fontFamily: 'NotoSansJP', fontSize: 9, color: '#1a1a1a', padding: '30px 48px 36px' },
  row: { flexDirection: 'row' },
  col: { flexDirection: 'column' },

  // Header
  title: { fontSize: 22, fontFamily: 'NotoSansJP', fontWeight: 700, color: NAVY, letterSpacing: 6 },
  titleUnder: { height: 2, backgroundColor: CYAN, width: 180, marginTop: 6 },
  metaText: { fontSize: 8, color: '#444', lineHeight: 1.8, textAlign: 'right' },

  // Customer
  customerName: { fontSize: 13, fontFamily: 'NotoSansJP', fontWeight: 700, marginBottom: 4 },
  subjectText: { fontSize: 8, marginBottom: 2 },
  openingText: { fontSize: 7, color: '#555' },

  // Total box
  totalBox: { flexDirection: 'row', border: `1px solid ${NAVY}`, marginBottom: 6, marginTop: 12 },
  totalLabel: { backgroundColor: NAVY, color: '#fff', padding: '8px 12px', fontSize: 9, fontFamily: 'NotoSansJP', fontWeight: 700, justifyContent: 'center', width: 130 },
  totalValue: { flex: 1, alignItems: 'flex-end', justifyContent: 'center', padding: '6px 16px' },
  totalNumber: { fontSize: 20, fontFamily: 'NotoSansJP', fontWeight: 700 },
  condText: { fontSize: 7, color: '#666', marginBottom: 16 },

  // Section header
  secHead: { fontSize: 8, fontFamily: 'NotoSansJP', fontWeight: 700, color: NAVY, marginBottom: 5 },

  // Table
  table: { marginBottom: 16 },
  thRow: { flexDirection: 'row', backgroundColor: NAVY },
  th: { color: '#fff', fontSize: 8, fontFamily: 'NotoSansJP', fontWeight: 700, padding: '4px 6px', borderRight: '1px solid #2d3a5c' },
  tdRow: { flexDirection: 'row', borderBottom: `1px solid ${BORD}` },
  td: { fontSize: 8, padding: '4px 6px', borderRight: `1px solid ${BORD}` },
  tdBold: { fontSize: 8, fontFamily: 'NotoSansJP', fontWeight: 700, padding: '4px 6px', borderRight: `1px solid ${BORD}` },
  tdLabel: { fontSize: 8, padding: '4px 6px', backgroundColor: LBKG, borderRight: `1px solid ${BORD}`, width: 70 },

  // Totals
  totRow: { flexDirection: 'row', borderBottom: `1px solid ${BORD}` },
  totCell: { fontSize: 8, padding: '5px 8px' },
  totCellR: { fontSize: 8, padding: '5px 8px', textAlign: 'right' },
  grandRow: { flexDirection: 'row', backgroundColor: NAVY },
  grandCell: { color: '#fff', fontSize: 9, fontFamily: 'NotoSansJP', fontWeight: 700, padding: '6px 8px' },
  grandCellR: { color: '#fff', fontSize: 12, fontFamily: 'NotoSansJP', fontWeight: 700, padding: '4px 8px', textAlign: 'right' },

  // Issuer
  issuerTitle: { fontSize: 8, fontFamily: 'NotoSansJP', fontWeight: 700, marginBottom: 4 },
  issuerText: { fontSize: 7.5, lineHeight: 1.8, color: '#333' },
  sealBox: { border: '1.5px solid #aaa', width: 60, height: 60, alignItems: 'center', justifyContent: 'center' },
  sealText: { fontSize: 14, color: '#aaa' },

  // Notes
  notesTitle: { fontSize: 8, fontFamily: 'NotoSansJP', fontWeight: 700, marginBottom: 4 },
  notesBox: { border: `1px solid ${BORD}`, padding: '6px 10px', fontSize: 8, lineHeight: 1.8, color: '#333' },
})


type DocItem = {
  section: string
  part_id?: string
  part_label?: string
  description?: string
  dent_count: number
  subtotal: number
}

type Props = {
  doc: Record<string, any>
  items: DocItem[]
  customer: Record<string, any> | null
  vehicle: Record<string, any> | null
  meta: Record<string, string>
}

export default function EstimativaPDF({ doc, items, customer, vehicle, meta }: Props) {
  const pdr  = items.filter(it => it.section === 'pdr' && (it.subtotal || 0) > 0)
  const anc  = items.filter(it => it.section === 'ancillary' && (it.subtotal || 0) > 0)
  const trav = items.filter(it => it.section === 'travel' && (it.subtotal || 0) > 0)

  const sum = (arr: DocItem[]) => arr.reduce((s, it) => s + (it.subtotal || 0), 0)
  const pdrSub  = sum(pdr)
  const ancSub  = sum(anc)
  const travSub = sum(trav)
  const pdrDents = pdr.reduce((s, it) => s + (it.dent_count || 0), 0)
  const subtotal = pdrSub + ancSub + travSub
  const taxAmt   = Math.round(subtotal * 0.1)
  const total    = subtotal + taxAmt

  const { t, money: fmt, date, customer: customerName, part, subject: formatSubject, conditions: formatConditions } = estimateCopy(doc.document_language)

  const vehicleRows = [
    { label: t('model'),    value: vehicle ? `${vehicle.make ?? ''} ${vehicle.model ?? ''}`.trim() : '—' },
    { label: t('modelCode'),    value: meta.vehicle_model_code || '—' },
    { label: t('plate'), value: vehicle?.plate || '—' },
    { label: t('vin'), value: meta.vehicle_vin || '—' },
    { label: t('firstRegistration'), value: meta.vehicle_first_reg || (vehicle?.year ? `${vehicle.year}` : '—') },
    { label: t('mileage'), value: meta.vehicle_km && !isNaN(Number(meta.vehicle_km)) ? `${Number(meta.vehicle_km).toLocaleString('ja-JP')}km` : '—' },
    { label: t('damage'), value: meta.vehicle_accident || formatSubject(doc.subject) },
  ]

  return (
    <Document>
      <Page size="A4" style={s.page}>

        {/* Header */}
        <View style={[s.row, { justifyContent: 'space-between', marginBottom: 14 }]}>
          <View>
            <Text style={s.title}>{t('title')}</Text>
            <View style={s.titleUnder} />
          </View>
          <View>
            <Text style={s.metaText}>{t('number')}: {doc.doc_number}</Text>
            <Text style={s.metaText}>{t('date')}: {date(doc.issued_at)}</Text>
          </View>
        </View>

        {/* Customer */}
        <View style={{ marginBottom: 10 }}>
          <Text style={s.customerName}>{customerName(customer?.name)}</Text>
          <Text style={s.subjectText}>{t('subject')}: {formatSubject(doc.subject)}</Text>
          <Text style={s.openingText}>{t('opening')}</Text>
        </View>

        {/* Total box */}
        <View style={s.totalBox}>
          <View style={s.totalLabel}><Text>{t('estimateTotal')}</Text></View>
          <View style={s.totalValue}><Text style={s.totalNumber}>{fmt(total)}</Text></View>
        </View>
        <Text style={s.condText}>{formatConditions(doc.conditions)}</Text>

        {/* Vehicle */}
        <Text style={s.secHead}>■ {t('vehicle')}</Text>
        <View style={[s.table, { border: `1px solid ${BORD}` }]}>
          {vehicleRows.map(r => (
            <View key={r.label} style={[s.row, { borderBottom: `1px solid ${BORD}` }]}>
              <Text style={s.tdLabel}>{r.label}</Text>
              <Text style={[s.td, { flex: 1 }]}>{r.value}</Text>
            </View>
          ))}
        </View>

        {/* PDR */}
        {pdr.length > 0 && (
          <View style={s.table}>
            <Text style={s.secHead}>■ {t('pdr')}</Text>
            <View style={[s.thRow, { border: `1px solid ${NAVY}` }]}>
              <Text style={[s.th, { flex: 2 }]}>{t('part')}</Text>
              <Text style={[s.th, { width: 50, textAlign: 'right' }]}>{t('dents')}</Text>
              <Text style={[s.th, { width: 80, textAlign: 'right' }]}>{t('exclTax')}</Text>
              <Text style={[s.th, { width: 80, textAlign: 'right', borderRight: 0 }]}>{t('inclTax')}</Text>
            </View>
            {pdr.map((it, i) => (
              <View key={i} style={[s.tdRow, { border: `1px solid ${BORD}`, borderTop: 0 }]}>
                <Text style={[s.td, { flex: 2 }]}>{part(it)}</Text>
                <Text style={[s.td, { width: 50, textAlign: 'right' }]}>{it.dent_count}{t('dentSuffix')}</Text>
                <Text style={[s.td, { width: 80, textAlign: 'right' }]}>{fmt(it.subtotal)}</Text>
                <Text style={[s.td, { width: 80, textAlign: 'right', borderRight: 0 }]}>{fmt(Math.round(it.subtotal * 1.1))}</Text>
              </View>
            ))}
            <View style={[s.tdRow, { border: `1px solid ${BORD}`, borderTop: 0 }]}>
              <Text style={[s.tdBold, { flex: 2 }]}>{t('pdrSubtotal')}</Text>
              <Text style={[s.tdBold, { width: 50, textAlign: 'right' }]}>{pdrDents}{t('dentSuffix')}</Text>
              <Text style={[s.tdBold, { width: 80, textAlign: 'right' }]}>{fmt(pdrSub)}</Text>
              <Text style={[s.tdBold, { width: 80, textAlign: 'right', borderRight: 0 }]}>{fmt(Math.round(pdrSub * 1.1))}</Text>
            </View>
          </View>
        )}

        {/* Ancillary */}
        {anc.length > 0 && (
          <View style={s.table}>
            <Text style={s.secHead}>■ {t('ancillary')}</Text>
            <View style={[s.thRow, { border: `1px solid ${NAVY}` }]}>
              <Text style={[s.th, { flex: 2 }]}>{t('item')}</Text>
              <Text style={[s.th, { width: 90, textAlign: 'right' }]}>{t('exclTax')}</Text>
              <Text style={[s.th, { width: 90, textAlign: 'right', borderRight: 0 }]}>{t('inclTax')}</Text>
            </View>
            {anc.map((it, i) => (
              <View key={i} style={[s.tdRow, { border: `1px solid ${BORD}`, borderTop: 0 }]}>
                <Text style={[s.td, { flex: 2 }]}>{it.description || it.part_label || '—'}</Text>
                <Text style={[s.td, { width: 90, textAlign: 'right' }]}>{fmt(it.subtotal)}</Text>
                <Text style={[s.td, { width: 90, textAlign: 'right', borderRight: 0 }]}>{fmt(Math.round(it.subtotal * 1.1))}</Text>
              </View>
            ))}
            <View style={[s.tdRow, { border: `1px solid ${BORD}`, borderTop: 0 }]}>
              <Text style={[s.tdBold, { flex: 2 }]}>{t('subtotal')}</Text>
              <Text style={[s.tdBold, { width: 90, textAlign: 'right' }]}>{fmt(ancSub)}</Text>
              <Text style={[s.tdBold, { width: 90, textAlign: 'right', borderRight: 0 }]}>{fmt(Math.round(ancSub * 1.1))}</Text>
            </View>
          </View>
        )}

        {/* Travel */}
        {trav.length > 0 && (
          <View style={s.table}>
            <Text style={s.secHead}>■ {t('travel')}</Text>
            <View style={[s.thRow, { border: `1px solid ${NAVY}` }]}>
              <Text style={[s.th, { flex: 2 }]}>{t('item')}</Text>
              <Text style={[s.th, { width: 90, textAlign: 'right' }]}>{t('exclTax')}</Text>
              <Text style={[s.th, { width: 90, textAlign: 'right', borderRight: 0 }]}>{t('inclTax')}</Text>
            </View>
            {trav.map((it, i) => (
              <View key={i} style={[s.tdRow, { border: `1px solid ${BORD}`, borderTop: 0 }]}>
                <Text style={[s.td, { flex: 2 }]}>{it.description || it.part_label || '—'}</Text>
                <Text style={[s.td, { width: 90, textAlign: 'right' }]}>{fmt(it.subtotal)}</Text>
                <Text style={[s.td, { width: 90, textAlign: 'right', borderRight: 0 }]}>{fmt(Math.round(it.subtotal * 1.1))}</Text>
              </View>
            ))}
            <View style={[s.tdRow, { border: `1px solid ${BORD}`, borderTop: 0 }]}>
              <Text style={[s.tdBold, { flex: 2 }]}>{t('subtotal')}</Text>
              <Text style={[s.tdBold, { width: 90, textAlign: 'right' }]}>{fmt(travSub)}</Text>
              <Text style={[s.tdBold, { width: 90, textAlign: 'right', borderRight: 0 }]}>{fmt(Math.round(travSub * 1.1))}</Text>
            </View>
          </View>
        )}

        {/* Grand total */}
        <Text style={s.secHead}>■ {t('summary')}</Text>
        <View style={{ border: `1px solid ${BORD}`, marginBottom: 14 }}>
          <View style={s.totRow}>
            <Text style={[s.totCell, { flex: 1 }]}>{t('subtotalExclTax')}</Text>
            <Text style={[s.totCellR, { width: 100 }]}>{fmt(subtotal)}</Text>
          </View>
          <View style={s.totRow}>
            <Text style={[s.totCell, { flex: 1 }]}>{t('tax')}</Text>
            <Text style={[s.totCellR, { width: 100 }]}>{fmt(taxAmt)}</Text>
          </View>
          <View style={s.grandRow}>
            <Text style={[s.grandCell, { flex: 1 }]}>{t('total')}</Text>
            <Text style={[s.grandCellR, { width: 100 }]}>{fmt(total)}</Text>
          </View>
        </View>

        {/* Issuer */}
        <View wrap={false} style={[s.row, { justifyContent: 'space-between', marginBottom: 16 }]}>
          <View>
            <Text style={s.issuerTitle}>{t('issuer')}</Text>
            <Text style={s.issuerText}>D'LEON</Text>
            <Text style={s.issuerText}>{t('taxNumber')}: T5810906411674</Text>
            <Text style={s.issuerText}>{t('contactPerson')}: BARROS LEON GABRIEL</Text>
            <Text style={s.issuerText}>{t('contact')}: 080-1586-0585 (LEON KAMILA)</Text>
          </View>
          <View style={s.sealBox}>
            <Text style={s.sealText}>{t('seal')}</Text>
          </View>
        </View>

        {/* Notes */}
        {doc.notes ? (
          <View>
            <Text style={s.notesTitle}>{t('notes')}</Text>
            <View style={s.notesBox}>
              <Text>{doc.notes}</Text>
            </View>
          </View>
        ) : null}

      </Page>
    </Document>
  )
}
