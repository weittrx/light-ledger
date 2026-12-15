const test = require('node:test')
const assert = require('node:assert/strict')
const path = require('node:path')

const requestPath = path.resolve(
  __dirname,
  '..',
  'miniprogram',
  'utils',
  'request.js'
)

function installWxMock(overrides) {
  const storage = new Map()
  const calls = {
    relaunch: [],
    requests: []
  }
  global.wx = {
    getStorageSync(key) {
      return storage.get(key)
    },
    setStorageSync(key, value) {
      storage.set(key, value)
    },
    removeStorageSync(key) {
      storage.delete(key)
    },
    reLaunch(options) {
      calls.relaunch.push(options.url)
      if (options.complete) {
        options.complete()
      }
    },
    request(options) {
      calls.requests.push(options)
      if (overrides && overrides.request) {
        overrides.request(options)
      }
    }
  }
  return { storage, calls }
}

function freshRequestModule() {
  delete require.cache[require.resolve(requestPath)]
  return require(requestPath)
}

test('request sends bearer token and resolves successful responses', async () => {
  const mock = installWxMock({
    request(options) {
      options.success({
        statusCode: 200,
        data: { ok: true }
      })
    }
  })
  mock.storage.set('ledger_token', 'token-123')
  const module = freshRequestModule()
  const result = await module.request({ url: '/api/health' })
  assert.deepEqual(result, { ok: true })
  assert.equal(mock.calls.requests[0].header.Authorization, 'Bearer token-123')
})

test('request converts timeout and network failures into friendly errors', async () => {
  installWxMock({
    request(options) {
      options.fail({ errMsg: 'request:fail timeout' })
    }
  })
  const timeoutModule = freshRequestModule()
  await assert.rejects(
    timeoutModule.request({ url: '/api/health', auth: false }),
    (error) => error.message === '请求超时，请检查网络后重试' && error.isNetwork
  )

  installWxMock({
    request(options) {
      options.fail({ errMsg: 'request:fail connection refused' })
    }
  })
  const networkModule = freshRequestModule()
  await assert.rejects(
    networkModule.request({ url: '/api/health', auth: false }),
    (error) => error.message === '网络连接失败，请确认后端服务已启动' && error.isNetwork
  )
})

test('request keeps server business messages and maps 422 to a friendly message', async () => {
  installWxMock({
    request(options) {
      options.success({
        statusCode: 409,
        data: { detail: '用户名已存在' }
      })
    }
  })
  const conflictModule = freshRequestModule()
  await assert.rejects(
    conflictModule.request({ url: '/api/auth/register', auth: false }),
    (error) => error.statusCode === 409 && error.message === '用户名已存在'
  )

  installWxMock({
    request(options) {
      options.success({
        statusCode: 422,
        data: { detail: [{ msg: 'validation error' }] }
      })
    }
  })
  const validationModule = freshRequestModule()
  await assert.rejects(
    validationModule.request({ url: '/api/transactions' }),
    (error) => error.statusCode === 422 && error.message === '输入内容不符合要求，请检查后重试'
  )
})

test('request clears login state and redirects to login on 401', async () => {
  const mock = installWxMock({
    request(options) {
      options.success({
        statusCode: 401,
        data: { detail: '登录状态已失效，请重新登录' }
      })
    }
  })
  mock.storage.set('ledger_token', 'expired-token')
  mock.storage.set('ledger_user', { id: 1, username: 'demo01' })
  const module = freshRequestModule()

  await assert.rejects(
    module.request({ url: '/api/dashboard' }),
    (error) => error.statusCode === 401
  )
  assert.equal(mock.storage.has('ledger_token'), false)
  assert.equal(mock.storage.has('ledger_user'), false)
  assert.deepEqual(mock.calls.relaunch, ['/pages/login/login'])
})

