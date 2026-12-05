/* ============================================================
   webrtc.js — 真实媒体采集 + P2P + DataChannel + 统计采样
   手动直连（无服务器）与信令占位均在此实现。
   ============================================================ */

window.RTC = (function () {
  const S = {
    pc: null,
    dc: null,
    isHost: null,
    camStream: null,
    screenStream: null,
    handlers: {},
    lastStats: null,
    lastBytes: 0,
    lastTs: 0
  };

  const cfg = {
    stun: "stun:stun.l.google.com:19302",
    turn: "",
    turnUser: "",
    turnPass: ""
  };

  function setIceConfig(next) {
    Object.assign(cfg, next || {});
  }

  function iceServers() {
    const list = [];
    if (cfg.stun) list.push({ urls: cfg.stun });
    if (cfg.turn) {
      list.push({
        urls: cfg.turn,
        username: cfg.turnUser || undefined,
        credential: cfg.turnPass || undefined
      });
    }
    return list;
  }

  function hasMediaSupport() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getUserMedia);
  }
  function hasDisplaySupport() {
    return !!(navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia);
  }

  /* ---------------- media ---------------- */
  async function startCamera() {
    if (!hasMediaSupport()) throw new Error("当前环境不支持摄像头采集");
    if (S.camStream && S.camStream.active) return S.camStream;
    const video = { width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30 } };
    try {
      S.camStream = await navigator.mediaDevices.getUserMedia({ video, audio: true });
    } catch (e) {
      if (e && (e.name === "NotAllowedError" || e.name === "SecurityError")) throw e;
      // 没有麦克风时仍然允许只开摄像头
      S.camStream = await navigator.mediaDevices.getUserMedia({ video, audio: false });
    }
    return S.camStream;
  }

  async function startScreen(quality) {
    if (!hasDisplaySupport()) throw new Error("当前环境不支持屏幕共享");
    const video = { frameRate: { ideal: 30 } };
    if (quality === "720") video.height = { ideal: 720 };
    if (quality === "1080") video.height = { ideal: 1080 };
    // 原画：不限制高度，交给浏览器保持源分辨率
    try {
      S.screenStream = await navigator.mediaDevices.getDisplayMedia({ video, audio: true });
    } catch (e) {
      if (e && (e.name === "NotAllowedError" || e.name === "AbortError" || e.name === "SecurityError")) throw e;
      // 部分浏览器不支持采集系统音频，退化为纯视频
      S.screenStream = await navigator.mediaDevices.getDisplayMedia({ video, audio: false });
    }

    const track = S.screenStream.getVideoTracks()[0];
    if (track) {
      track.addEventListener("ended", () => {
        if (S.handlers.onScreenEnded) S.handlers.onScreenEnded();
      });
    }
    return S.screenStream;
  }

  function stopStream(stream) {
    if (!stream) return;
    stream.getTracks().forEach((t) => {
      try { t.stop(); } catch (e) { /* noop */ }
    });
  }

  function stopCamera() { stopStream(S.camStream); S.camStream = null; }
  function stopScreen() { stopStream(S.screenStream); S.screenStream = null; }

  function setTrackEnabled(kind, enabled) {
    const streams = [S.camStream, S.screenStream];
    streams.forEach((s) => {
      if (!s) return;
      s.getTracks().forEach((t) => {
        if (t.kind === kind) t.enabled = enabled;
      });
    });
  }

  /* ---------------- peer ---------------- */
  function configure(handlers) {
    S.handlers = handlers || {};
  }

  function bindDataChannel(dc) {
    S.dc = dc;
    dc.onopen = () => S.handlers.onChatOpen && S.handlers.onChatOpen();
    dc.onclose = () => S.handlers.onChatClosed && S.handlers.onChatClosed();
    dc.onmessage = (ev) => {
      try {
        const msg = JSON.parse(ev.data);
        S.handlers.onChatMessage && S.handlers.onChatMessage(msg);
      } catch (e) { /* ignore malformed */ }
    };
  }

  function ensurePeer(isHost) {
    if (S.pc) return S.pc;
    const pc = new RTCPeerConnection({ iceServers: iceServers() });
    S.pc = pc;
    S.isHost = isHost;

    const addLocal = (stream) => {
      if (!stream) return;
      stream.getTracks().forEach((track) => {
        try { pc.addTrack(track, stream); } catch (e) { /* noop */ }
      });
    };
    addLocal(S.camStream);
    addLocal(S.screenStream);

    const hasVideo = !!(S.screenStream || S.camStream);
    if (!hasVideo && isHost) {
      try {
        pc.addTransceiver("video", { direction: "recvonly" });
        pc.addTransceiver("audio", { direction: "recvonly" });
      } catch (e) { /* older browsers */ }
    }

    pc.ontrack = (ev) => {
      if (S.handlers.onRemoteTrack) S.handlers.onRemoteTrack(ev.streams[0], ev.track);
    };
    pc.onconnectionstatechange = () => {
      if (S.handlers.onPeerState) S.handlers.onPeerState(pc.connectionState);
    };
    pc.oniceconnectionstatechange = () => {
      if (S.handlers.onIceState) S.handlers.onIceState(pc.iceConnectionState);
    };

    if (isHost) {
      const dc = pc.createDataChannel("chat", { ordered: true });
      bindDataChannel(dc);
    } else {
      pc.ondatachannel = (ev) => bindDataChannel(ev.channel);
    }

    return pc;
  }

  function waitIce(pc, timeout) {
    return new Promise((resolve) => {
      if (pc.iceGatheringState === "complete") return resolve();
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        pc.removeEventListener("icegatheringstatechange", onChange);
        resolve();
      };
      const onChange = () => {
        if (pc.iceGatheringState === "complete") finish();
      };
      pc.addEventListener("icegatheringstatechange", onChange);
      setTimeout(finish, timeout || 5000);
    });
  }

  function b64decode(code) {
    const clean = code.trim().replace(/\s+/g, "");
    const bin = atob(clean);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder().decode(bytes);
  }

  /* 邀请码编码：前缀（1 = gzip，0 = 未压缩）+ Base64URL。
     SDP 里的 CRLF 在编码前压缩为 LF，解码后再还原。
     无前缀的旧版 Base64(JSON) 仍可解析。 */
  const canCompress = typeof CompressionStream !== "undefined";

  function bytesToB64url(bytes) {
    let bin = "";
    const step = 0x8000;
    for (let i = 0; i < bytes.length; i += step) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + step));
    }
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  }

  function b64urlToBytes(str) {
    const s = str.replace(/-/g, "+").replace(/_/g, "/");
    const pad = s.length % 4 ? "=".repeat(4 - (s.length % 4)) : "";
    const bin = atob(s + pad);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return bytes;
  }

  async function gzipBytes(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new CompressionStream("gzip"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function gunzipBytes(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }

  async function pack(data) {
    const slim = { ...data };
    if (typeof slim.sdp === "string") slim.sdp = slim.sdp.replace(/\r\n/g, "\n");
    const bytes = new TextEncoder().encode(JSON.stringify(slim));
    if (canCompress) {
      try {
        return "1" + bytesToB64url(await gzipBytes(bytes));
      } catch (e) { /* 压缩失败时退回未压缩 */ }
    }
    return "0" + bytesToB64url(bytes);
  }

  async function unpack(code) {
    const clean = code.trim().replace(/\s+/g, "");
    let data;
    if (clean[0] === "1" || clean[0] === "0") {
      if (clean[0] === "1" && typeof DecompressionStream === "undefined") {
        throw new Error("当前浏览器不支持解析压缩邀请码，请升级浏览器");
      }
      let bytes = b64urlToBytes(clean.slice(1));
      if (clean[0] === "1") {
        try {
          bytes = await gunzipBytes(bytes);
        } catch (e) {
          throw new Error("邀请码解析失败，请确认内容完整复制");
        }
      }
      data = JSON.parse(new TextDecoder().decode(bytes));
    } else {
      data = JSON.parse(b64decode(clean));
    }
    if (typeof data.sdp === "string") data.sdp = data.sdp.replace(/\r?\n/g, "\r\n");
    return data;
  }

  async function makeOffer() {
    const pc = ensurePeer(true);
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    await waitIce(pc);
    return pack({ t: "offer", sdp: pc.localDescription.sdp });
  }

  async function acceptOfferMakeAnswer(code) {
    const data = await unpack(code);
    if (data.t !== "offer") throw new Error("这不是一个有效的邀请码");
    const pc = ensurePeer(false);
    await pc.setRemoteDescription({ type: "offer", sdp: data.sdp });
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    await waitIce(pc);
    return pack({ t: "answer", sdp: pc.localDescription.sdp });
  }

  async function applyAnswer(code) {
    const data = await unpack(code);
    if (data.t !== "answer") throw new Error("这不是一个有效的应答码");
    if (!S.pc) throw new Error("请先生成邀请码");

    const pc = S.pc;
    if (pc.signalingState === "stable") {
      // 应答已应用过（重复点击或刷新后重放），视为成功
      if (pc.remoteDescription && pc.remoteDescription.type === "answer") {
        return { already: true };
      }
      throw new Error("当前没有等待应答的邀请码，请重新生成邀请码后再试");
    }
    if (pc.signalingState !== "have-local-offer") {
      throw new Error("连接状态已变化（" + pc.signalingState + "），请重新生成邀请码后再试");
    }

    try {
      await pc.setRemoteDescription({ type: "answer", sdp: data.sdp });
      return { already: false };
    } catch (e) {
      const msg = String((e && e.message) || e);
      if (msg.indexOf("Called in wrong state") >= 0) {
        throw new Error("该应答码已提交过或已失效，请重新生成邀请码后再试");
      }
      throw new Error("应答码与当前邀请码不匹配，请确认双方使用的是最新一次生成的码（" + msg + "）");
    }
  }

  function sendChat(text) {
    if (S.dc && S.dc.readyState === "open") {
      S.dc.send(JSON.stringify({ type: "chat", text, ts: Date.now() }));
      return true;
    }
    return false;
  }

  function isConnected() {
    return !!S.pc && (S.pc.connectionState === "connected" || S.pc.connectionState === "completed");
  }

  function close() {
    if (S.dc) { try { S.dc.close(); } catch (e) { /* noop */ } }
    if (S.pc) { try { S.pc.close(); } catch (e) { /* noop */ } }
    S.dc = null;
    S.pc = null;
    S.isHost = null;
    S.lastStats = null;
    S.lastBytes = 0;
    S.lastTs = 0;
  }

  /* ---------------- stats ---------------- */
  async function sampleStats() {
    if (!S.pc) return null;
    let report;
    try { report = await S.pc.getStats(); } catch (e) { return null; }

    const out = { rtt: null, bitrate: null, loss: null, width: null, height: null, candidateType: null };
    let totalBytes = 0;
    let now = 0;

    report.forEach((r) => {
      if (r.type === "inbound-rtp" && r.kind === "video") {
        if (r.frameWidth) out.width = r.frameWidth;
        if (r.frameHeight) out.height = r.frameHeight;
        if (r.bytesReceived) { totalBytes += r.bytesReceived; now = r.timestamp; }
        if (typeof r.packetsLost === "number" && typeof r.packetsReceived === "number") {
          const total = r.packetsLost + r.packetsReceived;
          out.loss = total > 0 ? (r.packetsLost / total) * 100 : 0;
        }
      }
      if (r.type === "outbound-rtp" && r.kind === "video" && r.bytesSent) {
        totalBytes += r.bytesSent; now = r.timestamp;
      }
      if (r.type === "candidate-pair" && r.state === "succeeded") {
        if (typeof r.currentRoundTripTime === "number") out.rtt = r.currentRoundTripTime * 1000;
        const local = report.get(r.localCandidateId);
        const remote = report.get(r.remoteCandidateId);
        const t = (remote && remote.candidateType) || (local && local.candidateType);
        if (t) out.candidateType = t;
      }
    });

    if (out.loss === null) out.loss = 0;
    if (S.lastTs && now > S.lastTs && totalBytes >= S.lastBytes) {
      out.bitrate = ((totalBytes - S.lastBytes) * 8) / ((now - S.lastTs) / 1000) / 1e6;
    }
    S.lastBytes = totalBytes;
    S.lastTs = now;
    S.lastStats = out;
    return out;
  }

  /* ---------------- signalling stub (auto mode) ---------------- */
  let signalSocket = null;

  function connectSignal(url, room, handlers) {
    return new Promise((resolve, reject) => {
      let settled = false;
      let ws;
      try {
        ws = new WebSocket(url);
      } catch (e) {
        return reject(new Error("信令地址无效：" + e.message));
      }
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        try { ws.close(); } catch (e) { /* noop */ }
        reject(new Error("信令服务器连接超时"));
      }, 4000);

      ws.onopen = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signalSocket = ws;
        ws.send(JSON.stringify({ type: "join", room }));
        if (handlers && handlers.onOpen) handlers.onOpen();
        resolve(true);
      };
      ws.onerror = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(new Error("无法连接信令服务器"));
      };
      ws.onmessage = (ev) => {
        if (handlers && handlers.onMessage) handlers.onMessage(ev.data);
      };
      ws.onclose = () => {
        signalSocket = null;
      };
    });
  }

  function closeSignal() {
    if (signalSocket) {
      try { signalSocket.close(); } catch (e) { /* noop */ }
      signalSocket = null;
    }
  }

  return {
    setIceConfig,
    hasMediaSupport,
    hasDisplaySupport,
    startCamera,
    startScreen,
    stopCamera,
    stopScreen,
    setTrackEnabled,
    configure,
    ensurePeer,
    makeOffer,
    acceptOfferMakeAnswer,
    applyAnswer,
    sendChat,
    isConnected,
    close,
    sampleStats,
    connectSignal,
    closeSignal,
    _state: S
  };
})();
