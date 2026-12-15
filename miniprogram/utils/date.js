function pad2(value) {
  return String(value).padStart(2, '0')
}

function formatDate(date) {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`
}

function today() {
  return formatDate(new Date())
}

function parseDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(String(value || ''))) {
    return new Date(NaN)
  }
  const parts = String(value || '').split('-').map(Number)
  return new Date(parts[0], (parts[1] || 1) - 1, parts[2] || 1)
}

function shiftAnchor(anchor, period, delta) {
  const date = parseDate(anchor)
  if (period === 'week') {
    date.setDate(date.getDate() + delta * 7)
  } else {
    date.setDate(1)
    date.setMonth(date.getMonth() + delta)
  }
  return formatDate(date)
}

function monthLabel(value) {
  const date = parseDate(value)
  return `${date.getFullYear()}年${date.getMonth() + 1}月`
}

function shortDate(value) {
  const date = parseDate(value)
  return `${date.getMonth() + 1}月${date.getDate()}日`
}

function rangeLabel(start, end, period) {
  if (!start || !end) {
    return ''
  }
  const startDate = parseDate(start)
  const endDate = parseDate(end)
  if (period === 'month') {
    return `${startDate.getFullYear()}年${startDate.getMonth() + 1}月`
  }
  const startText = `${startDate.getMonth() + 1}月${startDate.getDate()}日`
  const endText = startDate.getFullYear() === endDate.getFullYear()
    ? `${endDate.getMonth() + 1}月${endDate.getDate()}日`
    : `${endDate.getFullYear()}年${endDate.getMonth() + 1}月${endDate.getDate()}日`
  return `${startDate.getFullYear()}年${startText} - ${endText}`
}

function formatDateTime(value) {
  if (!value) {
    return ''
  }
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) {
    return ''
  }
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

module.exports = {
  formatDate,
  today,
  parseDate,
  shiftAnchor,
  monthLabel,
  shortDate,
  rangeLabel,
  formatDateTime
}

