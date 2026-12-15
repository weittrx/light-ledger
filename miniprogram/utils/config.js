const DEFAULT_BASE_URL = 'http://127.0.0.1:8000'

function getBaseUrl() {
  return wx.getStorageSync('ledger_api_base') || DEFAULT_BASE_URL
}

module.exports = {
  DEFAULT_BASE_URL,
  getBaseUrl
}

