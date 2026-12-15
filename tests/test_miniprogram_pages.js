const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')

const pagesRoot = path.resolve(__dirname, '..', 'miniprogram', 'pages')

function loadPage(name) {
  let definition = null
  const scriptPath = path.join(pagesRoot, name, `${name}.js`)
  delete require.cache[require.resolve(scriptPath)]
  global.Page = (config) => {
    definition = config
  }
  require(scriptPath)
  assert.ok(definition, `page ${name} did not register`)
  return definition
}

function instantiate(definition) {
  const instance = {
    ...definition,
    data: JSON.parse(JSON.stringify(definition.data)),
    setData(patch) {
      Object.assign(this.data, patch)
    }
  }
  return instance
}

test('login page validates username, password and confirmation', () => {
  const page = instantiate(loadPage('login'))
  page.data.username = 'ab'
  page.data.password = 'secret1'
  assert.match(page.validate(), /用户名/)

  page.data.username = 'alice_01'
  page.data.password = '123'
  assert.match(page.validate(), /密码长度/)

  page.data.mode = 'register'
  page.data.password = 'secret1'
  page.data.confirmPassword = 'secret2'
  assert.match(page.validate(), /不一致/)

  page.data.confirmPassword = 'secret1'
  assert.equal(page.validate(), '')
})

test('record page rejects invalid amount before sending a request', () => {
  const page = instantiate(loadPage('record'))
  page.data.amountInput = '0'
  page.submit()
  assert.match(page.data.formError, /大于 0/)

  page.data.amountInput = '12.345'
  page.submit()
  assert.match(page.data.formError, /两位小数/)

  page.data.amountInput = '25.80'
  page.data.note = 'x'.repeat(101)
  page.submit()
  assert.match(page.data.formError, /100/)
})

test('record page switches categories when income or expense changes', () => {
  const page = instantiate(loadPage('record'))
  page.onTypeTap({ currentTarget: { dataset: { type: 'income' } } })
  assert.equal(page.data.type, 'income')
  assert.equal(page.data.activeCategory, '生活费')
  assert.ok(page.data.categories.every((item) => item.name !== '餐饮'))

  page.onTypeTap({ currentTarget: { dataset: { type: 'expense' } } })
  assert.equal(page.data.type, 'expense')
  assert.equal(page.data.activeCategory, '餐饮')
})

test('profile page rejects malformed goal or limit input before saving', () => {
  const page = instantiate(loadPage('profile'))
  page.data.goalInput = 'abc'
  page.saveSettings()
  assert.match(page.data.formError, /存钱目标/)

  page.data.goalInput = '500'
  page.data.limitInput = '-30'
  page.saveSettings()
  assert.match(page.data.formError, /消费红线/)
})

test('home page decorates goal, limit and recent transaction summaries', () => {
  const page = instantiate(loadPage('home'))
  page.applyDashboard({
    anchor_date: '2026-12-15',
    income_cents: 200000,
    expense_cents: 48000,
    balance_cents: 152000,
    goal: {
      target_cents: 100000,
      saved_cents: 50000,
      progress_percent: 50,
      status: 'in_progress'
    },
    limit: {
      limit_cents: 60000,
      spent_cents: 48000,
      remaining_cents: 12000,
      usage_percent: 80,
      status: 'warning'
    },
    recent_transactions: [
      {
        id: 1,
        type: 'expense',
        amount_cents: 2580,
        category: '餐饮',
        occurred_on: '2026-12-15',
        note: '午餐'
      }
    ]
  })
  assert.equal(page.data.monthLabel, '2026年12月')
  assert.equal(page.data.incomeText, '¥2,000.00')
  assert.equal(page.data.goal.progress_percent, 50)
  assert.equal(page.data.goal.barStyle, 'width: 50%;')
  assert.equal(page.data.limit.statusLabel, '接近红线')
  assert.equal(page.data.limit.remainingText, '剩余 ¥120.00')
  assert.equal(page.data.recent[0].amountText, '25.80')
  assert.equal(page.data.recent[0].meta.name, '餐饮')
})

test('stats page switches trend and category modes from cached totals', () => {
  const page = instantiate(loadPage('stats'))
  page._rawStats = {
    period: 'week',
    daily_series: [
      { date: '2026-12-14', label: '一', income_cents: 100000, expense_cents: 1200 },
      { date: '2026-12-15', label: '二', income_cents: 0, expense_cents: 800 }
    ],
    expense_categories: [
      { category: '餐饮', amount_cents: 1200, percent: 60 },
      { category: '交通', amount_cents: 800, percent: 40 }
    ],
    income_categories: [
      { category: '生活费', amount_cents: 100000, percent: 100 }
    ]
  }

  page.onTrendModeTap({ currentTarget: { dataset: { mode: 'income' } } })
  assert.equal(page.data.trendMode, 'income')
  assert.equal(page.data.trendBars[0].value, 100000)
  assert.equal(page.data.trendBars[1].value, 0)
  assert.equal(page.data.showBarValues, true)

  page.onCategoryModeTap({ currentTarget: { dataset: { mode: 'income' } } })
  assert.equal(page.data.categoryMode, 'income')
  assert.equal(page.data.categoryItems.length, 1)
  assert.equal(page.data.categoryItems[0].category, '生活费')
  assert.equal(page.data.categoryItems[0].barStyle, 'width: 100%; background: #2F8067;')
})

