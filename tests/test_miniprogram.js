const test = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')

const root = path.resolve(__dirname, '..', 'miniprogram')
const format = require(path.join(root, 'utils', 'format.js'))
const dateUtil = require(path.join(root, 'utils', 'date.js'))
const constants = require(path.join(root, 'utils', 'constants.js'))

test('formatMoney keeps two decimals and thousands separators', () => {
  assert.equal(format.formatMoney(0), '0.00')
  assert.equal(format.formatMoney(5), '0.05')
  assert.equal(format.formatMoney(2580), '25.80')
  assert.equal(format.formatMoney(123456789), '1,234,567.89')
  assert.equal(format.formatMoney(-12345), '-123.45')
})

test('parseMoneyToCents validates and converts input without floating point math', () => {
  assert.deepEqual(format.parseMoneyToCents('25.80'), { ok: true, cents: 2580 })
  assert.deepEqual(format.parseMoneyToCents('0.01'), { ok: true, cents: 1 })
  assert.deepEqual(
    format.parseMoneyToCents('1000000.00'),
    { ok: true, cents: 100000000 }
  )
  assert.equal(format.parseMoneyToCents('').ok, false)
  assert.equal(format.parseMoneyToCents('0').ok, false)
  assert.equal(format.parseMoneyToCents('-1').ok, false)
  assert.equal(format.parseMoneyToCents('1.234').ok, false)
  assert.equal(format.parseMoneyToCents('1e3').ok, false)
  assert.equal(format.parseMoneyToCents('1000000.01').ok, false)
})

test('parseOptionalMoney treats blank or zero as an unset limit', () => {
  assert.deepEqual(format.parseOptionalMoney(''), { ok: true, cents: 0 })
  assert.deepEqual(format.parseOptionalMoney('0'), { ok: true, cents: 0 })
  assert.deepEqual(format.parseOptionalMoney('0.00'), { ok: true, cents: 0 })
  assert.deepEqual(format.parseOptionalMoney('500.50'), { ok: true, cents: 50050 })
  assert.equal(format.parseOptionalMoney('abc').ok, false)
})

test('date helpers shift periods and format labels', () => {
  assert.equal(dateUtil.shiftAnchor('2026-12-15', 'week', 1), '2026-12-22')
  assert.equal(dateUtil.shiftAnchor('2026-12-15', 'month', 1), '2027-01-01')
  assert.equal(dateUtil.shiftAnchor('2026-01-15', 'month', -1), '2025-12-01')
  assert.equal(dateUtil.monthLabel('2026-12-15'), '2026年12月')
  assert.equal(
    dateUtil.rangeLabel('2026-12-14', '2026-12-20', 'week'),
    '2026年12月14日 - 12月20日'
  )
  assert.equal(
    dateUtil.rangeLabel('2026-12-01', '2026-12-31', 'month'),
    '2026年12月'
  )
  assert.ok(Number.isNaN(dateUtil.parseDate('not-a-date').getTime()))
})

test('category metadata covers both income and expense categories', () => {
  assert.equal(constants.EXPENSE_CATEGORIES.length, 9)
  assert.equal(constants.INCOME_CATEGORIES.length, 5)
  assert.equal(constants.getCategoryMeta('expense', '餐饮').name, '餐饮')
  assert.equal(constants.getCategoryMeta('income', '生活费').name, '生活费')
  assert.equal(constants.getCategoryMeta('expense', '自定义').name, '自定义')
})

test('app.json pages and tabBar targets all exist', () => {
  const appConfig = JSON.parse(fs.readFileSync(path.join(root, 'app.json'), 'utf8'))
  for (const page of appConfig.pages) {
    for (const extension of ['js', 'json', 'wxml', 'wxss']) {
      const file = path.join(root, `${page}.${extension}`)
      assert.ok(fs.existsSync(file), `missing ${file}`)
    }
  }
  for (const item of appConfig.tabBar.list) {
    assert.ok(appConfig.pages.includes(item.pagePath))
  }
})

test('every static WXML event handler has a matching page method', () => {
  const pagesDir = path.join(root, 'pages')
  for (const page of fs.readdirSync(pagesDir)) {
    const markupPath = path.join(pagesDir, page, `${page}.wxml`)
    const scriptPath = path.join(pagesDir, page, `${page}.js`)
    if (!fs.existsSync(markupPath) || !fs.existsSync(scriptPath)) {
      continue
    }
    const markup = fs.readFileSync(markupPath, 'utf8')
    const script = fs.readFileSync(scriptPath, 'utf8')
    for (const match of markup.matchAll(/\b(?:bind|catch)[a-zA-Z]+="([A-Za-z_$][\w$]*)"/g)) {
      const handler = match[1]
      assert.match(
        script,
        new RegExp(`\\b${handler}\\s*\\(`),
        `${page}.wxml handler ${handler} has no matching method`
      )
    }
  }
})

function assertBalancedWxml(markup, file) {
  const stack = []
  let index = 0
  const voidTags = new Set(['input', 'image', 'icon', 'progress'])
  while (index < markup.length) {
    if (markup[index] !== '<') {
      index += 1
      continue
    }
    if (markup.startsWith('<!--', index)) {
      const commentEnd = markup.indexOf('-->', index + 4)
      assert.notEqual(commentEnd, -1, `${file} has an unclosed comment`)
      index = commentEnd + 3
      continue
    }

    let cursor = index + 1
    let quote = ''
    while (cursor < markup.length) {
      const char = markup[cursor]
      if (quote) {
        if (char === quote) {
          quote = ''
        }
      } else if (char === '"' || char === "'") {
        quote = char
      } else if (char === '>') {
        break
      }
      cursor += 1
    }
    assert.ok(cursor < markup.length, `${file} has an unclosed tag`)
    const raw = markup.slice(index + 1, cursor).trim()
    index = cursor + 1
    if (raw.startsWith('/')) {
      const name = raw.slice(1).trim().split(/\s+/)[0]
      const opened = stack.pop()
      assert.equal(name, opened, `${file} closes <${name}> but <${opened}> was open`)
      continue
    }
    const selfClosing = raw.endsWith('/')
    const content = selfClosing ? raw.slice(0, -1).trim() : raw
    const name = content.split(/\s+/)[0]
    if (!selfClosing && !voidTags.has(name)) {
      stack.push(name)
    }
  }
  assert.deepEqual(stack, [], `${file} has unclosed tags: ${stack.join(', ')}`)
}

test('all WXML files have balanced tags', () => {
  const pagesDir = path.join(root, 'pages')
  for (const page of fs.readdirSync(pagesDir)) {
    const markupPath = path.join(pagesDir, page, `${page}.wxml`)
    if (!fs.existsSync(markupPath)) {
      continue
    }
    const markup = fs.readFileSync(markupPath, 'utf8')
    assertBalancedWxml(markup, `${page}.wxml`)
  }
})

