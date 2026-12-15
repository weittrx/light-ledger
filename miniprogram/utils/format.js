const { getCategoryMeta } = require('./constants')
const { shortDate } = require('./date')

const MAX_CENTS = 100000000

function formatMoney(cents) {
  const value = Number(cents || 0)
  const negative = value < 0
  const absolute = Math.abs(value)
  const yuan = Math.floor(absolute / 100)
  const fraction = String(absolute % 100).padStart(2, '0')
  const yuanText = String(yuan).replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  return `${negative ? '-' : ''}${yuanText}.${fraction}`
}

function formatCurrency(cents) {
  const value = Number(cents || 0)
  return `${value < 0 ? '-¥' : '¥'}${formatMoney(Math.abs(value))}`
}

function centsToInput(cents) {
  const value = Number(cents || 0)
  if (!value) {
    return ''
  }
  return (value / 100).toFixed(2)
}

function parseMoneyToCents(input, options) {
  const allowZero = Boolean(options && options.allowZero)
  const text = String(input === undefined || input === null ? '' : input).trim()
  if (!text) {
    return { ok: false, message: '请输入金额' }
  }
  if (!/^\d+(\.\d{1,2})?$/.test(text)) {
    return { ok: false, message: '金额格式不正确，最多保留两位小数' }
  }
  const parts = text.split('.')
  const yuan = Number(parts[0])
  const fraction = (parts[1] || '').padEnd(2, '0')
  const cents = yuan * 100 + Number(fraction)
  if (!Number.isSafeInteger(cents) || cents > MAX_CENTS) {
    return { ok: false, message: '金额不能超过 1,000,000.00 元' }
  }
  if (!allowZero && cents <= 0) {
    return { ok: false, message: '金额必须大于 0' }
  }
  return { ok: true, cents }
}

function parseOptionalMoney(input) {
  const text = String(input === undefined || input === null ? '' : input).trim()
  if (!text || /^0+(\.0{1,2})?$/.test(text)) {
    return { ok: true, cents: 0 }
  }
  return parseMoneyToCents(text)
}

function decorateTransaction(item) {
  const meta = getCategoryMeta(item.type, item.category)
  const isIncome = item.type === 'income'
  return {
    ...item,
    meta,
    isIncome,
    typeLabel: isIncome ? '收入' : '支出',
    signText: isIncome ? '+' : '-',
    amountText: formatMoney(item.amount_cents),
    dateText: shortDate(item.occurred_on),
    noteText: item.note || '无备注'
  }
}

function formatCompactMoney(cents) {
  const yuan = Number(cents || 0) / 100
  if (yuan >= 10000) {
    return `${(yuan / 10000).toFixed(1)}万`
  }
  if (yuan >= 100) {
    return `${Math.round(yuan)}`
  }
  return yuan.toFixed(yuan % 1 === 0 ? 0 : 1)
}

module.exports = {
  MAX_CENTS,
  formatMoney,
  formatCurrency,
  centsToInput,
  parseMoneyToCents,
  parseOptionalMoney,
  decorateTransaction,
  formatCompactMoney
}

