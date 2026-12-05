# BeamScreen

浏览器端的高保真屏幕共享原型：打开网页即可共享屏幕，同时开启摄像头与语音，并支持在线文字聊天。纯静态实现，无构建步骤、无第三方依赖，优先面向局域网直连，也可接入公网信令与 TURN 中继。

- 仓库：https://github.com/greatwoo01/beamscreen
- 技术栈：HTML + CSS + 原生 JavaScript + WebRTC
- 交付形态：纯静态，可直接本地打开或托管到任意静态站点

## 功能

| 能力 | 实现方式 |
| --- | --- |
| 屏幕共享 | `navigator.mediaDevices.getDisplayMedia()`，支持整个屏幕 / 窗口 / 标签页 |
| 摄像头 | `getUserMedia({ video, audio })`，画中画同屏显示 |
| 语音对话 | 与摄像头同一路媒体流采集，支持独立静音 |
| 在线聊天 | RTCDataChannel 点对点传输；演示模式下由本地脚本模拟回复 |
| 实时状态 | 延迟、码率、分辨率、丢包、候选类型（host / srflx / relay） |
| 连接方式 | 演示模式 / 手动直连（无服务器）/ 信令服务器（预留接入点） |
| 部署配置 | STUN、TURN 地址与凭据可在设置面板中填写，保存在 localStorage |

## 快速开始

项目没有任何依赖，任选一种方式启动：

```bash
# 方式一：Python 静态服务器（推荐，localhost 属于安全上下文）
cd beamscreen
python3 -m http.server 8080
# 浏览器访问 http://localhost:8080
```

```bash
# 方式二：Node.js
npx serve .
```

也可以直接用 Chrome 打开 `index.html`（`file://`），但推荐用 localhost，媒体权限行为更稳定。

## 使用方式

### 1. 演示模式（默认）

进入房间即可体验完整界面：模拟的共享画面、参会成员、聊天机器人回复、实时码率曲线。不会请求任何设备权限，适合快速预览与演示。

### 2. 真实设备

在首页或设置中打开「使用真实设备」，允许摄像头 / 麦克风权限后：

- 点击底部「共享屏幕」选择要分享的窗口；
- 摄像头画面显示在右下角画中画；
- 麦克风、摄像头、屏幕共享均可独立开关。

### 3. 手动直连（局域网，无需服务器）

适合两台设备在同一局域网内互看屏幕：

1. 双方进入同一房间；
2. 发起方点击底部「直连」→「生成邀请码」；
3. 把邀请码发给接收方，接收方粘贴后点击「生成应答码」；
4. 发起方粘贴应答码并点击「完成连接」。

连接建立后，屏幕与语音走 P2P，文字聊天走 DataChannel。邀请码是包含 ICE 候选的完整 SDP，并做了 gzip 压缩 + Base64URL 编码（通常比原始 SDP 缩短 70% 以上）。由于采用非 trickle 方式一次性携带全部候选，**建议在生成邀请码前就开启好摄像头/屏幕共享**，连接后新开启的轨道不会自动重新协商。

## 部署

### 局域网（HTTPS）

`getDisplayMedia` 与 `getUserMedia` 只在安全上下文中可用。直接访问 `http://192.168.x.x` 会被浏览器禁用，需要 HTTPS：

```bash
openssl req -x509 -newkey rsa:2048 -nodes \
  -keyout key.pem -out cert.pem -days 365 \
  -subj "/CN=192.168.1.20"

npx serve -l 8443 --ssl-cert cert.pem --ssl-key key.pem
```

另一台设备访问 `https://192.168.1.20:8443`，首次需信任自签证书。

### 公网

1. 将静态页面部署到任意 HTTPS 站点（GitHub Pages / Vercel / Nginx + Let's Encrypt）；
2. 部署一个 WebSocket 信令服务负责转发 offer / answer / ICE；
3. 在「设置 → 信令与中继」中填写 STUN / TURN。跨严格 NAT 时需要 TURN 中继。

> 当前「信令服务器」模式是预留接入点：页面会尝试连接 WebSocket 并加入房间，但完整的协商消息处理需要按你自己的信令协议补全。应用内「部署说明 → 公网」提供了一个最小信令服务器示例。

### GitHub Pages

仓库为纯静态结构，可直接开启：

1. Settings → Pages
2. Source 选择 `Deploy from a branch`，分支 `main`，目录 `/ (root)`
3. 保存后访问生成的 `https://<username>.github.io/beamscreen/`

Pages 天然提供 HTTPS，可直接用于真实的屏幕共享演示。

## 浏览器兼容性

| 浏览器 | 支持情况 | 说明 |
| --- | --- | --- |
| Chrome / Edge | 完整支持 | 推荐使用 |
| Safari 16+ | 基本可用 | 屏幕共享可用，但采集不到系统声音，部分 `getDisplayMedia` 参数不生效 |
| Firefox | 可用 | 屏幕共享与 DataChannel 正常 |

## 目录结构

```
beamscreen/
├── index.html    # 页面结构：大厅、房间、设置抽屉、部署说明、手动直连弹窗
├── styles.css    # 设计令牌与全部样式
├── app.js        # 视图状态、交互、演示数据渲染、统计面板
├── webrtc.js     # 媒体采集、RTCPeerConnection、手动信令、DataChannel、getStats
├── mock.js       # 演示用成员、聊天与曲线数据
└── README.md
```

## 已知限制

- 项目不包含后端，也不包含可运行的信令服务器；公网自动协商需要自行部署。
- 手动直连为 1 对 1，且不会在连接后重新协商新增的媒体轨道。
- macOS 首次共享屏幕需在「系统设置 → 隐私与安全性 → 屏幕录制」中授权浏览器，部分情况下需重启浏览器。
- macOS 上的浏览器通常无法采集系统声音，语音仅来自麦克风。
- 统计面板在演示模式下为模拟数据，真实连接后接入 `RTCPeerConnection.getStats()`。
- 这是一个交互原型，未做生产级的鉴权、房间管理、错误恢复与多参会者 SFU。
