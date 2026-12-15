const { request } = require('../../utils/request')
const dateUtil = require('../../utils/date')
const format = require('../../utils/format')
const constants = require('../../utils/constants')

function categoryOptionsForType(type) {
  let source
  if (type === 'income') {
    source = constants.INCOME_CATEGORIES
  } else if (type === 'expense') {
    source = constants.EXPENSE_CATEGORIES
  } else {
    source = constants.getAllCategories()
  }
  return [
    {
      name: '全部',
      icon: '全',
      color: '#2F6B5F',
      soft: '#E9F4F0'
    }
  ].concat(source.map((item) => ({ ...item })))
}

Page({
  data: {
    period: 'month',
    anchor: dateUtil.today(),
    periodLabel: dateUtil.monthLabel(dateUtil.today()),
    typeFilters: [
      { value: 'all', label: '全部' },
      { value: 'expense', label: '支出' },
      { value: 'income', label: '收入' }
    ],
    activeType: 'all',
    categoryOptions: categoryOptionsForType('all'),
    activeCategory: '全部',
    loading: true,
    errorMessage: '',
    items: [],
    totalCount: 0,
    incomeText: '¥0.00',
    expenseText: '¥0.00',
    balanceText: '¥0.00'
  },

  onLoad() {
    this._alive = true
    this._loaded = false
    this._sequence = 0
  },

  onShow() {
    this._alive = true
    this.loadBills(!this._loaded)
  },

  onUnload() {
    this._alive = false
  },

  onPullDownRefresh() {
    this.loadBills(false).then(() => {
      wx.stopPullDownRefresh()
    })
  },

  retry() {
    this.loadBills(true)
  },

  onPeriodTap(event) {
    const period = event.currentTarget.dataset.period
    if (period === this.data.period) {
      return
    }
    this.setData({ period })
    this.loadBills(true)
  },

  onTypeTap(event) {
    const activeType = event.currentTarget.dataset.type
    if (activeType === this.data.activeType) {
      return
    }
    const categoryOptions = categoryOptionsForType(activeType)
    const stillValid = categoryOptions.some(
      (item) => item.name === this.data.activeCategory
    )
    this.setData({
      activeType,
      categoryOptions,
      activeCategory: stillValid ? this.data.activeCategory : '全部'
    })
    this.loadBills(true)
  },

  onCategoryTap(event) {
    const activeCategory = event.currentTarget.dataset.name
    if (activeCategory === this.data.activeCategory) {
      return
    }
    this.setData({ activeCategory })
    this.loadBills(true)
  },

  shiftPeriod(event) {
    const delta = Number(event.currentTarget.dataset.delta)
    const anchor = dateUtil.shiftAnchor(this.data.anchor, this.data.period, delta)
    this.setData({ anchor })
    this.loadBills(true)
  },

  onDateChange(event) {
    const anchor = event.detail.value
    this.setData({ anchor })
    this.loadBills(true)
  },

  loadBills(showLoading) {
    const sequence = this._sequence + 1
    this._sequence = sequence
    if (showLoading) {
      this.setData({ loading: true, errorMessage: '' })
    } else {
      this.setData({ errorMessage: '' })
    }

    const query = [
      `period=${encodeURIComponent(this.data.period)}`,
      `anchor=${encodeURIComponent(this.data.anchor)}`
    ]
    if (this.data.activeType !== 'all') {
      query.push(`type=${encodeURIComponent(this.data.activeType)}`)
    }
    if (this.data.activeCategory !== '全部') {
      query.push(`category=${encodeURIComponent(this.data.activeCategory)}`)
    }

    return request({
      url: `/api/transactions?${query.join('&')}`
    }).then((result) => {
      if (!this._alive || sequence !== this._sequence) {
        return
      }
      const items = result.items.map(format.decorateTransaction)
      const periodLabel = dateUtil.rangeLabel(
        result.start_date,
        result.end_date,
        result.period
      )
      this.setData({
        items,
        totalCount: result.total_count,
        incomeText: format.formatCurrency(result.income_cents),
        expenseText: format.formatCurrency(result.expense_cents),
        balanceText: format.formatCurrency(result.balance_cents),
        periodLabel,
        errorMessage: ''
      })
      this._loaded = true
    }).catch((error) => {
      if (!this._alive || sequence !== this._sequence || error.statusCode === 401) {
        return
      }
      this.setData({
        errorMessage: error.message || '账单加载失败，请稍后重试'
      })
    }).then(() => {
      if (this._alive && sequence === this._sequence) {
        this.setData({ loading: false })
      }
    })
  },

  goAdd() {
    wx.navigateTo({ url: '/pages/record/record' })
  },

  goDetail(event) {
    wx.navigateTo({
      url: `/pages/detail/detail?id=${event.currentTarget.dataset.id}`
    })
  }
})

