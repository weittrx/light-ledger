const { request } = require('../../utils/request')
const dateUtil = require('../../utils/date')
const format = require('../../utils/format')
const constants = require('../../utils/constants')

function buildTrend(raw, mode) {
  const valueKey = mode === 'income' ? 'income_cents' : 'expense_cents'
  const points = raw.daily_series || []
  const maxValue = points.reduce((currentMax, item) => {
    return Math.max(currentMax, Number(item[valueKey] || 0))
  }, 0)
  const showValues = raw.period === 'week'
  const bars = points.map((item) => {
    const value = Number(item[valueKey] || 0)
    const height = value > 0 && maxValue > 0
      ? Math.max(10, Math.round(value / maxValue * 150))
      : 4
    return {
      date: item.date,
      label: item.label,
      value,
      valueText: format.formatCompactMoney(value),
      barHeight: height
    }
  })
  return {
    bars,
    showValues,
    maxText: format.formatCurrency(maxValue)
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
    trendMode: 'expense',
    trendBars: [],
    trendMaxText: '¥0.00',
    showBarValues: false,
    categoryMode: 'expense',
    categoryItems: []
  },

  onLoad() {
    this._alive = true
    this._loaded = false
    this._sequence = 0
    this._rawStats = null
  },

  onShow() {
    this._alive = true
    this.loadStats(!this._loaded)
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

  onTrendModeTap(event) {
    const trendMode = event.currentTarget.dataset.mode
    if (trendMode === this.data.trendMode || !this._rawStats) {
      return
    }
    const trend = buildTrend(this._rawStats, trendMode)
    this.setData({
      trendMode,
      trendBars: trend.bars,
      trendMaxText: trend.maxText,
      showBarValues: trend.showValues
    })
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

  loadStats(showLoading) {
    const sequence = this._sequence + 1
    this._sequence = sequence
    if (showLoading) {
      this.setData({ loading: true, errorMessage: '' })
    } else {
      this.setData({ errorMessage: '' })
    }

    return request({
      url: `/api/stats?period=${encodeURIComponent(this.data.period)}&anchor=${encodeURIComponent(this.data.anchor)}`
    }).then((result) => {
      if (!this._alive || sequence !== this._sequence) {
        return
      }
      this._rawStats = result
      const trend = buildTrend(result, this.data.trendMode)
      const categories = buildCategories(result, this.data.categoryMode)
      this.setData({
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
        trendBars: trend.bars,
        trendMaxText: trend.maxText,
        showBarValues: trend.showValues,
        categoryItems: categories,
        errorMessage: ''
      })
      this._loaded = true
    }).catch((error) => {
      if (!this._alive || sequence !== this._sequence || error.statusCode === 401) {
        return
      }
      this.setData({
        errorMessage: error.message || '统计加载失败，请稍后重试'
      })
    }).then(() => {
      if (this._alive && sequence === this._sequence) {
        this.setData({ loading: false })
      }
    })
  },

  goAdd() {
    wx.navigateTo({ url: '/pages/record/record' })
  }
})

