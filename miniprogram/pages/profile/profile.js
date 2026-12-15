const { request } = require('../../utils/request')
const auth = require('../../utils/auth')
const format = require('../../utils/format')
const dateUtil = require('../../utils/date')

Page({
  data: {
    loading: true,
    errorMessage: '',
    username: '',
    userInitial: '账',
    joinText: '',
    goalInput: '',
    limitInput: '',
    saving: false,
    formError: ''
  },

  onLoad() {
    this._alive = true
    this._saving = false
    this._loaded = false
  },

  onShow() {
    this._alive = true
    this.loadProfile(!this._loaded)
  },

  onUnload() {
    this._alive = false
  },

  loadProfile(showLoading) {
    if (showLoading) {
      this.setData({ loading: true, errorMessage: '' })
    }
    return request({
      url: '/api/auth/me'
    }).then((result) => {
      if (!this._alive) {
        return
      }
      const settings = result.settings
      const createdDate = dateUtil.parseDate(
        String(result.user.created_at || '').slice(0, 10)
      )
      this.setData({
        username: result.user.username,
        userInitial: (result.user.username || '账').slice(0, 1).toUpperCase(),
        joinText: Number.isNaN(createdDate.getTime())
          ? ''
          : `${createdDate.getFullYear()}年${createdDate.getMonth() + 1}月加入`,
        goalInput: format.centsToInput(settings.monthly_saving_goal_cents),
        limitInput: format.centsToInput(settings.monthly_expense_limit_cents),
        errorMessage: '',
        formError: ''
      })
      this._loaded = true
    }).catch((error) => {
      if (!this._alive || error.statusCode === 401) {
        return
      }
      this.setData({
        errorMessage: error.message || '个人信息加载失败'
      })
    }).then(() => {
      if (this._alive) {
        this.setData({ loading: false })
      }
    })
  },

  retry() {
    this.loadProfile(true)
  },

  onGoalInput(event) {
    this.setData({
      goalInput: event.detail.value,
      formError: ''
    })
  },

  onLimitInput(event) {
    this.setData({
      limitInput: event.detail.value,
      formError: ''
    })
  },

  saveSettings() {
    if (this._saving || this.data.saving) {
      return
    }
    const goal = format.parseOptionalMoney(this.data.goalInput)
    if (!goal.ok) {
      this.setData({ formError: `存钱目标：${goal.message}` })
      return
    }
    const limit = format.parseOptionalMoney(this.data.limitInput)
    if (!limit.ok) {
      this.setData({ formError: `消费红线：${limit.message}` })
      return
    }

    this._saving = true
    this.setData({ saving: true, formError: '' })
    request({
      url: '/api/settings',
      method: 'PUT',
      data: {
        monthly_saving_goal_cents: goal.cents,
        monthly_expense_limit_cents: limit.cents
      }
    }).then((result) => {
      if (!this._alive) {
        return
      }
      this.setData({
        goalInput: format.centsToInput(result.monthly_saving_goal_cents),
        limitInput: format.centsToInput(result.monthly_expense_limit_cents),
        formError: ''
      })
      wx.showToast({
        title: '设置已保存',
        icon: 'success',
        duration: 1400
      })
    }).catch((error) => {
      if (this._alive && error.statusCode !== 401) {
        this.setData({
          formError: error.message || '保存失败，请稍后重试'
        })
      }
    }).then(() => {
      this._saving = false
      if (this._alive) {
        this.setData({ saving: false })
      }
    })
  },

  logout() {
    wx.showModal({
      title: '退出登录？',
      content: '退出后需要重新登录才能查看你的账目。',
      confirmText: '退出',
      confirmColor: '#C85845',
      success: (result) => {
        if (!result.confirm) {
          return
        }
        auth.clearAuth()
        wx.reLaunch({ url: '/pages/login/login' })
      }
    })
  }
})

