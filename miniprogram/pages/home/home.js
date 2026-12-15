const { request } = require('../../utils/request')
const dateUtil = require('../../utils/date')
const format = require('../../utils/format')

Page({
  data: {
    loading: true,
    errorMessage: '',
    dashboard: null,
    monthLabel: '',
    incomeText: '¥0.00',
    expenseText: '¥0.00',
    balanceText: '¥0.00',
    balanceNegative: false,
    goal: {},
    limit: {},
    recent: []
  },

  onShow() {
    this._alive = true
    this.loadDashboard(!this._loaded)
  },

  onUnload() {
    this._alive = false
  },

  onPullDownRefresh() {
    this.loadDashboard(false).then(() => {
      wx.stopPullDownRefresh()
    })
  },

  retry() {
    this.loadDashboard(!this.data.dashboard)
  },

  loadDashboard(showLoading) {
    const sequence = (this._sequence || 0) + 1
    this._sequence = sequence
    if (showLoading) {
      this.setData({ loading: true, errorMessage: '' })
    } else {
      this.setData({ errorMessage: '' })
    }

    const anchor = dateUtil.today()
    return request({
      url: `/api/dashboard?anchor=${anchor}`
    }).then((result) => {
      if (!this._alive || sequence !== this._sequence) {
        return
      }
      this.applyDashboard(result)
      this._loaded = true
    }).catch((error) => {
      if (!this._alive || sequence !== this._sequence || error.statusCode === 401) {
        return
      }
      this.setData({
        errorMessage: error.message || '加载失败，请稍后重试'
      })
    }).then(() => {
      if (this._alive && sequence === this._sequence) {
        this.setData({ loading: false })
      }
    })
  },

  applyDashboard(result) {
    const goalData = result.goal
    const goalStatusLabels = {
      unset: '未设置',
      in_progress: '进行中',
      achieved: '已达成'
    }
    const goal = {
      ...goalData,
      targetText: format.formatCurrency(goalData.target_cents),
      savedText: format.formatCurrency(goalData.saved_cents),
      statusLabel: goalStatusLabels[goalData.status] || '',
      barStyle: `width: ${Math.min(100, goalData.progress_percent)}%;`
    }

    const limitData = result.limit
    const limitStatusLabels = {
      unset: '未设置',
      normal: '额度充足',
      warning: '接近红线',
      exceeded: '已超支'
    }
    const exceeded = limitData.status === 'exceeded'
    const limit = {
      ...limitData,
      limitText: format.formatCurrency(limitData.limit_cents),
      spentText: format.formatCurrency(limitData.spent_cents),
      remainingText: exceeded
        ? `已超出 ${format.formatCurrency(Math.abs(limitData.remaining_cents))}`
        : `剩余 ${format.formatCurrency(Math.max(limitData.remaining_cents, 0))}`,
      statusLabel: limitStatusLabels[limitData.status] || '',
      barStyle: `width: ${Math.min(100, limitData.usage_percent)}%;`,
      toneClass: limitData.status === 'exceeded'
        ? 'limit-danger'
        : (limitData.status === 'warning' ? 'limit-warning' : 'limit-normal')
    }

    this.setData({
      dashboard: result,
      monthLabel: dateUtil.monthLabel(result.anchor_date),
      incomeText: format.formatCurrency(result.income_cents),
      expenseText: format.formatCurrency(result.expense_cents),
      balanceText: format.formatCurrency(result.balance_cents),
      balanceNegative: result.balance_cents < 0,
      goal,
      limit,
      recent: result.recent_transactions.map(format.decorateTransaction),
      errorMessage: ''
    })
  },

  goAdd() {
    wx.navigateTo({ url: '/pages/record/record' })
  },

  goDetail(event) {
    wx.navigateTo({
      url: `/pages/detail/detail?id=${event.currentTarget.dataset.id}`
    })
  },

  goBills() {
    wx.switchTab({ url: '/pages/bills/bills' })
  },

  goStats() {
    wx.switchTab({ url: '/pages/stats/stats' })
  },

  goSettings() {
    wx.switchTab({ url: '/pages/profile/profile' })
  }
})

