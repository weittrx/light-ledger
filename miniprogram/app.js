const auth = require('./utils/auth')

App({
  onLaunch() {
    // 登录态由页面按需校验；请求层遇到 401 会统一清理并返回登录页。
    this.globalData.hasToken = auth.isLoggedIn()
  },

  globalData: {
    hasToken: false
  }
})

