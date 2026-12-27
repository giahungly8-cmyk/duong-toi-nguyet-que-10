/**
 * svg-graphics.js — Toàn bộ đồ họa Vector SVG sắc nét chuẩn Retina:
 * - Vòng nguyệt quế Olympia SVG, biểu tượng 6 môn học, 12 Avatar thí sinh
 * - Hình vẽ câu hỏi động (s-t/v-t graph, Bohr atom, mạch điện, lưới đếm hình, tam giác, đòn bẩy)
 * - 12 bức tranh VCNV liên môn độc đáo
 * - Biểu đồ SVG đường tích lũy điểm qua 4 vòng
 */
(function (global) {
  "use strict";

  var SLOT_COLORS = ["#38bdf8", "#f472b6", "#34d399", "#fbbf24"];

  var SUBJECT_META = {
    toan: { name: "Toán", icon: "📐", color: "#38bdf8" },
    ly: { name: "Vật lý", icon: "⚡", color: "#fbbf24" },
    hoa: { name: "Hóa học", icon: "🧪", color: "#34d399" },
    van: { name: "Ngữ văn", icon: "📖", color: "#f472b6" },
    anh: { name: "Tiếng Anh", icon: "🌐", color: "#a78bfa" },
    su: { name: "Lịch sử", icon: "🏛️", color: "#fb923c" }
  };

  function laurelSvg(withNumber) {
    var leaves = "";
    [-1, 1].forEach(function (side) {
      for (var i = 0; i < 9; i++) {
        var deg = 126 - i * 18;
        var rad = (deg * Math.PI) / 180;
        var cx = 100 + side * Math.sin(rad) * 62;
        var cy = 102 + Math.cos(rad) * 62;
        var ang = side * (deg - 38);
        leaves += '<ellipse cx="' + cx.toFixed(1) + '" cy="' + cy.toFixed(1) +
          '" rx="16" ry="6.5" transform="rotate(' + ang.toFixed(1) + " " + cx.toFixed(1) + " " + cy.toFixed(1) +
          ')" fill="url(#lgGold)" stroke="#92400e" stroke-width="0.6"/>';
      }
    });
    return '<svg viewBox="0 0 200 200" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Vòng nguyệt quế">' +
      '<defs>' +
      '<linearGradient id="lgGold" x1="0%" y1="0%" x2="100%" y2="100%">' +
      '<stop offset="0%" stop-color="#fef9c3"/><stop offset="50%" stop-color="#facc15"/><stop offset="100%" stop-color="#b45309"/>' +
      '</linearGradient>' +
      '<radialGradient id="lgGlow" cx="50%" cy="50%" r="50%">' +
      '<stop offset="0%" stop-color="rgba(56,189,248,0.55)"/><stop offset="100%" stop-color="rgba(2,9,28,0)"/>' +
      '</radialGradient>' +
      '</defs>' +
      '<circle cx="100" cy="100" r="88" fill="url(#lgGlow)"/>' +
      '<circle cx="100" cy="100" r="76" fill="none" stroke="rgba(56,189,248,0.5)" stroke-width="2.5"/>' +
      '<polygon points="48,128 84,74 102,94 122,64 154,128" fill="rgba(186,230,253,0.28)" stroke="rgba(186,230,253,0.65)" stroke-width="1.5"/>' +
      leaves +
      '<polygon points="100,18 104,29 115,29 106,36 109,47 100,40 91,47 94,36 85,29 96,29" fill="#fde047"/>' +
      (withNumber !== false
        ? '<text x="100" y="120" text-anchor="middle" font-family="Montserrat, Arial, sans-serif" font-weight="900" font-size="52" fill="url(#lgGold)" stroke="#0f172a" stroke-width="2">10</text>'
        : "") +
      "</svg>";
  }

  var AVATARS = [
    { bg: "#0284c7", hair: "#1e293b", skin: "#fed7aa", acc: "glasses", icon: "π" },
    { bg: "#db2777", hair: "#3b0764", skin: "#fde68a", acc: "bow", icon: "∑" },
    { bg: "#059669", hair: "#0f172a", skin: "#fed7aa", acc: "cap", icon: "Δ" },
    { bg: "#d97706", hair: "#451a03", skin: "#fde68a", acc: "headset", icon: "⚡" },
    { bg: "#7c3aed", hair: "#1e1b4b", skin: "#ffedd5", acc: "glasses", icon: "★" },
    { bg: "#0d9488", hair: "#134e4a", skin: "#fed7aa", acc: "cap", icon: "H₂" },
    { bg: "#dc2626", hair: "#1c1917", skin: "#fde68a", acc: "headset", icon: "∞" },
    { bg: "#2563eb", hair: "#1e3a8a", skin: "#fed7aa", acc: "scarf", icon: "λ" },
    { bg: "#65a30d", hair: "#1a2e05", skin: "#ffedd5", acc: "glasses", icon: "√" },
    { bg: "#ea580c", hair: "#431407", skin: "#fde68a", acc: "cap", icon: "Ω" },
    { bg: "#9333ea", hair: "#2e1065", skin: "#fed7aa", acc: "bow", icon: "♪" },
    { bg: "#475569", hair: "#0f172a", skin: "#e2e8f0", acc: "bot", icon: "AI" }
  ];

  function avatarSvg(idx) {
    var a = AVATARS[((idx || 0) % AVATARS.length + AVATARS.length) % AVATARS.length];
    if (a.acc === "bot") {
      return '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">' +
        '<rect width="64" height="64" fill="' + a.bg + '"/>' +
        '<line x1="32" y1="8" x2="32" y2="18" stroke="#fde047" stroke-width="3"/>' +
        '<circle cx="32" cy="7" r="4" fill="#fde047"/>' +
        '<rect x="14" y="18" width="36" height="30" rx="9" fill="#0f172a" stroke="#38bdf8" stroke-width="2.5"/>' +
        '<circle cx="24" cy="31" r="4.5" fill="#38bdf8"/><circle cx="40" cy="31" r="4.5" fill="#38bdf8"/>' +
        '<rect x="23" y="40" width="18" height="3.5" rx="2" fill="#fde047"/></svg>';
    }
    var extra = "";
    if (a.acc === "glasses") {
      extra = '<rect x="19" y="27" width="11" height="8" rx="3" fill="none" stroke="#0f172a" stroke-width="2"/>' +
        '<rect x="34" y="27" width="11" height="8" rx="3" fill="none" stroke="#0f172a" stroke-width="2"/>' +
        '<line x1="30" y1="31" x2="34" y2="31" stroke="#0f172a" stroke-width="2"/>';
    } else if (a.acc === "cap") {
      extra = '<path d="M16 24 Q32 10 48 24 Z" fill="#0f172a"/><rect x="14" y="22" width="36" height="5" rx="2" fill="#facc15"/>';
    } else if (a.acc === "headset") {
      extra = '<path d="M14 31 C14 14, 50 14, 50 31" fill="none" stroke="#e2e8f0" stroke-width="3.5"/>' +
        '<rect x="11" y="27" width="7" height="12" rx="3" fill="#38bdf8"/>' +
        '<rect x="46" y="27" width="7" height="12" rx="3" fill="#38bdf8"/>';
    } else if (a.acc === "bow") {
      extra = '<polygon points="41,16 49,12 48,22" fill="#fde047"/><polygon points="41,16 33,12 34,22" fill="#fde047"/><circle cx="41" cy="17" r="2.5" fill="#f97316"/>';
    } else if (a.acc === "scarf") {
      extra = '<path d="M18 48 Q32 54 46 48 L48 64 L16 64 Z" fill="#facc15"/>';
    }
    return '<svg viewBox="0 0 64 64" xmlns="http://www.w3.org/2000/svg">' +
      '<rect width="64" height="64" fill="' + a.bg + '"/>' +
      '<circle cx="32" cy="60" r="20" fill="#0f172a"/>' +
      '<circle cx="32" cy="31" r="15" fill="' + a.skin + '"/>' +
      '<path d="M17 28 Q20 13 32 14 Q45 14 47 28 Q41 21 32 22 Q23 21 17 28 Z" fill="' + a.hair + '"/>' +
      '<circle cx="26" cy="31" r="2.2" fill="#0f172a"/><circle cx="38" cy="31" r="2.2" fill="#0f172a"/>' +
      '<path d="M27 38 Q32 42 37 38" fill="none" stroke="#b91c1c" stroke-width="2" stroke-linecap="round"/>' +
      extra +
      '<text x="53" y="57" text-anchor="end" font-size="11" font-weight="900" fill="rgba(255,255,255,0.72)">' + a.icon + "</text>" +
      "</svg>";
  }

  /**
   * Vẽ hình minh họa SVG động cho câu hỏi (svg_mcq / svg_number).
   */
  function renderDiagram(spec) {
    if (!spec || !spec.kind) return "";
    if (spec.kind === "bohr") {
      var z = spec.z || 11;
      var shells = spec.shells || [2, 8, 1];
      var rings = "";
      var electrons = "";
      shells.forEach(function (cnt, idx) {
        var r = 34 + idx * 24;
        rings += '<circle cx="150" cy="100" r="' + r + '" fill="none" stroke="rgba(56,189,248,0.65)" stroke-dasharray="4 3" stroke-width="1.5"/>';
        for (var e = 0; e < cnt; e++) {
          var ang = (-Math.PI / 2) + (2 * Math.PI * e) / cnt;
          var ex = 150 + Math.cos(ang) * r;
          var ey = 100 + Math.sin(ang) * r;
          electrons += '<circle cx="' + ex.toFixed(1) + '" cy="' + ey.toFixed(1) + '" r="5" fill="#fde047" stroke="#02091c" stroke-width="1"/>';
        }
      });
      return '<svg viewBox="0 0 300 200" xmlns="http://www.w3.org/2000/svg">' +
        rings +
        '<circle cx="150" cy="100" r="18" fill="#ef4444" stroke="#fca5a5" stroke-width="2"/>' +
        '<text x="150" y="105" text-anchor="middle" fill="#fff" font-size="12" font-weight="800">+' + z + "</text>" +
        electrons +
        '<text x="14" y="22" fill="#93c5fd" font-size="12" font-weight="700">Mô hình vỏ Bohr (' + shells.join(" – ") + ")</text>" +
        "</svg>";
    }

    if (spec.kind === "vt_graph" || spec.kind === "st_graph") {
      var pts = spec.points || [[0, 0], [4, 12], [8, 12]];
      var xMax = spec.xMax || pts[pts.length - 1][0] || 8;
      var yMax = spec.yMax || Math.max.apply(null, pts.map(function (p) { return p[1]; })) || 12;
      var padL = 48, padR = 24, padT = 22, padB = 34;
      var w = 340 - padL - padR, h = 190 - padT - padB;
      var poly = pts.map(function (p) {
        return (padL + (p[0] / xMax) * w).toFixed(1) + "," + (padT + h - (p[1] / yMax) * h).toFixed(1);
      }).join(" ");
      var labels = "";
      pts.forEach(function (p) {
        var px = padL + (p[0] / xMax) * w;
        var py = padT + h - (p[1] / yMax) * h;
        labels += '<circle cx="' + px.toFixed(1) + '" cy="' + py.toFixed(1) + '" r="4" fill="#fde047"/>' +
          '<text x="' + px.toFixed(1) + '" y="' + (padT + h + 16) + '" text-anchor="middle" fill="#cbd5e1" font-size="10">' + p[0] + "</text>" +
          '<line x1="' + padL + '" y1="' + py.toFixed(1) + '" x2="' + px.toFixed(1) + '" y2="' + py.toFixed(1) + '" stroke="rgba(148,163,184,0.35)" stroke-dasharray="3 3"/>' +
          '<text x="' + (padL - 8) + '" y="' + (py + 4).toFixed(1) + '" text-anchor="end" fill="#cbd5e1" font-size="10">' + p[1] + "</text>";
      });
      var yName = spec.kind === "vt_graph" ? "v (m/s)" : "s (m)";
      return '<svg viewBox="0 0 340 190" xmlns="http://www.w3.org/2000/svg">' +
        '<line x1="' + padL + '" y1="' + (padT + h) + '" x2="' + (padL + w + 12) + '" y2="' + (padT + h) + '" stroke="#94a3b8" stroke-width="2"/>' +
        '<line x1="' + padL + '" y1="' + (padT + h) + '" x2="' + padL + '" y2="' + (padT - 8) + '" stroke="#94a3b8" stroke-width="2"/>' +
        '<polyline points="' + poly + '" fill="none" stroke="#38bdf8" stroke-width="3"/>' +
        labels +
        '<text x="' + (padL + 6) + '" y="' + (padT - 6) + '" fill="#7dd3fc" font-size="11" font-weight="700">' + yName + "</text>" +
        '<text x="' + (padL + w + 10) + '" y="' + (padT + h + 16) + '" text-anchor="end" fill="#7dd3fc" font-size="11" font-weight="700">t (s)</text>' +
        "</svg>";
    }

    if (spec.kind === "circuit") {
      var r1 = spec.r1 || 6, r2 = spec.r2 || 12, u = spec.u || 12;
      var isPar = spec.type === "parallel";
      if (isPar) {
        return '<svg viewBox="0 0 340 175" xmlns="http://www.w3.org/2000/svg">' +
          '<path d="M50 38 H290 V140 H50 Z" fill="none" stroke="#38bdf8" stroke-width="2.5"/>' +
          '<line x1="95" y1="38" x2="95" y2="82" stroke="#38bdf8" stroke-width="2.5"/>' +
          '<line x1="95" y1="82" x2="245" y2="82" stroke="#38bdf8" stroke-width="2.5"/>' +
          '<line x1="245" y1="38" x2="245" y2="82" stroke="#38bdf8" stroke-width="2.5"/>' +
          '<rect x="135" y="25" width="70" height="26" rx="4" fill="#0f2f6d" stroke="#fde047" stroke-width="2"/>' +
          '<text x="170" y="42" text-anchor="middle" fill="#fde047" font-size="12" font-weight="800">R₁ = ' + r1 + 'Ω</text>' +
          '<rect x="135" y="69" width="70" height="26" rx="4" fill="#0f2f6d" stroke="#fde047" stroke-width="2"/>' +
          '<text x="170" y="86" text-anchor="middle" fill="#fde047" font-size="12" font-weight="800">R₂ = ' + r2 + 'Ω</text>' +
          '<rect x="145" y="127" width="50" height="26" rx="12" fill="#7c2d12" stroke="#fb923c" stroke-width="2"/>' +
          '<text x="170" y="144" text-anchor="middle" fill="#fff" font-size="12" font-weight="800">' + u + 'V</text>' +
          '<text x="14" y="166" fill="#93c5fd" font-size="11">Mạch song song R₁ ∥ R₂</text>' +
          "</svg>";
      }
      return '<svg viewBox="0 0 340 165" xmlns="http://www.w3.org/2000/svg">' +
        '<rect x="45" y="38" width="250" height="90" rx="6" fill="none" stroke="#38bdf8" stroke-width="2.5"/>' +
        '<rect x="78" y="25" width="70" height="26" rx="4" fill="#0f2f6d" stroke="#fde047" stroke-width="2"/>' +
        '<text x="113" y="42" text-anchor="middle" fill="#fde047" font-size="12" font-weight="800">R₁ = ' + r1 + 'Ω</text>' +
        '<rect x="192" y="25" width="70" height="26" rx="4" fill="#0f2f6d" stroke="#fde047" stroke-width="2"/>' +
        '<text x="227" y="42" text-anchor="middle" fill="#fde047" font-size="12" font-weight="800">R₂ = ' + r2 + 'Ω</text>' +
        '<rect x="145" y="115" width="50" height="26" rx="12" fill="#7c2d12" stroke="#fb923c" stroke-width="2"/>' +
        '<text x="170" y="132" text-anchor="middle" fill="#fff" font-size="12" font-weight="800">' + u + 'V</text>' +
        '<text x="14" y="156" fill="#93c5fd" font-size="11">Mạch nối tiếp R₁ nt R₂</text>' +
        "</svg>";
    }

    if (spec.kind === "grid_count") {
      var rows = spec.rows || 3, cols = spec.cols || 4;
      var cell = Math.min(38, Math.floor(240 / Math.max(rows, cols)));
      var gw = cols * cell, gh = rows * cell;
      var ox = (300 - gw) / 2, oy = (175 - gh) / 2;
      var lines = "";
      for (var i = 0; i <= rows; i++) {
        lines += '<line x1="' + ox + '" y1="' + (oy + i * cell) + '" x2="' + (ox + gw) + '" y2="' + (oy + i * cell) + '" stroke="#38bdf8" stroke-width="2"/>';
      }
      for (var j = 0; j <= cols; j++) {
        lines += '<line x1="' + (ox + j * cell) + '" y1="' + oy + '" x2="' + (ox + j * cell) + '" y2="' + (oy + gh) + '" stroke="#38bdf8" stroke-width="2"/>';
      }
      return '<svg viewBox="0 0 300 185" xmlns="http://www.w3.org/2000/svg">' +
        '<rect x="' + ox + '" y="' + oy + '" width="' + gw + '" height="' + gh + '" fill="rgba(56,189,248,0.14)"/>' +
        lines +
        '<text x="150" y="176" text-anchor="middle" fill="#fde047" font-size="12" font-weight="700">Lưới ô vuông ' + rows + " × " + cols + "</text>" +
        "</svg>";
    }

    if (spec.kind === "triangle") {
      var a = spec.a || "a", b = spec.b || "b", c = spec.c || "c", ang = spec.angle || "";
      return '<svg viewBox="0 0 320 185" xmlns="http://www.w3.org/2000/svg">' +
        '<polygon points="55,148 265,148 125,36" fill="rgba(56,189,248,0.18)" stroke="#38bdf8" stroke-width="2.5"/>' +
        '<text x="125" y="26" text-anchor="middle" fill="#fde047" font-size="14" font-weight="800">A</text>' +
        '<text x="42" y="154" fill="#fde047" font-size="14" font-weight="800">B</text>' +
        '<text x="275" y="154" fill="#fde047" font-size="14" font-weight="800">C</text>' +
        '<text x="72" y="88" fill="#fff" font-size="13" font-weight="700">' + c + "</text>" +
        '<text x="210" y="88" fill="#fff" font-size="13" font-weight="700">' + b + "</text>" +
        '<text x="160" y="168" text-anchor="middle" fill="#fff" font-size="13" font-weight="700">' + a + "</text>" +
        (ang ? '<text x="126" y="64" text-anchor="middle" fill="#facc15" font-size="12" font-weight="800">' + ang + "</text>" : "") +
        "</svg>";
    }

    if (spec.kind === "lever") {
      return '<svg viewBox="0 0 320 160" xmlns="http://www.w3.org/2000/svg">' +
        '<polygon points="160,92 142,138 178,138" fill="#f59e0b" stroke="#fef08a" stroke-width="2"/>' +
        '<line x1="40" y1="90" x2="280" y2="90" stroke="#e2e8f0" stroke-width="6" stroke-linecap="round"/>' +
        '<rect x="52" y="54" width="46" height="34" rx="5" fill="#0284c7" stroke="#7dd3fc" stroke-width="2"/>' +
        '<text x="75" y="76" text-anchor="middle" fill="#fff" font-size="12" font-weight="800">' + (spec.m1 || "m₁") + "</text>" +
        '<rect x="228" y="60" width="38" height="28" rx="5" fill="#dc2626" stroke="#fca5a5" stroke-width="2"/>' +
        '<text x="247" y="79" text-anchor="middle" fill="#fff" font-size="12" font-weight="800">' + (spec.m2 || "m₂") + "</text>" +
        '<text x="118" y="114" text-anchor="middle" fill="#7dd3fc" font-size="11">' + (spec.d1 || "d₁") + "</text>" +
        '<text x="206" y="114" text-anchor="middle" fill="#fca5a5" font-size="11">' + (spec.d2 || "d₂") + "</text>" +
        "</svg>";
    }
    return "";
  }

  /**
   * 12 tranh SVG VCNV liên môn sắc nét
   */
  function renderVcnvArt(svgKey) {
    var artMap = {
      bach_dang: '<rect width="320" height="240" fill="#0c4a6e"/>' +
        '<polygon points="0,120 75,65 160,115 245,58 320,120 320,240 0,240" fill="#1e3a5f"/>' +
        '<rect y="140" width="320" height="100" fill="#0284c7"/>' +
        '<path d="M0 165 Q40 155 80 165 T160 165 T240 165 T320 165" fill="none" stroke="#7dd3fc" stroke-width="3"/>' +
        '<polygon points="55,195 66,118 77,195" fill="#78350f"/><polygon points="135,205 148,125 161,205" fill="#78350f"/>' +
        '<polygon points="215,198 228,116 241,198" fill="#78350f"/>' +
        '<text x="160" y="38" text-anchor="middle" fill="#fde047" font-size="20" font-weight="900">938 • CỌC GỖ</text>',
      pythagore: '<rect width="320" height="240" fill="#082f49"/>' +
        '<polygon points="90,175 210,175 90,85" fill="rgba(56,189,248,0.35)" stroke="#fde047" stroke-width="3"/>' +
        '<rect x="90" y="159" width="16" height="16" fill="none" stroke="#fde047" stroke-width="2"/>' +
        '<rect x="90" y="175" width="120" height="45" fill="rgba(34,197,94,0.25)" stroke="#22c55e" stroke-width="2"/>' +
        '<rect x="30" y="85" width="60" height="90" fill="rgba(244,114,182,0.25)" stroke="#f472b6" stroke-width="2"/>' +
        '<text x="150" y="203" text-anchor="middle" fill="#86efac" font-size="16" font-weight="900">b²</text>' +
        '<text x="60" y="136" text-anchor="middle" fill="#fbcfe8" font-size="16" font-weight="900">a²</text>' +
        '<text x="180" y="114" fill="#fde047" font-size="18" font-weight="900">c² = a² + b²</text>',
      nguyen_tu: '<rect width="320" height="240" fill="#0f172a"/>' +
        '<ellipse cx="160" cy="120" rx="110" ry="38" fill="none" stroke="#38bdf8" stroke-width="3" transform="rotate(0 160 120)"/>' +
        '<ellipse cx="160" cy="120" rx="110" ry="38" fill="none" stroke="#34d399" stroke-width="3" transform="rotate(60 160 120)"/>' +
        '<ellipse cx="160" cy="120" rx="110" ry="38" fill="none" stroke="#f472b6" stroke-width="3" transform="rotate(120 160 120)"/>' +
        '<circle cx="160" cy="120" r="22" fill="#f59e0b"/>' +
        '<circle cx="270" cy="120" r="7" fill="#fde047"/><circle cx="105" cy="25" r="7" fill="#34d399"/><circle cx="105" cy="215" r="7" fill="#f472b6"/>' +
        '<text x="160" y="126" text-anchor="middle" fill="#02091c" font-size="14" font-weight="900">p, n</text>',
      newton: '<rect width="320" height="240" fill="#172554"/>' +
        '<rect x="148" y="110" width="24" height="120" fill="#78350f"/>' +
        '<circle cx="160" cy="82" r="56" fill="#15803d"/>' +
        '<circle cx="122" cy="96" r="36" fill="#16a34a"/>' +
        '<circle cx="198" cy="92" r="38" fill="#16a34a"/>' +
        '<circle cx="212" cy="158" r="14" fill="#dc2626"/>' +
        '<path d="M212 110 L212 140" stroke="#fde047" stroke-width="4" marker-end="url(#arr)"/>' +
        '<text x="90" y="216" fill="#fde047" font-size="22" font-weight="900">F = m · a</text>',
      dong_son: '<rect width="320" height="240" fill="#451a03"/>' +
        '<circle cx="160" cy="120" r="95" fill="#92400e" stroke="#facc15" stroke-width="5"/>' +
        '<circle cx="160" cy="120" r="72" fill="none" stroke="#fde047" stroke-width="3" stroke-dasharray="10 6"/>' +
        '<circle cx="160" cy="120" r="46" fill="none" stroke="#fef08a" stroke-width="2.5"/>' +
        '<circle cx="160" cy="120" r="20" fill="#fde047"/>' +
        '<text x="160" y="232" text-anchor="middle" fill="#fef08a" font-size="14" font-weight="800">VĂN MINH VĂN LANG</text>',
      ai_cap: '<rect width="320" height="240" fill="#1c1917"/>' +
        '<rect width="320" height="170" fill="#78350f"/>' +
        '<circle cx="245" cy="58" r="28" fill="#fde047"/>' +
        '<polygon points="20,185 110,65 200,185" fill="#d97706" stroke="#fef08a" stroke-width="2"/>' +
        '<polygon points="145,185 220,90 295,185" fill="#b45309" stroke="#fde047" stroke-width="2"/>' +
        '<rect y="185" width="320" height="55" fill="#f59e0b"/>',
      nang_luong: '<rect width="320" height="240" fill="#064e3b"/>' +
        '<circle cx="78" cy="68" r="34" fill="#fde047"/>' +
        '<rect x="180" y="90" width="95" height="65" fill="#0284c7" stroke="#bae6fd" stroke-width="2" transform="skewX(-12)"/>' +
        '<line x1="80" y1="210" x2="80" y2="128" stroke="#e2e8f0" stroke-width="6"/>' +
        '<polygon points="80,128 52,112 80,118" fill="#fff"/>' +
        '<polygon points="80,128 108,112 80,118" fill="#fff"/>' +
        '<polygon points="80,128 72,162 84,158" fill="#fff"/>',
      tuan_hoan: '<rect width="320" height="240" fill="#0c1d3d"/>' +
        '<rect x="28" y="40" width="34" height="160" fill="#ef4444" opacity="0.8"/>' +
        '<rect x="66" y="76" width="120" height="124" fill="#f59e0b" opacity="0.72"/>' +
        '<rect x="190" y="40" width="102" height="160" fill="#38bdf8" opacity="0.78"/>' +
        '<text x="160" y="128" text-anchor="middle" fill="#fff" font-size="22" font-weight="900">H • He • Li • Be</text>' +
        '<text x="160" y="222" text-anchor="middle" fill="#fde047" font-size="14" font-weight="800">CHU KÌ & NHÓM</text>',
      van_mieu: '<rect width="320" height="240" fill="#450a0a"/>' +
        '<rect y="170" width="320" height="70" fill="#78350f"/>' +
        '<polygon points="40,120 160,48 280,120" fill="#b91c1c" stroke="#fde047" stroke-width="3"/>' +
        '<rect x="75" y="120" width="170" height="65" fill="#991b1b" stroke="#fde047" stroke-width="2"/>' +
        '<circle cx="160" cy="148" r="20" fill="#fde047"/>' +
        '<text x="160" y="218" text-anchor="middle" fill="#fef08a" font-size="15" font-weight="900">1070 • 1076</text>',
      vecto: '<rect width="320" height="240" fill="#082f49"/>' +
        '<defs><marker id="vArr" markerWidth="10" markerHeight="10" refX="8" refY="3" orient="auto"><polygon points="0 0, 8 3, 0 6" fill="#fde047"/></marker></defs>' +
        '<line x1="60" y1="180" x2="250" y2="180" stroke="#94a3b8" stroke-width="2"/>' +
        '<line x1="60" y1="180" x2="60" y2="40" stroke="#94a3b8" stroke-width="2"/>' +
        '<line x1="60" y1="180" x2="220" y2="75" stroke="#fde047" stroke-width="5" marker-end="url(#vArr)"/>' +
        '<line x1="60" y1="180" x2="180" y2="180" stroke="#38bdf8" stroke-width="3.5"/>' +
        '<line x1="180" y1="180" x2="220" y2="75" stroke="#34d399" stroke-width="3.5" stroke-dasharray="5 4"/>' +
        '<text x="160" y="102" fill="#fde047" font-size="18" font-weight="900">u⃗ = (x; y)</text>',
      internet: '<rect width="320" height="240" fill="#091534"/>' +
        '<circle cx="160" cy="120" r="78" fill="none" stroke="#38bdf8" stroke-width="3"/>' +
        '<ellipse cx="160" cy="120" rx="38" ry="78" fill="none" stroke="#38bdf8" stroke-width="2.5"/>' +
        '<line x1="82" y1="120" x2="238" y2="120" stroke="#22d3ee" stroke-width="2.5"/>' +
        '<line x1="94" y1="84" x2="226" y2="84" stroke="#22d3ee" stroke-width="2"/>' +
        '<line x1="94" y1="156" x2="226" y2="156" stroke="#22d3ee" stroke-width="2"/>' +
        '<circle cx="160" cy="120" r="11" fill="#fde047"/>',
      luc_bat: '<rect width="320" height="240" fill="#1e1b4b"/>' +
        '<circle cx="242" cy="56" r="24" fill="#fef08a"/>' +
        '<path d="M0 165 Q80 120 160 155 T320 140 L320 240 L0 240 Z" fill="#312e81"/>' +
        '<line x1="56" y1="86" x2="178" y2="86" stroke="#f472b6" stroke-width="6" stroke-linecap="round"/>' +
        '<line x1="56" y1="112" x2="218" y2="112" stroke="#fde047" stroke-width="6" stroke-linecap="round"/>' +
        '<text x="56" y="76" fill="#fbcfe8" font-size="14" font-weight="800">6 tiếng</text>' +
        '<text x="56" y="138" fill="#fef08a" font-size="14" font-weight="800">8 tiếng</text>'
    };
    var inner = artMap[svgKey] || artMap.pythagore;
    return '<svg viewBox="0 0 320 240" xmlns="http://www.w3.org/2000/svg">' + inner + "</svg>";
  }

  /**
   * Biểu đồ SVG đường tích lũy điểm qua 4 vòng thi.
   */
  function renderScoreChart(players) {
    var labels = ["Bắt đầu", "Khởi động", "VCNV", "Tăng tốc", "Về đích"];
    var allVals = [0, 100];
    players.forEach(function (p) {
      var hist = p.roundScores || [0, 0, 0, 0, p.score || 0];
      hist.forEach(function (v) { allVals.push(v); });
    });
    var maxY = Math.max(100, Math.ceil(Math.max.apply(null, allVals) / 40) * 40);
    var W = 640, H = 220, padL = 48, padR = 24, padT = 22, padB = 34;
    var plotW = W - padL - padR, plotH = H - padT - padB;
    var grid = "";
    for (var g = 0; g <= 4; g++) {
      var val = Math.round((maxY * g) / 4);
      var gy = padT + plotH - (g / 4) * plotH;
      grid += '<line x1="' + padL + '" y1="' + gy.toFixed(1) + '" x2="' + (W - padR) + '" y2="' + gy.toFixed(1) +
        '" stroke="rgba(148,163,184,0.22)" stroke-dasharray="4 3"/>' +
        '<text x="' + (padL - 8) + '" y="' + (gy + 4).toFixed(1) + '" text-anchor="end" fill="#cbd5e1" font-size="11">' + val + "</text>";
    }
    var xLbls = labels.map(function (lb, i) {
      var lx = padL + (i / 4) * plotW;
      return '<text x="' + lx.toFixed(1) + '" y="' + (H - 10) + '" text-anchor="middle" fill="#cbd5e1" font-size="11" font-weight="700">' + lb + "</text>";
    }).join("");

    var lines = players.map(function (p, idx) {
      var color = p.color || SLOT_COLORS[idx % 4];
      var hist = p.roundScores || [0, 0, 0, 0, p.score || 0];
      var pts = hist.slice(0, 5).map(function (v, i) {
        var x = padL + (i / 4) * plotW;
        var y = padT + plotH - (Math.max(0, v) / maxY) * plotH;
        return x.toFixed(1) + "," + y.toFixed(1);
      });
      var dots = hist.slice(0, 5).map(function (v, i) {
        var x = padL + (i / 4) * plotW;
        var y = padT + plotH - (Math.max(0, v) / maxY) * plotH;
        return '<circle cx="' + x.toFixed(1) + '" cy="' + y.toFixed(1) + '" r="4.5" fill="' + color + '" stroke="#02091c" stroke-width="1.5"/>';
      }).join("");
      return '<polyline points="' + pts.join(" ") + '" fill="none" stroke="' + color + '" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>' + dots;
    }).join("");

    var legend = players.map(function (p, idx) {
      var color = p.color || SLOT_COLORS[idx % 4];
      var lx = padL + idx * 142;
      return '<rect x="' + lx + '" y="4" width="12" height="12" rx="3" fill="' + color + '"/>' +
        '<text x="' + (lx + 17) + '" y="14" fill="#f8fafc" font-size="11" font-weight="700">' +
        global.MathParser.escapeHtml(String(p.name || "").slice(0, 14)) + "</text>";
    }).join("");

    return '<svg viewBox="0 0 ' + W + " " + H + '" xmlns="http://www.w3.org/2000/svg">' +
      legend + grid + xLbls + lines + "</svg>";
  }

  global.StudioArt = {
    SLOT_COLORS: SLOT_COLORS,
    SUBJECT_META: SUBJECT_META,
    AVATARS: AVATARS,
    laurelSvg: laurelSvg,
    avatarSvg: avatarSvg,
    renderDiagram: renderDiagram,
    renderVcnvArt: renderVcnvArt,
    renderScoreChart: renderScoreChart
  };
})(window);
