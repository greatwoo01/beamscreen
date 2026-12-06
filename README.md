# BeamScreen · Galène 浏览器课堂

BeamScreen 已改为基于 **Galène 本地 SFU** 的小班课堂客户端，不再使用手动 SDP 邀请码、点对点聊天或模拟连接。

- 技术栈：HTML + CSS + 原生 JavaScript + WebRTC
- 官方客户端：`ServerConnection` / `Stream`（Galène `static/protocol.js`）
- 典型规模：10 人以内；服务器可使用 Raspberry Pi 4B 4GB
- 交付形态：纯静态页面，建议放入 Galène 的 `static/` 目录同源访问

## 已实现

| 能力 | 实现 |
| --- | --- |
| 教师 / 学生身份 | 由服务器权限决定：`op` 为教师，`present` 允许学生发布 |
| 教师授课 | 屏幕、摄像头、麦克风独立开关，屏幕支持 720p / 1080p / 原画 |
| 学生屏幕巡查 | 教师端多流网格；学生发布 `h/l` 两层 simulcast，未选中请求 `video-low`，选中后请求 `video` |
| 学生观看 | 默认聚焦教师屏幕，教师屏幕停止后回退到教师摄像头 |
| 学生画面隔离 | 学生端立即 `abort` 非教师下行流，不渲染、不播放其他学生媒体 |
| 聊天 | Galène 群聊与历史消息，无本地机器人或 DataChannel 模拟 |
| 成员状态 | 来自 Galène 的用户与流状态 |
| 断线恢复 | WebSocket 指数退避重连；恢复后重新发布仍有效的本地媒体 |
| 真实统计 | 当前选中流的 RTT、码率、分辨率、丢包、编码和 ICE 候选 |
| 声音控制 | 远端音频独立播放；浏览器阻止自动播放时点击扬声器启用 |

学生端视频默认发送高层（最高 3 Mbps）与低层（最高 100 kbps、半分辨率）。不支持 simulcast 的浏览器及 Firefox 回退为单流，此时 `video-low` 请求不保证降低发送带宽；实际编码能力仍取决于浏览器和服务器编解码配置。

每次屏幕、摄像头或麦克风发布都需要本机浏览器权限。教师端不能远程强制学生开启共享。

## 树莓派部署

### 1. 构建 Galène

建议在 Raspberry Pi OS 64-bit 上安装 Go，然后按官方方式构建：

```bash
git clone https://github.com/jech/galene.git
cd galene
CGO_ENABLED=0 go build -ldflags='-s -w'
mkdir -p groups data static/beamscreen
```

跨平台为树莓派构建时使用：

```bash
CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -ldflags='-s -w'
```

### 2. 安装 BeamScreen

将以下文件复制到 Galène 的 `static/beamscreen/`：

```text
index.html
styles.css
app.js
galene-protocol.js
```

在 BeamScreen 项目目录执行示例：

```bash
cp index.html styles.css app.js galene-protocol.js /path/to/galene/static/beamscreen/
```

### 3. 配置课堂组

创建 `groups/classroom.json`：

```json
{
  "displayName": "浏览器课堂",
  "max-clients": 12,
  "autolock": true,
  "users": {
    "teacher": {
      "password": "replace-teacher-password",
      "permissions": "op"
    }
  },
  "wildcard-user": {
    "password": "replace-class-password",
    "permissions": "present"
  }
}
```

请替换示例密码。生产环境建议使用 `galenectl` 创建用户并设置散列密码，而不是长期保存明文密码。

- 教师以 `teacher` 登录，必须拥有 `op`。
- 学生使用不同的登录名与课堂密码，通过 `wildcard-user` 获得 `present`。
- `present` 是学生主动共享所必需的；若只允许观看和聊天，可改为 `message`。
- `autolock` 会让非教师学生在教师不在场时无法新加入。

### 4. 启动与访问

```bash
./galene
```

默认地址为 `https://树莓派IP:8443/`。打开：

```text
https://树莓派IP:8443/beamscreen/
```

“Galène 地址”留空即使用当前同源地址，组名填写 `classroom`。首次使用自签证书时，每台设备都需要信任证书。

## 网络注意事项

- `getDisplayMedia` 和 `getUserMedia` 需要安全上下文：HTTPS 或 `localhost`。`http://192.168.x.x` 不适合作为正式课堂入口。
- 至少放行 Galène 的 TCP 8443，以及媒体所需 UDP 端口。公网或严格 NAT 场景按 Galène 文档配置 TURN。
- 树莓派优先使用网线。Wi-Fi 环境需关闭 AP / 客户端隔离，并避免弱信号和拥挤信道。
- 页面与 Galène 同源最省事。若继续从 GitHub Pages 等源访问树莓派，除了填写 Galène 地址，还需在 `data/config.json` 配置 `allowOrigin`，例如：

```json
{
  "allowOrigin": ["https://greatwoo01.github.io"]
}
```

ICE / STUN / TURN 配置由 Galène 服务器下发，BeamScreen 不在浏览器保存 TURN 密码。

## 课堂使用

### 教师

1. 选择“教师进入”，使用具有 `op` 的账号登录。
2. 点击屏幕、摄像头或麦克风按钮授权并发布。
3. 学生发布后，其屏幕或摄像头出现在“课堂画面”网格。
4. 点击任意缩略图，将该流切换为高清并放到主舞台；再次选择其他流即可切换。

### 学生

1. 选择“学生加入”，输入组名、登录名和课堂密码。
2. 默认只观看教师画面，可参与聊天。
3. 点击共享按钮并选择屏幕，才会把本人屏幕发布给教师。
4. 学生端不会把本地共享画面切换到主舞台，避免遮挡教师授课画面；共享状态显示在控制栏。

教师可复制学生加入链接。链接只包含页面地址、组名与学生角色，不包含密码或邀请令牌。

## 权限边界

BeamScreen 利用 Galène 的 `request` / `requestStream` 控制接收画质，并在学生端拒绝非教师下行流。**原版 Galène 的流请求按 label，而不是按 source 做订阅 ACL**，因此“学生不能互看”是此客户端的界面与连接行为，不是防止恶意修改客户端的安全边界。

如果必须把“学生互看”作为服务端强制安全策略，需要为每路学生画面配置独立组与凭据，或扩展 Galène 的订阅授权；仅隐藏 HTML 不等于服务端隔离。

另外，Galène 是 SFU：媒体在发送端到 SFU、SFU 到接收端之间分别使用 DTLS-SRTP 加密，并非端到端加密。服务器管理员理论上可访问媒体。

## 文件

```text
beamscreen/
├── index.html           # 大厅、课堂、多流网格、聊天与设置
├── styles.css           # 原有深色视觉与课堂响应式布局
├── app.js               # Galène 会话、媒体、角色、聊天、重连与统计
├── galene-protocol.js   # Galène 官方 JavaScript 客户端，含 MIT 许可
└── README.md
```

`galene-protocol.js` 来源：`jech/galene` 的 `static/protocol.js`，本次固定快照为提交 `a625c003292fedcbeac1cedf26c78829870ffeba`。升级服务器时建议同步核对该客户端库。

## 参考

- Galène 官网：https://galene.org/
- 安装：https://galene.org/galene-install.html
- 管理与权限：https://galene.org/galene.html
- 客户端开发：https://galene.org/galene-client.html
- 协议：https://galene.org/galene-protocol.html
- 官方最小客户端：https://github.com/jech/galene/tree/master/static/example

## 验证与限制

```bash
node --check app.js
node --check galene-protocol.js
```

项目无构建步骤。浏览器中的实际采集、多人媒体与证书信任仍需在目标树莓派和课堂设备上联调；静态检查不能替代真实 WebRTC 网络测试。
