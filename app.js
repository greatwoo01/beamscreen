/* BeamScreen · Galène classroom client
   Uses the official ServerConnection API from galene-protocol.js. */

(function () {
  "use strict";

  const $ = (selector, root) => (root || document).querySelector(selector);
  const $$ = (selector, root) => Array.from((root || document).querySelectorAll(selector));
  const STORE_KEY = "beamscreen.galene.v2";
  const params = new URLSearchParams(window.location.search);

  const state = {
    view: "lobby",
    roleWanted: "teacher",
    role: "student",
    name: "teacher",
    room: "classroom",
    server: "",
    resolvedServer: "",
    quality: "1080",
    token: params.get("token") || "",
    conn: null,
    pending: null,
    joined: false,
    connecting: false,
    leaveRequested: false,
    status: "idle",
    permissions: [],
    reconnectAttempts: 0,
    reconnectTimer: null,
    localMedia: null,
    cameraTrack: null,
    micTrack: null,
    cameraUp: null,
    screenMedia: null,
    screenUp: null,
    cam: false,
    mic: false,
    sharing: false,
    remotes: new Map(),
    selected: null,
    audioMuted: false,
    soundBlocked: false,
    messages: [],
    unread: 0,
    tab: "chat",
    statsTimer: null,
    statsBusy: false,
    statsLast: null,
    spark: []
  };

  const el = {};

  function cacheEls() {
    [
      "view-lobby", "view-room", "lobby-tabs", "lobby-form", "input-server",
      "input-room", "input-name", "input-password", "role-hint", "btn-enter",
      "lobby-status", "room-code-text", "btn-copy-room", "role-pill", "conn-pill",
      "conn-text", "latency-text", "avatar-stack", "stage-screen", "screen-video",
      "stage-empty", "stage-empty-title", "stage-empty-text", "btn-reconnect",
      "stage-overlay", "stage-overlay-text", "cam-video", "pip-avatar",
      "pip-initial", "pip-label", "btn-mic", "btn-cam", "btn-share", "icon-mic",
      "icon-cam", "btn-chat", "btn-people", "btn-sound", "icon-sound", "btn-leave",
      "chat-badge", "stream-gallery", "stream-grid", "gallery-empty", "gallery-hint",
      "side-col", "side-scrim", "side-tabs", "chat-list", "chat-form", "chat-input",
      "people-list", "people-count", "st-rtt", "st-bitrate", "st-loss", "st-res",
      "spark-line", "spark-area", "st-conn", "st-codec", "st-ice", "st-transport",
      "settings-drawer", "settings-scrim", "quality-seg", "settings-server",
      "settings-role", "settings-permissions", "btn-save-settings", "help-modal",
      "help-tabs", "audio-layer", "toast-wrap", "ctx-banner"
    ].forEach((id) => {
      const key = id.replace(/-([a-z])/g, (_, letter) => letter.toUpperCase());
      el[key] = document.getElementById(id);
    });
    el.lobbyView = el.viewLobby;
    el.roomView = el.viewRoom;
  }

  function escapeHtml(value) {
    return String(value).replace(/[&<>"']/g, (char) => ({
      "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
    })[char]);
  }

  function initialOf(name) {
    return (Array.from(String(name || "?").trim())[0] || "?").toUpperCase();
  }

  function formatTime(value) {
    const date = value instanceof Date ? value : new Date(value || Date.now());
    if (Number.isNaN(date.getTime())) return "";
    return String(date.getHours()).padStart(2, "0") + ":" + String(date.getMinutes()).padStart(2, "0");
  }

  function colorFor(value) {
    const colors = ["#4C8DFF", "#7C5CFF", "#2AA88C", "#D67B45", "#387E9F", "#9C62C7"];
    let hash = 0;
    for (const char of String(value || "?")) hash = (hash * 31 + char.codePointAt(0)) >>> 0;
    return colors[hash % colors.length];
  }

  function toast(text, kind) {
    const node = document.createElement("div");
    node.className = "toast" + (kind === "err" ? " err" : "");
    node.innerHTML = '<svg class="ic"><use href="#' + (kind === "err" ? "i-warning" : "i-check") + '"/></svg><span>' + escapeHtml(text) + "</span>";
    el.toastWrap.appendChild(node);
    setTimeout(() => {
      node.classList.add("is-out");
      setTimeout(() => node.remove(), 260);
    }, 3200);
  }

  function errorText(error) {
    if (!error) return "未知错误";
    if (error.name === "NotAllowedError") return "权限被拒绝或操作已取消";
    if (error.name === "NotFoundError") return "没有找到对应设备";
    if (error.name === "NotReadableError") return "设备正被其他应用占用";
    if (error.name === "AbortError") return "操作已取消";
    return error.message || String(error);
  }

  async function copyText(text, okMessage) {
    try {
      await navigator.clipboard.writeText(text);
      toast(okMessage || "已复制");
    } catch (_) {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      document.execCommand("copy");
      area.remove();
      toast(okMessage || "已复制");
    }
  }

  function loadSettings() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
      if (saved.name) state.name = saved.name;
      if (saved.room) state.room = saved.room;
      if (typeof saved.server === "string") state.server = saved.server;
      if (saved.quality) state.quality = saved.quality;
      if (saved.roleWanted) state.roleWanted = saved.roleWanted;
    } catch (_) { /* Ignore unavailable or malformed local storage. */ }

    if (params.get("room")) state.room = params.get("room");
    if (params.get("server")) state.server = params.get("server");
    if (params.get("name")) state.name = params.get("name");
    if (params.get("role") === "student") state.roleWanted = "student";
    if (params.get("role") === "teacher") state.roleWanted = "teacher";
    el.inputName.value = state.name;
    el.inputRoom.value = state.room;
    el.inputServer.value = state.server;
    updateRoleForm();
    syncQuality();
  }

  function saveSettings() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        name: state.name,
        room: state.room,
        server: state.server,
        quality: state.quality,
        roleWanted: state.roleWanted
      }));
    } catch (_) { /* Settings are optional. */ }
  }

  function updateRoleForm() {
    $$("#lobby-tabs button").forEach((button) => {
      button.classList.toggle("is-active", button.dataset.role === state.roleWanted);
    });
    const teacher = state.roleWanted === "teacher";
    el.roleHint.textContent = teacher
      ? "教师账号需要 op 权限；课堂组须提前在服务器配置。"
      : "学生账号需要 present 权限才能共享；页面默认只显示教师画面。";
    el.btnEnter.innerHTML = (teacher ? "进入教师课堂 " : "加入学生课堂 ") + '<svg class="ic"><use href="#i-arrow-right"/></svg>';
    if (teacher && !el.inputName.value.trim()) el.inputName.value = "teacher";
    if (!teacher && el.inputName.value === "teacher") el.inputName.value = "";
    el.inputName.placeholder = teacher ? "例如：teacher" : "例如：student-01";
    if (state.token) {
      el.inputPassword.value = "";
      el.inputPassword.disabled = true;
      el.inputPassword.placeholder = "正在使用链接中的邀请令牌";
    }
  }

  function setLobbyBusy(busy) {
    state.connecting = busy;
    el.btnEnter.disabled = busy;
    el.inputServer.disabled = busy;
    el.inputRoom.disabled = busy;
    el.inputName.disabled = busy;
    if (!state.token) el.inputPassword.disabled = busy;
    if (busy) {
      el.btnEnter.textContent = "正在连接 Galène…";
      el.lobbyStatus.textContent = "正在读取课堂状态并验证账号。";
    } else {
      updateRoleForm();
    }
  }

  function validateGroup(group) {
    return group && !group.startsWith(".") && !group.startsWith("/") &&
      !group.endsWith("/") && !/(^|\/)\.\.?(\/|$)/.test(group);
  }

  function serverBase() {
    const raw = state.server.trim();
    const value = raw || ((location.protocol === "https:" || location.protocol === "http:") ? location.origin : "");
    if (!value) throw new Error("请填写 Galène 地址，例如 https://192.168.1.20:8443");
    const url = new URL(value);
    if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error("Galène 地址必须使用 HTTP 或 HTTPS");
    return url.href.replace(/\/+$/, "");
  }

  async function fetchGroupStatus() {
    const base = serverBase();
    if (!validateGroup(state.room)) throw new Error("课堂组名无效，请检查是否包含路径穿越或首尾斜杠");
    state.resolvedServer = base;
    const groupPath = state.room.split("/").map(encodeURIComponent).join("/");
    const groupUrl = base + "/group/" + groupPath + "/";
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    let response;
    try {
      response = await fetch(groupUrl + ".status", { cache: "no-store", signal: controller.signal });
    } catch (error) {
      if (error.name === "AbortError") throw new Error("连接 Galène 超时，请检查地址与网络");
      throw new Error("无法读取课堂状态；请检查地址、证书和 allowOrigin 配置");
    } finally {
      clearTimeout(timeout);
    }
    if (!response.ok) throw new Error("课堂状态返回 " + response.status + " " + response.statusText);
    const status = await response.json();
    if (!status.endpoint) throw new Error("课堂状态缺少 WebSocket endpoint");
    const endpoint = new URL(status.endpoint, groupUrl);
    if (endpoint.protocol === "https:") endpoint.protocol = "wss:";
    if (endpoint.protocol === "http:") endpoint.protocol = "ws:";
    if (endpoint.protocol !== "ws:" && endpoint.protocol !== "wss:") throw new Error("Galène 返回了无效的 WebSocket 地址");
    return endpoint.href;
  }

  function settlePending(error) {
    const pending = state.pending;
    if (!pending) return;
    state.pending = null;
    if (error) pending.reject(error);
    else pending.resolve();
  }

  async function openConnection() {
    if (typeof ServerConnection !== "function") throw new Error("Galène 客户端库未加载");
    const endpoint = await fetchGroupStatus();
    if (state.leaveRequested) throw new Error("连接已取消");
    const conn = new ServerConnection();
    state.conn = conn;
    state.status = "connecting";
    updateConnectionUi();

    return new Promise((resolve, reject) => {
      state.pending = { conn, resolve, reject };
      configureConnection(conn);
      try {
        conn.connect(endpoint);
      } catch (error) {
        settlePending(error);
        state.conn = null;
      }
    });
  }

  function configureConnection(conn) {
    conn.onconnected = function () {
      if (state.conn !== conn) return;
      const credentials = state.token
        ? { type: "token", token: state.token }
        : { type: "password", password: el.inputPassword.value };
      Promise.resolve(this.join(state.room, state.name, credentials, {
        application: "BeamScreen",
        role: state.roleWanted
      })).catch((error) => {
        settlePending(error);
        this.close();
      });
    };

    conn.onjoined = function (kind, group, permissions, status, data, error, message) {
      if (state.conn !== conn) return;
      if (kind === "fail") {
        settlePending(new Error(message || error || "加入课堂失败"));
        state.status = "failed";
        this.close();
        updateConnectionUi();
        return;
      }
      if (kind === "redirect") {
        settlePending(new Error("该课堂被重定向，请使用服务器提供的新地址"));
        if (message) window.location.href = message;
        return;
      }
      if (kind === "leave") {
        state.joined = false;
        updateConnectionUi();
        return;
      }
      if (kind !== "join" && kind !== "change") return;

      const wasJoined = state.joined;
      state.permissions = permissions || [];
      state.role = state.permissions.includes("op") ? "teacher" : "student";
      if (kind === "join" && state.roleWanted === "teacher" && state.role !== "teacher") {
        settlePending(new Error("该账号没有教师所需的 op 权限"));
        this.close();
        return;
      }

      state.joined = true;
      state.status = "connected";
      state.reconnectAttempts = 0;
      this.request({ "": state.role === "teacher" ? ["audio", "video-low"] : ["audio", "video"] });
      applyStreamQuality();
      renderRoom();
      if (!wasJoined) addSystemMessage((state.view === "room" ? "已重新连接 · " : "已加入 · ") + group + " · " + (state.role === "teacher" ? "教师" : "学生"));
      if (kind === "join") {
        settlePending();
        republishLocalStreams();
      }
      if (!canPresent()) stopPublishing();
    };

    conn.onuser = function (id, kind) {
      if (state.conn !== conn) return;
      renderPeople();
      if (kind === "delete") {
        for (const [key, item] of state.remotes) {
          if (item.stream.source === id) removeRemote(key, item.stream);
        }
      }
    };

    conn.ondownstream = function (stream) {
      if (state.conn !== conn) return;
      if (stream.source === conn.id) {
        stream.abort();
        return;
      }
      const user = conn.users[stream.source];
      const isTeacher = !!(user && user.permissions && user.permissions.includes("op"));
      if (state.role === "student" && !isTeacher) {
        // Stock Galène requests by label, not source. Reject all non-operator
        // offers immediately so no student media is rendered or played.
        stream.abort();
        return;
      }

      const key = stream.localId;
      const item = {
        stream,
        key,
        isTeacher,
        media: null,
        audio: null,
        status: "connecting",
        quality: null
      };
      state.remotes.set(key, item);

      stream.onclose = function () {
        if (state.remotes.get(key) && state.remotes.get(key).stream === stream) removeRemote(key, stream);
      };
      stream.onerror = function (error) {
        toast((stream.username || "远端") + " 的画面中断：" + errorText(error), "err");
      };
      stream.onstatus = function (status) {
        item.status = status;
        renderGallery();
      };
      stream.ondowntrack = function (track, transceiver, media) {
        item.media = media;
        attachRemoteAudio(item);
        if (state.role === "student" && stream.label === "screenshare") state.selected = "remote:" + key;
        renderMedia();
      };

      renderMedia();
    };

    conn.onchat = function (id, source, dest, username, time, privileged, history, kind, message) {
      if (state.conn !== conn || kind === "caption") return;
      state.messages.push({
        source: source || "server",
        username: username || "课堂系统",
        text: message,
        time: formatTime(time),
        privateTo: dest || ""
      });
      renderChat();
      if (!history && source !== conn.id && !isChatVisible()) setUnread(state.unread + 1);
    };

    conn.onclearchat = function () {
      state.messages = [];
      renderChat();
    };

    conn.onusermessage = function (id, dest, username, time, privileged, kind, error, message) {
      if (state.conn !== conn) return;
      if (["error", "warning", "kicked"].includes(kind)) toast(message || error || kind, "err");
      if (kind === "info") toast(message || "课堂通知");
      if (kind === "clearchat" && privileged) {
        state.messages = [];
        renderChat();
      }
    };

    conn.onerror = function (error) {
      if (state.conn !== conn) return;
      if (state.pending) settlePending(error);
      if (state.view === "room") toast("连接异常：" + errorText(error), "err");
    };

    conn.onclose = function () {
      if (state.conn !== conn) return;
      const shouldReconnect = state.view === "room" && !state.leaveRequested;
      state.conn = null;
      state.joined = false;
      state.cameraUp = null;
      state.screenUp = null;
      state.status = shouldReconnect ? "disconnected" : "closed";
      clearRemotes();
      settlePending(new Error("与 Galène 的连接已断开"));
      updateConnectionUi();
      renderMedia();
      if (shouldReconnect) scheduleReconnect();
    };
  }

  function canPresent() {
    return state.permissions.includes("op") || state.permissions.includes("present");
  }

  function canChat() {
    return state.permissions.some((permission) => ["op", "present", "message"].includes(permission));
  }

  function scheduleReconnect() {
    if (state.reconnectTimer || state.leaveRequested || state.view !== "room") return;
    if (state.reconnectAttempts >= 5) {
      state.status = "failed";
      updateConnectionUi();
      renderStage();
      return;
    }
    state.reconnectAttempts += 1;
    const delay = Math.min(10000, 1000 * Math.pow(2, state.reconnectAttempts - 1));
    state.status = "disconnected";
    updateConnectionUi();
    state.reconnectTimer = setTimeout(async () => {
      state.reconnectTimer = null;
      state.connecting = true;
      try {
        await openConnection();
      } catch (_) {
        scheduleReconnect();
      } finally {
        state.connecting = false;
      }
    }, delay);
  }

  async function reconnectNow() {
    if (state.connecting) return;
    state.reconnectAttempts = 0;
    state.connecting = true;
    state.status = "connecting";
    updateConnectionUi();
    try {
      await openConnection();
    } catch (error) {
      toast(errorText(error), "err");
      scheduleReconnect();
    } finally {
      state.connecting = false;
    }
  }

  function republishLocalStreams() {
    if (!state.joined || !canPresent()) return;
    if (state.localMedia && state.localMedia.getTracks().some((track) => track.readyState === "live")) publishCamera();
    if (state.sharing && state.screenMedia && state.screenMedia.active) publishScreen();
  }

  function publishStream(media, label, localId) {
    if (!state.conn || !state.joined || !canPresent()) throw new Error("当前账号没有共享权限");
    const up = state.conn.newUpStream(localId);
    up.label = label;
    up.setStream(media);
    up.onerror = (error) => toast("发布" + (label === "screenshare" ? "屏幕" : "摄像头") + "失败：" + errorText(error), "err");
    media.getTracks().forEach((track) => {
      const options = { direction: "sendonly", streams: [media] };
      // Galène maps video/video-low to the h/l simulcast layers. Student
      // streams provide both so the teacher's grid need not pull every
      // full-resolution flow. Firefox is kept single-layer, as upstream does.
      const layered = track.kind === "video" && state.role === "student" && !/Firefox\//.test(navigator.userAgent);
      if (track.kind === "video") {
        options.sendEncodings = layered
          ? [{ rid: "h", maxBitrate: 3000000 }, { rid: "l", scaleResolutionDownBy: 2, maxBitrate: 100000 }]
          : [{ maxBitrate: 3000000 }];
      }
      try {
        up.pc.addTransceiver(track, options);
      } catch (error) {
        if (!layered) throw error;
        delete options.sendEncodings;
        up.pc.addTransceiver(track, options);
      }
    });
    return up;
  }

  function publishCamera() {
    if (!state.localMedia || !state.localMedia.getTracks().length) return;
    const up = publishStream(state.localMedia, "camera", "camera");
    state.cameraUp = up;
    up.onclose = () => {
      if (state.cameraUp === up) state.cameraUp = null;
    };
  }

  function publishScreen() {
    if (!state.screenMedia) return;
    const up = publishStream(state.screenMedia, "screenshare", "screen");
    state.screenUp = up;
    up.onclose = () => {
      if (state.screenUp === up) state.screenUp = null;
    };
  }

  function rebuildLocalMedia() {
    state.localMedia = new MediaStream();
    if (state.micTrack && state.micTrack.readyState === "live") state.localMedia.addTrack(state.micTrack);
    if (state.cameraTrack && state.cameraTrack.readyState === "live") state.localMedia.addTrack(state.cameraTrack);
    el.camVideo.srcObject = state.localMedia;
  }

  async function toggleCamera() {
    if (!state.joined || !canPresent()) return toast("当前账号不能发布画面", "err");
    if (state.cameraTrack && state.cameraTrack.readyState === "live") {
      state.cam = !state.cam;
      state.cameraTrack.enabled = state.cam;
      renderDock();
      renderMedia();
      return;
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } },
        audio: false
      });
      const track = media.getVideoTracks()[0];
      if (!state.joined || !canPresent()) {
        media.getTracks().forEach((item) => item.stop());
        throw new Error("课堂连接已结束");
      }
      state.cameraTrack = track;
      state.cam = true;
      track.onended = () => onLocalTrackEnded("video", track);
      rebuildLocalMedia();
      publishCamera();
      renderDock();
      renderMedia();
    } catch (error) {
      state.cam = false;
      toast("无法开启摄像头：" + errorText(error), "err");
      renderDock();
    }
  }

  async function toggleMic() {
    if (!state.joined || !canPresent()) return toast("当前账号不能发布声音", "err");
    if (state.micTrack && state.micTrack.readyState === "live") {
      state.mic = !state.mic;
      state.micTrack.enabled = state.mic;
      renderDock();
      return;
    }
    try {
      const media = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true },
        video: false
      });
      const track = media.getAudioTracks()[0];
      if (!state.joined || !canPresent()) {
        media.getTracks().forEach((item) => item.stop());
        throw new Error("课堂连接已结束");
      }
      state.micTrack = track;
      state.mic = true;
      track.onended = () => onLocalTrackEnded("audio", track);
      rebuildLocalMedia();
      publishCamera();
      renderDock();
    } catch (error) {
      state.mic = false;
      toast("无法开启麦克风：" + errorText(error), "err");
      renderDock();
    }
  }

  function onLocalTrackEnded(kind, track) {
    if (kind === "video" && state.cameraTrack === track) {
      state.cameraTrack = null;
      state.cam = false;
    }
    if (kind === "audio" && state.micTrack === track) {
      state.micTrack = null;
      state.mic = false;
    }
    rebuildLocalMedia();
    if (state.localMedia.getTracks().length && state.joined) publishCamera();
    else if (state.cameraUp) state.cameraUp.close();
    renderDock();
    renderMedia();
  }

  async function toggleShare() {
    if (state.sharing) {
      stopScreenShare();
      return;
    }
    if (!state.joined || !canPresent()) return toast("当前账号不能共享屏幕", "err");
    if (!navigator.mediaDevices || !navigator.mediaDevices.getDisplayMedia) return toast("当前浏览器不支持屏幕共享", "err");

    const video = { frameRate: { ideal: 30, max: 30 } };
    if (state.quality === "720") video.height = { ideal: 720 };
    if (state.quality === "1080") video.height = { ideal: 1080 };
    let media;
    try {
      try {
        media = await navigator.mediaDevices.getDisplayMedia({ video, audio: true });
      } catch (error) {
        if (["NotAllowedError", "AbortError", "SecurityError"].includes(error.name)) throw error;
        media = await navigator.mediaDevices.getDisplayMedia({ video, audio: false });
      }
      if (!media.getVideoTracks().length) throw new Error("没有获得屏幕视频轨道");
      state.screenMedia = media;
      state.sharing = true;
      const track = media.getVideoTracks()[0];
      track.onended = () => stopScreenShare(true);
      publishScreen();
      if (state.role === "teacher") state.selected = "local-screen";
      renderDock();
      renderMedia();
      toast(state.role === "student" ? "屏幕已共享给教师" : "屏幕共享已开始");
    } catch (error) {
      if (media) media.getTracks().forEach((track) => track.stop());
      state.screenMedia = null;
      state.sharing = false;
      toast("无法共享屏幕：" + errorText(error), "err");
      renderDock();
    }
  }

  function stopScreenShare(fromBrowser) {
    if (state.screenMedia) {
      state.screenMedia.getTracks().forEach((track) => {
        track.onended = null;
        track.stop();
      });
    }
    if (state.screenUp) state.screenUp.close();
    state.screenUp = null;
    state.screenMedia = null;
    state.sharing = false;
    if (state.selected === "local-screen") state.selected = null;
    renderDock();
    renderMedia();
    if (!fromBrowser) toast("已停止共享");
  }

  function stopPublishing() {
    if (state.screenUp) state.screenUp.close();
    if (state.cameraUp) state.cameraUp.close();
    state.screenUp = null;
    state.cameraUp = null;
  }

  function stopLocalMedia() {
    [state.cameraTrack, state.micTrack].forEach((track) => {
      if (track) {
        track.onended = null;
        track.stop();
      }
    });
    state.cameraTrack = null;
    state.micTrack = null;
    state.localMedia = null;
    state.cam = false;
    state.mic = false;
    el.camVideo.srcObject = null;
    stopScreenShare(true);
  }

  function attachRemoteAudio(item) {
    if (!item.audio) {
      item.audio = document.createElement("audio");
      item.audio.autoplay = true;
      el.audioLayer.appendChild(item.audio);
    }
    item.audio.srcObject = item.media;
    item.audio.muted = state.audioMuted;
    if (!state.audioMuted) playRemoteAudio(item);
  }

  function playRemoteAudio(item) {
    if (!item.audio) return;
    const promise = item.audio.play();
    if (promise && promise.catch) {
      promise.then(() => {
        state.soundBlocked = false;
        renderSound();
      }).catch(() => {
        state.soundBlocked = true;
        renderSound();
      });
    }
  }

  function removeRemote(key, stream) {
    const item = state.remotes.get(key);
    if (!item || item.stream !== stream) return;
    if (item.audio) {
      item.audio.srcObject = null;
      item.audio.remove();
    }
    state.remotes.delete(key);
    if (state.selected === "remote:" + key) state.selected = null;
    renderMedia();
  }

  function clearRemotes() {
    for (const item of state.remotes.values()) {
      if (item.audio) {
        item.audio.srcObject = null;
        item.audio.remove();
      }
    }
    state.remotes.clear();
    state.selected = null;
    el.audioLayer.innerHTML = "";
  }

  function remoteName(item) {
    return item.stream.username || "远端成员";
  }

  function entries() {
    const list = [];
    if (state.sharing && state.screenMedia) {
      list.push({ key: "local-screen", label: "屏幕", name: state.name + "（你）", media: state.screenMedia, local: true, isTeacher: state.role === "teacher", up: state.screenUp, hasVideo: true });
    }
    if (state.localMedia && state.localMedia.getVideoTracks().length) {
      list.push({ key: "local-camera", label: "摄像头", name: state.name + "（你）", media: state.localMedia, local: true, isTeacher: state.role === "teacher", up: state.cameraUp, hasVideo: state.cam });
    }
    for (const item of state.remotes.values()) {
      if (!item.media) continue;
      list.push({
        key: "remote:" + item.key,
        label: item.stream.label === "screenshare" ? "屏幕" : "摄像头",
        name: remoteName(item),
        media: item.media,
        remote: item,
        isTeacher: item.isTeacher,
        hasVideo: item.media.getVideoTracks().length > 0
      });
    }
    return list;
  }

  function defaultEntry(list) {
    const remote = list.filter((entry) => entry.remote);
    if (state.role === "student") {
      return remote.find((entry) => entry.isTeacher && entry.remote.stream.label === "screenshare") ||
        remote.find((entry) => entry.isTeacher) || null;
    }
    return list.find((entry) => entry.key === "local-screen") ||
      remote.find((entry) => entry.remote.stream.label === "screenshare") ||
      list.find((entry) => entry.key === "local-camera") || remote[0] || null;
  }

  function applyStreamQuality() {
    for (const item of state.remotes.values()) {
      const wanted = state.role === "student" || item.isTeacher || state.selected === "remote:" + item.key ? "high" : "low";
      if (item.quality === wanted) continue;
      item.quality = wanted;
      item.stream.request(wanted === "high" ? ["audio", "video"] : ["audio", "video-low"]);
    }
  }

  function selectEntry(key) {
    const entry = entries().find((candidate) => candidate.key === key);
    if (!entry) return;
    if (state.role === "student" && (!entry.remote || !entry.isTeacher)) return;
    if (state.selected !== key) {
      state.selected = key;
      state.statsLast = null;
      state.spark = [];
    }
    applyStreamQuality();
    renderMedia();
  }

  function renderMedia() {
    renderStage();
    renderGallery();
    renderPip();
    applyStreamQuality();
  }

  function renderStage() {
    const list = entries();
    let selected = list.find((entry) => entry.key === state.selected);
    if (!selected) {
      selected = defaultEntry(list);
      state.selected = selected ? selected.key : null;
      state.statsLast = null;
    }

    if (selected && selected.hasVideo) {
      if (el.screenVideo.srcObject !== selected.media) el.screenVideo.srcObject = selected.media;
      el.screenVideo.hidden = false;
      el.screenVideo.muted = true;
      el.stageScreen.classList.add("is-live");
      el.stageEmpty.classList.add("is-hidden");
      el.stageOverlay.style.opacity = "1";
      el.stageOverlayText.textContent = selected.name + " · " + selected.label + (selected.remote && !selected.isTeacher && state.role === "teacher" ? " · 高清" : "");
      el.screenVideo.play().catch(() => {});
    } else {
      el.screenVideo.srcObject = null;
      el.screenVideo.hidden = true;
      el.stageScreen.classList.remove("is-live");
      el.stageEmpty.classList.remove("is-hidden");
      el.stageOverlay.style.opacity = "0";
      if (state.status === "failed") {
        el.stageEmptyTitle.textContent = "课堂连接已断开";
        el.stageEmptyText.textContent = "自动重连未成功，请检查树莓派与网络后重试。";
      } else if (state.status === "disconnected" || state.status === "connecting") {
        el.stageEmptyTitle.textContent = "正在重新连接";
        el.stageEmptyText.textContent = "本地媒体设置会保留，连接恢复后自动重新发布。";
      } else if (state.role === "student") {
        el.stageEmptyTitle.textContent = "等待教师开启画面";
        el.stageEmptyText.textContent = "你可以聊天，或点击共享按钮授权教师查看你的屏幕。";
      } else {
        el.stageEmptyTitle.textContent = "开始你的课堂";
        el.stageEmptyText.textContent = "开启屏幕或摄像头；学生画面出现后，点击下方缩略图查看高清。";
      }
    }
    el.btnReconnect.hidden = state.status !== "failed";
    applyStreamQuality();
  }

  function renderGallery() {
    const list = entries();
    el.streamGrid.innerHTML = "";
    el.galleryEmpty.hidden = list.length > 0;
    list.forEach((entry) => {
      const card = document.createElement("button");
      card.type = "button";
      card.className = "stream-card" + (state.selected === entry.key ? " is-selected" : "");
      card.dataset.streamKey = entry.key;
      const quality = entry.local ? "本地" : entry.isTeacher ? "教师" : state.selected === entry.key ? "高清" : "低码率";
      card.innerHTML = '<div class="stream-media"><video autoplay playsinline muted></video><div class="stream-placeholder" style="background:' + colorFor(entry.name) + '">' + escapeHtml(initialOf(entry.name)) + "</div></div>" +
        '<div class="stream-meta"><span><b>' + escapeHtml(entry.name) + '</b><small>' + escapeHtml(entry.label) + "</small></span><em>" + quality + "</em></div>";
      const video = $("video", card);
      const placeholder = $(".stream-placeholder", card);
      if (entry.hasVideo) {
        video.srcObject = entry.media;
        placeholder.hidden = true;
        video.play().catch(() => {});
      } else {
        video.hidden = true;
      }
      el.streamGrid.appendChild(card);
    });
  }

  function renderPip() {
    const show = state.cam && state.cameraTrack && state.cameraTrack.readyState === "live";
    el.camVideo.hidden = !show;
    el.pipAvatar.hidden = !!show;
    el.pipAvatar.classList.toggle("is-off", !show);
    el.pipInitial.textContent = initialOf(state.name);
    el.pipInitial.style.background = colorFor(state.name);
    el.pipLabel.innerHTML = '<svg class="ic"><use href="#' + (state.mic ? "i-mic" : "i-mic-off") + '"/></svg> ' + (show ? "你 · 本地预览" : "摄像头已关闭");
  }

  function renderDock() {
    const disabled = !state.joined || !canPresent();
    [el.btnMic, el.btnCam, el.btnShare].forEach((button) => { button.disabled = disabled; });
    el.btnMic.classList.toggle("is-on", state.mic);
    el.btnMic.classList.toggle("is-off", !state.mic);
    el.btnCam.classList.toggle("is-on", state.cam);
    el.btnCam.classList.toggle("is-off", !state.cam);
    el.btnShare.classList.toggle("is-live", state.sharing);
    el.iconMic.querySelector("use").setAttribute("href", state.mic ? "#i-mic" : "#i-mic-off");
    el.iconCam.querySelector("use").setAttribute("href", state.cam ? "#i-video" : "#i-video-off");
    el.btnMic.title = state.mic ? "关闭麦克风" : "开启麦克风";
    el.btnCam.title = state.cam ? "关闭摄像头" : "开启摄像头";
    el.btnShare.title = state.sharing ? "停止共享" : "共享我的屏幕";
    el.chatInput.disabled = !state.joined || !canChat();
    el.chatInput.placeholder = canChat() ? "发送消息…（Enter 发送 / Shift+Enter 换行）" : "当前身份仅能查看聊天";
    renderPip();
  }

  function renderSound() {
    const off = state.audioMuted || state.soundBlocked;
    el.iconSound.querySelector("use").setAttribute("href", off ? "#i-volume-off" : "#i-volume");
    el.btnSound.classList.toggle("is-off", off);
    el.btnSound.title = state.soundBlocked ? "点击启用远端声音" : state.audioMuted ? "开启远端声音" : "关闭远端声音";
  }

  async function toggleSound() {
    if (state.soundBlocked || state.audioMuted) {
      state.audioMuted = false;
      for (const item of state.remotes.values()) {
        if (item.audio) item.audio.muted = false;
        playRemoteAudio(item);
      }
    } else {
      state.audioMuted = true;
      for (const item of state.remotes.values()) if (item.audio) item.audio.muted = true;
    }
    renderSound();
  }

  function updateConnectionUi() {
    const labels = {
      connected: "Galène 已连接",
      connecting: "正在连接",
      disconnected: "等待重连",
      failed: "连接失败",
      closed: "已断开",
      idle: "未连接"
    };
    el.connText.textContent = labels[state.status] || state.status;
    el.connPill.classList.toggle("warn", ["connecting", "disconnected"].includes(state.status));
    el.connPill.classList.toggle("off", !state.joined && !["connecting", "disconnected"].includes(state.status));
    el.rolePill.textContent = state.role === "teacher" ? "教师" : "学生";
    document.body.classList.toggle("is-student", state.role !== "teacher");
    el.settingsServer.textContent = state.resolvedServer || "同源（进入时确定）";
    el.settingsRole.textContent = state.joined ? (state.role === "teacher" ? "教师" : "学生") : "尚未加入";
    el.settingsPermissions.textContent = state.permissions.join(", ") || "--";
    renderDock();
  }

  function participants() {
    if (!state.conn) return [];
    const list = Object.entries(state.conn.users).map(([id, user]) => ({ id, ...user }));
    if (!list.some((user) => user.id === state.conn.id)) {
      list.push({ id: state.conn.id, username: state.name, permissions: state.permissions, streams: {} });
    }
    return list.sort((a, b) => {
      if (a.id === state.conn.id) return -1;
      if (b.id === state.conn.id) return 1;
      const aOp = (a.permissions || []).includes("op") ? 0 : 1;
      const bOp = (b.permissions || []).includes("op") ? 0 : 1;
      return aOp - bOp || String(a.username).localeCompare(String(b.username), "zh-CN");
    });
  }

  function renderPeople() {
    const users = participants();
    el.peopleCount.textContent = String(users.length);
    el.peopleList.innerHTML = "";
    users.forEach((user) => {
      const self = state.conn && user.id === state.conn.id;
      const teacher = (user.permissions || []).includes("op");
      const streams = user.streams || {};
      const sharing = !!(streams.screenshare && streams.screenshare.video) || (self && state.sharing);
      const camera = !!(streams.camera && streams.camera.video) || (self && state.cam);
      const audio = !!((streams.camera && streams.camera.audio) || (streams.screenshare && streams.screenshare.audio)) || (self && state.mic);
      const row = document.createElement("div");
      row.className = "person";
      row.innerHTML = '<div class="p-av" style="background:' + colorFor(user.id) + '">' + escapeHtml(initialOf(user.username)) + (teacher ? '<span class="host-dot"></span>' : "") + "</div>" +
        '<div class="p-info"><div class="p-name">' + escapeHtml(user.username || "未命名") + (self ? '<span class="you">（你）</span>' : "") + (teacher ? '<span class="person-badge">教师</span>' : "") + '</div><div class="p-sub">' + (sharing ? "正在共享屏幕" : camera ? "摄像头已开启" : "已加入课堂") + "</div></div>" +
        '<div class="p-icons"><svg class="ic ' + (audio ? "" : "muted") + '"><use href="#' + (audio ? "i-mic" : "i-mic-off") + '"/></svg><svg class="ic ' + (camera ? "" : "muted") + '"><use href="#' + (camera ? "i-video" : "i-video-off") + '"/></svg></div>';
      el.peopleList.appendChild(row);
    });
    renderAvatars(users);
  }

  function renderAvatars(users) {
    el.avatarStack.innerHTML = "";
    users.slice(0, 4).forEach((user) => {
      const avatar = document.createElement("div");
      avatar.className = "mini-av";
      avatar.style.background = colorFor(user.id);
      avatar.title = user.username;
      avatar.textContent = initialOf(user.username);
      el.avatarStack.appendChild(avatar);
    });
    if (users.length > 4) {
      const more = document.createElement("div");
      more.className = "more";
      more.textContent = "+" + (users.length - 4);
      el.avatarStack.appendChild(more);
    }
  }

  function addSystemMessage(text) {
    state.messages.push({ source: "system", text, time: "" });
    renderChat();
  }

  function renderChat() {
    el.chatList.innerHTML = "";
    state.messages.forEach((message) => {
      if (message.source === "system" || message.source === "server") {
        const node = document.createElement("div");
        node.className = "msg is-system";
        node.innerHTML = '<span class="m-text">' + escapeHtml(message.text) + "</span>";
        el.chatList.appendChild(node);
        return;
      }
      const self = state.conn && message.source === state.conn.id;
      const node = document.createElement("div");
      node.className = "msg" + (self ? " is-me" : "");
      node.innerHTML = '<div class="m-av" style="background:' + colorFor(message.source) + '">' + escapeHtml(initialOf(message.username)) + "</div>" +
        '<div class="m-body"><div class="m-head"><span class="m-name">' + escapeHtml(message.username) + (message.privateTo ? " · 私信" : "") + '</span><span class="m-time">' + escapeHtml(message.time) + '</span></div><span class="m-text">' + escapeHtml(message.text) + "</span></div>";
      el.chatList.appendChild(node);
    });
    el.chatList.scrollTop = el.chatList.scrollHeight;
  }

  function submitChat() {
    const text = el.chatInput.value.trim();
    if (!text) return;
    if (!state.conn || !state.joined || !canChat()) return toast("当前无法发送消息", "err");
    try {
      state.conn.chat("", "", text);
      el.chatInput.value = "";
      el.chatInput.style.height = "auto";
    } catch (error) {
      toast("发送失败：" + errorText(error), "err");
    }
  }

  function setUnread(value) {
    state.unread = Math.max(0, value);
    el.chatBadge.hidden = state.unread === 0;
    el.chatBadge.textContent = String(state.unread);
  }

  function isChatVisible() {
    return state.tab === "chat" && (window.innerWidth > 1080 || el.sideCol.classList.contains("is-open"));
  }

  function setTab(tab, open) {
    state.tab = tab;
    $$("#side-tabs button").forEach((button) => button.classList.toggle("is-active", button.dataset.tab === tab));
    $$(".side-panel").forEach((panel) => panel.classList.toggle("is-active", panel.dataset.panel === tab));
    if (tab === "chat") setUnread(0);
    if (open !== false) {
      el.sideCol.classList.add("is-open");
      el.sideScrim.classList.add("is-open");
    }
  }

  function closeSidebar() {
    el.sideCol.classList.remove("is-open");
    el.sideScrim.classList.remove("is-open");
  }

  function sparkPaths(values) {
    if (!values.length) return { line: "", area: "" };
    const width = 300, height = 52, pad = 3;
    const step = values.length > 1 ? width / (values.length - 1) : width;
    let line = "";
    values.forEach((value, index) => {
      const x = index * step;
      const y = height - pad - value * (height - pad * 2);
      line += (index ? " L" : "M") + x.toFixed(1) + "," + y.toFixed(1);
    });
    return { line, area: line + " L" + width + "," + height + " L0," + height + " Z" };
  }

  function selectedPeerConnection() {
    const entry = entries().find((candidate) => candidate.key === state.selected);
    if (!entry) return null;
    if (entry.remote) return entry.remote.stream.pc;
    return entry.up && entry.up.pc;
  }

  async function tickStats() {
    if (state.statsBusy) return;
    state.statsBusy = true;
    const pc = selectedPeerConnection();
    if (!pc || pc.connectionState === "closed") {
      resetStats();
      state.statsBusy = false;
      return;
    }
    try {
      const report = await pc.getStats();
      const result = { bytes: 0, timestamp: 0, rtt: null, bitrate: null, loss: null, width: null, height: null, codec: null, candidate: null, transport: null };
      report.forEach((row) => {
        const video = (row.kind || row.mediaType) === "video";
        if (video && (row.type === "inbound-rtp" || row.type === "outbound-rtp")) {
          result.bytes += row.bytesReceived || row.bytesSent || 0;
          result.timestamp = Math.max(result.timestamp, row.timestamp || 0);
          if (row.frameWidth && row.frameHeight) {
            result.width = row.frameWidth;
            result.height = row.frameHeight;
          }
          if (typeof row.packetsLost === "number") {
            const total = row.packetsLost + (row.packetsReceived || 0);
            result.loss = total ? row.packetsLost * 100 / total : 0;
          }
          if (row.codecId && report.get(row.codecId)) result.codec = report.get(row.codecId).mimeType;
        }
        if (row.type === "candidate-pair" && (row.nominated || row.state === "succeeded")) {
          if (typeof row.currentRoundTripTime === "number") result.rtt = row.currentRoundTripTime * 1000;
          const local = report.get(row.localCandidateId);
          const remote = report.get(row.remoteCandidateId);
          result.candidate = (remote && remote.candidateType) || (local && local.candidateType) || null;
          result.transport = (local && local.protocol) || null;
        }
      });
      if (state.statsLast && state.statsLast.pc === pc && result.timestamp > state.statsLast.timestamp) {
        result.bitrate = Math.max(0, (result.bytes - state.statsLast.bytes) * 8 / ((result.timestamp - state.statsLast.timestamp) / 1000) / 1000000);
      }
      state.statsLast = { pc, bytes: result.bytes, timestamp: result.timestamp };
      renderStats(result);
    } catch (_) {
      resetStats();
    } finally {
      state.statsBusy = false;
    }
  }

  function renderStats(stats) {
    el.latencyText.textContent = stats.rtt === null ? "-- ms" : Math.round(stats.rtt) + " ms";
    el.stRtt.innerHTML = stats.rtt === null ? "--<small>ms</small>" : Math.round(stats.rtt) + "<small>ms</small>";
    el.stBitrate.innerHTML = stats.bitrate === null ? "--<small>Mbps</small>" : stats.bitrate.toFixed(2) + "<small>Mbps</small>";
    el.stLoss.innerHTML = stats.loss === null ? "--<small>%</small>" : stats.loss.toFixed(1) + "<small>%</small>";
    el.stRes.textContent = stats.width ? stats.width + "×" + stats.height : "--";
    el.stCodec.textContent = stats.codec || "--";
    el.stIce.textContent = stats.candidate || "由服务器配置";
    el.stTransport.textContent = stats.transport ? "WebRTC / " + stats.transport.toUpperCase() : "WebRTC";
    if (stats.bitrate !== null) {
      state.spark.push(Math.min(1, stats.bitrate / 6));
      if (state.spark.length > 30) state.spark.shift();
      const paths = sparkPaths(state.spark);
      el.sparkLine.setAttribute("d", paths.line);
      el.sparkArea.setAttribute("d", paths.area);
    }
  }

  function resetStats() {
    renderStats({ rtt: null, bitrate: null, loss: null, width: null, codec: null, candidate: null, transport: null });
  }

  function startStats() {
    stopStats();
    state.statsTimer = setInterval(tickStats, 2000);
    tickStats();
  }

  function stopStats() {
    if (state.statsTimer) clearInterval(state.statsTimer);
    state.statsTimer = null;
    state.statsLast = null;
  }

  function renderRoom() {
    el.roomCodeText.textContent = state.room;
    updateConnectionUi();
    renderPeople();
    renderChat();
    renderMedia();
    renderSound();
  }

  async function enterRoom() {
    if (state.connecting) return;
    state.roleWanted = $("#lobby-tabs button.is-active").dataset.role;
    state.name = el.inputName.value.trim();
    state.room = el.inputRoom.value.trim();
    state.server = el.inputServer.value.trim();
    if (!state.name) return toast("请输入登录名", "err");
    if (!validateGroup(state.room)) return toast("课堂组名无效", "err");
    state.leaveRequested = false;
    state.messages = [];
    state.permissions = [];
    state.selected = null;
    setUnread(0);
    saveSettings();
    setLobbyBusy(true);
    try {
      await openConnection();
      state.view = "room";
      el.lobbyView.classList.remove("is-active");
      el.roomView.classList.add("is-active");
      renderRoom();
      startStats();
      setTab("chat", false);
    } catch (error) {
      state.status = "failed";
      el.lobbyStatus.textContent = errorText(error);
      toast(errorText(error), "err");
      if (state.conn) {
        const conn = state.conn;
        state.conn = null;
        conn.close();
      }
    } finally {
      state.connecting = false;
      setLobbyBusy(false);
    }
  }

  function leaveRoom() {
    state.leaveRequested = true;
    if (state.reconnectTimer) clearTimeout(state.reconnectTimer);
    state.reconnectTimer = null;
    stopStats();
    stopPublishing();
    stopLocalMedia();
    settlePending(new Error("已取消连接"));
    if (state.conn) {
      const conn = state.conn;
      state.conn = null;
      conn.close();
    }
    clearRemotes();
    state.joined = false;
    state.status = "closed";
    state.permissions = [];
    state.messages = [];
    state.selected = null;
    state.audioMuted = false;
    state.soundBlocked = false;
    state.view = "lobby";
    el.roomView.classList.remove("is-active");
    el.lobbyView.classList.add("is-active");
    el.inputPassword.value = "";
    el.lobbyStatus.textContent = "已离开课堂；密码与媒体流均未保存。";
    setUnread(0);
    closeSidebar();
    document.body.classList.remove("is-student");
    renderDock();
  }

  function syncQuality() {
    $$("#quality-seg button").forEach((button) => button.classList.toggle("is-active", button.dataset.quality === state.quality));
  }

  function openSettings() {
    updateConnectionUi();
    el.settingsDrawer.classList.add("is-open");
    el.settingsScrim.classList.add("is-open");
  }

  function closeSettings() {
    el.settingsDrawer.classList.remove("is-open");
    el.settingsScrim.classList.remove("is-open");
  }

  function classroomLink() {
    if (location.protocol !== "https:" && location.protocol !== "http:") return state.room;
    const url = new URL(location.href);
    url.search = "";
    url.hash = "";
    url.searchParams.set("room", state.room);
    url.searchParams.set("role", "student");
    if (state.server) url.searchParams.set("server", state.server);
    return url.href;
  }

  function bindEvents() {
    el.lobbyTabs.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-role]");
      if (!button || state.connecting) return;
      state.roleWanted = button.dataset.role;
      updateRoleForm();
    });
    el.lobbyForm.addEventListener("submit", (event) => {
      event.preventDefault();
      enterRoom();
    });

    el.btnCopyRoom.addEventListener("click", () => copyText(classroomLink(), "学生加入链接已复制（不含密码或令牌）"));
    el.btnMic.addEventListener("click", toggleMic);
    el.btnCam.addEventListener("click", toggleCamera);
    el.btnShare.addEventListener("click", toggleShare);
    el.btnSound.addEventListener("click", toggleSound);
    el.btnLeave.addEventListener("click", leaveRoom);
    el.btnReconnect.addEventListener("click", reconnectNow);
    el.btnChat.addEventListener("click", () => setTab("chat"));
    el.btnPeople.addEventListener("click", () => setTab("people"));
    el.streamGrid.addEventListener("click", (event) => {
      const card = event.target.closest("[data-stream-key]");
      if (card) selectEntry(card.dataset.streamKey);
    });

    el.sideTabs.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-tab]");
      if (button) setTab(button.dataset.tab);
    });
    el.sideScrim.addEventListener("click", closeSidebar);
    el.chatForm.addEventListener("submit", (event) => {
      event.preventDefault();
      submitChat();
    });
    el.chatInput.addEventListener("keydown", (event) => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        submitChat();
      }
    });
    el.chatInput.addEventListener("input", () => {
      el.chatInput.style.height = "auto";
      el.chatInput.style.height = Math.min(el.chatInput.scrollHeight, 90) + "px";
    });

    $$("[data-open-settings]").forEach((button) => button.addEventListener("click", openSettings));
    $$("[data-close-settings]").forEach((button) => button.addEventListener("click", closeSettings));
    $$("[data-open-help]").forEach((button) => button.addEventListener("click", () => el.helpModal.classList.add("is-open")));
    $$("[data-close-help]").forEach((button) => button.addEventListener("click", () => el.helpModal.classList.remove("is-open")));
    el.settingsScrim.addEventListener("click", closeSettings);
    el.helpModal.addEventListener("click", (event) => {
      if (event.target === el.helpModal) el.helpModal.classList.remove("is-open");
    });
    el.qualitySeg.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-quality]");
      if (!button) return;
      state.quality = button.dataset.quality;
      syncQuality();
    });
    el.btnSaveSettings.addEventListener("click", () => {
      state.server = el.inputServer.value.trim();
      state.room = el.inputRoom.value.trim();
      state.name = el.inputName.value.trim();
      saveSettings();
      closeSettings();
      toast("设置已保存；画质从下一次共享生效");
    });
    el.helpTabs.addEventListener("click", (event) => {
      const button = event.target.closest("button[data-htab]");
      if (!button) return;
      $$("#help-tabs button").forEach((tab) => tab.classList.toggle("is-active", tab === button));
      $$("[data-hpanel]").forEach((panel) => panel.classList.toggle("is-active", panel.dataset.hpanel === button.dataset.htab));
    });

    document.addEventListener("keydown", (event) => {
      if (event.key !== "Escape") return;
      closeSettings();
      el.helpModal.classList.remove("is-open");
      closeSidebar();
    });
    window.addEventListener("resize", () => {
      if (window.innerWidth > 1080) closeSidebar();
    });
    window.addEventListener("beforeunload", () => {
      state.leaveRequested = true;
      stopPublishing();
      stopLocalMedia();
      if (state.conn) state.conn.close();
    });
  }

  function init() {
    cacheEls();
    loadSettings();
    bindEvents();
    renderDock();
    renderSound();
    updateConnectionUi();
    if (!window.isSecureContext) el.ctxBanner.classList.add("is-show");
  }

  document.addEventListener("DOMContentLoaded", init);
})();
