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

test('stats page separates plan progress from cumulative income, expense and balance trend and switches categories', () => {
  const page = instantiate(loadPage('stats'))
  const weekSeries = ['一', '二', '三', '四', '五', '六', '日'].map((label, index) => ({
    date: `2025-12-${String(8 + index).padStart(2, '0')}`,
    label,
    income_cents: index === 0 ? 100000 : 0,
    expense_cents: index === 0 ? 1200 : (index === 1 ? 800 : 0)
  }))
  page.applyStats({
    period: 'week',
    start_date: '2025-12-08',
    end_date: '2025-12-14',
    income_cents: 100000,
    expense_cents: 2000,
    balance_cents: 98000,
    monthly_saving_goal_cents: 80000,
    monthly_expense_limit_cents: 50000,
    daily_series: weekSeries,
    expense_categories: [
      { category: '餐饮', amount_cents: 1200, percent: 60 },
      { category: '交通', amount_cents: 800, percent: 40 }
    ],
    income_categories: [
      { category: '生活费', amount_cents: 100000, percent: 100 }
    ]
  })

  const chart = page.data.trendChart
  assert.equal(chart.width, 558)
  assert.equal(chart.xLabels[0].label, '周一')
  assert.equal(chart.xLabels[6].label, '周日')
  assert.deepEqual(chart.series.map((series) => series.key), ['income', 'expense', 'balance'])
  assert.equal(chart.series[0].points[0].value, 100000)
  assert.equal(chart.series[0].points[1].value, 100000)
  assert.equal(chart.series[1].points[0].value, 1200)
  assert.equal(chart.series[1].points[1].value, 2000)
  assert.equal(chart.series[2].points[0].value, 98800)
  assert.equal(chart.series[2].points[1].value, 98000)
  assert.equal(chart.series[2].points.length, 7)
  assert.equal(chart.series[0].segments.length, 6)
  assert.equal('references' in chart, false)
  assert.ok(chart.ticks[chart.ticks.length - 1].value >= 100000)
  assert.equal(page.data.planMetrics, null)

  page.onCategoryModeTap({ currentTarget: { dataset: { mode: 'income' } } })
  assert.equal(page.data.categoryMode, 'income')
  assert.equal(page.data.categoryItems.length, 1)
  assert.equal(page.data.categoryItems[0].category, '生活费')
  assert.equal(page.data.categoryItems[0].barStyle, 'width: 100%; background: #2F8067;')

  const monthSeries = Array.from({ length: 31 }, (_, index) => ({
    date: `2025-12-${String(index + 1).padStart(2, '0')}`,
    label: String(index + 1),
    income_cents: index === 0 ? 100000 : 0,
    expense_cents: 100
  }))
  page.applyStats({
    period: 'month',
    start_date: '2025-12-01',
    end_date: '2025-12-31',
    income_cents: 100000,
    expense_cents: 3100,
    balance_cents: 96900,
    monthly_saving_goal_cents: 0,
    monthly_expense_limit_cents: 0,
    daily_series: monthSeries,
    expense_categories: [],
    income_categories: []
  })
  assert.equal(page.data.trendChart.width, 1368)
  assert.equal(page.data.trendChart.xLabels[30].label, '31')
  assert.equal(page.data.trendChart.series.length, 3)
  assert.ok(page.data.trendChart.series.every((series) => series.points.length === 31))
  assert.ok(page.data.trendChart.series.every((series) => series.segments.length === 30))
  let plan = page.data.planMetrics
  assert.equal(plan.goal.status, 'unset')
  assert.equal(plan.goal.hasTarget, false)
  assert.equal(plan.goal.targetText, '未设置')
  assert.equal(plan.goal.lineLabel, '未设置存钱目标')
  assert.equal(plan.limit.status, 'unset')
  assert.equal(plan.limit.hasLimit, false)
  assert.equal(plan.limit.limitText, '未设置')
  assert.equal(plan.limit.lineLabel, '未设置消费红线')

  page.applyStats({
    period: 'month',
    start_date: '2025-12-01',
    end_date: '2025-12-31',
    income_cents: 100000,
    expense_cents: 50000,
    balance_cents: 50000,
    monthly_saving_goal_cents: 200000,
    monthly_expense_limit_cents: 60000,
    daily_series: monthSeries,
    expense_categories: [],
    income_categories: []
  })
  plan = page.data.planMetrics
  assert.equal(plan.goal.status, 'in_progress')
  assert.equal(plan.goal.statusLabel, '进行中')
  assert.equal(plan.goal.fillWidth, 25)
  assert.equal(plan.limit.status, 'warning')
  assert.equal(plan.limit.statusLabel, '接近红线')
  assert.equal(plan.limit.fillWidth, 83)
  assert.equal(plan.limit.fillClass, 'fill-limit-warning')
  assert.equal(plan.limit.statusClass, 'status-amber')
  assert.equal(plan.limit.remainingCents, 10000)

  page.applyStats({
    period: 'month',
    start_date: '2025-12-01',
    end_date: '2025-12-31',
    income_cents: 0,
    expense_cents: 50000,
    balance_cents: -50000,
    monthly_saving_goal_cents: 100000,
    monthly_expense_limit_cents: 40000,
    daily_series: monthSeries,
    expense_categories: [],
    income_categories: []
  })
  plan = page.data.planMetrics
  assert.equal(plan.goal.savedText, '¥0.00')
  assert.equal(plan.goal.fillWidth, 0)
  assert.equal(plan.limit.status, 'exceeded')
  assert.equal(plan.limit.statusLabel, '已超出 ¥100.00')
  assert.equal(plan.limit.fillWidth, 100)
  assert.equal(plan.limit.fillClass, 'fill-limit-exceeded')

  const now = new Date()
  const formatLocalDate = (value) => [
    value.getFullYear(),
    String(value.getMonth() + 1).padStart(2, '0'),
    String(value.getDate()).padStart(2, '0')
  ].join('-')
  const mixedSeries = ['一', '二', '三', '四', '五', '六', '日'].map((label, index) => {
    const value = new Date(now.getFullYear(), now.getMonth(), now.getDate() - 3 + index)
    return {
      date: formatLocalDate(value),
      label,
      income_cents: index === 0 ? 10000 : 0,
      expense_cents: 0
    }
  })
  page.applyStats({
    period: 'week',
    start_date: mixedSeries[0].date,
    end_date: mixedSeries[6].date,
    income_cents: 10000,
    expense_cents: 0,
    balance_cents: 10000,
    monthly_saving_goal_cents: 0,
    monthly_expense_limit_cents: 0,
    daily_series: mixedSeries,
    expense_categories: [],
    income_categories: []
  })
  assert.equal(page.data.trendChart.xLabels.length, 7)
  assert.ok(page.data.trendChart.series.every((series) => series.points.length === 4))
  assert.ok(page.data.trendChart.series.every((series) => series.segments.length === 3))
  assert.deepEqual(
    page.data.trendChart.xLabels.map((item) => item.className),
    ['', '', '', '', 'x-label-future', 'x-label-future', 'x-label-future']
  )
  assert.equal(page.data.trendChart.series[0].points[3].value, 10000)

  const lifecyclePage = instantiate(loadPage('stats'))
  const loadCalls = []
  lifecyclePage.loadStats = (showLoading) => {
    loadCalls.push(showLoading)
  }
  lifecyclePage.onLoad()
  lifecyclePage.onShow()
  assert.deepEqual(loadCalls, [true])

  const anchor = lifecyclePage.data.anchor
  const baseStats = {
    anchor_date: anchor,
    start_date: anchor,
    end_date: anchor,
    income_cents: 0,
    expense_cents: 0,
    balance_cents: 0,
    monthly_saving_goal_cents: 0,
    monthly_expense_limit_cents: 0,
    daily_series: [],
    expense_categories: [],
    income_categories: []
  }
  lifecyclePage.applyStats({ ...baseStats, period: 'week' })
  assert.equal(lifecyclePage.data.period, 'week')
  lifecyclePage.onHide()
  lifecyclePage.onShow()
  assert.deepEqual(loadCalls, [true, false])

  lifecyclePage.data.period = 'month'
  lifecyclePage.onHide()
  lifecyclePage.onShow()
  assert.deepEqual(loadCalls, [true, false, true])

  lifecyclePage.applyStats({ ...baseStats, period: 'month' })
  assert.equal(lifecyclePage.data.period, 'month')
  assert.equal(lifecyclePage._loadedKey, `month:${anchor}`)
})

