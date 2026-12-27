/**
 * video-player.js — Trình phát "Video gợi ý" hoạt hình lập trình bằng Canvas 2D (DPR-scaled)
 * - 8 kịch bản sinh động phủ ĐỦ CẢ 6 MÔN (Toán, Lý, Hóa, Văn, Anh, Sử)
 * - Hỗ trợ nhận tham số động từ generator.js, nút Phát / Tạm dừng / Xem lại 1 lần
 */
(function (global) {
  "use strict";

  var activeController = null;

  function drawBg(ctx, w, h, title) {
    var grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#02091c");
    grad.addColorStop(1, "#0b2a66");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Lưới nhẹ trường quay
    ctx.strokeStyle = "rgba(56,189,248,0.1)";
    ctx.lineWidth = 1;
    for (var x = 0; x < w; x += 32) {
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, h); ctx.stroke();
    }
    for (var y = 0; y < h; y += 32) {
      ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
    }

    ctx.fillStyle = "#fde047";
    ctx.font = "bold 13px Montserrat, Arial, sans-serif";
    ctx.fillText(title, 14, 22);
  }

  var SCENES = {
    // 1. Toán: Điểm M chạy trên cạnh BC cực trị diện tích
    toan_moving_point: function (ctx, w, h, t, p) {
      drawBg(ctx, w, h, "TOÁN • ĐIỂM M DI ĐỘNG TRÊN ĐOẠN AB");
      var baseL = w * 0.16, baseR = w * 0.84, baseY = h * 0.78;
      var len = p.len || 10;
      var mx = baseL + (baseR - baseL) * t;
      var hMax = h * 0.44;
      var topX = (baseL + baseR) * 0.5;
      var my = baseY - Math.sin(t * Math.PI) * hMax;

      ctx.strokeStyle = "#94a3b8"; ctx.lineWidth = 3;
      ctx.beginPath(); ctx.moveTo(baseL, baseY); ctx.lineTo(baseR, baseY); ctx.stroke();

      ctx.fillStyle = "rgba(56,189,248,0.28)";
      ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 2.5;
      ctx.beginPath(); ctx.moveTo(baseL, baseY); ctx.lineTo(baseR, baseY); ctx.lineTo(mx, my); ctx.closePath();
      ctx.fill(); ctx.stroke();

      ctx.fillStyle = "#fde047";
      ctx.beginPath(); ctx.arc(mx, my, 6, 0, Math.PI * 2); ctx.fill();

      var curX = (t * len).toFixed(1);
      var area = ((len * (p.height || 6) * Math.sin(t * Math.PI)) / 2).toFixed(1);
      ctx.fillStyle = "#fff"; ctx.font = "bold 12px Be Vietnam Pro, sans-serif";
      ctx.fillText("AB = " + len + " | x = " + curX + " | S = " + area, 14, h - 14);
      ctx.fillText("M", mx + 9, my - 6);
      ctx.fillText("A", baseL - 12, baseY + 14);
      ctx.fillText("B", baseR + 6, baseY + 14);
    },

    // 2. Toán: Hai xe chuyển động gặp nhau
    toan_two_cars: function (ctx, w, h, t, p) {
      drawBg(ctx, w, h, "TOÁN • CHUYỂN ĐỘNG NGƯỢC CHIỀU");
      var dist = p.dist || 180;
      var v1 = p.v1 || 50, v2 = p.v2 || 40;
      var y = h * 0.6;
      var xL = w * 0.1, xR = w * 0.9;
      ctx.strokeStyle = "#64748b"; ctx.lineWidth = 8;
      ctx.beginPath(); ctx.moveTo(xL, y); ctx.lineTo(xR, y); ctx.stroke();
      var frac1 = (v1 / (v1 + v2)) * t;
      var frac2 = (v2 / (v1 + v2)) * t;
      var c1 = xL + (xR - xL) * frac1;
      var c2 = xR - (xR - xL) * frac2;

      ctx.fillStyle = "#38bdf8"; ctx.fillRect(c1 - 14, y - 22, 28, 16);
      ctx.fillStyle = "#f472b6"; ctx.fillRect(c2 - 14, y - 22, 28, 16);
      ctx.fillStyle = "#fde047"; ctx.font = "bold 12px Be Vietnam Pro, sans-serif";
      ctx.fillText("v₁=" + v1 + " km/h", Math.max(10, c1 - 24), y - 30);
      ctx.fillText("v₂=" + v2 + " km/h", Math.min(w - 75, c2 - 24), y - 30);
      ctx.fillStyle = "#fff";
      ctx.fillText("Quãng đường AB = " + dist + " km", 14, h - 18);
    },

    // 3. Lý: Vật chuyển động nhanh dần đều + đồ thị v-t đồng bộ
    ly_kinematics: function (ctx, w, h, t, p) {
      var v0 = p.v0 !== undefined ? p.v0 : 2;
      var a = p.a !== undefined ? p.a : 3;
      var T = p.T || 4;
      drawBg(ctx, w, h, "VẬT LÝ • CHUYỂN ĐỘNG BIẾN ĐỔI ĐỀU");
      var ct = t * T;
      var v = v0 + a * ct;
      var vMax = v0 + a * T;
      // Đường chạy phía trên
      var rx = w * 0.12, rw = w * 0.76, ry = h * 0.34;
      ctx.strokeStyle = "#475569"; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(rx, ry + 14); ctx.lineTo(rx + rw, ry + 14); ctx.stroke();
      var posFrac = (v0 * ct + 0.5 * a * ct * ct) / Math.max(0.1, v0 * T + 0.5 * a * T * T);
      var bx = rx + posFrac * rw;
      ctx.fillStyle = "#fbbf24"; ctx.beginPath(); ctx.arc(bx, ry, 11, 0, Math.PI * 2); ctx.fill();
      // Đồ thị v-t phía dưới
      var gx = w * 0.14, gy = h * 0.84, gw = w * 0.7, gh = h * 0.32;
      ctx.strokeStyle = "#94a3b8"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(gx, gy - gh); ctx.lineTo(gx, gy); ctx.lineTo(gx + gw, gy); ctx.stroke();
      ctx.strokeStyle = "#22d3ee"; ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.moveTo(gx, gy - (v0 / vMax) * gh);
      ctx.lineTo(gx + t * gw, gy - (v / vMax) * gh);
      ctx.stroke();
      ctx.fillStyle = "#fff"; ctx.font = "bold 12px Be Vietnam Pro, sans-serif";
      ctx.fillText("v₀ = " + v0 + " m/s | t = " + ct.toFixed(1) + "s | v = " + v.toFixed(1) + " m/s", 14, h - 10);
    },

    // 4. Lý: Dòng điện chạy qua mạch
    ly_circuit: function (ctx, w, h, t, p) {
      drawBg(ctx, w, h, "VẬT LÝ • MẠCH ĐIỆN & DÒNG ELECTRON");
      var x1 = w * 0.16, x2 = w * 0.84, y1 = h * 0.28, y2 = h * 0.76;
      ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 4;
      ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
      // Hạt electron chạy quanh vòng
      var perim = 2 * ((x2 - x1) + (y2 - y1));
      for (var i = 0; i < 12; i++) {
        var d = ((i / 12 + t * 0.8) % 1) * perim;
        var ex, ey;
        var lw = x2 - x1, lh = y2 - y1;
        if (d < lw) { ex = x1 + d; ey = y1; }
        else if (d < lw + lh) { ex = x2; ey = y1 + (d - lw); }
        else if (d < 2 * lw + lh) { ex = x2 - (d - lw - lh); ey = y2; }
        else { ex = x1; ey = y2 - (d - 2 * lw - lh); }
        ctx.fillStyle = "#fde047";
        ctx.beginPath(); ctx.arc(ex, ey, 4.5, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = "#0f2f6d"; ctx.fillRect(w * 0.4, y1 - 16, w * 0.2, 32);
      ctx.strokeStyle = "#fde047"; ctx.lineWidth = 2; ctx.strokeRect(w * 0.4, y1 - 16, w * 0.2, 32);
      ctx.fillStyle = "#fde047"; ctx.font = "bold 12px Montserrat, sans-serif";
      ctx.fillText("R = " + (p.r || 6) + " Ω", w * 0.44, y1 + 5);
      ctx.fillStyle = "#fff";
      ctx.fillText("U = " + (p.u || 12) + " V", w * 0.45, y2 + 20);
    },

    // 5. Hóa: Dịch chuyển electron tạo liên kết ion Na+ Cl-
    hoa_ionic_bond: function (ctx, w, h, t) {
      drawBg(ctx, w, h, "HÓA HỌC • HÌNH THÀNH LIÊN KẾT ION");
      var naX = w * 0.28, clX = w * 0.72, cy = h * 0.56;
      var move = Math.min(1, Math.max(0, (t - 0.15) / 0.55));
      var eX = (naX + 46) + (clX - 46 - (naX + 46)) * move;
      // Na
      ctx.strokeStyle = "rgba(56,189,248,0.65)"; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.arc(naX, cy, 46, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "#0284c7"; ctx.beginPath(); ctx.arc(naX, cy, 22, 0, Math.PI * 2); ctx.fill();
      // Cl
      ctx.strokeStyle = "rgba(52,211,153,0.65)";
      ctx.beginPath(); ctx.arc(clX, cy, 46, 0, Math.PI * 2); ctx.stroke();
      ctx.fillStyle = "#059669"; ctx.beginPath(); ctx.arc(clX, cy, 22, 0, Math.PI * 2); ctx.fill();
      // Electron chuyển dịch
      ctx.fillStyle = "#fde047";
      ctx.beginPath(); ctx.arc(eX, cy, 7, 0, Math.PI * 2); ctx.fill();

      ctx.fillStyle = "#fff"; ctx.font = "bold 14px Montserrat, sans-serif";
      ctx.fillText(move > 0.85 ? "Na⁺" : "Na", naX - 10, cy + 5);
      ctx.fillText(move > 0.85 ? "Cl⁻" : "Cl", clX - 10, cy + 5);
      ctx.font = "bold 12px Be Vietnam Pro, sans-serif";
      ctx.fillStyle = "#a7f3d0";
      ctx.fillText(move > 0.85 ? "Lực hút tĩnh điện tạo tinh thể NaCl!" : "1 electron lớp ngoài chuyển từ Na → Cl", 14, h - 14);
    },

    // 6. Văn: Diễn họa câu thơ trăng & sóng
    van_poem_scene: function (ctx, w, h, t, p) {
      drawBg(ctx, w, h, "NGỮ VĂN • DIỄN HỌA HÌNH ẢNH THƠ");
      var moonX = w * 0.78, moonY = h * 0.28 + Math.sin(t * Math.PI) * -10;
      ctx.fillStyle = "#fef08a";
      ctx.beginPath(); ctx.arc(moonX, moonY, 26, 0, Math.PI * 2); ctx.fill();
      // Sóng nước
      ctx.strokeStyle = "#38bdf8"; ctx.lineWidth = 3;
      for (var row = 0; row < 3; row++) {
        ctx.beginPath();
        for (var x = 0; x <= w; x += 8) {
          var y = h * (0.64 + row * 0.1) + Math.sin(x * 0.04 + t * Math.PI * 4 + row) * 6;
          if (x === 0) ctx.moveTo(x, y); else ctx.lineTo(x, y);
        }
        ctx.stroke();
      }
      ctx.fillStyle = "rgba(2,9,28,0.72)"; ctx.fillRect(14, h * 0.34, w * 0.64, 46);
      ctx.fillStyle = "#fef08a"; ctx.font = "italic bold 13px Be Vietnam Pro, sans-serif";
      ctx.fillText(p.line || "“Sóng gợn tràng giang buồn điệp điệp…”", 22, h * 0.34 + 28);
    },

    // 7. Anh: Hội thoại 2 nhân vật
    anh_dialogue: function (ctx, w, h, t, p) {
      drawBg(ctx, w, h, "TIẾNG ANH • SHORT DIALOGUE");
      var show2 = t > 0.35;
      // Nhân vật A
      ctx.fillStyle = "#0284c7"; ctx.beginPath(); ctx.arc(w * 0.14, h * 0.45, 18, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = "#fff"; ctx.font = "bold 12px Be Vietnam Pro, sans-serif"; ctx.fillText("Lan", w * 0.11, h * 0.45 + 32);
      ctx.fillStyle = "#1e3a8a"; ctx.fillRect(w * 0.24, h * 0.28, w * 0.62, 42);
      ctx.strokeStyle = "#38bdf8"; ctx.strokeRect(w * 0.24, h * 0.28, w * 0.62, 42);
      ctx.fillStyle = "#e0f2fe";
      ctx.fillText(p.line1 || "Have you finished the Math project yet?", w * 0.27, h * 0.28 + 26);

      if (show2) {
        ctx.fillStyle = "#db2777"; ctx.beginPath(); ctx.arc(w * 0.86, h * 0.72, 18, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#fff"; ctx.fillText("Minh", w * 0.82, h * 0.72 + 32);
        ctx.fillStyle = "#4c1d95"; ctx.fillRect(w * 0.14, h * 0.56, w * 0.62, 42);
        ctx.strokeStyle = "#f472b6"; ctx.strokeRect(w * 0.14, h * 0.56, w * 0.62, 42);
        ctx.fillStyle = "#fce7f3";
        ctx.fillText(p.line2 || "Not yet. I ____ it since yesterday.", w * 0.17, h * 0.56 + 26);
      }
    },

    // 8. Sử: Dòng thời gian chiến dịch lịch sử
    su_timeline: function (ctx, w, h, t, p) {
      drawBg(ctx, w, h, "LỊCH SỬ • DÒNG THỜI GIAN SỰ KIỆN");
      var events = p.events || [
        ["938", "Bạch Đằng"],
        ["1010", "Dời đô"],
        ["1288", "Bạch Đằng III"],
        ["1428", "Bình Ngô"]
      ];
      var y = h * 0.56, xL = w * 0.12, xR = w * 0.88;
      ctx.strokeStyle = "#f59e0b"; ctx.lineWidth = 4;
      ctx.beginPath(); ctx.moveTo(xL, y); ctx.lineTo(xL + (xR - xL) * t, y); ctx.stroke();

      events.forEach(function (ev, i) {
        var frac = events.length === 1 ? 0.5 : i / (events.length - 1);
        if (t + 0.05 < frac) return;
        var ex = xL + frac * (xR - xL);
        ctx.fillStyle = "#fde047";
        ctx.beginPath(); ctx.arc(ex, y, 8, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = "#fde047"; ctx.font = "bold 12px Montserrat, sans-serif";
        ctx.fillText(ev[0], ex - 16, y - 18);
        ctx.fillStyle = "#fff"; ctx.font = "11px Be Vietnam Pro, sans-serif";
        ctx.fillText(ev[1], ex - 24, y + 26);
      });
    }
  };

  function stop() {
    if (activeController) {
      activeController.destroyed = true;
      if (activeController.rafId) cancelAnimationFrame(activeController.rafId);
      activeController = null;
    }
  }

  function mount(containerEl, sceneKey, params) {
    stop();
    if (!containerEl) return;
    containerEl.innerHTML =
      '<div class="video-wrap">' +
      '<canvas aria-label="Video mô phỏng câu hỏi"></canvas>' +
      '<div class="video-controls">' +
      '<button type="button" class="btn btn-sm btn-ghost js-vp-toggle">❚❚ Dừng</button>' +
      '<div class="video-progress"><div class="video-progress-bar"></div></div>' +
      '<button type="button" class="btn btn-sm btn-ghost js-vp-replay">↺ Xem lại (1)</button>' +
      '</div></div>';

    var canvas = containerEl.querySelector("canvas");
    var bar = containerEl.querySelector(".video-progress-bar");
    var btnToggle = containerEl.querySelector(".js-vp-toggle");
    var btnReplay = containerEl.querySelector(".js-vp-replay");
    var drawFn = SCENES[sceneKey] || SCENES.ly_kinematics;

    var state = {
      destroyed: false,
      playing: true,
      progress: 0,
      replaysLeft: 1,
      durationMs: (params && params.durationMs) || 6500,
      lastTs: performance.now(),
      rafId: 0
    };
    activeController = state;

    function resizeAndDraw() {
      var rect = canvas.getBoundingClientRect();
      var cssW = Math.max(280, rect.width || 480);
      var cssH = Math.max(150, rect.height || 200);
      var dpr = Math.min(2, global.devicePixelRatio || 1);
      if (canvas.width !== Math.round(cssW * dpr) || canvas.height !== Math.round(cssH * dpr)) {
        canvas.width = Math.round(cssW * dpr);
        canvas.height = Math.round(cssH * dpr);
      }
      var ctx = canvas.getContext("2d");
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      drawFn(ctx, cssW, cssH, state.progress, params || {});
      bar.style.width = (state.progress * 100).toFixed(1) + "%";
    }

    function loop(ts) {
      if (state.destroyed) return;
      var dt = Math.min(80, ts - state.lastTs);
      state.lastTs = ts;
      if (state.playing) {
        state.progress = Math.min(1, state.progress + dt / state.durationMs);
        if (state.progress >= 1) {
          state.playing = false;
          btnToggle.textContent = "▶ Phát";
        }
      }
      resizeAndDraw();
      state.rafId = requestAnimationFrame(loop);
    }

    btnToggle.addEventListener("click", function () {
      if (state.progress >= 1) state.progress = 0;
      state.playing = !state.playing;
      btnToggle.textContent = state.playing ? "❚❚ Dừng" : "▶ Phát";
    });
    btnReplay.addEventListener("click", function () {
      if (state.replaysLeft <= 0) return;
      state.replaysLeft--;
      state.progress = 0;
      state.playing = true;
      btnToggle.textContent = "❚❚ Dừng";
      btnReplay.textContent = "↺ Xem lại (" + state.replaysLeft + ")";
      if (state.replaysLeft <= 0) btnReplay.disabled = true;
    });

    if (global.SoundFX) global.SoundFX.playVideoOpen();
    state.rafId = requestAnimationFrame(loop);
  }

  global.VideoPlayer = {
    mount: mount,
    stop: stop,
    sceneKeys: Object.keys(SCENES)
  };
})(window);
