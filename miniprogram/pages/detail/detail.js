const { request } = require('../../utils/request')
const format = require('../../utils/format')
const dateUtil = require('../../utils/date')

Page({
  data: {
    loading: true,
    errorMessage: '',
    transaction: null,
    deleting: false
  },

  onLoad(options) {
    this._alive = true
    this._deleting = false
    this._navigating = false
    this._transactionId = Number(options && options.id)
    if (!this._transactionId || this._transactionId < 1) {
      this.setData({
        loading: false,
        errorMessage: '缺少有效的记录编号'
      })
    }
  },

  onShow() {
    if (this._transactionId > 0) {
      this.loadDetail(!this.data.transaction)
    }
  },

  onUnload() {
    this._alive = false
  },

  loadDetail(showLoading) {
    if (showLoading) {
      this.setData({ loading: true, errorMessage: '' })
    }
    request({
      url: `/api/transactions/${this._transactionId}`
    }).then((result) => {
      if (!this._alive) {
        return
      }
      const transaction = {
        ...format.decorateTransaction(result),
        createdText: dateUtil.formatDateTime(result.created_at),
        updatedText: dateUtil.formatDateTime(result.updated_at)
      }
      this.setData({
        transaction,
        errorMessage: ''
      })
    }).catch((error) => {
      if (!this._alive || error.statusCode === 401) {
        return
      }
      this.setData({
        errorMessage: error.message || '详情加载失败'
      })
    }).then(() => {
      if (this._alive) {
        this.setData({ loading: false })
      }
    })
  },

  retry() {
    this.loadDetail(true)
  },

  goBack() {
    wx.navigateBack({
      fail() {
        wx.switchTab({ url: '/pages/bills/bills' })
      }
    })
  },

  goEdit() {
    wx.navigateTo({
      url: `/pages/record/record?id=${this._transactionId}`
    })
  },

  deleteRecord() {
    if (this._deleting || this.data.deleting) {
      return
    }
    wx.showModal({
      title: '删除这条记录？',
      content: '删除后无法恢复，本月总览与统计也会同步更新。',
      confirmText: '删除',
      confirmColor: '#C85845',
      success: (modalResult) => {
        if (!modalResult.confirm) {
          return
        }
        this._deleting = true
        this.setData({ deleting: true })
        request({
          url: `/api/transactions/${this._transactionId}`,
          method: 'DELETE'
        }).then(() => {
          this._navigating = true
          wx.showToast({
            title: '已删除',
            icon: 'success',
            duration: 1000
          })
          wx.navigateBack({
            delta: 1,
            fail() {
              wx.switchTab({ url: '/pages/bills/bills' })
            }
          })
        }).catch((error) => {
          if (this._alive && error.statusCode !== 401) {
            wx.showToast({
              title: error.message || '删除失败',
              icon: 'none',
              duration: 2200
            })
          }
        }).then(() => {
          this._deleting = false
          if (this._alive && !this._navigating) {
            this.setData({ deleting: false })
          }
        })
      }
    })
  }
})

