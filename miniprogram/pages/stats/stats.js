const { request } = require('../../utils/request')
const dateUtil = require('../../utils/date')
const format = require('../../utils/format')
const constants = require('../../utils/constants')

const TREND_CHART = {
  top: 18,
  plotHeight: 220,
  height: 286,
  xPadding: 24,
  weekWidth: 558,
  monthStep: 44
}

function statsKey(period, anchor) {
  return `${period}:${anchor}`
}

function niceStep(rawStep) {
  if (!(rawStep > 0)) {
    return 1
  }
  const exponent = Math.floor(Math.log(rawStep) / Math.LN10)
  const base = Math.pow(10, exponent)
  const fraction = rawStep / base
  let niceFraction = 10
  if (fraction <= 1) {
    niceFraction = 1
  } else if (fraction <= 2) {
    niceFraction = 2
  } else if (fraction <= 2.5) {
    niceFraction = 2.5
  } else if (fraction <= 5) {
    niceFraction = 5
  }
  return Math.max(1, niceFraction * base)
}

function buildScale(values) {
  let rawMin = 0
  let rawMax = 0
  values.forEach((value) => {
    const number = Number(value || 0)
    rawMin = Math.min(rawMin, number)
    rawMax = Math.max(rawMax, number)
  })
  if (rawMax === rawMin) {
    rawMax = rawMin + 10000
  }
  const step = niceStep((rawMax - rawMin) / 4)
  const minValue = Math.floor(rawMin / step) * step
  let maxValue = Math.ceil(rawMax / step) * step
  if (maxValue <= minValue) {
    maxValue = minValue + step
  }
  const ticks = []
  for (let value = minValue; value <= maxValue + step / 2; value += step) {
    ticks.push(Math.round(value))
  }
  return { minValue, maxValue, ticks }
}

function buildPlanMetrics(raw) {
  const income = Math.max(0, Number(raw.income_cents || 0))
  const expense = Math.max(0, Number(raw.expense_cents || 0))
  const saved = Math.max(income - expense, 0)
  const target = Math.max(0, Number(raw.monthly_saving_goal_cents || 0))
  const limit = Math.max(0, Number(raw.monthly_expense_limit_cents || 0))

  let goalStatus = 'unset'
  let goalStatusLabel = '未设置'
  let goalProgress = 0
  if (target > 0) {
    if (saved >= target) {
      goalStatus = 'achieved'
      goalStatusLabel = '已达成'
      goalProgress = 100
    } else {
      goalStatus = 'in_progress'
      goalStatusLabel = '进行中'
      goalProgress = Math.min(100, Math.round(saved / target * 100))
    }
  }
  const goal = {
    hasTarget: target > 0,
    status: goalStatus,
    statusLabel: goalStatusLabel,
    statusClass: target > 0 ? 'status-purple' : 'status-muted',
    savedText: format.formatCurrency(saved),
    targetText: target > 0 ? format.formatCurrency(target) : '未设置',
    fillWidth: goalProgress,
    lineLabel: target > 0
      ? `目标线 ${format.formatCurrency(target)}`
      : '未设置存钱目标'
  }

  let limitStatus = 'unset'
  let limitStatusLabel = '未设置'
  let usagePercent = 0
  let remainingCents = 0
  let limitFillWidth = 0
  let limitFillClass = 'fill-limit'
  let limitStatusClass = 'status-muted'
  if (limit > 0) {
    usagePercent = Math.round(expense / limit * 100)
    remainingCents = limit - expense
    limitFillWidth = Math.min(100, usagePercent)
    if (expense > limit) {
      limitStatus = 'exceeded'
      limitStatusLabel = `已超出 ${format.formatCurrency(Math.abs(remainingCents))}`
      limitFillClass = 'fill-limit-exceeded'
      limitStatusClass = 'status-red'
    } else if (expense * 100 >= limit * 80) {
      limitStatus = 'warning'
      limitStatusLabel = '接近红线'
      limitFillClass = 'fill-limit-warning'
      limitStatusClass = 'status-amber'
    } else {
      limitStatus = 'normal'
      limitStatusLabel = `剩余 ${format.formatCurrency(remainingCents)}`
      limitStatusClass = 'status-red'
    }
  }
  const limitInfo = {
    hasLimit: limit > 0,
    status: limitStatus,
    statusLabel: limitStatusLabel,
    statusClass: limitStatusClass,
    spentText: format.formatCurrency(expense),
    limitText: limit > 0 ? format.formatCurrency(limit) : '未设置',
    fillWidth: limitFillWidth,
    fillClass: limitFillClass,
    usagePercent,
    remainingCents,
    lineLabel: limit > 0
      ? `红线 ${format.formatCurrency(limit)}`
      : '未设置消费红线'
  }
  return {
    goal,
    limit: limitInfo
  }
}

function buildTrendChart(raw) {
  const period = raw.period === 'week' ? 'week' : 'month'
  const source = raw.daily_series || []
  const today = dateUtil.today()
  let totalIncome = 0
  let totalExpense = 0
  const rows = source.map((item) => {
    const arrived = String(item.date || '') <= today
    if (arrived) {
      totalIncome += Number(item.income_cents || 0)
      totalExpense += Number(item.expense_cents || 0)
    }
    return {
      date: item.date,
      label: period === 'week' ? `周${item.label}` : String(item.label),
      arrived,
      income: totalIncome,
      expense: totalExpense,
      balance: totalIncome - totalExpense
    }
  })

  const scaleValues = [0]
  rows.forEach((row) => {
    if (row.arrived) {
      scaleValues.push(row.income, row.expense, row.balance)
    }
  })
  const scale = buildScale(scaleValues)
  const width = period === 'week'
    ? TREND_CHART.weekWidth
    : Math.max(
      TREND_CHART.weekWidth,
      TREND_CHART.xPadding * 2 + Math.max(rows.length - 1, 1) * TREND_CHART.monthStep
    )
  const xFor = (index) => {
    if (rows.length <= 1) {
      return width / 2
    }
    const usable = width - TREND_CHART.xPadding * 2
    return TREND_CHART.xPadding + usable * index / (rows.length - 1)
  }
  const yFor = (value) => {
    const ratio = (scale.maxValue - value) / (scale.maxValue - scale.minValue)
    return TREND_CHART.top + ratio * TREND_CHART.plotHeight
  }

  const ticks = scale.ticks.map((value) => ({
    value,
    label: format.formatCompactMoney(value),
    zero: value === 0,
    y: Number(yFor(value).toFixed(1))
  }))

  const definitions = [
    { key: 'income', className: 'income', field: 'income' },
    { key: 'expense', className: 'expense', field: 'expense' },
    { key: 'balance', className: 'balance', field: 'balance' }
  ]
  const series = definitions.map((definition) => {
    const plotted = []
    rows.forEach((row, index) => {
      if (!row.arrived) {
        return
      }
      plotted.push({
        x: Number(xFor(index).toFixed(1)),
        y: Number(yFor(row[definition.field]).toFixed(1)),
        value: row[definition.field]
      })
    })
    const points = plotted.map((point, index) => {
      return {
        key: `${definition.key}-p-${index}`,
        x: point.x,
        y: point.y,
        value: point.value,
        style: `left: ${point.x}rpx; top: ${point.y}rpx;`
      }
    })
    const segments = plotted.slice(1).map((point, index) => {
      const previous = plotted[index]
      const dx = point.x - previous.x
      const dy = point.y - previous.y
      const length = Math.sqrt(dx * dx + dy * dy)
      const angle = Math.atan2(dy, dx) * 180 / Math.PI
      return {
        key: `${definition.key}-s-${index}`,
        style: `left: ${previous.x}rpx; top: ${previous.y}rpx; width: ${length.toFixed(1)}rpx; transform: rotate(${angle.toFixed(2)}deg);`
      }
    })
    return {
      key: definition.key,
      className: definition.className,
      points,
      segments
    }
  })
  const xLabels = rows.map((row, index) => ({
    key: `${row.date || index}-label`,
    label: row.label,
    className: row.arrived ? '' : 'x-label-future',
    style: `left: ${Number(xFor(index).toFixed(1))}rpx;`
  }))
  const roundedWidth = Number(width.toFixed(1))
  return {
    width: roundedWidth,
    widthStyle: `width: ${roundedWidth}rpx; height: ${TREND_CHART.height}rpx;`,
    ticks,
    series,
    xLabels
  }
}

function buildCategories(raw, mode) {
  const source = mode === 'income'
    ? raw.income_categories
    : raw.expense_categories
  return (source || []).map((item) => {
    const meta = constants.getCategoryMeta(mode, item.category)
    const width = item.percent > 0
      ? Math.max(2, Math.min(100, item.percent))
      : 0
    return {
      ...item,
      meta,
      amountText: format.formatCurrency(item.amount_cents),
      percentText: `${item.percent}%`,
      barStyle: `width: ${width}%; background: ${meta.color};`
    }
  })
}

Page({
  data: {
    period: 'month',
    anchor: dateUtil.today(),
    periodLabel: dateUtil.monthLabel(dateUtil.today()),
    loading: true,
    errorMessage: '',
    hasData: false,
    incomeText: '¥0.00',
    expenseText: '¥0.00',
    balanceText: '¥0.00',
    balanceNegative: false,
    planMetrics: null,
    trendChart: {
      width: 558,
      widthStyle: 'width: 558rpx; height: 286rpx;',
      ticks: [],
      series: [],
      xLabels: []
    },
    categoryMode: 'expense',
    categoryItems: []
  },

  onLoad() {
    this._alive = true
    this._visible = true
    this._loadedKey = ''
    this._sequence = 0
    this._rawStats = null
  },

  onShow() {
    this._alive = true
    this._visible = true
    const key = statsKey(this.data.period, this.data.anchor)
    this.loadStats(this._loadedKey !== key)
  },

  onHide() {
    this._visible = false
  },

  onUnload() {
    this._alive = false
  },

  onPullDownRefresh() {
    this.loadStats(false).then(() => {
      wx.stopPullDownRefresh()
    })
  },

  retry() {
    this.loadStats(true)
  },

  onPeriodTap(event) {
    const period = event.currentTarget.dataset.period
    if (period === this.data.period) {
      return
    }
    this.setData({ period })
    this.loadStats(true)
  },

  shiftPeriod(event) {
    const delta = Number(event.currentTarget.dataset.delta)
    const anchor = dateUtil.shiftAnchor(this.data.anchor, this.data.period, delta)
    this.setData({ anchor })
    this.loadStats(true)
  },

  onDateChange(event) {
    this.setData({ anchor: event.detail.value })
    this.loadStats(true)
  },

  onCategoryModeTap(event) {
    const categoryMode = event.currentTarget.dataset.mode
    if (categoryMode === this.data.categoryMode || !this._rawStats) {
      return
    }
    this.setData({
      categoryMode,
      categoryItems: buildCategories(this._rawStats, categoryMode)
    })
  },

  applyStats(result) {
    this._rawStats = result
    this._loadedKey = statsKey(result.period, result.anchor_date)
    this.setData({
      period: result.period,
      periodLabel: dateUtil.rangeLabel(
        result.start_date,
        result.end_date,
        result.period
      ),
      hasData: result.income_cents > 0 || result.expense_cents > 0,
      incomeText: format.formatCurrency(result.income_cents),
      expenseText: format.formatCurrency(result.expense_cents),
      balanceText: format.formatCurrency(result.balance_cents),
      balanceNegative: result.balance_cents < 0,
      planMetrics: result.period === 'month' ? buildPlanMetrics(result) : null,
      trendChart: buildTrendChart(result),
      categoryItems: buildCategories(result, this.data.categoryMode),
      errorMessage: ''
    })
  },

  loadStats(showLoading) {
    const sequence = this._sequence + 1
    this._sequence = sequence
    const period = this.data.period
    const anchor = this.data.anchor
    if (showLoading) {
      this.setData({ loading: true, errorMessage: '' })
    } else {
      this.setData({ errorMessage: '' })
    }

    return request({
      url: `/api/stats?period=${encodeURIComponent(period)}&anchor=${encodeURIComponent(anchor)}`
    }).then((result) => {
      if (
        !this._alive ||
        !this._visible ||
        sequence !== this._sequence ||
        period !== this.data.period ||
        anchor !== this.data.anchor ||
        result.period !== period
      ) {
        return
      }
      this.applyStats(result)
    }).catch((error) => {
      if (
        !this._alive ||
        !this._visible ||
        sequence !== this._sequence ||
        error.statusCode === 401
      ) {
        return
      }
      this.setData({
        errorMessage: error.message || '统计加载失败，请稍后重试'
      })
    }).then(() => {
      if (this._alive && this._visible && sequence === this._sequence) {
        this.setData({ loading: false })
      }
    })
  },

  goAdd() {
    wx.navigateTo({ url: '/pages/record/record' })
  }
})

