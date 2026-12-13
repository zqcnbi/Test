# ZQCNBI 跨设备文件互传

前端部署在 GitHub Pages：`/tools/transfer/`。信令 Worker 单独部署在 Cloudflare Workers，使用 Durable Objects 管理短时效配对房间。

## 当前实现

- WebRTC DataChannel 传输文件；信令只转发 SDP / ICE，不接受文件内容。
- 局域网与跨网络均尝试 STUN 辅助的 P2P 直连。
- 不配置 TURN，因此无法直连的网络会明确失败，不会静默转为服务器中继。
- 一对一配对，随机临时凭据，房间 10 分钟过期，接收文件需手动确认。
- 文件按 64 KiB 分块发送，带 DataChannel 背压控制。接收端在内存中组装 Blob；大文件可能受设备内存限制。

## 部署 Cloudflare Worker

在 Cloudflare Workers 账户中创建 Worker，或在本目录执行：

```bash
cd workers/signaling
npm install -g wrangler
wrangler login
wrangler deploy
```

Wrangler 配置已声明 Durable Object SQLite migration。首次部署会创建 Durable Object 类。

部署后，在 Worker 的 Settings / Domains & Routes 中添加自定义域名，例如：

```
signal.nb.baba.lat
```

然后打开 `tools/transfer/transfer.js`，确认 `DEFAULT_SIGNAL` 与实际 Worker 地址一致。若暂时不配置自定义域名，可将默认地址改为 Cloudflare 分配的 `workers.dev` 地址，或在互传页面“连接服务设置”中填写。

## GitHub Actions 自动部署（可选）

如希望合并到 `main` 后自动部署，在 GitHub 仓库 Settings → Secrets and variables → Actions 中添加：

- `CLOUDFLARE_API_TOKEN`：具备 Workers Scripts 编辑与 Durable Objects 部署所需权限的 API Token。
- `CLOUDFLARE_ACCOUNT_ID`：Cloudflare 账户 ID。

工作流只在这两个 Secret 都存在时部署；未配置时会明确跳过，不会影响 GitHub Pages。

## 本地检查

```bash
cd workers/signaling
wrangler dev
```

前端页面必须通过 HTTPS 或 localhost 打开。Worker 的 CORS / WebSocket Origin allowlist 默认只允许 `https://nb.baba.lat` 和 localhost 开发源；如需临时预览域名，应先将其精确加入 `ALLOWED_ORIGINS`，不要使用通配符。

## 安全边界与限制

- 配对链接含临时凭据，不要公开发布。
- Worker 只转发有限大小的 JSON 信令消息，不存储文件。
- WebRTC DTLS 加密链路不等同于对端身份认证；请核对配对链接并手动接受文件。
- STUN 连接会暴露建立 P2P 所需的网络地址。STUN 不能保证穿透所有 NAT / 防火墙。
- 不配置 TURN：连接失败时需要更换网络或自行配置 TURN；本版本不会把文件回退到 Worker。
- 文件暂存在接收端内存，浏览器后台运行和大文件传输可能受 Android 系统限制。
