/**
 * network.js — Tầng đồng bộ 3 chế độ trung thực cho Đường Tới Nguyệt Quế 10
 * 1) "offline"  : Chơi đơn với 3 Bot AI (không cần mạng/cấu hình).
 * 2) "local_bc" : Nhiều tab cùng máy qua BroadcastChannel (test nhanh ngay lập tức).
 * 3) "firebase" : Online thật khác mạng Wifi/4G qua Firebase RTDB (Spark) + Anonymous Auth.
 *
 * Bảo đảm:
 * - Mã phòng 5 ký tự loại 0/O/1/I
 * - Khóa cứng <= 4 ghế thí sinh (0..3), người thứ 5+ tự vào ghế Khán giả
 * - Đồng bộ đồng hồ bằng /.info/serverTimeOffset + serverTimestamp
 * - Tranh chuông bằng Firebase Transaction (!current) + serverTimestamp chống thắng đôi
 * - Chống lộ đáp án (hostSecrets tách khỏi currentQuestion)
 * - Auto-Reconnect (giữ playerId + session TTL 2h), onDisconnect, Bot thế chỗ tạm, Host Migration (8s)
 * - Giới hạn cảm xúc emoji 2s/lần (cả client lẫn server) & Đấu lại cùng phòng
 */
(function (global) {
  "use strict";

  var SESSION_KEY = "dtnq10_room_session_v1";
  var LOCAL_ID_KEY = "dtnq10_local_pid_v1";
  var BC_STATE_PREFIX = "dtnq10_bc_snapshot_";

  var cfg = global.GAME_CONFIG;

  function genCode() {
    var alpha = cfg.ROOM_ALPHABET;
    var out = "";
    for (var i = 0; i < cfg.ROOM_CODE_LENGTH; i++) {
      out += alpha.charAt(Math.floor(Math.random() * alpha.length));
    }
    return out;
  }

  function getLocalPid() {
    var id = "";
    try { id = sessionStorage.getItem(LOCAL_ID_KEY) || ""; } catch (_) {}
    if (!id) {
      id = "p_" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
      try { sessionStorage.setItem(LOCAL_ID_KEY, id); } catch (_) {}
    }
    return id;
  }

  function emptySeats() {
    var seats = {};
    for (var i = 0; i < 4; i++) {
      seats[String(i)] = {
        slot: i,
        kind: "empty",
        playerId: "",
        name: "Ghế trống " + (i + 1),
        avatar: i,
        color: global.StudioArt.SLOT_COLORS[i],
        persona: ["speed", "steady", "risky"][i % 3],
        ready: false,
        score: 0,
        roundScores: [0, 0, 0, 0, 0],
        lockedNext: false,
        botTakeover: false,
        humanPlayerId: "",
        humanName: "",
        lifelineUsed: false,
        starUsed: false,
        vcnvMissRow: false,
        vcnvGuessesLeft: 2,
        stats: { correct: 0, totalTimeMs: 0, steals: 0, ttFast: 0, vcnvWin: 0, predHit: 0, wrongCount: 0 }
      };
    }
    return seats;
  }

  function makeBotSeat(slot, persona) {
    var personas = {
      speed: { label: "Thần tốc", name: "Minh Tốc (Bot)", avatar: 11 },
      steady: { label: "Chắc ăn", name: "An Vững (Bot)", avatar: 11 },
      risky: { label: "Mạo hiểm", name: "Hải Liều (Bot)", avatar: 11 }
    };
    var p = personas[persona] || personas.steady;
    var namesBySlot = ["Bot Alpha", "Minh Tốc (Bot)", "An Vững (Bot)", "Hải Liều (Bot)"];
    return {
      slot: slot,
      kind: "bot",
      playerId: "bot_" + slot,
      name: namesBySlot[slot] || p.name,
      avatar: 11,
      color: global.StudioArt.SLOT_COLORS[slot],
      persona: persona || "steady",
      ready: true,
      score: 0,
      roundScores: [0, 0, 0, 0, 0],
      lockedNext: false,
      botTakeover: false,
      humanPlayerId: "",
      humanName: "",
      lifelineUsed: false,
      starUsed: false,
      vcnvMissRow: false,
      vcnvGuessesLeft: 2,
      stats: { correct: 0, totalTimeMs: 0, steals: 0, ttFast: 0, vcnvWin: 0, predHit: 0, wrongCount: 0 }
    };
  }

  var state = {
    mode: "offline", // "offline" | "local_bc" | "firebase"
    roomCode: "",
    playerId: "",
    mySlot: -1, // 0..3 nếu là thí sinh, -1 nếu là Khán giả
    role: "contestant", // "contestant" | "spectator"
    isHost: true,
    connected: false,
    firebaseReady: false,
    firebaseError: "",
    serverTimeOffset: 0,
    lastReactionAt: 0,
    room: null
  };

  var listeners = {
    onState: null,
    onReaction: null,
    onHostChange: null,
    onAction: null,
    onConnection: null
  };

  var fbApp = null;
  var fbAuth = null;
  var fbDb = null;
  var fbSdkPromise = null;
  var fbRoomRef = null;
  var fbRefs = [];
  var bcChannel = null;
  var bcHeartbeatTimer = null;
  var hostWatchTimer = null;
  var localHostSecret = null;

  // Khóa đọc đề không bao giờ quá READ_LOCK_MS kể từ lúc máy này nhận câu (chống lệch giờ)
  var lockSeen = {};
  function readLockLeft(m) {
    var t = m && m.timer;
    if (!t || !t.readEndAt) return 0;
    var key = (m.roundKey || "") + "|" + t.readEndAt;
    if (!lockSeen[key]) lockSeen[key] = Date.now();
    return Math.max(0, Math.min(t.readEndAt - serverNow(), cfg.READ_LOCK_MS - (Date.now() - lockSeen[key])));
  }

  function serverNow() {
    return Date.now() + (state.mode === "firebase" ? state.serverTimeOffset : 0);
  }

  function saveSession() {
    if (!state.roomCode || state.mode === "offline") return;
    var payload = {
      mode: state.mode,
      roomCode: state.roomCode,
      playerId: state.playerId,
      slot: state.mySlot,
      role: state.role,
      savedAt: Date.now()
    };
    try {
      sessionStorage.setItem(SESSION_KEY, JSON.stringify(payload));
      localStorage.setItem(SESSION_KEY + "_" + state.roomCode, JSON.stringify(payload));
    } catch (_) {}
  }

  function readSession(codeFilter) {
    try {
      var raw = sessionStorage.getItem(SESSION_KEY);
      if (raw) {
        var s = JSON.parse(raw);
        if (s && Date.now() - s.savedAt < cfg.SESSION_TTL_MS && (!codeFilter || s.roomCode === codeFilter)) {
          return s;
        }
      }
      if (codeFilter) {
        var raw2 = localStorage.getItem(SESSION_KEY + "_" + codeFilter);
        if (raw2) {
          var s2 = JSON.parse(raw2);
          if (s2 && Date.now() - s2.savedAt < cfg.SESSION_TTL_MS) return s2;
        }
      }
    } catch (_) {}
    return null;
  }

  function clearSession() {
    try {
      sessionStorage.removeItem(SESSION_KEY);
      if (state.roomCode) localStorage.removeItem(SESSION_KEY + "_" + state.roomCode);
    } catch (_) {}
  }

  function emitState() {
    if (!state.room) return;
    var meta = state.room.meta || {};
    var prevHost = state.isHost;
    state.isHost = state.mode === "offline" || meta.hostUid === state.playerId;
    // Cập nhật mySlot theo seats hiện tại
    var foundSlot = -1;
    var seats = state.room.seats || {};
    for (var i = 0; i < 4; i++) {
      var s = seats[String(i)];
      if (s && s.kind === "human" && (s.playerId === state.playerId || s.humanPlayerId === state.playerId)) {
        foundSlot = i;
        break;
      }
    }
    if (foundSlot !== -1) {
      state.mySlot = foundSlot;
      state.role = "contestant";
    } else if (state.room.spectators && state.room.spectators[state.playerId]) {
      state.mySlot = -1;
      state.role = "spectator";
    }
    if (prevHost !== state.isHost && listeners.onHostChange) {
      listeners.onHostChange(state.isHost);
    }
    // Vẽ/chấm ở nhịp sau, gộp lại: tránh Firebase gọi lồng nhau giữa lúc đang chấm điểm
    if (!emitQueued) {
      emitQueued = true;
      setTimeout(function () {
        emitQueued = false;
        if (state.room && listeners.onState) listeners.onState(state.room, getStatus());
      }, 0);
    }
  }
  var emitQueued = false;
  function clean(o) { return o == null ? null : JSON.parse(JSON.stringify(o)); }
  function mergeSnap(k, val) {
    if (!val && (k === "currentQuestion" || k === "currentReveal")) return null;
    var next = val || (k === "seats" ? emptySeats() : {});
    var old = state.room[k];
    if (k === "seats" && old) for (var i = 0; i < 4; i++) {
      var o = old[i], n = next[i];
      if (o && n && o !== n && o.playerId === n.playerId) {
        Object.keys(o).forEach(function (x) { if (!(x in n)) delete o[x]; });
        next[i] = Object.assign(o, n);
      }
    }
    // Đáp án của Bot chỉ nằm ở máy chủ phòng, không để dữ liệu mạng ghi đè mất
    if (k === "answers" && old) Object.keys(old).forEach(function (rk) {
      Object.keys(old[rk] || {}).forEach(function (pid) {
        if (old[rk][pid].isBot) { next[rk] = next[rk] || {}; next[rk][pid] = next[rk][pid] || old[rk][pid]; }
      });
    });
    return next;
  }

  function getStatus() {
    var eff = cfg.getEffectiveFirebaseConfig();
    return {
      mode: state.mode,
      roomCode: state.roomCode,
      playerId: state.playerId,
      mySlot: state.mySlot,
      role: state.role,
      isHost: state.isHost,
      connected: state.connected,
      firebaseConfigured: !!eff.config,
      firebaseSource: eff.source,
      firebaseReady: state.firebaseReady,
      firebaseError: state.firebaseError,
      offsetMs: state.serverTimeOffset
    };
  }

  // Nạp lười Firebase Compat SDK (chỉ tải khi đã cấu hình Firebase)
  function loadScript(src) {
    return new Promise(function (resolve, reject) {
      var existing = document.querySelector('script[data-fb-src="' + src + '"]');
      if (existing) {
        if (existing.getAttribute("data-loaded") === "1") return resolve();
        existing.addEventListener("load", resolve);
        existing.addEventListener("error", reject);
        return;
      }
      var s = document.createElement("script");
      s.src = src;
      s.async = true;
      s.setAttribute("data-fb-src", src);
      s.addEventListener("load", function () { s.setAttribute("data-loaded", "1"); resolve(); });
      s.addEventListener("error", function () { reject(new Error("Không tải được SDK Firebase: " + src)); });
      document.head.appendChild(s);
    });
  }

  async function ensureFirebase() {
    var eff = cfg.getEffectiveFirebaseConfig();
    if (!eff.config) {
      state.firebaseReady = false;
      state.firebaseError = "Chưa cấu hình Firebase trong config.js.";
      return false;
    }
    if (fbDb && fbAuth && fbAuth.currentUser) {
      state.firebaseReady = true;
      return true;
    }
    if (!fbSdkPromise) {
      var v = cfg.firebaseSdkVersion || "10.12.2";
      var base = "https://www.gstatic.com/firebasejs/" + v + "/";
      fbSdkPromise = loadScript(base + "firebase-app-compat.js")
        .then(function () { return loadScript(base + "firebase-auth-compat.js"); })
        .then(function () { return loadScript(base + "firebase-database-compat.js"); });
    }
    try {
      await fbSdkPromise;
      if (!global.firebase) throw new Error("Firebase SDK không sẵn sàng.");
      if (!fbApp) {
        fbApp = global.firebase.apps && global.firebase.apps.length > 0
          ? global.firebase.app()
          : global.firebase.initializeApp(eff.config);
      }
      fbAuth = global.firebase.auth();
      fbDb = global.firebase.database();
      if (!fbAuth.currentUser) {
        await fbAuth.signInAnonymously();
      }
      state.playerId = fbAuth.currentUser.uid;
      // Theo dõi chênh lệch giờ server (iPhone vs Android)
      fbDb.ref(".info/serverTimeOffset").on("value", function (snap) {
        state.serverTimeOffset = Number(snap.val() || 0);
      });
      fbDb.ref(".info/connected").on("value", function (snap) {
        var ok = !!snap.val();
        if (state.mode === "firebase") {
          state.connected = ok;
          if (ok && state.roomCode && state.playerId) {
            setupFirebasePresence(state.roomCode, state.playerId);
          }
          if (listeners.onConnection) listeners.onConnection(ok);
        }
      });
      state.firebaseReady = true;
      state.firebaseError = "";
      return true;
    } catch (err) {
      fbSdkPromise = null;
      state.firebaseReady = false;
      state.firebaseError = (err && err.message) || "Lỗi kết nối Firebase.";
      return false;
    }
  }

  function setupFirebasePresence(code, pid) {
    if (!fbDb || !code || !pid) return;
    var pRef = fbDb.ref("rooms/" + code + "/presence/" + pid);
    pRef.onDisconnect().update({
      online: false,
      lastSeen: global.firebase.database.ServerValue.TIMESTAMP
    });
    pRef.set({
      online: true,
      lastSeen: global.firebase.database.ServerValue.TIMESTAMP
    });
  }

  function detachRoom() {
    fbRefs.forEach(function (entry) {
      try { entry.ref.off(entry.evt, entry.cb); } catch (_) {}
    });
    fbRefs = [];
    fbRoomRef = null;
    if (bcChannel) {
      try { bcChannel.close(); } catch (_) {}
      bcChannel = null;
    }
    if (bcHeartbeatTimer) {
      clearInterval(bcHeartbeatTimer);
      bcHeartbeatTimer = null;
    }
    if (hostWatchTimer) {
      clearInterval(hostWatchTimer);
      hostWatchTimer = null;
    }
  }

  function bindFb(ref, evt, cb) {
    ref.on(evt, cb);
    fbRefs.push({ ref: ref, evt: evt, cb: cb });
  }

  function startHostFailoverWatcher() {
    if (hostWatchTimer) clearInterval(hostWatchTimer);
    hostWatchTimer = setInterval(function () {
      if (!state.room || state.mode === "offline" || state.isHost) return;
      var meta = state.room.meta;
      if (!meta || !meta.hostUid) return;
      var pres = state.room.presence || {};
      var hostPres = pres[meta.hostUid];
      var now = serverNow();
      var offlineMs = 0;
      if (hostPres && hostPres.online === false && hostPres.lastSeen) {
        offlineMs = now - hostPres.lastSeen;
      }
      if (offlineMs >= cfg.HOST_FAILOVER_MS) {
        // Chọn ghế online nhỏ nhất làm chủ phòng mới
        var seats = state.room.seats || {};
        var candidate = null;
        for (var i = 0; i < 4; i++) {
          var s = seats[String(i)];
          if (s && s.kind === "human" && s.playerId && pres[s.playerId] && pres[s.playerId].online !== false) {
            candidate = s.playerId;
            break;
          }
        }
        if (candidate === state.playerId) {
          promoteSelfToHost();
        }
      }
    }, 1500);
  }

  function promoteSelfToHost() {
    if (!state.room) return;
    if (state.mode === "firebase" && fbRoomRef) {
      fbRoomRef.child("meta").transaction(function (m) {
        if (!m) return m;
        var pres = state.room.presence || {};
        var hp = pres[m.hostUid];
        if (hp && hp.online !== false) return undefined;
        m.hostUid = state.playerId;
        m.hostMigratedAt = global.firebase.database.ServerValue.TIMESTAMP;
        return m;
      });
    } else if (state.mode === "local_bc") {
      state.room.meta.hostUid = state.playerId;
      saveBcSnapshot();
      broadcastBc({ type: "state", room: state.room });
      emitState();
    }
  }

  // ---------- BroadcastChannel Helpers ----------
  function saveBcSnapshot() {
    if (!state.roomCode || !state.room) return;
    try {
      localStorage.setItem(BC_STATE_PREFIX + state.roomCode, JSON.stringify(state.room));
    } catch (_) {}
  }

  function loadBcSnapshot(code) {
    try {
      var raw = localStorage.getItem(BC_STATE_PREFIX + code);
      return raw ? JSON.parse(raw) : null;
    } catch (_) { return null; }
  }

  function broadcastBc(msg) {
    if (bcChannel) {
      try { bcChannel.postMessage(msg); } catch (_) {}
    }
  }

  function openBcChannel(code) {
    if (bcChannel) { try { bcChannel.close(); } catch (_) {} }
    if (typeof BroadcastChannel === "undefined") {
      throw new Error("Trình duyệt không hỗ trợ BroadcastChannel.");
    }
    bcChannel = new BroadcastChannel("dtnq10_room_" + code);
    bcChannel.onmessage = function (ev) {
      var msg = ev.data;
      if (!msg || !msg.type) return;
      if (msg.type === "state" && msg.room) {
        state.room = msg.room;
        emitState();
      } else if (msg.type === "reaction" && msg.data) {
        if (listeners.onReaction) listeners.onReaction(msg.data);
      } else if (msg.type === "presence") {
        if (!state.room) return;
        state.room.presence = state.room.presence || {};
        state.room.presence[msg.pid] = { online: msg.online, lastSeen: Date.now() };
        if (state.isHost) {
          saveBcSnapshot();
          emitState();
        }
      } else if (msg.type === "client_join" && state.isHost) {
        handleBcJoin(msg.profile, msg.preferSpectator);
      } else if (msg.type === "client_ready" && state.isHost) {
        var s = findSeatByPid(msg.pid);
        if (s) {
          s.ready = !!msg.ready;
          saveBcSnapshot();
          broadcastBc({ type: "state", room: state.room });
          emitState();
        }
      } else if (msg.type === "client_buzz" && state.isHost) {
        handleBcBuzz(msg.buzzKey, msg.info);
      } else if (msg.type === "client_answer" && state.isHost) {
        state.room.answers = state.room.answers || {};
        state.room.answers[msg.roundKey] = state.room.answers[msg.roundKey] || {};
        state.room.answers[msg.roundKey][msg.pid] = msg.payload;
        saveBcSnapshot();
        broadcastBc({ type: "state", room: state.room });
        emitState();
      } else if (msg.type === "client_vote" && state.isHost) {
        state.room.votes = state.room.votes || {};
        state.room.votes[msg.qKey] = state.room.votes[msg.qKey] || {};
        state.room.votes[msg.qKey][msg.pid] = { score: msg.score, at: Date.now() };
        saveBcSnapshot();
        broadcastBc({ type: "state", room: state.room });
        emitState();
      } else if (msg.type === "client_action" && state.isHost) {
        if (listeners.onAction) listeners.onAction(msg.pid, msg.action);
      } else if (msg.type === "buzz_ack" && msg.pid === state.playerId) {
        if (pendingBcBuzzResolve[msg.buzzKey]) {
          pendingBcBuzzResolve[msg.buzzKey](msg.result);
          delete pendingBcBuzzResolve[msg.buzzKey];
        }
      }
    };

    // Heartbeat presence
    if (bcHeartbeatTimer) clearInterval(bcHeartbeatTimer);
    bcHeartbeatTimer = setInterval(function () {
      if (state.roomCode && state.playerId) {
        broadcastBc({ type: "presence", pid: state.playerId, online: true });
      }
    }, 2500);
  }

  var pendingBcBuzzResolve = {};

  function findSeatByPid(pid) {
    if (!state.room || !state.room.seats) return null;
    for (var i = 0; i < 4; i++) {
      var s = state.room.seats[String(i)];
      if (s && (s.playerId === pid || s.humanPlayerId === pid)) return s;
    }
    return null;
  }

  function handleBcJoin(profile, preferSpectator) {
    if (!state.room) return;
    var existing = findSeatByPid(profile.playerId);
    if (existing) {
      existing.online = true;
      existing.name = profile.name;
      existing.avatar = profile.avatar;
      if (existing.botTakeover) {
        existing.botTakeover = false;
        existing.kind = "human";
        existing.playerId = profile.playerId;
      }
    } else if (!preferSpectator) {
      // Tìm ghế empty trước, nếu hết tìm ghế bot (khi ở lobby)
      var target = null;
      for (var i = 0; i < 4; i++) {
        if (state.room.seats[String(i)].kind === "empty") { target = state.room.seats[String(i)]; break; }
      }
      if (!target && state.room.meta.status === "lobby") {
        for (var j = 0; j < 4; j++) {
          if (state.room.seats[String(j)].kind === "bot") { target = state.room.seats[String(j)]; break; }
        }
      }
      if (target) {
        Object.assign(target, {
          kind: "human",
          playerId: profile.playerId,
          humanPlayerId: profile.playerId,
          humanName: profile.name,
          name: profile.name,
          avatar: profile.avatar,
          color: profile.color || global.StudioArt.SLOT_COLORS[target.slot],
          ready: false,
          botTakeover: false
        });
      } else {
        // Đủ 4 thí sinh -> tự vào ghế Khán giả
        state.room.spectators = state.room.spectators || {};
        state.room.spectators[profile.playerId] = {
          playerId: profile.playerId,
          name: profile.name,
          avatar: profile.avatar,
          joinedAt: Date.now()
        };
      }
    } else {
      state.room.spectators = state.room.spectators || {};
      state.room.spectators[profile.playerId] = {
        playerId: profile.playerId,
        name: profile.name,
        avatar: profile.avatar,
        joinedAt: Date.now()
      };
    }
    state.room.presence = state.room.presence || {};
    state.room.presence[profile.playerId] = { online: true, lastSeen: Date.now() };
    saveBcSnapshot();
    broadcastBc({ type: "state", room: state.room });
    emitState();
  }

  function handleBcBuzz(buzzKey, info) {
    if (!state.room) return;
    state.room.buzz = state.room.buzz || {};
    var bucket = state.room.buzz[buzzKey] = state.room.buzz[buzzKey] || { winner: null, attempts: {} };
    var ts = Date.now();
    if (!bucket.attempts[info.playerId]) {
      bucket.attempts[info.playerId] = { playerId: info.playerId, slot: info.slot, name: info.name, at: ts };
    }
    var won = false;
    if (!bucket.winner) {
      bucket.winner = { playerId: info.playerId, slot: info.slot, name: info.name, at: ts };
      won = true;
    }
    var deltaMs = bucket.winner ? Math.max(0, bucket.attempts[info.playerId].at - bucket.winner.at) : 0;
    var res = { won: won, winner: bucket.winner, deltaMs: deltaMs };
    saveBcSnapshot();
    broadcastBc({ type: "state", room: state.room });
    broadcastBc({ type: "buzz_ack", buzzKey: buzzKey, pid: info.playerId, result: res });
    emitState();
    return res;
  }

  // ---------- Public API ----------
  function setListeners(map) {
    Object.assign(listeners, map || {});
  }

  function parseInviteParams() {
    try {
      var sp = new URLSearchParams(global.location.search);
      var room = (sp.get("room") || "").toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "");
      var mode = sp.get("mode") || "";
      if (room.length === 5) {
        return { roomCode: room, mode: mode === "local" ? "local_bc" : "auto" };
      }
    } catch (_) {}
    return null;
  }

  async function createRoom(mode, profile, settings) {
    detachRoom();
    var code = genCode();
    var pid = getLocalPid();

    if (mode === "firebase") {
      var ok = await ensureFirebase();
      if (!ok) {
        throw new Error(state.firebaseError || "Chưa cấu hình Firebase! Hãy dùng Chơi đơn hoặc BroadcastChannel.");
      }
      pid = state.playerId;
      state.mode = "firebase";
      state.roomCode = code;
      state.mySlot = 0;
      state.role = "contestant";
      state.isHost = true;
      state.connected = true;

      var seats = emptySeats();
      seats["0"] = Object.assign(seats["0"], {
        kind: "human",
        playerId: pid,
        humanPlayerId: pid,
        humanName: profile.name,
        name: profile.name,
        avatar: profile.avatar,
        color: profile.color || global.StudioArt.SLOT_COLORS[0],
        ready: true
      });
      // Mặc định bật 3 Bot AI để chủ phòng bật/tắt tùy ý (1v1, 3 người hoặc đủ 4 bục)
      seats["1"] = makeBotSeat(1, "speed");
      seats["2"] = makeBotSeat(2, "steady");
      seats["3"] = makeBotSeat(3, "risky");

      fbRoomRef = fbDb.ref("rooms/" + code);
      var nowVal = global.firebase.database.ServerValue.TIMESTAMP;
      await fbRoomRef.child("meta").set({
        roomCode: code,
        hostUid: pid,
        hostName: profile.name,
        status: "lobby",
        matchId: "m_" + Date.now(),
        createdAt: nowVal,
        mode: "firebase"
      });
      await fbRoomRef.child("settings").set(settings);
      await fbRoomRef.child("seats").set(seats);
      await fbRoomRef.child("match").set({ phase: "lobby", round: "lobby", updatedAt: nowVal });
      setupFirebasePresence(code, pid);
      attachFirebaseListeners(code);
      saveSession();
      startHostFailoverWatcher();
      return { roomCode: code, mode: "firebase" };
    }

    // Offline (3 Bot AI) hoặc BroadcastChannel (nhiều tab cùng máy)
    state.mode = mode === "local_bc" ? "local_bc" : "offline";
    state.roomCode = code;
    state.playerId = pid;
    state.mySlot = 0;
    state.role = "contestant";
    state.isHost = true;
    state.connected = true;

    var lSeats = emptySeats();
    lSeats["0"] = Object.assign(lSeats["0"], {
      kind: "human",
      playerId: pid,
      humanPlayerId: pid,
      humanName: profile.name,
      name: profile.name,
      avatar: profile.avatar,
      color: profile.color || global.StudioArt.SLOT_COLORS[0],
      ready: true
    });
    lSeats["1"] = makeBotSeat(1, "speed");
    lSeats["2"] = makeBotSeat(2, "steady");
    lSeats["3"] = makeBotSeat(3, "risky");

    state.room = {
      meta: {
        roomCode: code,
        hostUid: pid,
        hostName: profile.name,
        status: "lobby",
        matchId: "m_" + Date.now(),
        createdAt: Date.now(),
        mode: state.mode
      },
      settings: JSON.parse(JSON.stringify(settings)),
      seats: lSeats,
      spectators: {},
      presence: {},
      match: { phase: "lobby", round: "lobby", updatedAt: Date.now() },
      buzz: {},
      answers: {},
      votes: {},
      reactions: {}
    };
    state.room.presence[pid] = { online: true, lastSeen: Date.now() };

    if (state.mode === "local_bc") {
      openBcChannel(code);
      saveBcSnapshot();
      broadcastBc({ type: "state", room: state.room });
      saveSession();
      startHostFailoverWatcher();
    }
    emitState();
    return { roomCode: code, mode: state.mode };
  }

  function attachFirebaseListeners(code) {
    fbRoomRef = fbDb.ref("rooms/" + code);
    state.room = state.room || {
      meta: {}, settings: {}, seats: emptySeats(), spectators: {},
      presence: {}, match: {}, buzz: {}, answers: {}, votes: {}, reactions: {}
    };

    ["meta", "settings", "seats", "spectators", "presence", "match", "currentQuestion", "currentReveal", "buzz", "answers", "votes"].forEach(function (k) {
      bindFb(fbRoomRef.child(k), "value", function (snap) {
        state.room[k] = mergeSnap(k, snap.val());
        emitState();
      });
    });

    bindFb(fbRoomRef.child("reactions"), "child_added", function (snap) {
      var val = snap.val();
      if (val && Date.now() - (val.at || 0) < 6000 && listeners.onReaction) {
        listeners.onReaction(val);
      }
    });
    bindFb(fbRoomRef.child("reactions"), "child_changed", function (snap) {
      var val = snap.val();
      if (val && listeners.onReaction) listeners.onReaction(val);
    });

    bindFb(fbRoomRef.child("actions"), "child_added", function (snap) {
      if (!state.isHost) return;
      var val = snap.val();
      if (val && listeners.onAction) listeners.onAction(snap.key, val);
    });
    bindFb(fbRoomRef.child("actions"), "child_changed", function (snap) {
      if (!state.isHost) return;
      var val = snap.val();
      if (val && listeners.onAction) listeners.onAction(snap.key, val);
    });
  }

  async function joinRoom(rawCode, modeReq, profile, preferSpectator) {
    var code = String(rawCode || "").toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "");
    if (code.length !== 5) throw new Error("Mã phòng phải gồm đúng 5 ký tự (không chứa 0, O, 1, I).");
    detachRoom();

    var useMode = modeReq;
    if (useMode === "auto") {
      useMode = cfg.isFirebaseConfigured() ? "firebase" : "local_bc";
    }

    if (useMode === "firebase") {
      var ok = await ensureFirebase();
      if (!ok) throw new Error(state.firebaseError || "Không kết nối được Firebase.");
      var pid = state.playerId;
      state.mode = "firebase";
      state.roomCode = code;
      fbRoomRef = fbDb.ref("rooms/" + code);

      var metaSnap = await fbRoomRef.child("meta").once("value");
      if (!metaSnap.exists()) throw new Error("Không tìm thấy phòng " + code + " trên Firebase.");
      var meta = metaSnap.val();
      var seatsSnap = await fbRoomRef.child("seats").once("value");
      var seats = seatsSnap.val() || emptySeats();

      // Kiểm tra đã có ghế (F5 / reconnect) chưa
      var myExistingSlot = -1;
      for (var i = 0; i < 4; i++) {
        var st = seats[String(i)];
        if (st && (st.playerId === pid || st.humanPlayerId === pid)) {
          myExistingSlot = i;
          break;
        }
      }

      if (myExistingSlot !== -1) {
        await fbRoomRef.child("seats/" + myExistingSlot).update({
          kind: "human",
          playerId: pid,
          humanPlayerId: pid,
          name: profile.name || seats[String(myExistingSlot)].name,
          avatar: profile.avatar,
          botTakeover: false
        });
        state.mySlot = myExistingSlot;
        state.role = "contestant";
      } else if (!preferSpectator) {
        var claimed = -1;
        // Ưu tiên ghế empty trước, sau đó ghế bot nếu đang ở lobby
        for (var tryPass = 0; tryPass < 2 && claimed === -1; tryPass++) {
          for (var sIdx = 0; sIdx < 4; sIdx++) {
            var curSeat = seats[String(sIdx)];
            var eligible = tryPass === 0
              ? (!curSeat || curSeat.kind === "empty")
              : (curSeat && curSeat.kind === "bot" && meta.status === "lobby");
            if (!eligible) continue;
            var txRes = await fbRoomRef.child("seats/" + sIdx).transaction(function (seatVal) {
              var okEmpty = !seatVal || seatVal.kind === "empty";
              var okBot = seatVal && seatVal.kind === "bot" && meta.status === "lobby";
              if (!okEmpty && !okBot) return undefined;
              return Object.assign(seatVal || emptySeats()[String(sIdx)], {
                slot: sIdx,
                kind: "human",
                playerId: pid,
                humanPlayerId: pid,
                humanName: profile.name,
                name: profile.name,
                avatar: profile.avatar,
                color: profile.color || global.StudioArt.SLOT_COLORS[sIdx],
                ready: false,
                botTakeover: false
              });
            });
            if (txRes.committed) {
              claimed = sIdx;
              break;
            }
          }
        }
        if (claimed !== -1) {
          state.mySlot = claimed;
          state.role = "contestant";
        } else {
          // Đủ 4 thí sinh -> vào ghế Khán giả
          await fbRoomRef.child("spectators/" + pid).set({
            playerId: pid,
            name: profile.name,
            avatar: profile.avatar,
            joinedAt: global.firebase.database.ServerValue.TIMESTAMP
          });
          state.mySlot = -1;
          state.role = "spectator";
        }
      } else {
        await fbRoomRef.child("spectators/" + pid).set({
          playerId: pid,
          name: profile.name,
          avatar: profile.avatar,
          joinedAt: global.firebase.database.ServerValue.TIMESTAMP
        });
        state.mySlot = -1;
        state.role = "spectator";
      }

      state.connected = true;
      setupFirebasePresence(code, pid);
      attachFirebaseListeners(code);
      saveSession();
      startHostFailoverWatcher();
      return { roomCode: code, mode: "firebase", role: state.role, slot: state.mySlot };
    }

    // BroadcastChannel mode
    var snap = loadBcSnapshot(code);
    if (!snap) throw new Error("Không tìm thấy phòng nội bộ " + code + " trên máy này.");
    var lPid = getLocalPid();
    state.mode = "local_bc";
    state.roomCode = code;
    state.playerId = lPid;
    state.room = snap;
    state.connected = true;
    openBcChannel(code);

    var pObj = Object.assign({ playerId: lPid }, profile);
    if (snap.meta.hostUid === lPid) {
      state.isHost = true;
      handleBcJoin(pObj, preferSpectator);
    } else {
      state.isHost = false;
      broadcastBc({ type: "client_join", profile: pObj, preferSpectator: !!preferSpectator });
      emitState();
    }
    saveSession();
    startHostFailoverWatcher();
    return { roomCode: code, mode: "local_bc", role: state.role, slot: state.mySlot };
  }

  function leaveRoom() {
    if (state.mode === "firebase" && fbRoomRef && state.playerId) {
      fbRoomRef.child("presence/" + state.playerId).update({ online: false, lastSeen: global.firebase.database.ServerValue.TIMESTAMP });
      if (state.role === "spectator") {
        fbRoomRef.child("spectators/" + state.playerId).remove();
      }
    } else if (state.mode === "local_bc" && state.playerId) {
      broadcastBc({ type: "presence", pid: state.playerId, online: false });
    }
    clearSession();
    detachRoom();
    state.mode = "offline";
    state.roomCode = "";
    state.mySlot = -1;
    state.role = "contestant";
    state.isHost = true;
    state.room = null;
  }

  function updateSettings(settings) {
    if (!state.room) return;
    state.room.settings = JSON.parse(JSON.stringify(settings));
    if (state.mode === "firebase" && fbRoomRef && state.isHost) {
      fbRoomRef.child("settings").set(state.room.settings);
    } else if (state.mode === "local_bc" && state.isHost) {
      saveBcSnapshot();
      broadcastBc({ type: "state", room: state.room });
    }
    emitState();
  }

  function setReady(ready) {
    if (!state.room || state.role !== "contestant") return;
    var s = state.room.seats[String(state.mySlot)];
    if (s) s.ready = !!ready;
    if (state.mode === "firebase" && fbRoomRef && state.mySlot >= 0) {
      fbRoomRef.child("seats/" + state.mySlot + "/ready").set(!!ready);
    } else if (state.mode === "local_bc") {
      if (state.isHost) {
        saveBcSnapshot();
        broadcastBc({ type: "state", room: state.room });
      } else {
        broadcastBc({ type: "client_ready", pid: state.playerId, ready: !!ready });
      }
    }
    emitState();
  }

  function toggleBotSlot(slot, enabled, persona) {
    if (!state.room || !state.isHost) return;
    var key = String(slot);
    var cur = state.room.seats[key];
    if (cur && cur.kind === "human") return; // Không ghi đè người thật
    var next = enabled ? makeBotSeat(slot, persona || "steady") : emptySeats()[key];
    state.room.seats[key] = next;
    if (state.mode === "firebase" && fbRoomRef) {
      fbRoomRef.child("seats/" + key).set(next);
    } else if (state.mode === "local_bc") {
      saveBcSnapshot();
      broadcastBc({ type: "state", room: state.room });
    }
    emitState();
  }

  function takeoverSlotWithBot(slot) {
    if (!state.room || !state.isHost) return;
    var key = String(slot);
    var cur = state.room.seats[key];
    if (!cur || cur.kind !== "human") return;
    var next = Object.assign({}, cur, {
      kind: "bot",
      botTakeover: true,
      humanPlayerId: cur.playerId,
      humanName: cur.name,
      persona: cur.persona || "steady"
    });
    state.room.seats[key] = next;
    if (state.mode === "firebase" && fbRoomRef) {
      fbRoomRef.child("seats/" + key).set(next);
    } else if (state.mode === "local_bc") {
      saveBcSnapshot();
      broadcastBc({ type: "state", room: state.room });
    }
    emitState();
  }

  function updateSeats(seatsObj) {
    if (!state.room || !state.isHost) return;
    state.room.seats = seatsObj;
    if (state.mode === "firebase" && fbRoomRef) {
      fbRoomRef.child("seats").set(clean(seatsObj));
    } else if (state.mode === "local_bc") {
      saveBcSnapshot();
      broadcastBc({ type: "state", room: state.room });
    }
  }

  function publishMeta(patch) {
    if (!state.room || !state.isHost) return;
    Object.assign(state.room.meta, patch);
    if (state.mode === "firebase" && fbRoomRef) {
      fbRoomRef.child("meta").update(patch);
    } else if (state.mode === "local_bc") {
      saveBcSnapshot();
      broadcastBc({ type: "state", room: state.room });
    }
  }

  function publishMatch(matchObj) {
    if (!state.room || !state.isHost) return;
    state.room.match = matchObj;
    if (state.mode === "firebase" && fbRoomRef) {
      fbRoomRef.child("match").set(clean(matchObj));
    } else if (state.mode === "local_bc") {
      saveBcSnapshot();
      broadcastBc({ type: "state", room: state.room });
    }
    emitState();
  }

  function publishQuestion(pubQ, secretObj) {
    localHostSecret = secretObj || null;
    if (!state.room || !state.isHost) return;
    state.room.currentQuestion = pubQ;
    state.room.currentReveal = null;
    if (state.mode === "firebase" && fbRoomRef) {
      fbRoomRef.child("hostSecrets").set(clean(secretObj || null));
      fbRoomRef.child("currentReveal").remove();
      fbRoomRef.child("currentQuestion").set(clean(pubQ));
    } else if (state.mode === "local_bc") {
      saveBcSnapshot();
      broadcastBc({ type: "state", room: state.room });
    }
  }

  function publishReveal(revealObj) {
    if (!state.room || !state.isHost) return;
    state.room.currentReveal = revealObj;
    if (state.mode === "firebase" && fbRoomRef) {
      fbRoomRef.child("currentReveal").set(clean(revealObj));
    } else if (state.mode === "local_bc") {
      saveBcSnapshot();
      broadcastBc({ type: "state", room: state.room });
    }
  }

  async function readHostSecret() {
    if (localHostSecret) return localHostSecret;
    if (state.mode === "firebase" && fbRoomRef && state.isHost) {
      var snap = await fbRoomRef.child("hostSecrets").once("value");
      return snap.val();
    }
    return null;
  }

  function clearBuzz(buzzKey) {
    if (!state.room || !state.isHost) return;
    state.room.buzz = state.room.buzz || {};
    delete state.room.buzz[buzzKey];
    if (state.mode === "firebase" && fbRoomRef) {
      fbRoomRef.child("buzz/" + buzzKey).remove();
    } else if (state.mode === "local_bc") {
      saveBcSnapshot();
      broadcastBc({ type: "state", room: state.room });
    }
  }

  async function attemptBuzz(buzzKey, info) {
    if (state.role !== "contestant" || state.mySlot < 0) {
      return { won: false, winner: null, deltaMs: null, reason: "spectator" };
    }
    if (state.mode === "firebase" && fbRoomRef) {
      var attRef = fbRoomRef.child("buzz/" + buzzKey + "/attempts/" + state.playerId);
      var winRef = fbRoomRef.child("buzz/" + buzzKey + "/winner");
      var tsVal = global.firebase.database.ServerValue.TIMESTAMP;
      // Ghi attempt trước (chỉ ghi lần đầu)
      await attRef.transaction(function (cur) {
        if (cur !== null) return undefined;
        return { playerId: state.playerId, slot: info.slot, name: info.name, at: tsVal };
      });
      // Tranh quyền người thắng bằng Transaction nguyên tử!
      var tx = await winRef.transaction(function (cur) {
        if (cur !== null) return undefined;
        return { playerId: state.playerId, slot: info.slot, name: info.name, at: tsVal };
      });
      var winnerSnap = await winRef.once("value");
      var winner = winnerSnap.val();
      var myAttSnap = await attRef.once("value");
      var myAtt = myAttSnap.val();
      var deltaMs = (winner && myAtt && myAtt.at && winner.at) ? Math.max(0, myAtt.at - winner.at) : null;
      return { won: !!tx.committed, winner: winner, deltaMs: deltaMs };
    }
    if (state.mode === "local_bc") {
      if (state.isHost) {
        return handleBcBuzz(buzzKey, Object.assign({ playerId: state.playerId }, info));
      }
      return new Promise(function (resolve) {
        pendingBcBuzzResolve[buzzKey] = resolve;
        broadcastBc({ type: "client_buzz", buzzKey: buzzKey, info: Object.assign({ playerId: state.playerId }, info) });
        setTimeout(function () {
          if (pendingBcBuzzResolve[buzzKey]) {
            delete pendingBcBuzzResolve[buzzKey];
            resolve({ won: false, winner: null, deltaMs: null });
          }
        }, 2500);
      });
    }
    // Offline
    state.room.buzz = state.room.buzz || {};
    var b = state.room.buzz[buzzKey] = state.room.buzz[buzzKey] || { winner: null, attempts: {} };
    var now = Date.now();
    if (!b.attempts[info.playerId]) b.attempts[info.playerId] = { playerId: info.playerId, slot: info.slot, name: info.name, at: now };
    var w = false;
    if (!b.winner) { b.winner = { playerId: info.playerId, slot: info.slot, name: info.name, at: now }; w = true; }
    var dMs = b.winner ? Math.max(0, b.attempts[info.playerId].at - b.winner.at) : 0;
    return { won: w, winner: b.winner, deltaMs: dMs };
  }

  function submitAnswer(roundKey, payload) {
    if (state.role !== "contestant") return;
    if (state.mode === "firebase" && fbRoomRef) {
      fbRoomRef.child("answers/" + roundKey + "/" + state.playerId).set(
        Object.assign({}, payload, {
          slot: state.mySlot,
          submittedAt: global.firebase.database.ServerValue.TIMESTAMP
        })
      );
      return;
    }
    var full = Object.assign({}, payload, { slot: state.mySlot, submittedAt: serverNow() });
    if (state.mode === "local_bc" && !state.isHost) {
      broadcastBc({ type: "client_answer", roundKey: roundKey, pid: state.playerId, payload: full });
      return;
    }
    state.room.answers = state.room.answers || {};
    state.room.answers[roundKey] = state.room.answers[roundKey] || {};
    state.room.answers[roundKey][state.playerId] = full;
    if (state.mode === "local_bc") {
      saveBcSnapshot();
      broadcastBc({ type: "state", room: state.room });
    }
    emitState();
  }

  function clearRoundAnswers(roundKey) {
    if (!state.room || !state.isHost) return;
    if (state.room.answers) delete state.room.answers[roundKey];
    if (state.mode === "firebase" && fbRoomRef) {
      fbRoomRef.child("answers/" + roundKey).remove();
    }
  }

  function castVote(qKey, score) {
    if (state.role !== "contestant") return;
    if (state.mode === "firebase" && fbRoomRef) {
      fbRoomRef.child("votes/" + qKey + "/" + state.playerId).set({
        score: score,
        slot: state.mySlot,
        at: global.firebase.database.ServerValue.TIMESTAMP
      });
      return;
    }
    if (state.mode === "local_bc" && !state.isHost) {
      broadcastBc({ type: "client_vote", qKey: qKey, pid: state.playerId, score: score });
      return;
    }
    state.room.votes = state.room.votes || {};
    state.room.votes[qKey] = state.room.votes[qKey] || {};
    state.room.votes[qKey][state.playerId] = { score: score, slot: state.mySlot, at: serverNow() };
    if (state.mode === "local_bc") {
      saveBcSnapshot();
      broadcastBc({ type: "state", room: state.room });
    }
    emitState();
  }

  function sendAction(action) {
    if (state.mode === "firebase" && fbRoomRef && !state.isHost) {
      fbRoomRef.child("actions/" + state.playerId).set(Object.assign({}, action, { nonce: Date.now() }));
      return;
    }
    if (state.mode === "local_bc" && !state.isHost) {
      broadcastBc({ type: "client_action", pid: state.playerId, action: Object.assign({}, action, { nonce: Date.now() }) });
      return;
    }
    if (listeners.onAction) listeners.onAction(state.playerId, action);
  }

  function sendReaction(emoji, displayName) {
    var now = Date.now();
    if (now - state.lastReactionAt < cfg.REACTION_COOLDOWN_MS) {
      return { ok: false, waitMs: cfg.REACTION_COOLDOWN_MS - (now - state.lastReactionAt) };
    }
    state.lastReactionAt = now;
    var data = {
      emoji: emoji,
      name: displayName || "Người xem",
      slot: state.mySlot,
      playerId: state.playerId,
      at: now
    };
    if (listeners.onReaction) listeners.onReaction(data);
    if (state.mode === "firebase" && fbRoomRef) {
      fbRoomRef.child("reactions/" + state.playerId).set({
        emoji: emoji,
        name: displayName || "Người xem",
        slot: state.mySlot,
        at: global.firebase.database.ServerValue.TIMESTAMP
      });
    } else if (state.mode === "local_bc") {
      broadcastBc({ type: "reaction", data: data });
    }
    return { ok: true, waitMs: 0 };
  }

  function requestRematch() {
    if (!state.room || !state.isHost) return;
    var seats = state.room.seats;
    for (var i = 0; i < 4; i++) {
      var s = seats[String(i)];
      if (!s) continue;
      s.score = 0;
      s.roundScores = [0, 0, 0, 0, 0];
      s.lockedNext = false;
      s.lifelineUsed = false;
      s.starUsed = false;
      s.vcnvMissRow = false;
      s.vcnvGuessesLeft = 2;
      s.ready = s.kind !== "human" || s.playerId === state.playerId;
      s.stats = { correct: 0, totalTimeMs: 0, steals: 0, ttFast: 0, vcnvWin: 0, predHit: 0, wrongCount: 0 };
      if (s.botTakeover && s.humanPlayerId) {
        s.kind = "human";
        s.playerId = s.humanPlayerId;
        s.botTakeover = false;
      }
    }
    state.room.meta.status = "lobby";
    state.room.meta.matchId = "m_" + Date.now();
    state.room.match = { phase: "lobby", round: "lobby", updatedAt: serverNow() };
    state.room.buzz = {};
    state.room.answers = {};
    state.room.votes = {};
    state.room.currentQuestion = null;
    state.room.currentReveal = null;

    if (state.mode === "firebase" && fbRoomRef) {
      fbRoomRef.child("meta").update({ status: "lobby", matchId: state.room.meta.matchId });
      fbRoomRef.child("seats").set(seats);
      fbRoomRef.child("match").set(state.room.match);
      fbRoomRef.child("buzz").remove();
      fbRoomRef.child("answers").remove();
      fbRoomRef.child("votes").remove();
      fbRoomRef.child("currentQuestion").remove();
      fbRoomRef.child("currentReveal").remove();
    } else if (state.mode === "local_bc") {
      saveBcSnapshot();
      broadcastBc({ type: "state", room: state.room });
    }
    emitState();
  }

  global.Network = {
    setListeners: setListeners,
    serverNow: serverNow,
    readLockLeft: readLockLeft,
    getStatus: getStatus,
    getRoom: function () { return state.room; },
    parseInviteParams: parseInviteParams,
    readSession: readSession,
    ensureFirebase: ensureFirebase,
    createRoom: createRoom,
    joinRoom: joinRoom,
    leaveRoom: leaveRoom,
    updateSettings: updateSettings,
    setReady: setReady,
    toggleBotSlot: toggleBotSlot,
    takeoverSlotWithBot: takeoverSlotWithBot,
    updateSeats: updateSeats,
    publishMeta: publishMeta,
    publishMatch: publishMatch,
    publishQuestion: publishQuestion,
    publishReveal: publishReveal,
    readHostSecret: readHostSecret,
    clearBuzz: clearBuzz,
    attemptBuzz: attemptBuzz,
    submitAnswer: submitAnswer,
    clearRoundAnswers: clearRoundAnswers,
    castVote: castVote,
    sendAction: sendAction,
    sendReaction: sendReaction,
    requestRematch: requestRematch,
    makeBotSeat: makeBotSeat,
    emptySeats: emptySeats
  };
})(window);
