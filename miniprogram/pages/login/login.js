const { request } = require('../../utils/request')
const auth = require('../../utils/auth')

Page({
  data: {
    mode: 'login',
    username: '',
    password: '',
    confirmPassword: '',
    submitting: false,
    errorMessage: ''
  },

  onLoad() {
    this._alive = true
    this._navigating = false
    this._submitting = false
    if (auth.isLoggedIn()) {
      this._navigating = true
      wx.reLaunch({ url: '/pages/home/home' })
    }
  },

  onUnload() {
    this._alive = false
  },

  switchMode(event) {
    const mode = event.currentTarget.dataset.mode
    if (this.data.submitting || mode === this.data.mode) {
      return
    }
    this.setData({
      mode,
      password: '',
      confirmPassword: '',
      errorMessage: ''
    })
  },

  onUsernameInput(event) {
    this.setData({ username: event.detail.value, errorMessage: '' })
  },

  onPasswordInput(event) {
    this.setData({ password: event.detail.value, errorMessage: '' })
  },

  onConfirmInput(event) {
    this.setData({ confirmPassword: event.detail.value, errorMessage: '' })
  },

  validate() {
    const username = this.data.username.trim()
    const password = this.data.password
    if (!/^[A-Za-z0-9_]{3,20}$/.test(username)) {
      return '用户名需为 3-20 位字母、数字或下划线'
    }
    if (password.length < 6 || password.length > 32) {
      return '密码长度需为 6-32 位'
    }
    if (!password.trim()) {
      return '密码不能全部为空格'
    }
    if (this.data.mode === 'register' && password !== this.data.confirmPassword) {
      return '两次输入的密码不一致'
    }
    return ''
  },

  submit() {
    if (this._submitting || this.data.submitting) {
      return
    }
    const validationMessage = this.validate()
    if (validationMessage) {
      this.setData({ errorMessage: validationMessage })
      return
    }

    const isRegister = this.data.mode === 'register'
    const username = this.data.username.trim()
    this._submitting = true
    this.setData({ submitting: true, errorMessage: '' })

    request({
      url: isRegister ? '/api/auth/register' : '/api/auth/login',
      method: 'POST',
      auth: false,
      data: {
        username,
        password: this.data.password
      }
    }).then((result) => {
      auth.setAuth(result.token, result.user)
      this._navigating = true
      wx.reLaunch({ url: '/pages/home/home' })
    }).catch((error) => {
      if (this._alive) {
        this.setData({
          errorMessage: error.message || '操作失败，请稍后重试'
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

