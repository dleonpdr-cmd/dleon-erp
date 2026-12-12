import type { AppLanguage } from '@/lib/app-language'

const reasons = {
  dent_remaining: { pt: 'Ainda tem amassado', ja: 'へこみが残っている', en: 'Dent remains' },
  finish_review: { pt: 'Revisar acabamento', ja: '仕上がりの再確認', en: 'Review the finish' },
  other: { pt: 'Outro', ja: 'その他', en: 'Other' },
}

export type SimpleQCReturnReason = keyof typeof reasons
export type SimpleQCReturn = {
  reason: SimpleQCReturnReason
  itemIds: string[]
  note: string
}

export const simpleQCReturnReasons = Object.keys(reasons) as SimpleQCReturnReason[]
export const simpleQCReturnNoteLimit = 1000

export function isSimpleQCReturnReason(value: unknown): value is SimpleQCReturnReason {
  return typeof value === 'string' && Object.hasOwn(reasons, value)
}

export function simpleQCReturnReasonLabel(reason: SimpleQCReturnReason, language: AppLanguage) {
  return reasons[reason][language]
}
