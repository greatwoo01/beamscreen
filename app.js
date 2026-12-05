/* ============================================================
   app.js — 视图状态、交互与演示逻辑
   ============================================================ */

(function () {
  "use strict";

  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const STORE_KEY = "beamscreen.settings.v1";

  /* ---------------- state ---------------- */
  const state = {
    view: "lobby",
    name: "林小满",
    role: "host",
    room: "BEAM-4821",
    mode: "demo", // demo | manual | auto
    realDevices: false,
    quality: "1080",
    mic: true,
    cam: true,
    sharing: false,
    peerConnected: false,
    remoteAttached: false,
    unread: 2,
    tab: "chat",
    typing: false,
    replyIndex: 0,
    participants: [],
    messages: [],
    statsTimer: null,
    statTick: 0,
    spark: []
  };

  /* ---------------- element refs ---------------- */
  const el = {};
  function cacheEls() {
    el.lobbyView = $("#view-lobby");
    el.roomView = $("#view-room");

    el.inputName = $("#input-name");
    el.inputRoomCreate = $("#input-room-create");
    el.inputRoomJoin = $("#input-room-join");
    el.btnRegen = $("#btn-regen");
    el.switchViewer = $("#switch-viewer");
    el.switchReal = $("#switch-realdev");
    el.switchReal2 = $("#switch-realdev-2");
    el.previewBox = $("#preview-box");
    el.previewVideo = $("#preview-video");
    el.previewPlaceholder = $("#preview-placeholder");
    el.previewInitial = $("#preview-initial");
    el.lobbyForm = $("#lobby-form");
    el.lobbyTabs = $("#lobby-tabs");
    el.btnEnter = $("#btn-enter");

    el.roomCodeText = $("#room-code-text");
    el.btnCopyRoom = $("#btn-copy-room");
    el.connPill = $("#conn-pill");
    el.connText = $("#conn-text");
    el.latencyText = $("#latency-text");
    el.avatarStack = $("#avatar-stack");
    el.peopleCount = $("#people-count");

    el.stage = $(".stage");
    el.stageScreen = $("#stage-screen");
    el.screenVideo = $("#screen-video");
    el.mockScreen = $("#mock-screen");
    el.stageEmpty = $("#stage-empty");
    el.stageOverlay = $("#stage-overlay");
    el.stageOverlayText = $("#stage-overlay-text");
    el.camVideo = $("#cam-video");
    el.pipAvatar = $("#pip-avatar");
    el.pipInitial = $("#pip-initial");
    el.pipLabel = $("#pip-label");

    el.btnMic = $("#btn-mic");
    el.btnCam = $("#btn-cam");
    el.btnShare = $("#btn-share");
    el.iconMic = $("#icon-mic");
    el.iconCam = $("#icon-cam");
    el.iconShare = $("#icon-share");
    el.btnChat = $("#btn-chat");
    el.btnPeople = $("#btn-people");
    el.btnLeave = $("#btn-leave");
    el.chatBadge = $("#chat-badge");

    el.sideCol = $("#side-col");
    el.sideScrim = $("#side-scrim");
    el.sideTabs = $("#side-tabs");
    el.chatList = $("#chat-list");
    el.chatForm = $("#chat-form");
    el.chatInput = $("#chat-input");
    el.peopleList = $("#people-list");

    el.stRtt = $("#st-rtt");
    el.stBitrate = $("#st-bitrate");
    el.stLoss = $("#st-loss");
    el.stRes = $("#st-res");
    el.stConn = $("#st-conn");
    el.stIce = $("#st-ice");
    el.sparkLine = $("#spark-line");
    el.sparkArea = $("#spark-area");
    el.latencyPill = $("#latency-pill");

    el.settingsDrawer = $("#settings-drawer");
    el.settingsScrim = $("#settings-scrim");
    el.qualitySeg = $("#quality-seg");
    el.modeSeg = $("#mode-seg");
    el.modeHint = $("#mode-hint");
    el.inputSignal = $("#input-signal");
    el.inputStun = $("#input-stun");
    el.inputTurn = $("#input-turn");
    el.inputTurnUser = $("#input-turn-user");
    el.inputTurnPass = $("#input-turn-pass");
    el.btnSaveSettings = $("#btn-save-settings");

    el.helpModal = $("#help-modal");
    el.helpTabs = $("#help-tabs");

    el.pairModal = $("#pair-modal");
    el.pairTabs = $("#pair-tabs");
    el.offerOut = $("#offer-out");
    el.answerIn = $("#answer-in");
    el.guestOfferIn = $("#offer-in");
    el.answerOut = $("#answer-out");
    el.btnMakeOffer = $("#btn-make-offer");
    el.btnApplyAnswer = $("#btn-apply-answer");
    el.btnMakeAnswer = $("#btn-make-answer");
    el.hostStatus = $("#host-status");
    el.guestStatus = $("#guest-status");

    el.toastWrap = $("#toast-wrap");
    el.ctxBanner = $("#ctx-banner");
  }

  /* ---------------- helpers ---------------- */
  function escapeHtml(s) {
    return String(s).replace(/[&<>"']/g, (c) => {
      return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c];
    });
  }

  function initialOf(name) {
    const chars = Array.from(String(name || "?").trim());
    return (chars[0] || "?").toUpperCase();
  }

  function nowTime() {
    const d = new Date();
    return String(d.getHours()).padStart(2, "0") + ":" + String(d.getMinutes()).padStart(2, "0");
  }

  function toast(text, kind) {
    if (!el.toastWrap) return;
    const node = document.createElement("div");
    node.className = "toast" + (kind === "err" ? " err" : "");
    const icon = kind === "err" ? "i-warning" : "i-check";
    node.innerHTML = '<svg class="ic"><use href="#' + icon + '"/></svg><span>' + escapeHtml(text) + "</span>";
    el.toastWrap.appendChild(node);
    setTimeout(() => {
      node.classList.add("is-out");
      setTimeout(() => node.remove(), 260);
    }, 2400);
  }

  async function copyText(text, okMsg) {
    const value = String(text || "");
    if (!value) { toast("没有可复制的内容", "err"); return; }
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(value);
      } else {
        const ta = document.createElement("textarea");
        ta.value = value;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        ta.remove();
      }
      toast(okMsg || "已复制到剪贴板");
    } catch (e) {
      toast("复制失败，请手动选择复制", "err");
    }
  }

  function randomRoom() {
    const pool = window.MOCK.rooms;
    let code = pool[Math.floor(Math.random() * pool.length)];
    if (code === state.room) code = pool[(pool.indexOf(code) + 1) % pool.length];
    return code;
  }

  /* ---------------- persistence ---------------- */
  function loadPersisted() {
    try {
      const raw = localStorage.getItem(STORE_KEY);
      if (!raw) return;
      const data = JSON.parse(raw);
      if (data.name) state.name = data.name;
      if (data.mode) state.mode = data.mode;
      if (data.quality) state.quality = data.quality;
      if (data.signal) el.inputSignal && (el.inputSignal.value = data.signal);
      if (data.stun) el.inputStun && (el.inputStun.value = data.stun);
      if (data.turn) el.inputTurn && (el.inputTurn.value = data.turn);
      if (data.turnUser) el.inputTurnUser && (el.inputTurnUser.value = data.turnUser);
    } catch (e) { /* ignore */ }
  }

  function persistSettings() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({
        name: state.name,
        mode: state.mode,
        quality: state.quality,
        signal: el.inputSignal.value,
        stun: el.inputStun.value,
        turn: el.inputTurn.value,
        turnUser: el.inputTurnUser.value
      }));
    } catch (e) { /* ignore */ }
  }

  /* ---------------- stage ---------------- */
  function setStage(mode, label) {
    const mockOn = mode === "mock";
    const videoOn = mode === "video";
    const live = mockOn || videoOn;

    el.mockScreen.style.display = mockOn ? "flex" : "none";
    el.screenVideo.hidden = !videoOn;
    el.stageScreen.classList.toggle("is-live", live);
    el.stageEmpty.classList.toggle("is-hidden", live);
    el.stageOverlay.style.opacity = live ? "1" : "0";
    el.stageOverlayText.textContent = label || (mockOn ? "正在共享 · Aurora 数据看板" : "");
  }

  function renderPip() {
    const realStream = el.camVideo.srcObject;
    const showVideo = state.cam && !!realStream;
    el.camVideo.hidden = !showVideo;
    el.pipAvatar.hidden = showVideo;
    el.pipAvatar.classList.toggle("is-off", !state.cam);
    el.pipInitial.textContent = initialOf(state.name);
    const micIcon = state.mic ? "i-mic" : "i-mic-off";
    el.pipLabel.innerHTML = '<svg class="ic"><use href="#' + micIcon + '"/></svg> ' +
      (state.cam ? "你" : "摄像头已关闭");
  }

  /* ---------------- dock ---------------- */
  function renderDock() {
    el.btnMic.classList.toggle("is-on", state.mic);
    el.btnMic.classList.toggle("is-off", !state.mic);
    el.btnCam.classList.toggle("is-on", state.cam);
    el.btnCam.classList.toggle("is-off", !state.cam);
    el.iconMic.querySelector("use").setAttribute("href", state.mic ? "#i-mic" : "#i-mic-off");
    el.iconCam.querySelector("use").setAttribute("href", state.cam ? "#i-video" : "#i-video-off");
    el.btnShare.classList.add("is-share");
    el.btnShare.classList.toggle("is-live", state.sharing);
    renderPip();
    renderPeople();
  }

  function setUnread(n) {
    state.unread = Math.max(0, n);
    if (state.unread > 0) {
      el.chatBadge.textContent = String(state.unread);
      el.chatBadge.style.display = "grid";
    } else {
      el.chatBadge.style.display = "none";
    }
  }

  /* ---------------- participants ---------------- */
  function selfParticipant() {
    return state.participants.find((p) => p.isSelf);
  }

  function syncSelf() {
    const self = selfParticipant();
    if (!self) return;
    self.realName = state.name;
    self.initial = initialOf(state.name);
    self.muted = !state.mic;
    self.camera = state.cam;
    self.sharing = state.sharing;
  }

  function findParticipant(id) {
    return state.participants.find((p) => p.id === id);
  }

  function renderAvatars() {
    const stack = el.avatarStack;
    stack.innerHTML = "";
    state.participants.slice(0, 3).forEach((p) => {
      const d = document.createElement("div");
      d.className = "mini-av";
      d.style.background = p.color;
      d.title = p.realName;
      d.textContent = initialOf(p.realName);
      stack.appendChild(d);
    });
    if (state.participants.length > 3) {
      const more = document.createElement("div");
      more.className = "more";
      more.textContent = "+" + (state.participants.length - 3);
      stack.appendChild(more);
    }
  }

  function renderPeople() {
    syncSelf();
    el.peopleCount.textContent = String(state.participants.length);
    el.peopleList.innerHTML = "";
    state.participants.forEach((p) => {
      const row = document.createElement("div");
      row.className = "person";
      const hostMark = p.role === "host" ? '<span class="host-dot"></span>' : "";
      const you = p.isSelf ? '<span class="you">（你）</span>' : "";
      const badge = p.role === "host" ? '<span class="person-badge">主持人</span>' : "";
      const micCls = p.muted ? "muted" : "";
      const camCls = p.camera ? "" : "muted";
      row.innerHTML =
        '<div class="p-av" style="background:' + p.color + '">' + escapeHtml(initialOf(p.realName)) + hostMark + "</div>" +
        '<div class="p-info">' +
          '<div class="p-name">' + escapeHtml(p.realName) + you + badge + "</div>" +
          '<div class="p-sub">' + (p.isSelf ? (p.sharing ? "正在共享屏幕" : "已加入房间") : "已加入房间") + "</div>" +
        "</div>" +
        '<div class="p-icons">' +
          '<svg class="ic ' + micCls + '"><use href="#' + (p.muted ? "i-mic-off" : "i-mic") + '"/></svg>' +
          '<svg class="ic ' + camCls + '"><use href="#' + (p.camera ? "i-video" : "i-video-off") + '"/></svg>' +
        "</div>";
      el.peopleList.appendChild(row);
    });
  }

  /* ---------------- chat ---------------- */
  function addMessage(from, text, time) {
    state.messages.push({ from: from, text: text, time: time || nowTime() });
  }

  function renderChat() {
    const list = el.chatList;
    list.innerHTML = "";
    state.messages.forEach((m) => {
      if (m.from === "system") {
        const sys = document.createElement("div");
        sys.className = "msg is-system";
        sys.innerHTML = '<span class="m-text">' + escapeHtml(m.text) + "</span>";
        list.appendChild(sys);
        return;
      }
      const p = findParticipant(m.from);
      const isSelf = !!(p && p.isSelf) || m.from === "u-self";
      const name = isSelf ? state.name : (p ? p.realName : "远端的参会者");
      const color = p ? p.color : "linear-gradient(140deg,#5B6B8C,#3A4659)";
      const av = initialOf(name);
      const node = document.createElement("div");
      node.className = "msg" + (isSelf ? " is-me" : "");
      node.innerHTML =
        '<div class="m-av" style="background:' + color + '">' + escapeHtml(av) + "</div>" +
        '<div class="m-body">' +
          '<div class="m-head"><span class="m-name">' + escapeHtml(name) +
            '</span><span class="m-time">' + escapeHtml(m.time || "") + "</span></div>" +
          '<span class="m-text">' + escapeHtml(m.text) + "</span>" +
        "</div>";
      list.appendChild(node);
    });

    if (state.typing) {
      const t = document.createElement("div");
      t.className = "msg";
      t.innerHTML =
        '<div class="m-av" style="background:linear-gradient(140deg,#3DD6B5,#2AA88C)">陈</div>' +
        '<div class="m-body"><div class="m-head"><span class="m-name">陈一鸣</span></div>' +
        '<span class="m-text typing"><i></i><i></i><i></i></span></div>';
      list.appendChild(t);
    }

    list.scrollTop = list.scrollHeight;
  }

  function isChatVisible() {
    if (state.tab !== "chat") return false;
    if (window.innerWidth > 1080) return true;
    return el.sideCol.classList.contains("is-open");
  }

  function scheduleReply() {
    if (state.peerConnected) return;
    state.typing = true;
    renderChat();
    setTimeout(() => {
      if (state.view !== "room") return;
      state.typing = false;
      const reply = window.MOCK.replyPool[state.replyIndex % window.MOCK.replyPool.length];
      state.replyIndex += 1;
      addMessage(reply.from, reply.text);
      renderChat();
      if (!isChatVisible()) setUnread(state.unread + 1);
    }, 900 + Math.random() * 900);
  }

  function submitChat() {
    const text = el.chatInput.value.trim();
    if (!text) return;
    addMessage("u-self", text);
    el.chatInput.value = "";
    el.chatInput.style.height = "auto";
    renderChat();

    if (state.peerConnected) {
      RTC.sendChat(text);
    } else {
      scheduleReply();
    }
  }

  function setTab(tab, shouldOpen) {
    state.tab = tab;
    $$("#side-tabs button").forEach((b) => {
      b.classList.toggle("is-active", b.getAttribute("data-tab") === tab);
    });
    $$(".side-panel").forEach((p) => {
      p.classList.toggle("is-active", p.getAttribute("data-panel") === tab);
    });
    if (tab === "chat") setUnread(0);
    if (shouldOpen !== false) openSidebar();
  }

  function openSidebar() {
    el.sideCol.classList.add("is-open");
    el.sideScrim.classList.add("is-open");
  }
  function closeSidebar() {
    el.sideCol.classList.remove("is-open");
    el.sideScrim.classList.remove("is-open");
  }

  /* ---------------- stats ---------------- */
  function sparkPaths(vals) {
    const w = 300, h = 52, pad = 3;
    const n = vals.length;
    if (!n) return { line: "", area: "" };
    const step = n > 1 ? w / (n - 1) : w;
    const pts = vals.map((v, i) => [i * step, h - pad - v * (h - pad * 2)]);
    let d = "M" + pts[0][0].toFixed(1) + "," + pts[0][1].toFixed(1);
    for (let i = 1; i < pts.length; i++) {
      d += " L" + pts[i][0].toFixed(1) + "," + pts[i][1].toFixed(1);
    }
    return { line: d, area: d + " L" + w + "," + h + " L0," + h + " Z" };
  }

  function renderSpark() {
    const paths = sparkPaths(state.spark);
    el.sparkLine.setAttribute("d", paths.line);
    el.sparkArea.setAttribute("d", paths.area);
  }

  function candidateLabel(type) {
    if (type === "relay") return { conn: "TURN 中继", ice: "TURN relay", ok: false };
    if (type === "srflx") return { conn: "STUN 打洞直连", ice: "STUN srflx", ok: true };
    if (type === "prflx") return { conn: "P2P 直连（prflx）", ice: "STUN prflx", ok: true };
    if (type === "host") return { conn: "局域网直连 P2P", ice: "host 候选", ok: true };
    return { conn: "P2P 已连接", ice: "已协商", ok: true };
  }

  function updateConnPill() {
    el.connPill.classList.remove("warn", "off");
    if (state.peerConnected) {
      el.connText.textContent = "P2P 已连接";
    } else if (state.mode === "auto") {
      el.connPill.classList.add("warn");
      el.connText.textContent = "信令未连接";
    } else if (state.mode === "manual") {
      el.connText.textContent = "等待直连";
    } else {
      el.connText.textContent = "演示模式";
    }
  }

  async function tickStats() {
    state.statTick += 1;
    let rtt = 28 + Math.round(Math.sin(state.statTick / 2.2) * 5 + Math.random() * 4);
    let bitrate = 3.6 + Math.random() * 0.5;
    let loss = Math.random() * 0.12;
    let res = "1920×1080";

    if (state.peerConnected) {
      const s = await RTC.sampleStats();
      if (s) {
        if (s.rtt !== null && s.rtt !== undefined) rtt = Math.round(s.rtt);
        if (s.bitrate !== null && s.bitrate !== undefined) bitrate = s.bitrate;
        if (s.loss !== null && s.loss !== undefined) loss = s.loss;
        if (s.width && s.height) res = s.width + "×" + s.height;
        if (s.candidateType) {
          const lab = candidateLabel(s.candidateType);
          el.stConn.textContent = lab.conn;
          el.stConn.classList.toggle("ok", lab.ok);
          el.stIce.textContent = lab.ice;
        }
      }
    }

    el.latencyText.textContent = rtt + " ms";
    el.stRtt.innerHTML = rtt + "<small>ms</small>";
    el.stBitrate.innerHTML = bitrate.toFixed(1) + "<small>Mbps</small>";
    el.stLoss.innerHTML = loss.toFixed(1) + "<small>%</small>";
    el.stRes.textContent = res;

    state.spark.push(Math.min(1, Math.max(0.12, bitrate / 6)));
    if (state.spark.length > 30) state.spark.shift();
    renderSpark();
  }

  function startStats() {
    stopStats();
    state.spark = window.MOCK.sparkSamples.slice();
    renderSpark();
    tickStats();
    state.statsTimer = setInterval(tickStats, 1600);
  }
  function stopStats() {
    if (state.statsTimer) {
      clearInterval(state.statsTimer);
      state.statsTimer = null;
    }
  }

  /* ---------------- views ---------------- */
  function enterRoom() {
    const name = (el.inputName.value || "").trim() || "访客";
    state.name = name;

    const isJoin = $("#lobby-tabs button.is-active").getAttribute("data-mode") === "join";
    let room = el.inputRoomCreate.value.trim();
    if (isJoin) {
      room = el.inputRoomJoin.value.trim().toUpperCase();
      if (!room) {
        toast("请输入房间码", "err");
        el.inputRoomJoin.focus();
        return;
      }
    }
    state.room = room;

    // reset participants/messages from mock
    state.participants = window.MOCK.participants.map((p) => Object.assign({}, p));
    const self = selfParticipant();
    self.realName = name;
    self.initial = initialOf(name);
    self.isSelf = true;
    state.messages = window.MOCK.messages.map((m) => Object.assign({}, m));
    state.replyIndex = 0;
    state.unread = 2;
    state.typing = false;
    state.peerConnected = false;
    state.remoteAttached = false;
    state.role = isJoin ? "viewer" : "host";

    if (isJoin) {
      self.role = "guest";
    } else {
      self.role = "host";
    }
    // 演示模式下所有人都能看到模拟共享画面；真实模式等待用户点击共享
    self.sharing = !state.realDevices;
    state.sharing = self.sharing;

    el.roomCodeText.textContent = state.room;
    el.lobbyView.classList.remove("is-active");
    el.roomView.classList.add("is-active");
    state.view = "room";

    setTab("chat", false);
    renderAvatars();
    renderPeople();
    renderChat();
    renderDock();
    updateConnPill();

    if (state.realDevices) {
      setStage("empty");
      // 进入房间后尝试打开摄像头（屏幕需用户手势，等待点击共享）
      enableCam(true);
    } else {
      setStage("mock");
    }
    startStats();

    if (state.mode === "auto") {
      attemptAutoSignal();
    }
  }

  function leaveRoom() {
    stopStats();
    RTC.close();
    RTC.stopCamera();
    RTC.stopScreen();
    el.screenVideo.srcObject = null;
    el.camVideo.srcObject = null;
    el.camVideo.hidden = true;
    el.pipAvatar.hidden = false;
    state.peerConnected = false;
    state.remoteAttached = false;
    state.sharing = false;
    el.roomView.classList.remove("is-active");
    el.lobbyView.classList.add("is-active");
    state.view = "lobby";
    closeSidebar();
    renderPip();
    toast("已离开房间");
  }

  /* ---------------- camera / screen ---------------- */
  async function enableCam(silent) {
    if (!state.realDevices) {
      state.cam = true;
      renderDock();
      return;
    }
    try {
      const stream = await RTC.startCamera();
      el.camVideo.srcObject = stream;
      el.camVideo.hidden = false;
      el.pipAvatar.hidden = true;
      state.cam = true;
      renderDock();
      if (!silent) toast("摄像头已开启");
    } catch (e) {
      state.cam = false;
      renderDock();
      toast("无法访问摄像头：" + e.message, "err");
    }
  }

  function disableCam() {
    RTC.stopCamera();
    el.camVideo.srcObject = null;
    el.camVideo.hidden = true;
    el.pipAvatar.hidden = false;
    state.cam = false;
    renderDock();
  }

  async function toggleCam() {
    if (state.cam) {
      disableCam();
      toast("摄像头已关闭");
      return;
    }
    if (state.realDevices) {
      await enableCam(false);
    } else {
      state.cam = true;
      renderDock();
      toast("摄像头已开启（演示）");
    }
  }

  async function toggleShare() {
    if (state.sharing) {
      RTC.stopScreen();
      el.screenVideo.srcObject = null;
      state.sharing = false;
      setStage("empty");
      renderDock();
      toast("已停止共享");
      return;
    }
    if (state.realDevices) {
      try {
        const stream = await RTC.startScreen(state.quality);
        el.screenVideo.srcObject = stream;
        el.screenVideo.muted = true;
        var p = el.screenVideo.play();
        if (p && p.catch) p.catch(function () {});
        state.sharing = true;
        setStage("video", "正在共享 · 你的屏幕");
        renderDock();
        toast("屏幕共享已开始");
      } catch (e) {
        if (e && (e.name === "NotAllowedError" || e.name === "AbortError")) {
          toast("已取消屏幕共享", "err");
        } else {
          toast("无法共享屏幕：" + e.message, "err");
        }
      }
    } else {
      state.sharing = true;
      setStage("mock");
      renderDock();
      toast("已开始演示共享");
    }
  }

  function toggleMic() {
    state.mic = !state.mic;
    RTC.setTrackEnabled("audio", state.mic);
    renderDock();
    toast(state.mic ? "麦克风已开启" : "麦克风已静音");
  }

  /* ---------------- manual pairing ---------------- */
  function openPair() {
    if (state.mode !== "manual") {
      state.mode = "manual";
      syncModeSeg();
      updateConnPill();
    }
    el.pairModal.classList.add("is-open");
  }
  function closePair() { el.pairModal.classList.remove("is-open"); }

  function setStatus(node, text, cls) {
    node.textContent = text;
    node.className = "pair-status" + (cls ? " " + cls : "");
  }

  async function makeOfferCode() {
    el.btnMakeOffer.disabled = true;
    setStatus(el.hostStatus, "正在采集媒体并生成邀请码…");
    try {
      if (state.realDevices && !RTC._state.camStream) {
        await enableCam(true);
      }
      const code = await RTC.makeOffer();
      el.offerOut.value = code;
      setStatus(el.hostStatus, "邀请码已生成（" + code.length + " 字符，已压缩），发给对方；对方返回应答码后粘贴到下方。", "ok");
      toast("邀请码已生成");
    } catch (e) {
      setStatus(el.hostStatus, "生成失败：" + e.message, "err");
    } finally {
      el.btnMakeOffer.disabled = false;
    }
  }

  async function applyAnswerCode() {
    const code = el.answerIn.value.trim();
    if (!code) { setStatus(el.hostStatus, "请先粘贴对方返回的应答码。", "err"); return; }
    el.btnApplyAnswer.disabled = true;
    setStatus(el.hostStatus, "正在提交应答码…");
    try {
      const res = await RTC.applyAnswer(code);
      if (res && res.already) {
        setStatus(el.hostStatus, "应答码已经提交过了，连接正在建立，无需重复点击。", "ok");
      } else {
        setStatus(el.hostStatus, "应答已提交，正在建立 P2P 连接…", "ok");
      }
    } catch (e) {
      setStatus(el.hostStatus, "连接失败：" + e.message, "err");
    } finally {
      el.btnApplyAnswer.disabled = false;
    }
  }

  async function makeAnswerCode() {
    const code = el.guestOfferIn.value.trim();
    if (!code) { setStatus(el.guestStatus, "请先粘贴发起方的邀请码。", "err"); return; }
    el.btnMakeAnswer.disabled = true;
    setStatus(el.guestStatus, "正在解析邀请码并生成应答…");
    try {
      if (state.realDevices && !RTC._state.camStream) {
        await enableCam(true);
      }
      const answer = await RTC.acceptOfferMakeAnswer(code);
      el.answerOut.value = answer;
      setStatus(el.guestStatus, "应答码已生成（" + answer.length + " 字符），复制并回传给发起方。", "ok");
      toast("应答码已生成");
    } catch (e) {
      setStatus(el.guestStatus, "生成失败：" + e.message, "err");
    } finally {
      el.btnMakeAnswer.disabled = false;
    }
  }

  function attachRemoteStream(stream) {
    if (!stream) return;
    el.screenVideo.srcObject = stream;
    el.screenVideo.muted = false;
    el.screenVideo.hidden = false;
    setStage("video", "正在接收 · 远端屏幕");
    var p = el.screenVideo.play();
    if (p && p.catch) p.catch(function () {});
    renderDock();
  }

  /* ---------------- settings ---------------- */
  function openSettings() {
    el.settingsDrawer.classList.add("is-open");
    el.settingsScrim.classList.add("is-open");
  }
  function closeSettings() {
    el.settingsDrawer.classList.remove("is-open");
    el.settingsScrim.classList.remove("is-open");
  }

  function syncModeSeg() {
    $$("#mode-seg button").forEach((b) => {
      b.classList.toggle("is-active", b.getAttribute("data-mode") === state.mode);
    });
    const hints = {
      demo: "演示模式不建立真实连接，界面与数据全部本地模拟。",
      manual: "手动直连：通过复制邀请码 / 应答码建立 P2P，无需信令服务器。",
      auto: "信令服务器：输入可用的 WebSocket 地址，自动完成协商（需自行部署）。"
    };
    el.modeHint.textContent = hints[state.mode] || "";
  }

  function syncQualitySeg() {
    $$("#quality-seg button").forEach((b) => {
      b.classList.toggle("is-active", b.getAttribute("data-quality") === state.quality);
    });
  }

  function saveSettings() {
    const q = $("#quality-seg button.is-active");
    if (q) state.quality = q.getAttribute("data-quality");
    const m = $("#mode-seg button.is-active");
    if (m) state.mode = m.getAttribute("data-mode");

    RTC.setIceConfig({
      stun: el.inputStun.value.trim(),
      turn: el.inputTurn.value.trim(),
      turnUser: el.inputTurnUser.value.trim(),
      turnPass: el.inputTurnPass.value
    });
    persistSettings();
    updateConnPill();
    closeSettings();
    toast("设置已保存");
    if (state.mode === "auto" && state.view === "room") attemptAutoSignal();
    if (state.mode === "manual" && state.view === "room") {
      toast("已切换到手动直连，点击底部直连按钮配对");
    }
  }

  function attemptAutoSignal() {
    const url = el.inputSignal.value.trim();
    if (!url) return;
    RTC.connectSignal(url, state.room, {}).then(() => {
      toast("信令服务器已连接");
    }).catch(() => {
      toast("信令服务器未运行，当前停留演示模式", "err");
    });
  }

  /* ---------------- real device switch ---------------- */
  function syncRealSwitches() {
    [el.switchReal, el.switchReal2].forEach((s) => {
      if (!s) return;
      s.classList.toggle("is-on", state.realDevices);
      s.setAttribute("aria-pressed", state.realDevices ? "true" : "false");
    });
  }

  async function toggleRealDevices() {
    const next = !state.realDevices;
    if (next && !window.isSecureContext) {
      toast("当前非安全上下文，浏览器将拒绝采集", "err");
    }
    state.realDevices = next;
    syncRealSwitches();

    if (next) {
      try {
        const stream = await RTC.startCamera();
        el.previewVideo.srcObject = stream;
        el.previewVideo.hidden = false;
        el.previewPlaceholder.hidden = true;
        toast("真实设备已开启");
        if (state.view === "room") {
          el.camVideo.srcObject = stream;
          state.cam = true;
          renderDock();
          setStage("empty");
        }
      } catch (e) {
        toast("无法访问摄像头：" + e.message, "err");
        state.realDevices = true;
        syncRealSwitches();
      }
    } else {
      RTC.stopCamera();
      RTC.stopScreen();
      el.previewVideo.srcObject = null;
      el.previewVideo.hidden = true;
      el.previewPlaceholder.hidden = false;
      state.cam = false;
      if (state.view === "room") {
        el.camVideo.srcObject = null;
        state.sharing = false;
        setStage("empty");
        renderDock();
      }
      toast("已切换回演示模式");
    }
  }

  /* ---------------- events ---------------- */
  function bindEvents() {
    // lobby tabs
    el.lobbyTabs.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-mode]");
      if (!btn) return;
      $$("#lobby-tabs button").forEach((b) => b.classList.toggle("is-active", b === btn));
      const mode = btn.getAttribute("data-mode");
      $$("#lobby-form [data-pane]").forEach((p) => {
        p.hidden = p.getAttribute("data-pane") !== mode;
      });
      if (mode === "join") {
        el.btnEnter.innerHTML = '加入房间 <svg class="ic"><use href="#i-arrow-right"/></svg>';
      } else {
        el.btnEnter.innerHTML = '进入房间 <svg class="ic"><use href="#i-arrow-right"/></svg>';
      }
    });

    el.inputName.addEventListener("input", () => {
      const val = el.inputName.value.trim() || "访客";
      el.previewInitial.textContent = initialOf(val);
      state.name = val;
    });

    el.btnRegen.addEventListener("click", () => {
      const code = randomRoom();
      el.inputRoomCreate.value = code;
      toast("已更换房间码");
    });

    el.lobbyForm.addEventListener("submit", (e) => {
      e.preventDefault();
      enterRoom();
    });

    el.switchReal.addEventListener("click", toggleRealDevices);
    el.switchReal2.addEventListener("click", toggleRealDevices);

    el.switchViewer.addEventListener("click", () => {
      const on = el.switchViewer.classList.toggle("is-on");
      el.switchViewer.setAttribute("aria-pressed", on ? "true" : "false");
    });

    // topbar
    el.btnCopyRoom.addEventListener("click", () => copyText(state.room, "房间码已复制"));
    $$("[data-open-settings]").forEach((b) => b.addEventListener("click", openSettings));
    $$("[data-open-help]").forEach((b) => b.addEventListener("click", () => el.helpModal.classList.add("is-open")));
    $$("[data-close-settings]").forEach((b) => b.addEventListener("click", closeSettings));
    $$("[data-close-help]").forEach((b) => b.addEventListener("click", () => el.helpModal.classList.remove("is-open")));
    $$("[data-close-pair]").forEach((b) => b.addEventListener("click", closePair));

    el.settingsScrim.addEventListener("click", closeSettings);
    el.helpModal.addEventListener("click", (e) => {
      if (e.target === el.helpModal) el.helpModal.classList.remove("is-open");
    });
    el.pairModal.addEventListener("click", (e) => {
      if (e.target === el.pairModal) closePair();
    });

    document.addEventListener("keydown", (e) => {
      if (e.key !== "Escape") return;
      closeSettings();
      el.helpModal.classList.remove("is-open");
      closePair();
      closeSidebar();
    });

    // dock
    el.btnMic.addEventListener("click", toggleMic);
    el.btnCam.addEventListener("click", toggleCam);
    el.btnShare.addEventListener("click", toggleShare);
    el.btnChat.addEventListener("click", () => setTab("chat"));
    el.btnPeople.addEventListener("click", () => setTab("people"));
    el.btnLeave.addEventListener("click", leaveRoom);
    $("#btn-pair").addEventListener("click", openPair);

    // sidebar
    el.sideTabs.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-tab]");
      if (btn) setTab(btn.getAttribute("data-tab"));
    });
    el.sideScrim.addEventListener("click", closeSidebar);

    // chat
    el.chatForm.addEventListener("submit", (e) => {
      e.preventDefault();
      submitChat();
    });
    el.chatInput.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey) {
        e.preventDefault();
        submitChat();
      }
    });
    el.chatInput.addEventListener("input", () => {
      el.chatInput.style.height = "auto";
      el.chatInput.style.height = Math.min(el.chatInput.scrollHeight, 90) + "px";
    });

    // settings segments
    el.qualitySeg.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-quality]");
      if (!btn) return;
      state.quality = btn.getAttribute("data-quality");
      syncQualitySeg();
    });
    el.modeSeg.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-mode]");
      if (!btn) return;
      state.mode = btn.getAttribute("data-mode");
      syncModeSeg();
    });
    el.btnSaveSettings.addEventListener("click", saveSettings);

    // help tabs
    el.helpTabs.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-htab]");
      if (!btn) return;
      const key = btn.getAttribute("data-htab");
      $$("#help-tabs button").forEach((b) => b.classList.toggle("is-active", b === btn));
      $$("[data-hpanel]").forEach((p) => p.classList.toggle("is-active", p.getAttribute("data-hpanel") === key));
    });

    // pair tabs
    el.pairTabs.addEventListener("click", (e) => {
      const btn = e.target.closest("button[data-ptab]");
      if (!btn) return;
      const key = btn.getAttribute("data-ptab");
      $$("#pair-tabs button").forEach((b) => b.classList.toggle("is-active", b === btn));
      $$("[data-ppanel]").forEach((p) => p.classList.toggle("is-active", p.getAttribute("data-ppanel") === key));
    });

    el.btnMakeOffer.addEventListener("click", makeOfferCode);
    el.btnApplyAnswer.addEventListener("click", applyAnswerCode);
    el.btnMakeAnswer.addEventListener("click", makeAnswerCode);

    $$("[data-copy-target]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const target = document.getElementById(btn.getAttribute("data-copy-target"));
        copyText(target.value, "已复制，发送给对方即可");
      });
    });

    window.addEventListener("beforeunload", () => {
      RTC.close();
      RTC.closeSignal();
    });

    window.addEventListener("resize", () => {
      if (window.innerWidth > 1080) closeSidebar();
    });
  }

  /* ---------------- RTC callbacks ---------------- */
  function configureRtc() {
    RTC.configure({
      onRemoteTrack: (stream, track) => {
        if (!track || track.kind !== "video") return;
        const label = (track.label || "").toLowerCase();
        const looksScreen = /screen|display|window|tab|monitor|share|屏幕/.test(label);
        if (looksScreen || !state.remoteAttached) {
          state.remoteAttached = true;
          attachRemoteStream(stream);
        }
      },
      onPeerState: (st) => {
        if (st === "connected") {
          state.peerConnected = true;
          updateConnPill();
          toast("P2P 连接已建立");
        } else if (st === "failed" || st === "disconnected" || st === "closed") {
          state.peerConnected = false;
          updateConnPill();
          if (st === "failed") toast("P2P 连接中断，请重新配对", "err");
        }
      },
      onChatMessage: (msg) => {
        if (!msg || msg.type !== "chat") return;
        addMessage("u-remote", msg.text);
        renderChat();
        if (!isChatVisible()) setUnread(state.unread + 1);
      },
      onChatOpen: () => {
        toast("DataChannel 已就绪，聊天走 P2P 直连");
      },
      onScreenEnded: () => {
        state.sharing = false;
        el.screenVideo.srcObject = null;
        setStage("empty");
        renderDock();
      }
    });
  }

  /* ---------------- init ---------------- */
  function init() {
    cacheEls();
    loadPersisted();

    el.inputName.value = state.name;
    el.previewInitial.textContent = initialOf(state.name);
    el.previewPlaceholder.hidden = false;
    el.previewVideo.hidden = true;

    // ensure a reasonable default room
    el.inputRoomCreate.value = state.room;

    bindEvents();
    configureRtc();
    renderDock();
    updateConnPill();
    syncModeSeg();
    syncQualitySeg();
    syncRealSwitches();
    setUnread(state.unread);

    if (!window.isSecureContext) el.ctxBanner.classList.add("is-show");
  }

  document.addEventListener("DOMContentLoaded", init);
})();
