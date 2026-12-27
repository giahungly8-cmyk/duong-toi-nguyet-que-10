/**
 * ============================================================================
 *  CẤU HÌNH TẬP TRUNG — ĐƯỜNG TỚI NGUYỆT QUẾ 10
 * ============================================================================
 *  CHỈ CHỦ GAME CẦN SỬA FILE NÀY 1 LẦN DUY NHẤT (xem hướng dẫn 5 phút trong
 *  file FIREBASE_SETUP_GUIDE.md).
 *
 *  Bạn bè bấm link mời (?room=XXXXX) hoặc quét mã QR là vào thẳng phòng,
 *  KHÔNG bao giờ phải tự nhập cấu hình này!
 *
 *  LƯU Ý: Khi apiKey / databaseURL / projectId còn để trống (""), game sẽ
 *  trung thực hiển thị trạng thái "Offline / Nội bộ (Chưa cấu hình Firebase)"
 *  và cho phép chơi ngay với 3 Bot AI hoặc thử nhiều tab qua BroadcastChannel.
 */
(function (global) {
  "use strict";

  var FIREBASE_STORAGE_OVERRIDE_KEY = "dtnq10_firebase_override_v1";

  var GAME_CONFIG = {
    APP_NAME: "Đường Tới Nguyệt Quế 10",
    APP_VERSION: "1.0.0",

    // --- THAY 7 DÒNG DƯỚI ĐÂY BẰNG firebaseConfig CỦA BẠN (Gói Spark MIỄN PHÍ) ---
    firebase: {
      apiKey: "AIzaSyCNwSYBckOFrP9fpRnaVsr4qtKK9Zx23QU",
      authDomain: "duonglendinholympia10.firebaseapp.com",
      databaseURL: "https://duonglendinholympia10-default-rtdb.asia-southeast1.firebasedatabase.app",
      projectId: "duonglendinholympia10",
      storageBucket: "duonglendinholympia10.firebasestorage.app",
      messagingSenderId: "965414793880",
      appId: "1:965414793880:web:047b79b932cb54c15356ed"
    },

    // Phiên bản Firebase JS SDK compat tải lười (chỉ tải khi đã cấu hình Firebase)
    firebaseSdkVersion: "10.12.2",

    // Các hằng số phòng chơi (khớp chặt với firebase.rules.json)
    ROOM_ALPHABET: "ABCDEFGHJKLMNPQRSTUVWXYZ23456789", // Loại bỏ 0, O, 1, I tránh nhầm
    ROOM_CODE_LENGTH: 5,
    MAX_SEATS: 4,
    READ_LOCK_MS: 4000,            // 4 giây đệm đọc đề — khóa toàn bộ tương tác
    EXPLAIN_MIN_MS: 6000,          // Khung đỏ giải thích tối thiểu 6 giây
    REACTION_COOLDOWN_MS: 2000,    // Giới hạn emoji 2 giây/lần (cả client lẫn server)
    HOST_FAILOVER_MS: 8000,        // Tự động chuyển quyền Host nếu mất mạng > 8s
    DISCONNECT_BOT_PROMPT_MS: 15000, // Gợi ý cho Bot thế chỗ tạm sau 15s mất kết nối
    SESSION_TTL_MS: 2 * 60 * 60 * 1000, // Giữ thông tin reconnect 2 giờ
    REACTIONS: [
      { id: "fire", emoji: "🔥", label: "Cháy quá!" },
      { id: "clap", emoji: "👏", label: "Đỉnh!" },
      { id: "laugh", emoji: "😂", label: "Cười xỉu!" },
      { id: "shock", emoji: "😱", label: "Hú hồn!" },
      { id: "target", emoji: "🎯", label: "Chuẩn bài!" }
    ]
  };

  function isValidFirebaseObj(cfg) {
    if (!cfg || typeof cfg !== "object") return false;
    var apiKey = String(cfg.apiKey || "").trim();
    var dbUrl = String(cfg.databaseURL || "").trim();
    var projectId = String(cfg.projectId || "").trim();
    if (!apiKey || !dbUrl || !projectId) return false;
    // Chặn các chuỗi mẫu placeholder phổ biến
    var badTokens = ["YOUR_", "PASTE_", "EXAMPLE", "REPLACE_", "xxx", "CHANGE_ME"];
    var combined = (apiKey + " " + dbUrl + " " + projectId).toUpperCase();
    for (var i = 0; i < badTokens.length; i++) {
      if (combined.indexOf(badTokens[i].toUpperCase()) !== -1) return false;
    }
    if (!/^https:\/\/[a-z0-9.-]+(\.firebaseio\.com|\.firebasedatabase\.app)\/?$/i.test(dbUrl)) {
      return false;
    }
    return true;
  }

  function readLocalOverride() {
    try {
      var raw = global.localStorage && global.localStorage.getItem(FIREBASE_STORAGE_OVERRIDE_KEY);
      if (!raw) return null;
      var parsed = JSON.parse(raw);
      return isValidFirebaseObj(parsed) ? parsed : null;
    } catch (_) {
      return null;
    }
  }

  function saveLocalOverride(cfg) {
    if (!isValidFirebaseObj(cfg)) {
      throw new Error("Cấu hình Firebase không hợp lệ (cần apiKey, databaseURL https://...firebasedatabase.app và projectId).");
    }
    global.localStorage.setItem(FIREBASE_STORAGE_OVERRIDE_KEY, JSON.stringify({
      apiKey: String(cfg.apiKey || "").trim(),
      authDomain: String(cfg.authDomain || "").trim(),
      databaseURL: String(cfg.databaseURL || "").trim().replace(/\/+$/, ""),
      projectId: String(cfg.projectId || "").trim(),
      storageBucket: String(cfg.storageBucket || "").trim(),
      messagingSenderId: String(cfg.messagingSenderId || "").trim(),
      appId: String(cfg.appId || "").trim()
    }));
  }

  function clearLocalOverride() {
    try {
      global.localStorage.removeItem(FIREBASE_STORAGE_OVERRIDE_KEY);
    } catch (_) { /* ignore */ }
  }

  GAME_CONFIG.getEffectiveFirebaseConfig = function () {
    if (isValidFirebaseObj(GAME_CONFIG.firebase)) {
      return { config: GAME_CONFIG.firebase, source: "config.js" };
    }
    var override = readLocalOverride();
    if (override) {
      return { config: override, source: "local_override" };
    }
    return { config: null, source: "none" };
  };

  GAME_CONFIG.isFirebaseConfigured = function () {
    return !!GAME_CONFIG.getEffectiveFirebaseConfig().config;
  };

  GAME_CONFIG.isValidFirebaseObj = isValidFirebaseObj;
  GAME_CONFIG.saveLocalOverride = saveLocalOverride;
  GAME_CONFIG.clearLocalOverride = clearLocalOverride;

  GAME_CONFIG.buildInviteUrl = function (roomCode, mode) {
    var base = "";
    try {
      base = global.location.origin && global.location.origin !== "null"
        ? global.location.origin + global.location.pathname
        : global.location.href.split("?")[0].split("#")[0];
    } catch (_) {
      base = "./index.html";
    }
    var url = base + "?room=" + encodeURIComponent(String(roomCode || "").toUpperCase());
    if (mode === "local_bc") {
      url += "&mode=local";
    }
    return url;
  };

  global.GAME_CONFIG = GAME_CONFIG;
})(window);
