/**
 * app.js — Điều khiển 9 màn hình trường quay Đường Tới Nguyệt Quế 10
 * - Gắn kết UI Responsive PC/Mobile 100dvh, Numpad Toán mini đầy đủ (+, -, ×, /, ^, √(, x, y, π)
 * - Khóa TOÀN BỘ input/chuông/keypad/textarea/order trong 4s đệm đọc đề
 * - Khung đỏ giải thích >= 6s (thanh tiến trình + Tạm dừng đọc + Tiếp tục →)
 * - Zero-Spoiler tuyệt đối trước giờ chốt
 * - QR chuẩn ISO (js/qr.js), Settings 5 tab, 20 gói đề, Sao lưu JSON, Mùa giải, Emoji cooldown 2s
 */
(function (global) {
  "use strict";

  var PREFS_KEY = "dtnq10_prefs_v1";
  var SEASON_KEY = "dtnq10_season_v1";

  var DEFAULT_PREFS = {
    name: "THÍ SINH 10T1",
    className: "10T1",
    avatar: 0,
    color: "#38bdf8",
    theme: "olympia",
    gfx: "high",
    reducedMotion: false,
    highContrast: false,
    font: "md",
    bellPos: "center",
    audio: { master: 0.75, music: 0.32, sfx: 0.8, tick5s: true, haptics: true },
    roomDefaults: {
      difficulty: "medium",
      distMode: "pure",
      customDist: { easy: 15, medium: 40, hard: 30, master: 15 },
      scopeMixer: "mixed",
      rulePreset: "relaxed",
      matchLength: "blitz",
      bonusSec: 0,
      smartBonus: true,
      advisoryEnabled: true,
      vcnvTopicId: "random",
      packs: null
    }
  };

  var prefs = loadPrefs();
  var season = loadSeason();
  var activeScreen = "splash";
  var lastRenderedQId = "";
  var lastRenderedSubPhase = "";
  var lastVideoMountedId = "";
  var lastToastMsgSeen = "";
  var timerRaf = 0;
  var lastTickSec = -1;
  var localReadLocked = true;
  var localSubmittedKey = "";
  var localNumValue = "";
  var localOrderPicked = [];
  var localEliminated = [];
  var localBuzzFeedback = "";
  var localVdSelections = ["toan", "ly", "hoa"];
  var joinPending = null;
  var emojiCooldownUntil = 0;
  var activeSettingsTab = "audio";
  var lastRecordedMatchId = "";
  var lastConfettiMatchId = "";
  var cachedVideoWrap = null;

  function loadPrefs() {
    try {
      var raw = JSON.parse(localStorage.getItem(PREFS_KEY) || "null");
      if (raw && typeof raw === "object") {
        return Object.assign({}, DEFAULT_PREFS, raw, {
          audio: Object.assign({}, DEFAULT_PREFS.audio, raw.audio || {}),
          roomDefaults: Object.assign({}, DEFAULT_PREFS.roomDefaults, raw.roomDefaults || {})
        });
      }
    } catch (_) {}
    return JSON.parse(JSON.stringify(DEFAULT_PREFS));
  }

  function savePrefs() {
    try { localStorage.setItem(PREFS_KEY, JSON.stringify(prefs)); } catch (_) {}
  }

  function loadSeason() {
    try {
      var s = JSON.parse(localStorage.getItem(SEASON_KEY) || "null");
      if (s) return s;
    } catch (_) {}
    return { matches: 0, wins: 0, bestScore: 0, totalPoints: 0, weekPts: 0, monthPts: 0, quarterPts: 0, history: [] };
  }

  function saveSeason() {
    try { localStorage.setItem(SEASON_KEY, JSON.stringify(season)); } catch (_) {}
  }

  function $(id) { return document.getElementById(id); }

  function toast(msg, kind) {
    var box = $("toast-container");
    if (!box) return;
    var el = document.createElement("div");
    el.className = "toast" + (kind ? " " + kind : "");
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 3400);
  }

  function applyVisualPrefs() {
    var app = $("app");
    app.setAttribute("data-theme", prefs.theme || "olympia");
    app.setAttribute("data-gfx", prefs.gfx || "high");
    app.setAttribute("data-font", prefs.font || "md");
    app.setAttribute("data-bell", prefs.bellPos || "center");
    app.setAttribute("data-reduced-motion", prefs.reducedMotion ? "true" : "false");
    app.setAttribute("data-contrast", prefs.highContrast ? "high" : "normal");
    global.SoundFX.setPrefs(prefs.audio);
  }

  function showScreen(name) {
    activeScreen = name;
    ["splash", "hub", "lobby", "intro", "game", "results"].forEach(function (sc) {
      var el = $("screen-" + sc);
      if (el) el.classList.toggle("hidden", sc !== name);
    });
    if (name !== "game") global.VideoPlayer.stop();
    if (name === "hub") {
      $("app").setAttribute("data-round", "lobby");
      refreshHubStats();
      refreshModeBadges();
    }
  }

  function openModal(id) {
    var el = $(id);
    if (el) el.classList.remove("hidden");
  }
  function closeAllModals() {
    document.querySelectorAll(".modal-backdrop").forEach(function (m) { m.classList.add("hidden"); });
  }

  function myProfile() {
    return {
      name: (prefs.name || "THÍ SINH 10T1").trim().slice(0, 18),
      avatar: prefs.avatar || 0,
      color: prefs.color || "#38bdf8"
    };
  }

  function effectiveRoomSettings() {
    if (!prefs.roomDefaults.packs) {
      prefs.roomDefaults.packs = global.QuestionEngine.defaultPacksConfig();
    }
    return JSON.parse(JSON.stringify(prefs.roomDefaults));
  }

  // ---------- Trung thực trạng thái Firebase vs Offline ----------
  function refreshModeBadges() {
    var fbOk = global.GAME_CONFIG.isFirebaseConfigured();
    var eff = global.GAME_CONFIG.getEffectiveFirebaseConfig();
    var statusLabel = fbOk
      ? ("Online Firebase sẵn sàng (" + eff.source + ")")
      : "Offline / Nội bộ (Chưa cấu hình Firebase)";
    var cls = fbOk ? "firebase" : "offline";

    ["splash-mode-status", "hub-net-badge"].forEach(function (id) {
      var el = $(id);
      if (!el) return;
      el.className = "mode-pill " + cls;
      el.textContent = statusLabel;
    });

    var pill = $("online-card-pill");
    var desc = $("online-card-desc");
    var card = $("btn-mode-online");
    if (pill && desc && card) {
      if (fbOk) {
        pill.className = "mode-pill firebase";
        pill.textContent = "Wifi / 4G thật";
        desc.textContent = "Đã kết nối cấu hình Firebase Spark. Tạo phòng lấy link & QR thật để bạn bè vào luôn!";
        card.classList.remove("is-unconfigured");
      } else {
        pill.className = "mode-pill offline";
        pill.textContent = "Chưa cấu hình";
        desc.innerHTML = "Đang ở chế độ <b>Offline / Nội bộ</b>. Điền <code>config.js</code> 1 lần (miễn phí Spark) để mở phòng Wifi/4G.";
        card.classList.add("is-unconfigured");
      }
    }
  }

  function refreshHubStats() {
    $("hub-profile-avatar").innerHTML = global.StudioArt.avatarSvg(prefs.avatar);
    $("hub-profile-name").textContent = prefs.name;
    $("hub-profile-class").textContent = "Lớp " + (prefs.className || "10T1");
    $("stat-matches").textContent = season.matches;
    $("stat-wins").textContent = season.wins;
    $("stat-best").textContent = season.bestScore;
    var pg = global.QuestionEngine.getProgressStats();
    var pct = pg.totalStatic > 0 ? Math.round((pg.totalSeen * 100) / pg.totalStatic) : 0;
    $("stat-seen").textContent = pct + "%";
    $("hub-data-note").textContent = "Kho đề sẵn sàng: " + pg.totalStatic + " câu tĩnh (6 môn, Lớp 1–10 HK1) + " +
      pg.vcnvCount + " chủ đề VCNV + bộ sinh đề động vô hạn.";

    document.querySelectorAll("#hub-diff-row .chip-diff").forEach(function (btn) {
      btn.classList.toggle("active", btn.getAttribute("data-diff") === prefs.roomDefaults.difficulty);
    });
  }

  // ---------- Emoji Bar (cooldown 2s) ----------
  function buildEmojiBar(containerId) {
    var el = $(containerId);
    if (!el) return;
    el.innerHTML = global.GAME_CONFIG.REACTIONS.map(function (r) {
      return '<button type="button" class="emoji-btn" data-emoji="' + r.emoji + '" title="' + r.label + ' (giới hạn 2s)">' + r.emoji + "</button>";
    }).join("");
    el.querySelectorAll(".emoji-btn").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var em = btn.getAttribute("data-emoji");
        var res = global.Network.sendReaction(em, prefs.name);
        if (!res.ok) {
          toast("Chờ " + (res.waitMs / 1000).toFixed(1) + "s để gửi cảm xúc tiếp!", "warn");
          return;
        }
        emojiCooldownUntil = Date.now() + global.GAME_CONFIG.REACTION_COOLDOWN_MS;
        document.querySelectorAll(".emoji-btn").forEach(function (b) { b.classList.add("cooldown"); b.disabled = true; });
        setTimeout(function () {
          document.querySelectorAll(".emoji-btn").forEach(function (b) { b.classList.remove("cooldown"); b.disabled = false; });
        }, global.GAME_CONFIG.REACTION_COOLDOWN_MS);
      });
    });
  }

  function spawnFloatingEmoji(data) {
    var fx = $("fx-layer");
    if (!fx) return;
    var el = document.createElement("div");
    el.className = "floating-emoji";
    var slot = Number(data.slot);
    var leftPct = slot >= 0 && slot <= 3 ? (12 + slot * 24 + (Math.random() * 6 - 3)) : (18 + Math.random() * 64);
    el.style.left = leftPct + "%";
    el.style.setProperty("--drift", Math.round(Math.random() * 38 - 19) + "px");
    el.innerHTML = '<span class="em">' + data.emoji + '</span><span class="em-name">' +
      global.MathParser.escapeHtml(String(data.name || "").slice(0, 12)) + "</span>";
    fx.appendChild(el);
    setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 2300);
  }

  function launchConfetti() {
    var fx = $("fx-layer");
    if (!fx || prefs.reducedMotion) return;
    var colors = ["#fde047", "#38bdf8", "#f472b6", "#34d399", "#fb923c", "#ffffff"];
    for (var i = 0; i < 42; i++) {
      var p = document.createElement("div");
      p.className = "confetti-piece";
      p.style.left = Math.random() * 100 + "%";
      p.style.background = colors[i % colors.length];
      p.style.setProperty("--cx", (Math.random() * 120 - 60).toFixed(0) + "px");
      p.style.setProperty("--dur", (2.2 + Math.random() * 1.8).toFixed(2) + "s");
      fx.appendChild(p);
      (function (node) {
        setTimeout(function () { if (node.parentNode) node.parentNode.removeChild(node); }, 4200);
      })(p);
    }
  }

  // ---------- Render Phòng chờ (Lobby) ----------
  function populateVcnvSelect() {
    var sel = $("lb-vcnv");
    if (!sel || sel.options.length > 1) return;
    global.QuestionEngine.getVcnvList().forEach(function (t) {
      var opt = document.createElement("option");
      opt.value = t.id;
      opt.textContent = t.title + " (" + t.keyword.replace(/\s+/g, "").length + " chữ)";
      sel.appendChild(opt);
    });
  }

  function renderLobby(room, status) {
    if (!room) return;
    $("app").setAttribute("data-round", "lobby");
    var modePill = $("lobby-mode-pill");
    var honestWarn = $("lobby-honest-warn");
    if (status.mode === "firebase") {
      modePill.className = "mode-pill firebase";
      modePill.textContent = "Online thật (Firebase)";
      honestWarn.textContent = status.connected
        ? ("Đã kết nối • Độ lệch giờ server: " + Math.round(status.offsetMs) + " ms")
        : "Đang nối lại Firebase…";
    } else if (status.mode === "local_bc") {
      modePill.className = "mode-pill local_bc";
      modePill.textContent = "Nội bộ (Nhiều tab cùng máy)";
      honestWarn.textContent = "Chế độ BroadcastChannel chỉ đồng bộ giữa các tab trên CÙNG thiết bị để test nhanh.";
    } else {
      modePill.className = "mode-pill offline";
      modePill.textContent = "Offline / Chơi đơn (3 Bot AI)";
      honestWarn.textContent = "Đang ở chế độ Offline — không tạo phòng Online giả. Cài Firebase ở config.js để chơi Wifi/4G.";
    }

    // Mã phòng & QR THẬT (js/qr.js)
    var code = room.meta.roomCode || "-----";
    $("lobby-room-code").textContent = code;
    var inviteUrl = global.GAME_CONFIG.buildInviteUrl(code, status.mode);
    $("lobby-invite-url").textContent = inviteUrl;
    var qrBox = $("lobby-qr-box");
    try {
      qrBox.innerHTML = global.QR.toSvg(inviteUrl, { margin: 4 });
    } catch (e) {
      qrBox.innerHTML = '<div style="color:#000;font-size:10px;padding:4px;">QR lỗi: ' + e.message + "</div>";
    }
    $("lobby-invite-panel").classList.toggle("hidden", status.mode === "offline");

    // 4 bục thí sinh
    var seatsGrid = $("lobby-seats-grid");
    var pres = room.presence || {};
    var html = "";
    for (var i = 0; i < 4; i++) {
      var s = room.seats[String(i)];
      var isEmpty = !s || s.kind === "empty";
      var isHuman = s && s.kind === "human";
      var isBot = s && s.kind === "bot";
      var pInfo = isHuman ? pres[s.playerId] : null;
      var offlineMs = (pInfo && pInfo.online === false && pInfo.lastSeen) ? Math.max(0, global.Network.serverNow() - pInfo.lastSeen) : 0;
      var isDisconnected = isHuman && status.mode !== "offline" && pInfo && pInfo.online === false;
      var isHostSeat = isHuman && s.playerId === room.meta.hostUid;

      html += '<div class="lobby-seat' + (isEmpty ? " is-empty" : "") + '" style="--slot-color:' + (s ? s.color : "#38bdf8") + ';">' +
        '<div class="lobby-seat-top">' +
        '<div class="avatar-circle" style="border-color:' + (s ? s.color : "#64748b") + ';">' +
        (isEmpty ? '<span style="color:#94a3b8;font-weight:800;">+' + (i + 1) + "</span>" : global.StudioArt.avatarSvg(s.avatar)) +
        '</div>' +
        '<div style="min-width:0;flex:1;">' +
        '<div class="seat-name">' + global.MathParser.escapeHtml(isEmpty ? "Ô trống (Chờ bạn)" : s.name) + "</div>" +
        '<div class="seat-badges">' +
        (isHostSeat ? '<span class="badge-mini host">👑 Chủ phòng</span>' : "") +
        (isHuman && s.ready ? '<span class="badge-mini ready">✓ Sẵn sàng</span>' : "") +
        (isHuman && !s.ready ? '<span class="badge-mini">Chưa sẵn sàng</span>' : "") +
        (isBot ? '<span class="badge-mini bot">🤖 Bot • ' + ({ speed: "Thần tốc", steady: "Chắc ăn", risky: "Mạo hiểm" }[s.persona] || "Chắc ăn") + "</span>" : "") +
        (isDisconnected ? '<span class="badge-mini offline">Mất kết nối ' + Math.round(offlineMs / 1000) + 's</span>' : "") +
        (s && s.botTakeover ? '<span class="badge-mini bot">Thế chỗ ' + global.MathParser.escapeHtml(s.humanName || "") + "</span>" : "") +
        "</div></div></div>";

      // Điều khiển cho Chủ phòng: bật/tắt Bot AI ở từng ô trống, đổi tính cách, cho Bot thế chỗ tạm
      if (status.isHost) {
        if (isEmpty) {
          html += '<button type="button" class="btn btn-sm btn-ghost js-bot-on" data-slot="' + i + '">+ Bật Bot AI ô này</button>';
        } else if (isBot && !s.botTakeover) {
          html += '<div style="display:flex;gap:6px;align-items:center;">' +
            '<select class="input btn-sm js-bot-persona" data-slot="' + i + '" style="flex:1;">' +
            '<option value="speed"' + (s.persona === "speed" ? " selected" : "") + '>⚡ Thần tốc</option>' +
            '<option value="steady"' + (s.persona === "steady" ? " selected" : "") + '>🛡️ Chắc ăn</option>' +
            '<option value="risky"' + (s.persona === "risky" ? " selected" : "") + '>🎲 Mạo hiểm</option>' +
            '</select>' +
            '<button type="button" class="btn btn-sm btn-ghost js-bot-off" data-slot="' + i + '">Tắt Bot</button>' +
            '</div>';
        } else if (isDisconnected && offlineMs >= 5000) {
          html += '<button type="button" class="btn btn-sm btn-danger js-bot-takeover" data-slot="' + i + '">Cho Bot thế chỗ tạm</button>';
        }
      }
      html += "</div>";
    }
    seatsGrid.innerHTML = html;

    seatsGrid.querySelectorAll(".js-bot-on").forEach(function (b) {
      b.addEventListener("click", function () { global.Network.toggleBotSlot(Number(b.dataset.slot), true, "steady"); });
    });
    seatsGrid.querySelectorAll(".js-bot-off").forEach(function (b) {
      b.addEventListener("click", function () { global.Network.toggleBotSlot(Number(b.dataset.slot), false); });
    });
    seatsGrid.querySelectorAll(".js-bot-persona").forEach(function (sel) {
      sel.addEventListener("change", function () { global.Network.toggleBotSlot(Number(sel.dataset.slot), true, sel.value); });
    });
    seatsGrid.querySelectorAll(".js-bot-takeover").forEach(function (b) {
      b.addEventListener("click", function () { global.Network.takeoverSlotWithBot(Number(b.dataset.slot)); });
    });

    // Khán giả
    var specs = Object.values(room.spectators || {});
    $("lobby-spectators").textContent = specs.length > 0
      ? specs.map(function (sp) { return sp.name; }).join(", ") + " (" + specs.length + " người xem)"
      : "Chưa có khán giả nào. (Người thứ 5 trở lên tự vào ghế này!)";

    // Đồng bộ giá trị thiết lập phòng chờ
    var st = room.settings || effectiveRoomSettings();
    populateVcnvSelect();
    var bindDisabled = !status.isHost;
    ["lb-diff", "lb-dist", "lb-scope", "lb-preset", "lb-length", "lb-bonus", "lb-smart", "lb-advisory", "lb-vcnv", "btn-lobby-packs"].forEach(function (id) {
      var el = $(id);
      if (el) el.disabled = bindDisabled;
    });
    $("lb-diff").value = st.difficulty || "medium";
    $("lb-dist").value = st.distMode || "pure";
    $("lb-scope").value = st.scopeMixer || "mixed";
    $("lb-preset").value = st.rulePreset || "relaxed";
    $("lb-length").value = st.matchLength || "blitz";
    $("lb-bonus").value = String(st.bonusSec || 0);
    $("lb-smart").checked = st.smartBonus !== false;
    $("lb-advisory").checked = st.advisoryEnabled !== false;
    $("lb-vcnv").value = st.vcnvTopicId || "random";

    var mySeat = status.mySlot >= 0 ? room.seats[String(status.mySlot)] : null;
    $("btn-lobby-ready").classList.toggle("hidden", status.role !== "contestant");
    $("btn-lobby-ready").textContent = mySeat && mySeat.ready ? "Hủy sẵn sàng" : "✓ Sẵn sàng";
    $("btn-lobby-start").classList.toggle("hidden", !status.isHost);
    $("lobby-role-note").textContent = status.role === "spectator"
      ? "Bạn đang ở ghế Khán giả — xem trực tiếp toàn trận, không chiếm bục & không bấm chuông."
      : (status.isHost ? "Bạn là Chủ phòng. Có thể chơi 1v1, 3 người hoặc đủ 4 bục!" : "Đang chờ Chủ phòng bấm Bắt đầu…");
  }

  // ---------- Render Màn 4: Broadcast Intro ----------
  function renderIntro(room) {
    $("app").setAttribute("data-round", "intro");
    $("intro-laurel").innerHTML = global.StudioArt.laurelSvg(true);
    var grid = $("intro-grid");
    var html = "";
    for (var i = 0; i < 4; i++) {
      var s = room.seats[String(i)];
      if (!s || s.kind === "empty") continue;
      html += '<div class="intro-card" style="border-color:' + s.color + ';">' +
        '<div class="avatar-circle" style="border-color:' + s.color + ';">' + global.StudioArt.avatarSvg(s.avatar) + "</div>" +
        '<div style="font-family:var(--font-display);font-weight:900;font-size:1rem;text-transform:uppercase;">' +
        global.MathParser.escapeHtml(s.name) + "</div>" +
        '<span class="badge-mini ' + (s.kind === "bot" ? "bot" : "host") + '">' +
        (s.kind === "bot" ? "BOT AI" : "BỤC SỐ " + (i + 1)) + "</span></div>";
    }
    grid.innerHTML = html;
  }

  // ---------- Render Sân khấu thi đấu (Màn 5–8) ----------
  function renderPodiums(room, status) {
    var dock = $("podiums-dock");
    var m = room.match || {};
    var pres = room.presence || {};
    var html = "";
    for (var i = 0; i < 4; i++) {
      var s = room.seats[String(i)];
      if (!s || s.kind === "empty") {
        html += '<div class="podium" style="opacity:0.4;--slot-color:#475569;"><div class="podium-led-strip"></div><div></div><div class="podium-info"><div class="podium-name">TRỐNG</div></div><div class="podium-score">—</div></div>';
        continue;
      }
      var isMe = status.mySlot === i;
      var isActive = m.activeSeat === i && (m.round === "r4" || m.subPhase === "r1_shared_ans" || m.subPhase === "r4_steal_ans" || m.subPhase === "tie_ans");
      var isBuzzed = m.buzzWinner && m.buzzWinner.slot === i;
      var isLocked = s.lockedNext && m.round === "r1";
      var pInfo = s.kind === "human" ? pres[s.playerId] : null;
      var isOff = s.kind === "human" && status.mode !== "offline" && pInfo && pInfo.online === false;
      var showDelta = s.lastDelta && (global.Network.serverNow() - s.lastDelta.at < 3500);

      html += '<div class="podium' + (isMe ? " is-me" : "") + (isActive ? " is-active" : "") +
        (isBuzzed ? " is-buzzed" : "") + (isLocked ? " is-locked" : "") + (isOff ? " is-offline" : "") +
        '" style="--slot-color:' + s.color + ';">' +
        '<div class="podium-led-strip"></div>' +
        '<div class="avatar-circle">' + global.StudioArt.avatarSvg(s.avatar) + "</div>" +
        '<div class="podium-info">' +
        '<div class="podium-name">' + global.MathParser.escapeHtml(s.name) + "</div>" +
        '<div class="podium-tag">' +
        (isOff ? "⚠ Mất mạng" : isLocked ? "🔒 Khóa chuông" : isBuzzed ? "🔔 Giành quyền!" : (s.kind === "bot" ? "Bot AI" : (isMe ? "Bạn" : "Thí sinh"))) +
        "</div></div>" +
        '<div class="podium-score tabular">' + (s.score || 0) + "</div>" +
        (isActive && m.starActive ? '<span class="star-hope-halo">★</span>' : "") +
        (showDelta ? '<span class="delta-pop ' + (s.lastDelta.pts >= 0 ? "pos" : "neg") + '">' + (s.lastDelta.pts >= 0 ? "+" : "") + s.lastDelta.pts + "</span>" : "") +
        "</div>";
    }
    dock.innerHTML = html;
  }

  function buildMetaBadges(q) {
    if (!q) return "";
    var sMeta = global.StudioArt.SUBJECT_META[q.subject] || { name: "Liên môn", icon: "✨" };
    var tLabels = { easy: "🟢 Dễ", medium: "🔵 Vừa", hard: "🟠 Khó HSG", master: "🔴 Siêu Khó" };
    return '<div class="q-meta"><div class="q-meta-left">' +
      '<span class="subj-pill">' + sMeta.icon + " " + sMeta.name + "</span>" +
      (q.grade ? '<span class="grade-pill">' + global.MathParser.escapeHtml(q.grade) + "</span>" : "") +
      '<span class="diff-badge diff-' + (q.tier || "medium") + '">' + (tLabels[q.tier] || "Vừa") + "</span>" +
      "</div></div>";
  }

  function buildMiniKeypadHtml(disabled) {
    var keys = [
      ["+", "op"], ["-", "op"], ["×", "op"], ["/", "op"], ["^", "op"], ["√(", "op"],
      ["7", ""], ["8", ""], ["9", ""], ["(", ""], [")", ""], ["⌫", "del"],
      ["4", ""], ["5", ""], ["6", ""], ["x", "var"], ["y", "var"], ["π", "var"],
      ["1", ""], ["2", ""], ["3", ""], ["0", ""], [".", ""], [",", ""]
    ];
    return '<div class="num-input-area">' +
      '<div class="num-display-row">' +
      '<div id="num-display" class="num-display' + (disabled ? " is-disabled" : "") + '">' +
      (localNumValue ? global.MathParser.escapeHtml(localNumValue) : '<span style="color:var(--text-dim);font-weight:500;">Chạm phím bên dưới…</span>') +
      "</div></div>" +
      '<div class="keypad-grid">' +
      keys.map(function (k) {
        return '<button type="button" class="kp-btn ' + k[1] + '" data-kp="' + k[0] + '"' + (disabled ? " disabled" : "") + ">" + k[0] + "</button>";
      }).join("") +
      '<button type="button" class="kp-btn del" data-kp="CLR" style="grid-column:span 2;"' + (disabled ? " disabled" : "") + '>Xóa hết</button>' +
      '<button type="button" class="kp-btn submit" data-kp="OK" style="grid-column:span 4;"' + (disabled ? " disabled" : "") + '>✓ CHỐT ĐÁP ÁN</button>' +
      "</div></div>";
  }

  function buildQuestionControls(q, m, status, reveal, allowInteract) {
    if (!q) return "";
    var isSpectator = status.role === "spectator";
    var alreadySubmitted = localSubmittedKey === (m.roundKey + "_" + (q.id || ""));
    var disabled = isSpectator || !allowInteract || alreadySubmitted || !!reveal;
    var elim = m.eliminated || localEliminated || [];

    // CHỐNG LỘ ĐÁP ÁN TUYỆT ĐỐI (Zero-Spoiler): Chỉ gắn .correct / .wrong khi CÓ reveal!
    if (q.type === "mcq" || q.type === "tf" || q.type === "svg_mcq" || q.type === "video_mcq") {
      var letters = ["A", "B", "C", "D"];
      return '<div class="options-grid">' + (q.options || []).map(function (opt, i) {
        var cls = "opt-btn";
        if (elim.indexOf(i) !== -1 && !reveal) cls += " eliminated";
        if (reveal) {
          if (Number(reveal.answer) === i) cls += " correct";
          else if (reveal.results && status.mySlot >= 0 && reveal.results[status.mySlot] && Number(reveal.results[status.mySlot].value) === i && !reveal.results[status.mySlot].ok) {
            cls += " wrong";
          }
        }
        return '<button type="button" class="' + cls + '" data-opt="' + i + '"' + (disabled ? " disabled" : "") + ">" +
          '<span class="opt-key">' + (letters[i] || (i + 1)) + "</span>" +
          "<span>" + global.MathParser.formatMath(opt) + "</span></button>";
      }).join("") + "</div>";
    }

    if (q.type === "error_spot") {
      return '<div class="err-sentence">' + (q.parts || []).map(function (part, i) {
        var cls = "err-chip";
        if (reveal && Number(reveal.answer) === i) cls += " correct";
        return '<button type="button" class="' + cls + '" data-err="' + i + '"' + (disabled ? " disabled" : "") + ">" +
          '<span class="opt-key">' + (i + 1) + "</span>" +
          "<span>" + global.MathParser.formatMath(part) + "</span></button>";
      }).join("") + "</div>";
    }

    if (q.type === "order") {
      var seqText = localOrderPicked.map(function (idx, st) {
        return (st + 1) + ". " + ((q.options && q.options[idx]) || "");
      }).join(" → ");
      return '<div class="order-seq"><span>Thứ tự đã chọn: <b>' + global.MathParser.escapeHtml(seqText || "(Chưa chọn)") + '</b></span>' +
        '<button type="button" class="btn btn-sm btn-ghost js-order-reset"' + (disabled ? " disabled" : "") + '>↺ Xếp lại</button>' +
        '<button type="button" class="btn btn-sm btn-emerald js-order-submit"' + (disabled || localOrderPicked.length !== (q.options || []).length ? " disabled" : "") + '>✓ Chốt thứ tự</button>' +
        "</div>" +
        '<div class="order-list">' + (q.options || []).map(function (it, i) {
          var pos = localOrderPicked.indexOf(i);
          return '<button type="button" class="order-item' + (pos !== -1 ? " picked" : "") + '" data-ord="' + i + '"' + (disabled ? " disabled" : "") + ">" +
            '<span class="opt-key">' + (pos !== -1 ? (pos + 1) : "?") + "</span>" +
            "<span>" + global.MathParser.formatMath(it) + "</span></button>";
        }).join("") + "</div>";
    }

    if (q.type === "number" || q.type === "svg_number" || q.type === "video_number") {
      return buildMiniKeypadHtml(disabled);
    }

    if (q.type === "keyword") {
      return '<div class="text-answer-row">' +
        '<input id="kw-answer-input" class="input" placeholder="Nhập đáp án (không cần dấu)..." autocomplete="off"' + (disabled ? " disabled" : "") + ">" +
        '<button type="button" id="btn-kw-submit" class="btn btn-emerald"' + (disabled ? " disabled" : "") + ">✓ Chốt</button>" +
        "</div>";
    }

    if (q.type === "essay") {
      return '<div style="display:flex;flex-direction:column;gap:6px;">' +
        '<textarea id="essay-input" class="input" rows="2" placeholder="Gõ giải thích ngắn 1–2 câu..."' + (disabled ? " disabled" : "") + "></textarea>" +
        '<button type="button" id="btn-essay-submit" class="btn btn-gold" style="align-self:flex-end;"' + (disabled ? " disabled" : "") + ">✓ Nộp bài cho Ban cố vấn</button>" +
        "</div>";
    }
    return "";
  }

  function buildExplainPanel(reveal, m) {
    if (!reveal) return "";
    var isOk = !!reveal.isCorrectForMe;
    var paused = m.timer && m.timer.paused;
    return '<div class="explain-panel' + (isOk ? " is-correct" : "") + '" id="explain-panel">' +
      '<div class="explain-top">' +
      '<span class="explain-title">' + (isOk ? "✓ " : "✖ ") + global.MathParser.escapeHtml(reveal.headline || "") + "</span>" +
      '<div class="explain-actions">' +
      '<button type="button" id="btn-exp-pause" class="btn btn-sm btn-ghost">' + (paused ? "▶ Tiếp tục đếm" : "❚❚ Tạm dừng đọc") + "</button>" +
      '<button type="button" id="btn-exp-next" class="btn btn-sm btn-gold">Tiếp tục →</button>' +
      "</div></div>" +
      '<div class="explain-ans">Đáp án chuẩn: ' + global.MathParser.formatMath(reveal.correctText || "") + "</div>" +
      '<div class="explain-text">' + global.MathParser.formatMath(reveal.explain || "") + "</div>" +
      '<div class="explain-bar-track"><div id="explain-bar-fill" class="explain-bar-fill"></div></div>' +
      "</div>";
  }

  function renderGame(room, status) {
    if (!room || !room.match) return;
    var m = room.match;
    var q = room.currentQuestion || null;
    // Chỉ dùng đáp án khi đúng pha công bố, tránh đáp án câu cũ khóa câu mới
    var reveal = m.subPhase === "reveal" ? (room.currentReveal || null) : null;

    if (m.toastMsg && m.toastMsg !== lastToastMsgSeen) {
      lastToastMsgSeen = m.toastMsg;
      toast(m.toastMsg, "warn");
    }

    $("app").setAttribute("data-round", m.round || "r1");
    $("app").setAttribute("data-star", m.starActive ? "true" : "false");

    var roundNames = {
      r1: "VÒNG 1 • KHỞI ĐỘNG",
      r2: "VÒNG 2 • VCNV",
      r3: "VÒNG 3 • TĂNG TỐC",
      r4: "VÒNG 4 • VỀ ĐÍCH",
      tie: "CÂU HỎI PHỤ"
    };
    $("stage-round-label").textContent = roundNames[m.round] || "THI ĐẤU";
    $("stage-sub-label").textContent = m.subPhase === "r1_solo"
      ? ("Đồng loạt • Câu " + (m.qNumber || 1) + "/" + (m.qTotal || 6))
      : m.subPhase === "r1_shared_buzz" || m.subPhase === "r1_shared_ans"
        ? ("Bấm chuông • Câu " + (m.qNumber || 1) + "/" + (m.qTotal || 10))
        : m.round === "r3"
          ? ("Câu " + (m.qNumber || 1) + " / 4")
          : m.round === "r4"
            ? ("Gói " + (m.vdPts || "") + "đ • " + (m.vdQIdx || "") + "/" + (m.vdQTotal || ""))
            : m.round === "tie"
              ? ("Câu phụ " + (m.qNumber || 1) + " / 3")
              : "4 hàng ngang + Từ khóa";

    $("stage-spectator-pill").classList.toggle("hidden", status.role !== "spectator");
    var netP = $("stage-net-pill");
    netP.className = "mode-pill " + status.mode;
    netP.textContent = status.mode === "firebase" ? "Firebase" : status.mode === "local_bc" ? "Cùng máy" : "Solo";

    renderPodiums(room, status);

    // Phát hiện đổi câu hỏi -> reset input cục bộ
    var qKeyNow = (q && q.id ? q.id : "") + "|" + (m.subPhase || "");
    if (qKeyNow !== lastRenderedQId) {
      if ((q && q.id) !== lastRenderedQId.split("|")[0]) {
        localNumValue = "";
        localOrderPicked = [];
        localEliminated = [];
        localBuzzFeedback = "";
      }
      lastRenderedQId = qKeyNow;
    }

    var now = global.Network.serverNow();
    var readLocked = global.Network.readLockLeft(m) > 0;
    localReadLocked = readLocked;

    var center = $("stage-center");
    var content = "";

    // VỀ ĐÍCH: Màn chọn gói 10/20/30
    if (m.subPhase === "r4_pick") {
      var owner = room.seats[String(m.activeSeat)];
      var isMyPick = status.mySlot === m.activeSeat && status.role === "contestant";
      var ptsList = m.vdPtsList || [10, 20, 30];
      content = '<div class="led-board">' +
        '<h3 style="margin:0;color:var(--accent-gold);font-family:var(--font-display);">VỀ ĐÍCH — ' +
        global.MathParser.escapeHtml(owner ? owner.name : "") + " chọn gói câu hỏi</h3>" +
        '<div style="font-size:0.86rem;color:var(--text-muted);">Chọn môn cho từng câu (tối đa 2 câu cùng môn trong 1 gói).</div>';
      if (isMyPick) {
        content += '<div class="vd-pkg-grid">' + ptsList.map(function (pts, i) {
          var subOpts = global.GameEngine.SUBJECT_ORDER.map(function (sb) {
            var sm = global.StudioArt.SUBJECT_META[sb];
            return '<option value="' + sb + '"' + (localVdSelections[i] === sb ? " selected" : "") + ">" + sm.icon + " " + sm.name + "</option>";
          }).join("");
          return '<div class="vd-pkg-slot"><strong style="color:var(--accent-gold);">Câu ' + pts + ' điểm</strong>' +
            '<select class="input btn-sm js-vd-subj" data-idx="' + i + '">' + subOpts + "</select></div>";
        }).join("") + "</div>" +
          '<button type="button" id="btn-vd-confirm" class="btn btn-gold" style="align-self:center;margin-top:8px;">✓ CHỐT GÓI & BẮT ĐẦU</button>';
      } else {
        content += '<div style="text-align:center;padding:18px;color:var(--text-muted);">Đang chờ ' +
          global.MathParser.escapeHtml(owner ? owner.name : "") + " chọn gói môn…</div>";
      }
      content += "</div>";
      if (center.__sig !== (m.roundKey || "") + content) {
        center.__sig = (m.roundKey || "") + content;
        center.innerHTML = content;
        bindStageHandlers(room, status);
      }
      updateActionBar(room, status, readLocked);
      return;
    }

    // VỀ ĐÍCH: Ban cố vấn live bình chọn câu tự luận Cấp 3
    if (m.subPhase === "r4_vote") {
      var canVote = status.role === "contestant" && status.mySlot !== m.activeSeat;
      var myVote = room.votes && room.votes[m.voteKey] && room.votes[m.voteKey][status.playerId];
      var voteVals = Object.values((room.votes && room.votes[m.voteKey]) || {});
      content = '<div class="led-board advisory-box">' +
        '<strong style="color:var(--accent-gold);font-family:var(--font-display);">🧑‍⚖️ BAN CỐ VẤN TRỰC TIẾP (Ẩn tên thí sinh)</strong>' +
        '<div style="font-size:0.9rem;"><b>Câu hỏi:</b> ' + global.MathParser.formatMath((q && q.prompt) || "") + "</div>" +
        '<div style="padding:8px 10px;border-radius:10px;background:rgba(2,9,28,0.72);"><b>Bài làm ẩn danh:</b> “' +
        global.MathParser.escapeHtml(m.anonAnswer || "") + "”</div>" +
        '<div style="font-size:0.84rem;"><b>Barem chuẩn:</b><ul style="margin:4px 0 0 18px;">' +
        (m.barem || []).map(function (b) { return "<li>" + global.MathParser.formatMath(b) + "</li>"; }).join("") + "</ul></div>" +
        (canVote
          ? '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
          '<button type="button" class="btn btn-sm btn-emerald js-vote" data-score="1"' + (myVote ? " disabled" : "") + ">✓ Đủ ý (100%)</button>" +
          '<button type="button" class="btn btn-sm btn-primary js-vote" data-score="0.5"' + (myVote ? " disabled" : "") + ">◐ Nửa ý (50%)</button>" +
          '<button type="button" class="btn btn-sm btn-danger js-vote" data-score="0"' + (myVote ? " disabled" : "") + ">✖ Chưa đạt (0%)</button>" +
          "</div>"
          : '<div style="font-size:0.82rem;color:var(--text-muted);">' +
          (status.role === "spectator" ? "Khán giả đang xem trực tiếp kết quả bình chọn…" : "Các bạn cùng phòng đang chấm bài của bạn…") + "</div>") +
        '<div style="font-size:0.78rem;color:var(--accent-gold);">Đã nhận ' + voteVals.length + " phiếu bình chọn.</div>" +
        "</div>";
      if (center.__sig !== (m.roundKey || "") + content) {
        center.__sig = (m.roundKey || "") + content;
        center.innerHTML = content;
        bindStageHandlers(room, status);
      }
      updateActionBar(room, status, false);
      return;
    }

    // VCNV: Bố cục tranh ghép 3D + 4 hàng ngang + khung chữ cái Từ khóa
    if (m.round === "r2" && m.vcnv) {
      var v = m.vcnv;
      var maskText = v.solvedKeyword ? v.keywordRevealed : v.keywordMask;
      var kwHtml = '<div class="kw-slots">' + maskText.split(" ").map(function (w) {
        return '<div class="kw-word">' + w.split("").map(function (ch) {
          return '<span class="kw-cell' + (ch !== "_" ? " revealed" : "") + '">' + global.MathParser.escapeHtml(ch === "_" ? " " : ch) + "</span>";
        }).join("") + "</div>";
      }).join("") + "</div>";

      var suspended = !!(m.suspendedSlots && status.mySlot >= 0 && m.suspendedSlots[status.mySlot]);
      var allowRow = m.subPhase === "r2_row" && !readLocked && !suspended && !reveal;

      content = '<div class="led-board">' +
        '<div class="q-meta"><span class="subj-pill">🧩 VCNV: ' + global.MathParser.escapeHtml(v.title) + "</span>" +
        (status.role === "contestant" && !v.solvedKeyword
          ? '<button type="button" id="btn-open-vcnv-kw" class="btn btn-sm btn-gold"' + (readLocked || (room.seats[String(status.mySlot)] && room.seats[String(status.mySlot)].vcnvGuessesLeft <= 0) ? " disabled" : "") + '>🔔 Giải Từ khóa</button>'
          : "") +
        "</div>" +
        kwHtml +
        '<div class="vcnv-layout">' +
        '<div class="vcnv-pic-box">' + global.StudioArt.renderVcnvArt(v.svgKey) +
        '<div class="vcnv-tiles">' +
        [0, 1, 2, 3].map(function (idx) {
          return '<div class="vcnv-tile' + (v.openedTiles[idx] ? " opened" : "") + '">' + (idx + 1) + "</div>";
        }).join("") +
        '</div>' +
        '<div class="vcnv-center-tile' + (v.centerOpened ? " opened" : "") + '">TỪ KHÓA</div>' +
        "</div>" +
        '<div class="vcnv-rows-list">' +
        [0, 1, 2, 3].map(function (idx) {
          var st = v.rowStatus[idx];
          var ansShown = v.rowRevealedAnswers[idx];
          return '<div class="vcnv-row-btn ' + st + '">' +
            '<span><b>Hàng ' + (idx + 1) + "</b> (" + (v.rowsMeta[idx] ? v.rowsMeta[idx].len : "?") + " chữ)</span>" +
            '<span>' + (ansShown ? global.MathParser.escapeHtml(ansShown) : (st === "active" ? "Đang mở…" : "🔒")) + "</span></div>";
        }).join("") +
        "</div></div>" +
        (q && m.subPhase === "r2_row"
          ? '<div class="q-prompt">' + global.MathParser.formatMath(q.prompt) + "</div>" +
          (readLocked ? '<div class="read-lock-banner">⏳ Đang đọc đề — mở khóa nhập sau 4 giây…</div>' : "") +
          (suspended ? '<div class="read-lock-banner" style="border-color:#ef4444;color:#fecaca;">Bạn đang nghỉ hàng ngang này do đoán sai Từ khóa trước đó!</div>' : "") +
          buildQuestionControls(q, m, status, reveal, allowRow)
          : "") +
        (reveal ? buildExplainPanel(reveal, m) : "") +
        "</div>";
      if (center.__sig !== (m.roundKey || "") + content) {
        center.__sig = (m.roundKey || "") + content;
        center.innerHTML = content;
        bindStageHandlers(room, status);
      }
      updateActionBar(room, status, readLocked);
      return;
    }

    // Màn hình câu hỏi tiêu chuẩn (Khởi động, Tăng tốc, Về đích, Câu hỏi phụ)
    var canAnswer = false;
    if (m.subPhase === "r1_solo" || m.subPhase === "r3_play") canAnswer = !readLocked && !reveal;
    else if (m.subPhase === "r1_shared_ans" || m.subPhase === "r4_play" || m.subPhase === "r4_steal_ans" || m.subPhase === "tie_ans") {
      canAnswer = !readLocked && !reveal && status.mySlot === m.activeSeat;
    }

    var starBtnHtml = "";
    if (m.subPhase === "r4_play" && status.mySlot === m.activeSeat && status.role === "contestant") {
      var myS = room.seats[String(status.mySlot)];
      if (myS && !myS.starUsed && !m.starActive) {
        starBtnHtml = '<button type="button" id="btn-star-hope" class="btn btn-sm btn-gold">★ Bật Ngôi sao hy vọng</button>';
      }
    }

    var predHtml = "";
    if (m.subPhase === "r4_play" && status.role === "contestant" && status.mySlot !== m.activeSeat) {
      var myPred = m.predictions && m.predictions[status.mySlot];
      predHtml = '<div class="predict-box">' +
        '<span style="font-size:0.8rem;font-weight:700;">🔮 Dự đoán kín (săn huy hiệu Bắt Bài Chuẩn): ' +
        global.MathParser.escapeHtml((room.seats[String(m.activeSeat)] || {}).name || "") + " sẽ trả lời…</span>" +
        '<div style="display:flex;gap:8px;">' +
        '<button type="button" class="btn btn-sm ' + (myPred === true ? "btn-emerald" : "btn-ghost") + ' js-predict" data-val="1">Đúng</button>' +
        '<button type="button" class="btn btn-sm ' + (myPred === false ? "btn-danger" : "btn-ghost") + ' js-predict" data-val="0">Sai</button>' +
        "</div></div>";
    }

    var ttBoardHtml = "";
    if (m.round === "r3" && reveal && Array.isArray(reveal.ttBoard) && reveal.ttBoard.length > 0) {
      ttBoardHtml = '<div style="display:flex;gap:6px;flex-wrap:wrap;justify-content:center;">' +
        reveal.ttBoard.map(function (it, idx) {
          return '<span class="badge-mini ready">#' + (idx + 1) + " " + global.MathParser.escapeHtml(it.name) +
            " • " + it.sec + "s (+" + it.pts + "đ)</span>";
        }).join("") + "</div>";
    }

    content = '<div class="led-board">' +
      (q ? buildMetaBadges(q) : "") +
      (starBtnHtml ? '<div style="display:flex;justify-content:flex-end;">' + starBtnHtml + "</div>" : "") +
      (q ? '<div class="q-prompt">' + global.MathParser.formatMath(q.prompt) + "</div>" : "") +
      (q && q.diagram ? '<div class="q-media">' + global.StudioArt.renderDiagram(q.diagram) + "</div>" : "") +
      (q && q.video ? '<div class="q-media" id="video-slot"></div>' : "") +
      (readLocked ? '<div class="read-lock-banner">⏳ 4 giây đọc đề — Toàn bộ đáp án, chuông & Numpad đang khóa…</div>' : "") +
      (q ? buildQuestionControls(q, m, status, reveal, canAnswer) : "") +
      predHtml +
      ttBoardHtml +
      (reveal ? buildExplainPanel(reveal, m) : "") +
      "</div>";

    var sig = (m.roundKey || "") + content;
    if (center.__sig === sig) { updateActionBar(room, status, readLocked); return; }
    center.__sig = sig;

    // Giữ lại node video nếu vẫn cùng 1 câu để không làm giật / reset progress
    var prevVideoWrap = (q && q.video && lastVideoMountedId === q.id && center.querySelector(".video-wrap"))
      ? center.querySelector(".video-wrap")
      : null;
    if (prevVideoWrap && prevVideoWrap.parentNode) {
      prevVideoWrap.parentNode.removeChild(prevVideoWrap);
      cachedVideoWrap = prevVideoWrap;
    }

    center.innerHTML = content;

    // Gắn video Canvas 2D nếu câu hiện tại có video (tái sử dụng DOM node khi re-render cùng câu)
    if (q && q.video) {
      var vSlot = $("video-slot");
      if (vSlot) {
        if (lastVideoMountedId === q.id && cachedVideoWrap) {
          vSlot.appendChild(cachedVideoWrap);
        } else {
          lastVideoMountedId = q.id;
          cachedVideoWrap = null;
          global.VideoPlayer.mount(vSlot, q.video.scene, q.video.params);
        }
      }
    } else {
      global.VideoPlayer.stop();
      lastVideoMountedId = "";
      cachedVideoWrap = null;
    }

    bindStageHandlers(room, status);
    updateActionBar(room, status, readLocked);
  }

  function updateActionBar(room, status, readLocked) {
    var m = room.match || {};
    var bell = $("btn-bell");
    var bellSt = $("bell-status");
    var mySeat = status.mySlot >= 0 ? room.seats[String(status.mySlot)] : null;
    var isSpec = status.role === "spectator";

    var isBuzzPhase = m.subPhase === "r1_shared_buzz" || m.subPhase === "r4_steal_buzz" || m.subPhase === "tie_buzz";
    var canBuzz = !isSpec && mySeat && isBuzzPhase && !readLocked && !m.buzzWinner;
    if (m.subPhase === "r1_shared_buzz" && mySeat && mySeat.lockedNext) canBuzz = false;
    if (m.subPhase === "r4_steal_buzz" && m.stealOwnerSlot === status.mySlot) canBuzz = false;
    if (m.subPhase === "tie_buzz" && Array.isArray(m.tieSlots) && m.tieSlots.indexOf(status.mySlot) === -1) canBuzz = false;

    bell.disabled = !canBuzz;
    bell.classList.toggle("ready", !!canBuzz);

    if (isSpec) {
      bellSt.textContent = "Ghế Khán giả — không bấm chuông";
    } else if (m.buzzWinner) {
      bellSt.textContent = "🔔 " + m.buzzWinner.name + " giành chuông!" + (localBuzzFeedback ? " (" + localBuzzFeedback + ")" : "");
    } else if (m.subPhase === "r1_shared_buzz" && mySeat && mySeat.lockedNext) {
      bellSt.textContent = "🔒 Bị khóa chuông 1 câu này";
    } else if (readLocked) {
      bellSt.textContent = "⏳ Đang khóa 4s đọc đề";
    } else if (canBuzz) {
      bellSt.textContent = m.subPhase === "r4_steal_buzz" ? "⚡ BẤM CƯỚP ĐIỂM!" : "Chuông đang mở! Bấm ngay!";
    } else {
      bellSt.textContent = m.subPhase === "r1_solo" ? "Lượt đồng loạt — chọn đáp án" : "Chờ lượt bấm chuông";
    }

    // Trợ giúp (+10s / 50-50) chỉ hiện ở Preset Thư giãn, Tăng tốc & Về đích
    var allowLife = (room.settings && room.settings.rulePreset === "relaxed") && !isSpec && mySeat && !mySeat.lifelineUsed &&
      (m.round === "r3" || m.round === "r4") && m.subPhase !== "reveal" && m.subPhase !== "r4_pick";
    var q = room.currentQuestion;
    var can5050 = allowLife && q && Array.isArray(q.options) && q.options.length >= 4 && q.type !== "order";
    $("btn-life-plus10").classList.toggle("hidden", !allowLife);
    $("btn-life-5050").classList.toggle("hidden", !allowLife);
    $("btn-life-5050").disabled = !can5050;
  }

  function bindStageHandlers(room, status) {
    var m = room.match || {};
    var q = room.currentQuestion || {};
    var subKey = (m.roundKey || "") + "_" + (q.id || "");

    // MCQ / TF
    document.querySelectorAll(".opt-btn[data-opt]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (btn.disabled || localReadLocked) return;
        localSubmittedKey = subKey;
        btn.classList.add("selected");
        document.querySelectorAll(".opt-btn").forEach(function (b) { b.disabled = true; });
        global.GameEngine.submitCurrentAnswer(Number(btn.getAttribute("data-opt")));
      });
    });

    // Error spot
    document.querySelectorAll(".err-chip[data-err]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (btn.disabled || localReadLocked) return;
        localSubmittedKey = subKey;
        btn.classList.add("selected");
        document.querySelectorAll(".err-chip").forEach(function (b) { b.disabled = true; });
        global.GameEngine.submitCurrentAnswer(Number(btn.getAttribute("data-err")));
      });
    });

    // Order (chạm 1-2-3-4 + nút Xếp lại)
    document.querySelectorAll(".order-item[data-ord]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (btn.disabled || localReadLocked) return;
        var idx = Number(btn.getAttribute("data-ord"));
        if (localOrderPicked.indexOf(idx) === -1) {
          localOrderPicked.push(idx);
          renderGame(room, status);
        }
      });
    });
    var resetOrd = document.querySelector(".js-order-reset");
    if (resetOrd) resetOrd.addEventListener("click", function () { localOrderPicked = []; renderGame(room, status); });
    var subOrd = document.querySelector(".js-order-submit");
    if (subOrd) subOrd.addEventListener("click", function () {
      if (subOrd.disabled || localReadLocked) return;
      localSubmittedKey = subKey;
      global.GameEngine.submitCurrentAnswer(localOrderPicked.slice());
      renderGame(room, status);
    });

    // Mini Math Numpad (+, -, ×, /, ^, √(, x, y, π, ., ,)
    document.querySelectorAll(".kp-btn[data-kp]").forEach(function (btn) {
      btn.addEventListener("click", function () {
        if (btn.disabled || localReadLocked) return;
        var k = btn.getAttribute("data-kp");
        if (k === "⌫") localNumValue = localNumValue.slice(0, -1);
        else if (k === "CLR") localNumValue = "";
        else if (k === "OK") {
          if (!localNumValue.trim()) { toast("Bạn chưa nhập đáp án!", "warn"); return; }
          localSubmittedKey = subKey;
          global.GameEngine.submitCurrentAnswer(localNumValue.trim());
          document.querySelectorAll(".kp-btn").forEach(function (b) { b.disabled = true; });
          toast("Đã chốt: " + localNumValue.trim(), "ok");
          return;
        } else {
          localNumValue += k;
        }
        var disp = $("num-display");
        if (disp) disp.textContent = localNumValue || "Chạm phím bên dưới…";
      });
    });

    // Keyword
    var btnKw = $("btn-kw-submit");
    var inKw = $("kw-answer-input");
    if (btnKw && inKw) {
      var sendKw = function () {
        if (btnKw.disabled || localReadLocked) return;
        var v = inKw.value.trim();
        if (!v) return;
        localSubmittedKey = subKey;
        inKw.disabled = true; btnKw.disabled = true;
        global.GameEngine.submitCurrentAnswer(v);
        toast("Đã gửi đáp án!", "ok");
      };
      btnKw.addEventListener("click", sendKw);
      inKw.addEventListener("keydown", function (e) { if (e.key === "Enter") sendKw(); });
    }

    // Essay
    var btnEs = $("btn-essay-submit");
    var inEs = $("essay-input");
    if (btnEs && inEs) {
      btnEs.addEventListener("click", function () {
        if (btnEs.disabled || localReadLocked) return;
        var v = inEs.value.trim();
        if (!v) { toast("Hãy nhập câu giải thích ngắn!", "warn"); return; }
        localSubmittedKey = subKey;
        btnEs.disabled = true; inEs.disabled = true;
        global.GameEngine.submitCurrentAnswer(v);
      });
    }

    // VCNV Keyword Modal trigger
    var openKw = $("btn-open-vcnv-kw");
    if (openKw) {
      openKw.addEventListener("click", function () {
        if (openKw.disabled || localReadLocked) return;
        $("vcnv-kw-mask-preview").innerHTML = document.querySelector(".kw-slots") ? document.querySelector(".kw-slots").innerHTML : "";
        $("vcnv-kw-input").value = "";
        openModal("modal-vcnv-kw");
        setTimeout(function () { $("vcnv-kw-input").focus(); }, 60);
      });
    }

    // Giải thích: Tạm dừng đọc / Tiếp tục →
    var bPause = $("btn-exp-pause");
    if (bPause) bPause.addEventListener("click", function () { global.GameEngine.togglePauseReveal(); });
    var bNext = $("btn-exp-next");
    if (bNext) bNext.addEventListener("click", function () { global.GameEngine.continueRevealNow(); });

    // Về đích: chọn môn gói 10/20/30
    document.querySelectorAll(".js-vd-subj").forEach(function (sel) {
      sel.addEventListener("change", function () { localVdSelections[Number(sel.dataset.idx)] = sel.value; });
    });
    var bVd = $("btn-vd-confirm");
    if (bVd) {
      bVd.addEventListener("click", function () {
        var ptsList = m.vdPtsList || [10, 20, 30];
        var pkg = ptsList.map(function (pts, i) { return { pts: pts, subject: localVdSelections[i] || "toan" }; });
        var cnt = {};
        for (var i = 0; i < pkg.length; i++) {
          cnt[pkg[i].subject] = (cnt[pkg[i].subject] || 0) + 1;
          if (cnt[pkg[i].subject] > 2) {
            toast("Mỗi gói Về đích tối đa 2 câu cùng một môn!", "warn");
            return;
          }
        }
        global.GameEngine.submitVdPackage(status.mySlot, pkg);
      });
    }

    // Ngôi sao hy vọng
    var bStar = $("btn-star-hope");
    if (bStar) bStar.addEventListener("click", function () { global.GameEngine.activateStarOfHope(status.mySlot); });

    // Dự đoán kín
    document.querySelectorAll(".js-predict").forEach(function (btn) {
      btn.addEventListener("click", function () {
        global.GameEngine.submitPrediction(status.mySlot, btn.dataset.val === "1");
        toast("Đã lưu dự đoán kín!", "ok");
      });
    });

    // Ban cố vấn
    document.querySelectorAll(".js-vote").forEach(function (btn) {
      btn.addEventListener("click", function () {
        global.Network.castVote(m.voteKey, Number(btn.dataset.score));
        toast("Đã gửi phiếu Ban cố vấn!", "ok");
      });
    });
  }

  // ---------- Đồng hồ đồng bộ theo serverNow() ----------
  function startTimerLoop() {
    if (timerRaf) cancelAnimationFrame(timerRaf);
    function tick() {
      timerRaf = requestAnimationFrame(tick); // đặt trước để đồng hồ không chết nếu có lỗi
      var room = global.Network.getRoom();
      if (activeScreen === "game" && room && room.match && room.match.timer) {
        var m = room.match;
        var tm = m.timer;
        var now = global.Network.serverNow();
        var ring = $("timer-ring");
        var arc = $("timer-arc");
        var txt = $("timer-text");
        var phLbl = $("phase-label");

        if (m.subPhase === "reveal") {
          var remExp = tm.paused ? tm.pausedRemainingMs : Math.max(0, tm.phaseEndAt - now);
          var totExp = Math.max(1000, tm.durationMs || 6000);
          var fill = $("explain-bar-fill");
          if (fill) fill.style.width = Math.max(0, Math.min(100, (remExp / totExp) * 100)) + "%";
          txt.textContent = Math.ceil(remExp / 1000);
          phLbl.textContent = tm.paused ? "Đang tạm dừng đọc giải thích" : "Đang hiển thị đáp án & giải thích";
          ring.className = "timer-ring";
        } else if (global.Network.readLockLeft(m) > 0) {
          var remR = global.Network.readLockLeft(m);
          var secR = Math.ceil(remR / 1000);
          txt.textContent = secR;
          arc.style.stroke = "#fbbf24";
          arc.style.strokeDashoffset = (150.8 * (1 - remR / 4000)).toFixed(1);
          phLbl.textContent = "Đọc đề (" + secR + "s) — Đang khóa thao tác";
          ring.className = "timer-ring is-lock";
          if (!localReadLocked) {
            localReadLocked = true;
          }
        } else if (tm.phaseEndAt > 0) {
          // Vừa hết 4s đọc đề -> re-render mở khóa input/chuông/Numpad!
          if (localReadLocked) {
            localReadLocked = false;
            renderGame(room, global.Network.getStatus());
          }
          var rem = Math.max(0, tm.phaseEndAt - now);
          var sec = Math.ceil(rem / 1000);
          var tot = Math.max(1000, tm.durationMs || (tm.phaseEndAt - tm.phaseStartAt) || 20000);
          txt.textContent = sec;
          arc.style.stroke = sec <= 5 ? "#ef4444" : "#38bdf8";
          arc.style.strokeDashoffset = (150.8 * (1 - rem / tot)).toFixed(1);
          phLbl.textContent = m.subPhase === "r1_shared_buzz" ? "Bấm chuông giành quyền!" :
            m.subPhase === "r4_steal_buzz" ? "Cướp điểm trong 10s!" :
              sec <= 5 ? "Nhanh lên! Sắp hết giờ!" : "Đang trả lời…";
          ring.className = "timer-ring" + (sec <= 5 ? " is-urgent" : "");
          if (sec > 0 && sec <= 5 && sec !== lastTickSec) {
            lastTickSec = sec;
            global.SoundFX.playTick();
          }
        }
      }
    }
    timerRaf = requestAnimationFrame(tick);
  }

  // ---------- Render Màn 9: Kết quả, Biểu đồ, Huy hiệu, Review & Mùa giải ----------
  function renderResults(room, status) {
    $("app").setAttribute("data-round", "results");
    var m = room.match || {};
    var rankSlots = m.rankings || [0, 1, 2, 3];
    var ranked = rankSlots.map(function (sl) { return room.seats[String(sl)]; }).filter(Boolean);
    var champ = ranked[0];
    $("results-laurel").innerHTML = global.StudioArt.laurelSvg(true);
    $("results-champ-title").textContent = champ ? ("QUÁN QUÂN: " + champ.name) : "KẾT THÚC TRẬN ĐẤU";
    $("results-champ-sub").textContent = champ ? ("Tổng điểm: " + champ.score + " • Đúng " + (champ.stats.correct || 0) + " câu") : "";

    var badgesMap = m.badges || {};
    $("results-rank-grid").innerHTML = ranked.map(function (s, idx) {
      var bList = badgesMap[s.slot] || [];
      return '<div class="rank-card rank-' + (idx + 1) + '">' +
        '<div style="font-weight:900;color:var(--accent-gold);">HẠNG ' + (idx + 1) + "</div>" +
        '<div class="avatar-circle" style="width:58px;height:58px;border-color:' + s.color + ';">' + global.StudioArt.avatarSvg(s.avatar) + "</div>" +
        '<div style="font-family:var(--font-display);font-weight:800;">' + global.MathParser.escapeHtml(s.name) + "</div>" +
        '<div class="podium-score tabular">' + s.score + "</div>" +
        '<div class="badge-list">' + bList.map(function (b) { return '<span class="award-badge">' + b + "</span>"; }).join("") + "</div>" +
        "</div>";
    }).join("");

    $("results-chart-box").innerHTML = global.StudioArt.renderScoreChart(ranked);
    $("btn-rematch").classList.toggle("hidden", !status.isHost);

    // Cập nhật Mùa giải 1 lần mỗi matchId
    var matchId = room.meta.matchId || "";
    if (matchId && matchId !== lastRecordedMatchId && status.role === "contestant") {
      lastRecordedMatchId = matchId;
      var mySeat = room.seats[String(status.mySlot)];
      if (mySeat) {
        season.matches++;
        if (champ && champ.slot === status.mySlot) season.wins++;
        season.bestScore = Math.max(season.bestScore || 0, mySeat.score || 0);
        season.totalPoints = (season.totalPoints || 0) + (mySeat.score || 0);
        season.weekPts = (season.weekPts || 0) + (mySeat.score || 0);
        season.monthPts = (season.monthPts || 0) + (mySeat.score || 0);
        season.quarterPts = (season.quarterPts || 0) + (mySeat.score || 0);
        season.history.unshift({ at: Date.now(), score: mySeat.score, rank: ranked.findIndex(function (x) { return x.slot === status.mySlot; }) + 1 });
        season.history = season.history.slice(0, 20);
        saveSeason();
      }
    }

    renderResultsMistakesTab(m.matchMistakes || []);
    if (matchId !== lastConfettiMatchId) {
      lastConfettiMatchId = matchId;
      launchConfetti();
    }
  }

  function renderResultsMistakesTab(list) {
    var box = $("results-tab-content");
    if (!list.length) {
      box.innerHTML = '<div style="color:#6ee7b7;font-weight:700;">Tuyệt đỉnh! Không ghi nhận câu sai nào trong trận này.</div>';
      return;
    }
    box.innerHTML = list.map(function (it) {
      return '<div class="mistake-card" style="margin-bottom:8px;">' +
        '<div style="font-size:0.74rem;color:var(--accent-gold);">' + global.MathParser.escapeHtml(it.round || "") + (it.byName ? " • " + global.MathParser.escapeHtml(it.byName) : "") + "</div>" +
        '<div><b>Câu:</b> ' + global.MathParser.formatMath(it.prompt) + "</div>" +
        '<div style="color:#fca5a5;">Đã trả lời: ' + global.MathParser.escapeHtml(it.userAnswer) + "</div>" +
        '<div style="color:#6ee7b7;"><b>Đáp án đúng:</b> ' + global.MathParser.formatMath(it.correctAnswer) + "</div>" +
        '<div style="color:var(--text-muted);font-size:0.8rem;">' + global.MathParser.formatMath(it.explain) + "</div>" +
        "</div>";
    }).join("");
  }

  function renderSeasonHtml() {
    var pct = Math.min(100, Math.round(((season.quarterPts || 0) / 1000) * 100));
    return '<div class="stat-grid" style="margin-bottom:10px;">' +
      '<div class="stat-box"><div class="stat-num">' + (season.weekPts || 0) + '</div><div class="stat-lbl">Điểm Tuần</div></div>' +
      '<div class="stat-box"><div class="stat-num">' + (season.monthPts || 0) + '</div><div class="stat-lbl">Điểm Tháng</div></div>' +
      '<div class="stat-box"><div class="stat-num">' + (season.quarterPts || 0) + '</div><div class="stat-lbl">Điểm Quý</div></div>' +
      '<div class="stat-box"><div class="stat-num">' + (season.wins || 0) + '</div><div class="stat-lbl">Vòng nguyệt quế (Năm)</div></div>' +
      "</div>" +
      '<div style="font-size:0.82rem;color:var(--text-muted);margin-bottom:6px;">Lộ trình Tuần → Tháng → Quý → Chung kết năm (' + pct + '% mốc Chung kết 1000đ):</div>' +
      '<div class="explain-bar-track" style="height:10px;"><div class="explain-bar-fill" style="width:' + pct + '%;background:linear-gradient(90deg,#38bdf8,#facc15);"></div></div>';
  }

  // ---------- Modal Cài đặt 5 Tab ----------
  function renderSettingsTab(tab) {
    activeSettingsTab = tab;
    document.querySelectorAll("#settings-tabs .tab-btn").forEach(function (b) {
      b.classList.toggle("active", b.dataset.tab === tab);
    });
    var body = $("settings-body");
    if (tab === "audio") {
      body.innerHTML =
        '<div class="slider-row"><span>Âm lượng Tổng</span><input id="au-master" type="range" min="0" max="100" value="' + Math.round(prefs.audio.master * 100) + '"><span id="au-master-v">' + Math.round(prefs.audio.master * 100) + '%</span></div>' +
        '<div class="slider-row"><span>Nhạc nền</span><input id="au-music" type="range" min="0" max="100" value="' + Math.round(prefs.audio.music * 100) + '"><span id="au-music-v">' + Math.round(prefs.audio.music * 100) + '%</span></div>' +
        '<div class="slider-row"><span>Hiệu ứng SFX</span><input id="au-sfx" type="range" min="0" max="100" value="' + Math.round(prefs.audio.sfx * 100) + '"><span id="au-sfx-v">' + Math.round(prefs.audio.sfx * 100) + '%</span></div>' +
        '<div class="setting-row"><label>Tiếng tích-tắc 5 giây cuối</label><input id="au-tick" type="checkbox"' + (prefs.audio.tick5s ? " checked" : "") + "></div>" +
        '<button type="button" id="btn-test-audio" class="btn btn-sm btn-primary" style="align-self:flex-start;">🔊 Nghe thử âm thanh</button>';
      ["master", "music", "sfx"].forEach(function (k) {
        $("au-" + k).addEventListener("input", function (e) {
          prefs.audio[k] = Number(e.target.value) / 100;
          $("au-" + k + "-v").textContent = e.target.value + "%";
          applyVisualPrefs(); savePrefs();
        });
      });
      $("au-tick").addEventListener("change", function (e) { prefs.audio.tick5s = e.target.checked; applyVisualPrefs(); savePrefs(); });
      $("btn-test-audio").addEventListener("click", function () { global.SoundFX.testAudio(); });
      return;
    }

    if (tab === "gfx") {
      body.innerHTML =
        '<div class="setting-row"><label>Chủ đề sân khấu</label><select id="gx-theme" class="input btn-sm">' +
        '<option value="olympia"' + (prefs.theme === "olympia" ? " selected" : "") + '>Olympia (Xanh đêm + Cyan + Vàng kim)</option>' +
        '<option value="gold"' + (prefs.theme === "gold" ? " selected" : "") + '>Hoàng Kim Chung Kết</option>' +
        '<option value="cyber"' + (prefs.theme === "cyber" ? " selected" : "") + '>Xanh Đêm / Cyber</option>' +
        "</select></div>" +
        '<div class="setting-row"><label>Mức đồ họa</label><select id="gx-qual" class="input btn-sm">' +
        '<option value="high"' + (prefs.gfx === "high" ? " selected" : "") + '>Cao (Đủ hiệu ứng)</option>' +
        '<option value="medium"' + (prefs.gfx === "medium" ? " selected" : "") + '>Vừa</option>' +
        '<option value="low"' + (prefs.gfx === "low" ? " selected" : "") + '>Thấp (Tiết kiệm pin)</option>' +
        "</select></div>" +
        '<div class="setting-row"><label>Giảm chuyển động</label><input id="gx-rm" type="checkbox"' + (prefs.reducedMotion ? " checked" : "") + "></div>" +
        '<div class="setting-row"><label>Độ tương phản cao</label><input id="gx-hc" type="checkbox"' + (prefs.highContrast ? " checked" : "") + "></div>";
      $("gx-theme").addEventListener("change", function (e) { prefs.theme = e.target.value; applyVisualPrefs(); savePrefs(); });
      $("gx-qual").addEventListener("change", function (e) { prefs.gfx = e.target.value; applyVisualPrefs(); savePrefs(); });
      $("gx-rm").addEventListener("change", function (e) { prefs.reducedMotion = e.target.checked; applyVisualPrefs(); savePrefs(); });
      $("gx-hc").addEventListener("change", function (e) { prefs.highContrast = e.target.checked; applyVisualPrefs(); savePrefs(); });
      return;
    }

    if (tab === "ctrl") {
      body.innerHTML =
        '<div class="setting-row"><label>Cỡ chữ hiển thị</label><select id="ct-font" class="input btn-sm">' +
        '<option value="sm"' + (prefs.font === "sm" ? " selected" : "") + '>Nhỏ</option>' +
        '<option value="md"' + (prefs.font === "md" ? " selected" : "") + '>Vừa</option>' +
        '<option value="lg"' + (prefs.font === "lg" ? " selected" : "") + '>Lớn</option>' +
        "</select></div>" +
        '<div class="setting-row"><label>Vị trí nút Chuông</label><select id="ct-bell" class="input btn-sm">' +
        '<option value="left"' + (prefs.bellPos === "left" ? " selected" : "") + '>Trái</option>' +
        '<option value="center"' + (prefs.bellPos === "center" ? " selected" : "") + '>Giữa</option>' +
        '<option value="right"' + (prefs.bellPos === "right" ? " selected" : "") + '>Phải</option>' +
        "</select></div>" +
        '<div class="setting-row"><label>Rung phản hồi (Haptics)</label><input id="ct-hap" type="checkbox"' + (prefs.audio.haptics ? " checked" : "") + "></div>" +
        '<div class="setting-row"><label>Cộng giờ thủ công</label><select id="ct-bonus" class="input btn-sm">' +
        [0, 2, 3, 5, 8, 10].map(function (v) { return '<option value="' + v + '"' + (Number(prefs.roomDefaults.bonusSec) === v ? " selected" : "") + ">+" + v + "s</option>"; }).join("") +
        "</select></div>" +
        '<div class="setting-row"><label>Tự cộng giờ thông minh (+2s Khó / +4s Siêu Khó)</label><input id="ct-smart" type="checkbox"' + (prefs.roomDefaults.smartBonus ? " checked" : "") + "></div>";
      $("ct-font").addEventListener("change", function (e) { prefs.font = e.target.value; applyVisualPrefs(); savePrefs(); });
      $("ct-bell").addEventListener("change", function (e) { prefs.bellPos = e.target.value; applyVisualPrefs(); savePrefs(); });
      $("ct-hap").addEventListener("change", function (e) { prefs.audio.haptics = e.target.checked; applyVisualPrefs(); savePrefs(); });
      $("ct-bonus").addEventListener("change", function (e) { prefs.roomDefaults.bonusSec = Number(e.target.value); savePrefs(); });
      $("ct-smart").addEventListener("change", function (e) { prefs.roomDefaults.smartBonus = e.target.checked; savePrefs(); });
      return;
    }

    if (tab === "rules") {
      var cd = global.QuestionEngine.normalizeCustomDist(prefs.roomDefaults.customDist);
      var pg = global.QuestionEngine.getProgressStats();
      var sRows = Object.keys(global.StudioArt.SUBJECT_META).map(function (k) {
        var meta = global.StudioArt.SUBJECT_META[k];
        var st = pg.bySubject[k] || { total: 0, seen: 0 };
        var p = st.total ? Math.round((st.seen * 100) / st.total) : 0;
        return "<tr><td>" + meta.icon + " " + meta.name + "</td><td>" + st.seen + "</td><td>" + st.total + "</td><td><b>" + p + "%</b></td></tr>";
      }).join("");
      var gRows = Object.keys(pg.byGrade).map(function (gk) {
        var gst = pg.byGrade[gk];
        var p = gst.total ? Math.round((gst.seen * 100) / gst.total) : 0;
        return "<tr><td>Khối " + gk + "</td><td>" + gst.seen + "</td><td>" + gst.total + "</td><td><b>" + p + "%</b></td></tr>";
      }).join("");

      body.innerHTML =
        '<strong>Tùy chỉnh % 4 cấp độ khó (Tự chuẩn hóa tổng = 100%):</strong>' +
        ["easy", "medium", "hard", "master"].map(function (t) {
          var lb = { easy: "🟢 Dễ", medium: "🔵 Vừa", hard: "🟠 Khó", master: "🔴 Siêu Khó" }[t];
          return '<div class="slider-row"><span>' + lb + '</span><input class="js-cd-slider" data-tier="' + t + '" type="range" min="0" max="100" value="' + cd[t] + '"><span id="cd-val-' + t + '">' + cd[t] + "%</span></div>";
        }).join("") +
        '<div style="font-size:0.78rem;color:var(--text-dim);">Chế độ phân bố “Tùy chỉnh %” sẽ bốc đề đúng tỉ lệ trên.</div>' +
        '<strong style="margin-top:6px;">% Câu hỏi đã mở (Chống lặp Shuffle Bag):</strong>' +
        '<table class="progress-table"><thead><tr><th>Môn / Khối</th><th>Đã mở</th><th>Tổng</th><th>Tỉ lệ</th></tr></thead><tbody>' + sRows + gRows + "</tbody></table>" +
        '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
        '<button type="button" id="btn-set-packs" class="btn btn-sm btn-primary">Mở Quản lý 20 gói đề</button>' +
        '<button type="button" id="btn-reset-seen" class="btn btn-sm btn-danger">Đặt lại lịch sử chống lặp</button>' +
        "</div>";

      document.querySelectorAll(".js-cd-slider").forEach(function (sl) {
        sl.addEventListener("input", function () {
          prefs.roomDefaults.customDist[sl.dataset.tier] = Number(sl.value);
          var n = global.QuestionEngine.normalizeCustomDist(prefs.roomDefaults.customDist);
          ["easy", "medium", "hard", "master"].forEach(function (t) {
            $("cd-val-" + t).textContent = n[t] + "%";
          });
          savePrefs();
        });
      });
      $("btn-set-packs").addEventListener("click", function () { closeAllModals(); renderPacksModal(); openModal("modal-packs"); });
      $("btn-reset-seen").addEventListener("click", function () {
        global.QuestionEngine.resetAllSeen();
        toast("Đã đặt lại lịch sử chống lặp!", "ok");
        renderSettingsTab("rules");
      });
      return;
    }

    // Tab 5: Hồ sơ, Sao lưu JSON, Firebase & PWA
    var eff = global.GAME_CONFIG.getEffectiveFirebaseConfig();
    var cfgText = eff.config ? JSON.stringify(eff.config, null, 2) : "";
    body.innerHTML =
      '<div class="setting-row"><label>Tên thí sinh</label><input id="pf-name" class="input" maxlength="18" value="' + global.MathParser.escapeHtml(prefs.name) + '"></div>' +
      '<div class="setting-row"><label>Lớp</label><input id="pf-class" class="input" maxlength="12" value="' + global.MathParser.escapeHtml(prefs.className) + '"></div>' +
      '<label style="font-size:0.82rem;font-weight:700;">Avatar SVG:</label>' +
      '<div class="avatar-picker" id="pf-avatar-picker">' +
      global.StudioArt.AVATARS.map(function (_, i) {
        return '<button type="button" class="avatar-opt' + (prefs.avatar === i ? " selected" : "") + '" data-av="' + i + '">' + global.StudioArt.avatarSvg(i) + "</button>";
      }).join("") + "</div>" +
      '<label style="font-size:0.82rem;font-weight:700;">Màu viền bục thí sinh:</label>' +
      '<div class="color-picker">' +
      ["#38bdf8", "#f472b6", "#34d399", "#fbbf24", "#a78bfa", "#fb7185", "#22d3ee", "#f97316"].map(function (c) {
        return '<button type="button" class="color-swatch' + (prefs.color === c ? " selected" : "") + '" data-col="' + c + '" style="background:' + c + ';"></button>';
      }).join("") + "</div>" +
      '<hr style="border:none;border-top:1px solid var(--border-subtle);width:100%;">' +
      '<strong>Sao lưu / Khôi phục tiến độ Mùa giải (.json):</strong>' +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
      '<button type="button" id="btn-export-backup" class="btn btn-sm btn-ghost">⬇ Xuất file .json</button>' +
      '<label class="btn btn-sm btn-ghost" style="cursor:pointer;">⬆ Nhập sao lưu<input id="input-import-backup" type="file" accept=".json" hidden></label>' +
      "</div>" +
      '<hr style="border:none;border-top:1px solid var(--border-subtle);width:100%;">' +
      '<strong>Cấu hình Firebase Online (Gói Spark MIỄN PHÍ — xem <code>FIREBASE_SETUP_GUIDE.md</code>):</strong>' +
      '<div style="font-size:0.78rem;color:var(--text-muted);">Khuyên dùng: chủ game dán 1 lần vào file <code>config.js</code> trên GitHub để bạn bè bấm link/QR vào thẳng luôn. Ô dưới dùng để test nhanh trên máy này:</div>' +
      '<textarea id="pf-fb-cfg" class="input" rows="5" placeholder=\'{"apiKey":"...","databaseURL":"https://...firebasedatabase.app","projectId":"..."}\'>' + global.MathParser.escapeHtml(cfgText) + "</textarea>" +
      '<div style="display:flex;gap:8px;flex-wrap:wrap;">' +
      '<button type="button" id="btn-save-fb" class="btn btn-sm btn-emerald">Lưu cấu hình thử trên máy</button>' +
      '<button type="button" id="btn-clear-fb" class="btn btn-sm btn-ghost">Xóa bản dán tạm</button>' +
      "</div>" +
      '<div style="font-size:0.76rem;color:var(--text-dim);">📲 <b>Cài app ra màn hình chính:</b> iPhone (Safari) → nút Chia sẻ → <i>Thêm vào MH chính</i>. Android (Chrome) → menu ⋮ → <i>Cài đặt ứng dụng</i>.</div>';

    $("pf-name").addEventListener("input", function (e) { prefs.name = e.target.value.slice(0, 18) || "THÍ SINH"; savePrefs(); refreshHubStats(); });
    $("pf-class").addEventListener("input", function (e) { prefs.className = e.target.value.slice(0, 12); savePrefs(); refreshHubStats(); });
    body.querySelectorAll(".avatar-opt").forEach(function (b) {
      b.addEventListener("click", function () { prefs.avatar = Number(b.dataset.av); savePrefs(); renderSettingsTab("profile"); refreshHubStats(); });
    });
    body.querySelectorAll(".color-swatch").forEach(function (b) {
      b.addEventListener("click", function () { prefs.color = b.dataset.col; savePrefs(); renderSettingsTab("profile"); });
    });
    $("btn-export-backup").addEventListener("click", function () {
      var blob = new Blob([JSON.stringify({ prefs: prefs, season: season, mistakes: global.QuestionEngine.getMistakes() }, null, 2)], { type: "application/json" });
      var a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = "nguyet-que-10-backup.json";
      a.click();
    });
    $("input-import-backup").addEventListener("change", function (e) {
      var file = e.target.files[0];
      if (!file) return;
      file.text().then(function (txt) {
        var obj = JSON.parse(txt);
        if (obj.prefs) { prefs = Object.assign(prefs, obj.prefs); savePrefs(); applyVisualPrefs(); }
        if (obj.season) { season = Object.assign(season, obj.season); saveSeason(); }
        toast("Đã khôi phục sao lưu!", "ok");
        refreshHubStats();
      }).catch(function () { toast("File sao lưu không hợp lệ!", "err"); });
    });
    $("btn-save-fb").addEventListener("click", function () {
      try {
        var obj = JSON.parse($("pf-fb-cfg").value);
        global.GAME_CONFIG.saveLocalOverride(obj);
        refreshModeBadges();
        toast("Đã lưu cấu hình Firebase cục bộ!", "ok");
      } catch (err) {
        toast("Lỗi JSON/Firebase: " + err.message, "err");
      }
    });
    $("btn-clear-fb").addEventListener("click", function () {
      global.GAME_CONFIG.clearLocalOverride();
      refreshModeBadges();
      renderSettingsTab("profile");
      toast("Đã xóa cấu hình tạm.");
    });
  }

  // ---------- Modal Quản lý 20 gói đề ----------
  function renderPacksModal() {
    if (!prefs.roomDefaults.packs) prefs.roomDefaults.packs = global.QuestionEngine.defaultPacksConfig();
    var pCfg = prefs.roomDefaults.packs;
    var body = $("packs-body");
    var html = "";
    ["A", "B", "C", "D"].forEach(function (grp) {
      var items = global.QuestionEngine.PACK_META.filter(function (p) { return p.group === grp; });
      html += '<div class="pack-group-card">' +
        '<div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;">' +
        '<strong>' + global.QuestionEngine.GROUP_TITLES[grp] + "</strong>" +
        '<div style="display:flex;gap:6px;">' +
        '<button type="button" class="btn btn-sm btn-ghost js-grp-all" data-grp="' + grp + '" data-on="1">Bật hết</button>' +
        '<button type="button" class="btn btn-sm btn-ghost js-grp-all" data-grp="' + grp + '" data-on="0">Tắt hết</button>' +
        "</div></div>" +
        items.map(function (pm) {
          var cur = pCfg[pm.id] || { enabled: pm.defaultOn, tierOverride: "room" };
          return '<div class="pack-item">' +
            '<input type="checkbox" class="js-pk-toggle" data-id="' + pm.id + '"' + (cur.enabled ? " checked" : "") + ">" +
            "<span>" + pm.name + "</span>" +
            '<select class="input btn-sm js-pk-tier" data-id="' + pm.id + '">' +
            '<option value="room"' + (cur.tierOverride === "room" ? " selected" : "") + '>Theo phòng</option>' +
            '<option value="easy"' + (cur.tierOverride === "easy" ? " selected" : "") + '>Dễ</option>' +
            '<option value="medium"' + (cur.tierOverride === "medium" ? " selected" : "") + '>Vừa</option>' +
            '<option value="hard"' + (cur.tierOverride === "hard" ? " selected" : "") + '>Khó</option>' +
            '<option value="master"' + (cur.tierOverride === "master" ? " selected" : "") + '>Siêu Khó</option>' +
            "</select></div>";
        }).join("") + "</div>";
    });
    var customCnt = global.QuestionEngine.getCustomCount();
    if (customCnt > 0) {
      html += '<div style="font-size:0.82rem;color:#6ee7b7;">Đã nạp thêm ' + customCnt + " câu hỏi từ file .json riêng.</div>";
    }
    body.innerHTML = html;

    function syncToRoom() {
      savePrefs();
      if (global.Network.getRoom() && global.Network.getStatus().isHost) {
        global.Network.updateSettings(effectiveRoomSettings());
      }
    }
    body.querySelectorAll(".js-pk-toggle").forEach(function (ck) {
      ck.addEventListener("change", function () { pCfg[ck.dataset.id].enabled = ck.checked; syncToRoom(); });
    });
    body.querySelectorAll(".js-pk-tier").forEach(function (sel) {
      sel.addEventListener("change", function () { pCfg[sel.dataset.id].tierOverride = sel.value; syncToRoom(); });
    });
    body.querySelectorAll(".js-grp-all").forEach(function (btn) {
      btn.addEventListener("click", function () {
        var on = btn.dataset.on === "1";
        global.QuestionEngine.PACK_META.filter(function (p) { return p.group === btn.dataset.grp; }).forEach(function (pm) {
          pCfg[pm.id].enabled = on;
        });
        syncToRoom();
        renderPacksModal();
      });
    });
  }

  // ---------- Modal Vào phòng qua link / mã ----------
  function openJoinModal(code, mode, preferSpectator) {
    joinPending = { code: code, mode: mode };
    $("join-modal-code").textContent = code;
    $("join-name-input").value = prefs.name;
    $("join-as-spectator").checked = !!preferSpectator;
    $("join-modal-error").textContent = "";

    var fbOk = global.GAME_CONFIG.isFirebaseConfigured();
    var mInfo = $("join-modal-mode-info");
    if (mode === "local_bc") {
      mInfo.className = "mode-pill local_bc";
      mInfo.textContent = "Chế độ: Nhiều tab cùng máy (BroadcastChannel)";
    } else if (fbOk) {
      mInfo.className = "mode-pill firebase";
      mInfo.textContent = "Chế độ: Online thật qua Firebase (Không cần nhập config!)";
    } else {
      mInfo.className = "mode-pill warn";
      mInfo.textContent = "Chưa cấu hình Firebase — sẽ thử tìm phòng Nội bộ cùng máy";
    }

    var pk = $("join-avatar-picker");
    pk.innerHTML = global.StudioArt.AVATARS.map(function (_, i) {
      return '<button type="button" class="avatar-opt' + (prefs.avatar === i ? " selected" : "") + '" data-av="' + i + '">' + global.StudioArt.avatarSvg(i) + "</button>";
    }).join("");
    pk.querySelectorAll(".avatar-opt").forEach(function (b) {
      b.addEventListener("click", function () {
        prefs.avatar = Number(b.dataset.av);
        savePrefs();
        pk.querySelectorAll(".avatar-opt").forEach(function (x) { x.classList.toggle("selected", x === b); });
      });
    });
    openModal("modal-join");
  }

  // ---------- Đồng bộ State từ Network ----------
  function onNetworkState(room, status) {
    var st = (room && room.meta && room.meta.status) || "lobby";
    if (global.Network.getStatus().isHost) {
      global.GameEngine.checkRemoteBuzzWinner();
      global.GameEngine.checkAllAnsweredFromState();
    }
    if (st === "lobby") {
      if (activeScreen !== "lobby") showScreen("lobby");
      renderLobby(room, status);
    } else if (st === "intro") {
      if (activeScreen !== "intro") showScreen("intro");
      renderIntro(room);
    } else if (st === "playing") {
      if (activeScreen !== "game") showScreen("game");
      renderGame(room, status);
    } else if (st === "results") {
      if (activeScreen !== "results") showScreen("results");
      renderResults(room, status);
    }
  }

  // ---------- Khởi động & gắn sự kiện ----------
  function bindEvents() {
    document.addEventListener("visibilitychange", function () {
      $("app").classList.toggle("tab-hidden", document.hidden);
    });

    // Phím tắt 1-2-3-4 cho MCQ / TF và Space để bấm chuông trên PC
    document.addEventListener("keydown", function (e) {
      if (activeScreen !== "game") return;
      var tag = (e.target && e.target.tagName) || "";
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (["1", "2", "3", "4"].indexOf(e.key) !== -1) {
        var idx = Number(e.key) - 1;
        var optBtn = document.querySelector('.opt-btn[data-opt="' + idx + '"]');
        if (optBtn && !optBtn.disabled) optBtn.click();
      } else if (e.code === "Space") {
        var bell = $("btn-bell");
        if (bell && !bell.disabled) { e.preventDefault(); bell.click(); }
      }
    });

    $("btn-enter-studio").addEventListener("click", function () {
      global.SoundFX.unlock();
      global.SoundFX.playIntro();
      // Kiểm tra link mời ?room=XXXXX trước
      var inv = global.Network.parseInviteParams();
      if (inv) {
        showScreen("hub");
        openJoinModal(inv.roomCode, inv.mode, false);
        return;
      }
      // Kiểm tra F5 reconnect phiên đang dở
      var saved = global.Network.readSession();
      if (saved && saved.roomCode && (saved.mode === "local_bc" || global.GAME_CONFIG.isFirebaseConfigured())) {
        global.Network.joinRoom(saved.roomCode, saved.mode, myProfile(), saved.role === "spectator")
          .then(function () { toast("Đã nối lại phòng " + saved.roomCode + "!", "ok"); })
          .catch(function () { showScreen("hub"); });
        return;
      }
      showScreen("hub");
    });

    // 3 chế độ chơi trung thực trên Hub
    $("btn-mode-solo").addEventListener("click", function () {
      global.Network.createRoom("offline", myProfile(), effectiveRoomSettings())
        .then(function () { showScreen("lobby"); })
        .catch(function (err) { toast(err.message, "err"); });
    });

    $("btn-mode-local").addEventListener("click", function () {
      global.Network.createRoom("local_bc", myProfile(), effectiveRoomSettings())
        .then(function (r) { toast("Đã mở phòng nội bộ " + r.roomCode + " (BroadcastChannel)", "ok"); showScreen("lobby"); })
        .catch(function (err) { toast(err.message, "err"); });
    });

    $("btn-mode-online").addEventListener("click", function () {
      if (!global.GAME_CONFIG.isFirebaseConfigured()) {
        toast("Chưa cấu hình Firebase! Hãy mở Cài đặt → Hồ sơ & Online hoặc xem FIREBASE_SETUP_GUIDE.md.", "warn");
        renderSettingsTab("profile");
        openModal("modal-settings");
        return;
      }
      toast("Đang tạo phòng Online trên Firebase…");
      global.Network.createRoom("firebase", myProfile(), effectiveRoomSettings())
        .then(function (r) { toast("Đã tạo phòng Online " + r.roomCode + "!", "ok"); showScreen("lobby"); })
        .catch(function (err) { toast("Không tạo được phòng Online: " + err.message, "err"); });
    });

    document.querySelectorAll("#hub-diff-row .chip-diff").forEach(function (btn) {
      btn.addEventListener("click", function () {
        prefs.roomDefaults.difficulty = btn.dataset.diff;
        savePrefs(); refreshHubStats();
      });
    });

    $("btn-hub-join").addEventListener("click", function () {
      var c = $("hub-join-code").value.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "");
      if (c.length !== 5) { toast("Nhập đúng mã phòng 5 ký tự (không chứa 0, O, 1, I).", "warn"); return; }
      openJoinModal(c, "auto", false);
    });
    $("btn-hub-spectate").addEventListener("click", function () {
      var c = $("hub-join-code").value.toUpperCase().replace(/[^A-HJ-NP-Z2-9]/g, "");
      if (c.length !== 5) { toast("Nhập mã phòng 5 ký tự để vào xem!", "warn"); return; }
      openJoinModal(c, "auto", true);
    });

    $("btn-join-confirm").addEventListener("click", function () {
      if (!joinPending) return;
      var nm = $("join-name-input").value.trim().slice(0, 18) || "THÍ SINH";
      prefs.name = nm; savePrefs();
      var spec = $("join-as-spectator").checked;
      $("btn-join-confirm").disabled = true;
      global.Network.joinRoom(joinPending.code, joinPending.mode, myProfile(), spec)
        .then(function (res) {
          closeAllModals();
          if (res.role === "spectator") toast("Phòng đã đủ 4 thí sinh — bạn vào ghế Khán giả!", "warn");
          else toast("Đã vào phòng " + res.roomCode + "!", "ok");
        })
        .catch(function (err) { $("join-modal-error").textContent = err.message; })
        .finally(function () { $("btn-join-confirm").disabled = false; });
    });

    // Lobby controls
    $("btn-lobby-back").addEventListener("click", function () {
      global.GameEngine.stopAll();
      global.Network.leaveRoom();
      showScreen("hub");
    });
    $("btn-copy-link").addEventListener("click", function () {
      var url = $("lobby-invite-url").textContent;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(url).then(function () { toast("Đã copy link mời!", "ok"); });
      } else {
        toast("Hãy bôi đen link phía trên để copy.", "warn");
      }
    });
    $("btn-copy-code").addEventListener("click", function () {
      var c = $("lobby-room-code").textContent;
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(c).then(function () { toast("Đã copy mã " + c, "ok"); });
      }
    });

    function pushLobbySetting(k, val) {
      prefs.roomDefaults[k] = val;
      savePrefs();
      if (global.Network.getStatus().isHost) {
        global.Network.updateSettings(effectiveRoomSettings());
      }
    }
    $("lb-diff").addEventListener("change", function (e) { pushLobbySetting("difficulty", e.target.value); });
    $("lb-dist").addEventListener("change", function (e) { pushLobbySetting("distMode", e.target.value); });
    $("lb-scope").addEventListener("change", function (e) { pushLobbySetting("scopeMixer", e.target.value); });
    $("lb-preset").addEventListener("change", function (e) { pushLobbySetting("rulePreset", e.target.value); });
    $("lb-length").addEventListener("change", function (e) { pushLobbySetting("matchLength", e.target.value); });
    $("lb-bonus").addEventListener("change", function (e) { pushLobbySetting("bonusSec", Number(e.target.value)); });
    $("lb-smart").addEventListener("change", function (e) { pushLobbySetting("smartBonus", e.target.checked); });
    $("lb-advisory").addEventListener("change", function (e) { pushLobbySetting("advisoryEnabled", e.target.checked); });
    $("lb-vcnv").addEventListener("change", function (e) { pushLobbySetting("vcnvTopicId", e.target.value); });
    $("btn-lobby-packs").addEventListener("click", function () { renderPacksModal(); openModal("modal-packs"); });

    $("btn-lobby-ready").addEventListener("click", function () {
      var r = global.Network.getRoom();
      var s = r && r.seats[String(global.Network.getStatus().mySlot)];
      global.Network.setReady(!(s && s.ready));
    });
    $("btn-lobby-start").addEventListener("click", function () {
      global.SoundFX.unlock();
      global.GameEngine.startMatch();
    });

    // Game Stage controls
    $("btn-game-exit").addEventListener("click", function () {
      global.GameEngine.stopAll();
      global.Network.leaveRoom();
      showScreen("hub");
    });

    $("btn-bell").addEventListener("click", function () {
      if ($("btn-bell").disabled || localReadLocked) return;
      global.GameEngine.pressBuzz().then(function (res) {
        if (res.won) {
          localBuzzFeedback = "Bạn nhanh nhất!";
          toast("🔔 Bạn đã giành quyền trả lời!", "ok");
        } else if (res.winner && res.deltaMs !== null) {
          localBuzzFeedback = "Chậm +" + res.deltaMs + " ms";
          toast("Chậm hơn " + res.winner.name + " +" + res.deltaMs + " ms", "warn");
        }
        if (global.Network.getRoom()) renderGame(global.Network.getRoom(), global.Network.getStatus());
      });
    });

    $("btn-life-plus10").addEventListener("click", function () {
      var res = global.GameEngine.useLifeline("plus10");
      if (res.ok) toast("Đã cộng +10s nháp!", "ok");
      else if (res.msg) toast(res.msg, "warn");
    });
    $("btn-life-5050").addEventListener("click", function () {
      var res = global.GameEngine.useLifeline("5050");
      if (res.ok) {
        if (res.eliminated) localEliminated = res.eliminated;
        toast("Đã loại bỏ 2 đáp án sai (50/50)!", "ok");
        if (global.Network.getRoom()) renderGame(global.Network.getRoom(), global.Network.getStatus());
      } else if (res.msg) toast(res.msg, "warn");
    });

    // VCNV Keyword submit (có Transaction tranh chuông trước khi chốt!)
    $("btn-vcnv-kw-submit").addEventListener("click", function () {
      var txt = $("vcnv-kw-input").value.trim();
      if (!txt) return;
      closeAllModals();
      var r = global.Network.getRoom();
      var bk = "vcnv_kw_" + ((r && r.match && r.match.vcnv && r.match.vcnv.currentRow) || 0) + "_" + ((r && r.seats && r.seats[String(global.Network.getStatus().mySlot)] && r.seats[String(global.Network.getStatus().mySlot)].vcnvGuessesLeft) || 2);
      var mySeat = r && r.seats[String(global.Network.getStatus().mySlot)];
      if (!mySeat) return;
      global.Network.attemptBuzz(bk, { slot: mySeat.slot, name: mySeat.name }).then(function (res) {
        if (res.won || global.Network.getStatus().mode === "offline") {
          global.GameEngine.guessVcnvKeyword(txt);
        } else if (res.winner) {
          toast("Chậm hơn " + res.winner.name + " +" + (res.deltaMs || 0) + " ms", "warn");
        }
      });
    });

    // Results screen
    $("btn-rematch").addEventListener("click", function () {
      global.GameEngine.stopAll();
      global.Network.requestRematch();
    });
    $("btn-results-home").addEventListener("click", function () {
      global.GameEngine.stopAll();
      global.Network.leaveRoom();
      showScreen("hub");
    });
    $("res-tab-mistakes").addEventListener("click", function () {
      $("res-tab-mistakes").classList.add("active");
      $("res-tab-season").classList.remove("active");
      var r = global.Network.getRoom();
      renderResultsMistakesTab((r && r.match && r.match.matchMistakes) || []);
    });
    $("res-tab-season").addEventListener("click", function () {
      $("res-tab-season").classList.add("active");
      $("res-tab-mistakes").classList.remove("active");
      $("results-tab-content").innerHTML = renderSeasonHtml();
    });

    // Modals
    document.querySelectorAll(".js-open-settings").forEach(function (b) {
      b.addEventListener("click", function () {
        renderSettingsTab(b.dataset.tab || activeSettingsTab || "audio");
        openModal("modal-settings");
      });
    });
    document.querySelectorAll("#settings-tabs .tab-btn").forEach(function (b) {
      b.addEventListener("click", function () { renderSettingsTab(b.dataset.tab); });
    });
    $("btn-open-packs").addEventListener("click", function () { renderPacksModal(); openModal("modal-packs"); });
    $("input-import-pack").addEventListener("change", function (e) {
      var file = e.target.files[0];
      if (!file) return;
      file.text().then(function (txt) {
        var n = global.QuestionEngine.importCustomJson(txt);
        toast("Đã nhập thành công " + n + " câu hỏi riêng!", "ok");
        renderPacksModal(); refreshHubStats();
      }).catch(function (err) { toast("Lỗi file JSON: " + err.message, "err"); });
    });
    $("btn-open-mistakes").addEventListener("click", function () {
      var list = global.QuestionEngine.getMistakes();
      $("mistakes-body").innerHTML = list.length
        ? list.slice(0, 60).map(function (it) {
          return '<div class="mistake-card"><div style="font-size:0.74rem;color:var(--accent-gold);">' +
            global.MathParser.escapeHtml(it.round + " • " + it.grade) + "</div>" +
            '<div><b>' + global.MathParser.formatMath(it.prompt) + "</b></div>" +
            '<div style="color:#fca5a5;">Đã trả lời: ' + global.MathParser.escapeHtml(it.userAnswer) + "</div>" +
            '<div style="color:#6ee7b7;">Đáp án đúng: ' + global.MathParser.formatMath(it.correctAnswer) + "</div>" +
            '<div style="font-size:0.8rem;color:var(--text-muted);">' + global.MathParser.formatMath(it.explain) + "</div></div>";
        }).join("")
        : '<div style="color:var(--text-muted);">Chưa có câu sai nào được lưu.</div>';
      openModal("modal-mistakes");
    });
    $("btn-clear-mistakes").addEventListener("click", function () {
      global.QuestionEngine.clearMistakes();
      $("mistakes-body").innerHTML = '<div style="color:var(--text-muted);">Đã xóa toàn bộ Sổ tay câu sai.</div>';
    });
    $("btn-open-season").addEventListener("click", function () {
      $("season-body").innerHTML = renderSeasonHtml();
      openModal("modal-season");
    });
    document.querySelectorAll(".js-close-modal").forEach(function (b) {
      b.addEventListener("click", closeAllModals);
    });
    document.querySelectorAll(".modal-backdrop").forEach(function (m) {
      m.addEventListener("click", function (e) { if (e.target === m) closeAllModals(); });
    });
  }

  function registerServiceWorker() {
    if ("serviceWorker" in navigator && (location.protocol === "https:" || location.hostname === "localhost" || location.hostname === "127.0.0.1")) {
      navigator.serviceWorker.register("./service-worker.js").catch(function () {});
    }
  }

  function boot() {
    applyVisualPrefs();
    $("splash-laurel").innerHTML = global.StudioArt.laurelSvg(true);
    $("hub-mini-logo").innerHTML = global.StudioArt.laurelSvg(false);
    buildEmojiBar("lobby-emoji-bar");
    buildEmojiBar("stage-emoji-bar");
    bindEvents();

    global.Network.setListeners({
      onState: onNetworkState,
      onReaction: spawnFloatingEmoji,
      onAction: global.GameEngine.onRemoteAction,
      onHostChange: function (isH) {
        if (isH) toast("Bạn đã nhận quyền Chủ phòng (Host Migration)!", "ok");
      },
      onConnection: function (ok) {
        if (!ok) toast("Đang mất kết nối mạng — tự động nối lại…", "warn");
      }
    });

    global.QuestionEngine.loadAllData()
      .then(function () {
        refreshModeBadges();
        refreshHubStats();
        registerServiceWorker();
      })
      .catch(function (err) {
        $("splash-mode-status").textContent = "Lỗi tải kho đề: " + err.message;
        $("splash-mode-status").className = "mode-pill warn";
      });

    startTimerLoop();
  }

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", boot);
  else boot();
})(window);
