# 轻记账

面向个人日常收支记录的微信小程序课程项目。前端使用微信小程序原生 WXML/WXSS/JavaScript，后端使用 FastAPI + SQLite，提供注册登录、收支记录、账单筛选、存钱目标、消费红线以及周/月度统计图表。

## 项目结构

```text
.
├─ backend/                 FastAPI 后端与 pytest 测试
│  ├─ app/                  路由、数据库、认证、业务聚合
│  ├─ tests/                接口与边界测试
│  └─ requirements*.txt     运行与测试依赖
├─ miniprogram/             微信开发者工具项目目录
│  ├─ pages/                7 个页面
│  └─ utils/                请求、格式化、日期与分类工具
├─ scripts/                 一键启动与演示数据脚本
├─ tests/                   小程序纯函数与静态检查
└─ docs/                    功能、接口、测试与过程记录
```

## 快速启动

### 1. 启动后端

Windows 下双击：

```text
scripts\start_backend.bat
```

或者在 PowerShell 中运行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\start_backend.ps1
```

服务默认监听 `http://127.0.0.1:8000`，Swagger 接口文档位于 `http://127.0.0.1:8000/docs`。

首次运行会创建项目根目录下的 `.venv` 并安装 `backend/requirements.txt`；后续启动无需联网。

### 2. 写入演示数据（可选）

双击 `scripts\seed_demo.bat`，或运行：

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File scripts\seed_demo.ps1
```

演示账号：

- 用户名：`demo01`
- 密码：`demo1234`

重复运行脚本会重置演示账号的流水与本月计划，不影响其他账号。

### 3. 打开小程序

1. 启动微信开发者工具。
2. 导入项目目录 `miniprogram`。
3. AppID 可使用测试号或游客模式。
4. 在“详情 → 本地设置”中勾选“不校验合法域名、web-view（业务域名）、TLS 版本以及 HTTPS 证书”。项目配置中已默认关闭 `urlCheck`。
5. 确保后端已启动，然后注册新账号或使用演示账号登录。

## 真机或局域网调试

默认后端地址在 `miniprogram/utils/config.js` 中，为 `http://127.0.0.1:8000`，适用于开发者工具模拟器。

若使用同一局域网内的真机：

1. 将后端脚本改为指定端口启动，并确认 Windows 防火墙允许该端口。
2. 把 `DEFAULT_BASE_URL` 改为电脑局域网地址，例如 `http://192.168.1.20:8000`。
3. 在小程序开发阶段开启“不校验合法域名”。正式上线需要 HTTPS 与已备案域名。

也可以在开发者工具控制台写入临时地址：

```javascript
wx.setStorageSync('ledger_api_base', 'http://192.168.1.20:8000')
```

## 运行测试

后端需要先安装开发依赖：

```powershell
.\.venv\Scripts\python.exe -m pip install -r backend\requirements-dev.txt
$env:PYTHONPATH = "$PWD\backend"
.\.venv\Scripts\python.exe -m pytest backend\tests -q
```

小程序工具函数与静态检查：

```powershell
node --test tests\test_miniprogram.js
```

## 功能与页面

- 7 个页面：登录/注册、首页、账单、新增/编辑记录、明细详情、统计、我的。
- 8 项 MVP 功能：注册登录、月度总览、新增收支、账单筛选、详情编辑删除、存钱目标、消费红线、周/月统计图表。
- 金额统一以整数“分”保存和传输，避免浮点误差。
- 密码使用 PBKDF2-HMAC-SHA256 加盐哈希，登录令牌使用 HS256 JWT。
- 所有账单查询均限定当前登录用户，越权访问返回 404。
- 统计接口按日期和分类执行 SQL 聚合，返回趋势点与分类占比。

## 配置项

后端支持以下环境变量：

| 变量 | 默认值 | 说明 |
|---|---|---|
| `LEDGER_DB_PATH` | `backend/data/ledger.db` | SQLite 数据库文件 |
| `LEDGER_JWT_SECRET` | 本地演示默认值 | JWT 签名密钥，部署时应修改 |
| `LEDGER_TOKEN_TTL_SECONDS` | `604800` | 登录令牌有效期，默认 7 天 |

项目不调用大模型 API，不包含任何真实 API Key。

## 打包提醒

课程提交压缩包只包含源码和必要配置，不要包含 `.venv/`、`__pycache__/`、`.pytest_cache/`、`node_modules/`、`tmp/`、日志或 `.db` 数据文件。

