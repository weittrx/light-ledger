const { getBaseUrl } = require('./config')
const auth = require('./auth')

let redirectingToLogin = false

function makeError(message, statusCode, data, isNetwork) {
  const error = new Error(message)
  error.statusCode = statusCode || 0
  error.data = data || null
  error.isNetwork = Boolean(isNetwork)
  return error
}

function messageFromResponse(data, statusCode) {
  if (data && typeof data.detail === 'string' && data.detail) {
    return data.detail
  }
  if (statusCode === 422) {
    return '输入内容不符合要求，请检查后重试'
  }
  if (statusCode === 404) {
    return '内容不存在或已被删除'
  }
  if (statusCode >= 500) {
    return '服务器暂时出错，请稍后重试'
  }
  return '请求失败，请稍后重试'
}

function redirectToLogin() {
  if (redirectingToLogin) {
    return
  }
  redirectingToLogin = true
  auth.clearAuth()
  wx.reLaunch({
    url: '/pages/login/login',
    complete() {
      setTimeout(() => {
        redirectingToLogin = false
      }, 600)
    }
  })
}

function request(options) {
  const settings = Object.assign({
    method: 'GET',
    data: undefined,
    auth: true,
    timeout: 8000
  }, options)

  return new Promise((resolve, reject) => {
    const header = {
      'Content-Type': 'application/json'
    }
    if (settings.auth) {
      const token = auth.getToken()
      if (token) {
        header.Authorization = `Bearer ${token}`
      }
    }

    wx.request({
      url: `${getBaseUrl()}${settings.url}`,
      method: settings.method,
      data: settings.data,
      header,
      timeout: settings.timeout,
      success(response) {
        const statusCode = response.statusCode
        if (statusCode >= 200 && statusCode < 300) {
          resolve(response.data)
          return
        }
        if (statusCode === 401 && settings.auth) {
          redirectToLogin()
        }
        reject(makeError(
          messageFromResponse(response.data, statusCode),
          statusCode,
          response.data,
          false
        ))
      },
      fail(error) {
        const raw = error && error.errMsg ? error.errMsg : ''
        const timedOut = raw.toLowerCase().includes('timeout')
        reject(makeError(
          timedOut
            ? '请求超时，请检查网络后重试'
            : '网络连接失败，请确认后端服务已启动',
          0,
          error,
          true
        ))
      }
    })
  })
}

module.exports = {
  request
}

