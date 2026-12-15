const { request } = require('../../utils/request')
const constants = require('../../utils/constants')
const dateUtil = require('../../utils/date')
const format = require('../../utils/format')

Page({
  data: {
    isEdit: false,
    transactionId: 0,
    loading: false,
    loadError: '',
    type: 'expense',
    categories: constants.getCategoriesByType('expense'),
    activeCategory: '餐饮',
    amountInput: '',
    date: dateUtil.today(),
    note: '',
    submitting: false,
    formError: ''
  },

  onLoad(options) {
    this._alive = true
    this._submitting = false
    this._navigating = false
    const transactionId = Number(options && options.id)
    if (transactionId > 0) {
      this.setData({
        isEdit: true,
        transactionId
      })
      wx.setNavigationBarTitle({ title: '编辑记录' })
      this.loadTransaction()
    } else {
      wx.setNavigationBarTitle({ title: '记一笔' })
    }
  },

  onUnload() {
    this._alive = false
  },

  loadTransaction() {
    this.setData({ loading: true, loadError: '' })
    request({
      url: `/api/transactions/${this.data.transactionId}`
    }).then((result) => {
      if (!this._alive) {
        return
      }
      const categories = constants.getCategoriesByType(result.type)
      this.setData({
        type: result.type,
        categories,
        activeCategory: result.category,
        amountInput: format.centsToInput(result.amount_cents),
        date: result.occurred_on,
        note: result.note || '',
        loadError: ''
      })
    }).catch((error) => {
      if (!this._alive || error.statusCode === 401) {
        return
      }
      this.setData({
        loadError: error.message || '记录加载失败'
      })
    }).then(() => {
      if (this._alive) {
        this.setData({ loading: false })
      }
    })
  },

  retryLoad() {
    this.loadTransaction()
  },

  goBack() {
    wx.navigateBack({
      fail() {
        wx.switchTab({ url: '/pages/bills/bills' })
      }
    })
  },

  onTypeTap(event) {
    if (this._submitting) {
      return
    }
    const type = event.currentTarget.dataset.type
    if (type === this.data.type) {
      return
    }
    const categories = constants.getCategoriesByType(type)
    this.setData({
      type,
      categories,
      activeCategory: categories[0].name,
      formError: ''
    })
  },

  onCategoryTap(event) {
    if (this._submitting) {
      return
    }
    this.setData({
      activeCategory: event.currentTarget.dataset.name,
      formError: ''
    })
  },

  onAmountInput(event) {
    this.setData({
      amountInput: event.detail.value,
      formError: ''
    })
  },

  onDateChange(event) {
    this.setData({
      date: event.detail.value,
      formError: ''
    })
  },

  onNoteInput(event) {
    this.setData({
      note: event.detail.value,
      formError: ''
    })
  },

  submit() {
    if (this._submitting || this.data.submitting) {
      return
    }

    const parsed = format.parseMoneyToCents(this.data.amountInput)
    if (!parsed.ok) {
      this.setData({ formError: parsed.message })
      return
    }
    if (!/^\d{4}-\d{2}-\d{2}$/.test(this.data.date)) {
      this.setData({ formError: '请选择正确的日期' })
      return
    }
    if (!this.data.activeCategory) {
      this.setData({ formError: '请选择分类' })
      return
    }
    if (this.data.note.length > 100) {
      this.setData({ formError: '备注不能超过 100 个字符' })
      return
    }

    const payload = {
      type: this.data.type,
      amount_cents: parsed.cents,
      category: this.data.activeCategory,
      occurred_on: this.data.date,
      note: this.data.note.trim()
    }

    this._submitting = true
    this.setData({ submitting: true, formError: '' })
    request({
      url: this.data.isEdit
        ? `/api/transactions/${this.data.transactionId}`
        : '/api/transactions',
      method: this.data.isEdit ? 'PUT' : 'POST',
      data: payload
    }).then(() => {
      this._navigating = true
      wx.showToast({
        title: this.data.isEdit ? '修改成功' : '记录成功',
        icon: 'success',
        duration: 1200
      })
      wx.navigateBack({
        delta: 1,
        fail() {
          wx.switchTab({ url: '/pages/bills/bills' })
        }
      })
    }).catch((error) => {
      if (this._alive && error.statusCode !== 401) {
        this.setData({
          formError: error.message || '保存失败，请稍后重试'
        })
      }
    }).then(() => {
      this._submitting = false
      if (this._alive && !this._navigating) {
        this.setData({ submitting: false })
      }
    })
  }
})

