// Categories of the cash journal, copied from the treasurer sheet's «Data» tab. Rules only check the size, so changing
// these lists needs no rules publish.

/** Manual income. «Ігрові вечори» and «Абонементи» are not here: they come in automatically from /payments/ and
 * /payments/subs/ (old manual «Абонементи» entries still count). */
export const INCOME_CATEGORIES: readonly string[] = [
  'Внутрішні події FMC', 'Турніри EG', 'Подарункові сертифікати', 'Підвішений вечір', 'Корпоративи', 'Суборенда',
  'Інші доходи',
];
export const EXPENSE_CATEGORIES: readonly string[] = [
  'Оренда', 'Прибирання', 'Реклама', 'Інтернет', 'Придбання основних засобів', 'Прикраси до свят', 'Комісія банку', 'Вода',
  'Оплата суддям FMC', 'Витрати на турніри EG', 'Оплата суддям турніри EG', 'Призові на турнірах EG',
  'Витрати на внутрішні події FMC', 'Річний внесок EG', 'Майстер класи', 'Інші витрати', 'Банка "Річний турнір"',
  'Оплата оргу', 'Призові за сезони в клубі', 'Благодійність', 'Банка "Призові за сезон"',
];
export const TRANSFER_CATEGORY = 'Переміщення';
export const EVENING_CATEGORY = 'Ігрові вечори';
export const REPAYMENT_CATEGORY = 'Погашення боргу';
