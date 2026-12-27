/**
 * generator.js — Bộ sinh đề động VÔ HẠN (42 khuôn sinh đề phủ 3 tầng khối 1–5 / 6–9 / 10 HK1)
 * - Phân hóa ĐỘ KHÓ THẬT theo tier: easy / medium / hard / master (không chỉ đổi nhãn!)
 * - Mọi phép nhân trong đề và lời giải ghi rõ dấu nhân (× hoặc ·), tuyệt đối KHÔNG viết dính!
 * - Ranh giới nghiêm ngặt: KHÔNG đưa Parabol, Tổ hợp 10, Oxi hóa–Khử, Enthalpy, Động lượng vào gói *_10_hk1!
 * - Sinh cả câu Video Canvas 2D mang tham số động!
 */
(function (global) {
  "use strict";

  function ri(min, max) {
    return Math.floor(Math.random() * (max - min + 1)) + min;
  }
  function pick(arr) {
    return arr[ri(0, arr.length - 1)];
  }
  function gcd(a, b) {
    a = Math.abs(a); b = Math.abs(b);
    while (b) { var t = a % b; a = b; b = t; }
    return a || 1;
  }
  function uid(prefix) {
    return prefix + "_" + Date.now().toString(36) + "_" + Math.random().toString(36).slice(2, 7);
  }
  function fmtDec(val) {
    return String(val).replace(".", "{,}");
  }

  // Tạo 3 đáp án nhiễu hợp lý quanh nghiệm số
  function numOptions(ans, step) {
    var s = step || 1;
    var set = [ans];
    var deltas = [-2 * s, -s, s, 2 * s, 3 * s, -3 * s];
    while (set.length < 4) {
      var cand = Math.round((ans + pick(deltas)) * 100) / 100;
      if (set.indexOf(cand) === -1) set.push(cand);
    }
    return set.map(String);
  }

  // =========================================================================
  // 1) TOÁN 1–5 OLYMPIC (toan_1_5_oly) — 6 khuôn
  // =========================================================================
  function genToan15(tier) {
    var mode = ri(1, 6);
    if (mode === 1) {
      // Chữ số tận cùng lũy thừa a^n
      var base = pick(tier === "master" ? [3, 7, 8, 2] : [2, 3, 7, 9]);
      var exp = tier === "easy" ? ri(9, 25) : tier === "medium" ? ri(21, 99) : tier === "hard" ? ri(101, 499) : ri(1001, 2029);
      var cycles = { 2: [2, 4, 8, 6], 3: [3, 9, 7, 1], 7: [7, 9, 3, 1], 8: [8, 4, 2, 6], 9: [9, 1] };
      var cyc = cycles[base];
      var rem = (exp - 1) % cyc.length;
      var ans = cyc[rem];
      return {
        id: uid("gt15_ld"), pack: "toan_1_5_oly", subject: "toan", grade: "1-5", tier: tier, type: "number",
        prompt: "Chữ số tận cùng của tích $" + base + " \\times " + base + " \\times \\dots \\times " + base + "$ (gồm $" + exp + "$ thừa số $" + base + "$) là bao nhiêu?",
        answer: String(ans),
        explain: "Chu kì chữ số tận cùng của $" + base + "^n$ là $[" + cyc.join(", ") + "]$ (độ dài $" + cyc.length + "$). Vì $" + exp + " - 1 = " + Math.floor((exp - 1) / cyc.length) + " \\times " + cyc.length + " + " + rem + "$ nên tận cùng là $" + ans + "$."
      };
    }
    if (mode === 2) {
      // Tổng dãy cách đều
      var a1 = ri(1, 9);
      var d = tier === "master" ? pick([3, 4, 6, 7]) : pick([2, 3, 5]);
      var n = tier === "easy" ? ri(8, 12) : tier === "medium" ? ri(12, 20) : tier === "hard" ? ri(20, 35) : ri(35, 55);
      var an = a1 + (n - 1) * d;
      var sum = ((a1 + an) * n) / 2;
      return {
        id: uid("gt15_seq"), pack: "toan_1_5_oly", subject: "toan", grade: "1-5", tier: tier, type: "number",
        prompt: "Tính tổng dãy số cách đều: $S = " + a1 + " + " + (a1 + d) + " + " + (a1 + 2 * d) + " + \\dots + " + an + "$.",
        answer: String(sum),
        explain: "Số số hạng: $(" + an + " - " + a1 + ") \\div " + d + " + 1 = " + n + "$. Tổng: $(" + a1 + " + " + an + ") \\times " + n + " \\div 2 = " + sum + "$."
      };
    }
    if (mode === 3) {
      // Bài toán giả thiết tạm (gà & thỏ)
      var ga = ri(8, tier === "master" ? 40 : 25);
      var tho = ri(6, tier === "master" ? 35 : 22);
      var heads = ga + tho;
      var legs = ga * 2 + tho * 4;
      var askTho = Math.random() < 0.5;
      return {
        id: uid("gt15_gt"), pack: "toan_1_5_oly", subject: "toan", grade: "1-5", tier: tier, type: "number",
        prompt: "Có cả gà và thỏ, đếm được $" + heads + "$ cái đầu và $" + legs + "$ cái chân. Hỏi có bao nhiêu con " + (askTho ? "thỏ" : "gà") + "?",
        answer: String(askTho ? tho : ga),
        explain: "Giả sử toàn là gà: $" + heads + " \\times 2 = " + (heads * 2) + "$ chân. Số thỏ: $(" + legs + " - " + (heads * 2) + ") \\div 2 = " + tho + "$, số gà: $" + heads + " - " + tho + " = " + ga + "$."
      };
    }
    if (mode === 4) {
      // Đếm hình vuông trên lưới SVG
      var rows = tier === "easy" ? 2 : tier === "medium" ? 3 : ri(3, 4);
      var cols = tier === "master" ? ri(5, 6) : rows + ri(0, 2);
      var mn = Math.min(rows, cols);
      var total = 0;
      var steps = [];
      for (var k = 0; k < mn; k++) {
        var cnt = (rows - k) * (cols - k);
        total += cnt;
        steps.push((rows - k) + " \\times " + (cols - k));
      }
      return {
        id: uid("gt15_grid"), pack: "toan_1_5_oly", subject: "toan", grade: "1-5", tier: tier, type: "svg_number",
        diagram: { kind: "grid_count", rows: rows, cols: cols },
        prompt: "Đếm tổng số hình vuông (mọi kích cỡ) trong lưới $" + rows + " \\times " + cols + "$ dưới đây:",
        answer: String(total),
        explain: "Tổng số hình vuông: $" + steps.join(" + ") + " = " + total + "$."
      };
    }
    if (mode === 5) {
      // Chuyển động ngược chiều (video)
      var v1 = ri(35, 65);
      var v2 = ri(30, 55);
      var t = tier === "master" ? pick([1.5, 2.5, 3.5]) : ri(2, 4);
      var dist = (v1 + v2) * t;
      return {
        id: uid("gt15_car"), pack: "toan_1_5_oly", subject: "toan", grade: "1-5", tier: tier, type: "video_number",
        video: { scene: "toan_two_cars", params: { dist: dist, v1: v1, v2: v2 } },
        prompt: "Xem video: Hai xe xuất phát cùng lúc đi ngược chiều từ A và B cách nhau $" + dist + "\\text{ km}$, vận tốc $v_1 = " + v1 + "\\text{ km/h}$ và $v_2 = " + v2 + "\\text{ km/h}$. Sau bao nhiêu giờ hai xe gặp nhau?",
        answer: String(t),
        explain: "Tổng vận tốc: $" + v1 + " + " + v2 + " = " + (v1 + v2) + "\\text{ km/h}$. Thời gian gặp nhau: $" + dist + " \\div " + (v1 + v2) + " = " + t + "$ giờ."
      };
    }
    // Bắt tay / đấu vòng tròn
    var m = tier === "easy" ? ri(5, 7) : tier === "medium" ? ri(8, 12) : tier === "hard" ? ri(12, 18) : ri(18, 25);
    var games = (m * (m - 1)) / 2;
    return {
      id: uid("gt15_hs"), pack: "toan_1_5_oly", subject: "toan", grade: "1-5", tier: tier, type: "number",
      prompt: "Có $" + m + "$ đội bóng đá vòng tròn một lượt (hai đội bất kì gặp nhau đúng $1$ trận). Hỏi có tất cả bao nhiêu trận đấu?",
      answer: String(games),
      explain: "Số trận đấu: $\\frac{" + m + " \\times (" + m + " - 1)}{2} = \\frac{" + m + " \\times " + (m - 1) + "}{2} = " + games + "$."
    };
  }

  // =========================================================================
  // 2) TOÁN 6–9 HSG & CHUYÊN (toan_6_9_hsg) — 6 khuôn
  // =========================================================================
  function genToan69(tier) {
    var mode = ri(1, 6);
    if (mode === 1) {
      // Vi-ét: tính x1^2 + x2^2 hoặc x1^3 + x2^3
      var r1 = ri(1, tier === "master" ? 8 : 5);
      var r2 = ri(r1 + 1, tier === "master" ? 10 : 7);
      var s = r1 + r2, p = r1 * r2;
      if (tier === "master") {
        var cub = s * s * s - 3 * p * s;
        return {
          id: uid("gt69_v3"), pack: "toan_6_9_hsg", subject: "toan", grade: "6-9", tier: tier, type: "number",
          prompt: "Phương trình $x^2 - " + s + "x + " + p + " = 0$ có hai nghiệm $x_1, x_2$. Tính $x_1^3 + x_2^3$.",
          answer: String(cub),
          explain: "Theo Vi-ét: $x_1 + x_2 = " + s + "$, $x_1 \\cdot x_2 = " + p + "$. Do đó $x_1^3 + x_2^3 = " + s + "^3 - 3 \\times " + p + " \\times " + s + " = " + cub + "$."
        };
      }
      var sq = s * s - 2 * p;
      return {
        id: uid("gt69_v2"), pack: "toan_6_9_hsg", subject: "toan", grade: "6-9", tier: tier, type: "number",
        prompt: "Phương trình $x^2 - " + s + "x + " + p + " = 0$ có hai nghiệm $x_1, x_2$. Tính $x_1^2 + x_2^2$.",
        answer: String(sq),
        explain: "$x_1^2 + x_2^2 = (x_1 + x_2)^2 - 2 \\times x_1 \\cdot x_2 = " + s + "^2 - 2 \\times " + p + " = " + sq + "$."
      };
    }
    if (mode === 2) {
      // AM-GM: GTNN của ax + b/x
      var k = ri(2, tier === "master" ? 7 : 5);
      var a = tier === "easy" ? 1 : ri(1, 3);
      var b = a * k * k;
      var ans = 2 * a * k;
      return {
        id: uid("gt69_am"), pack: "toan_6_9_hsg", subject: "toan", grade: "6-9", tier: tier, type: "number",
        prompt: "Với $x > 0$, tìm giá trị nhỏ nhất của biểu thức $P = " + (a === 1 ? "" : a) + "x + \\frac{" + b + "}{x}$.",
        answer: String(ans),
        explain: "Theo BĐT AM–GM: $P \\ge 2 \\times \\sqrt{" + a + " \\times " + b + "} = 2 \\times " + (a * k) + " = " + ans + "$. Đạt khi $x = " + k + "$."
      };
    }
    if (mode === 3) {
      // Đếm ước nguyên dương của n = 2^a * 3^b * 5^c
      var ea = ri(1, 4), eb = ri(1, 3), ec = tier === "master" ? ri(1, 2) : (Math.random() < 0.5 ? 1 : 0);
      var num = Math.pow(2, ea) * Math.pow(3, eb) * Math.pow(5, ec);
      var divCount = (ea + 1) * (eb + 1) * (ec + 1);
      var fac = "2^" + ea + " \\times 3^" + eb + (ec ? " \\times 5^" + ec : "");
      return {
        id: uid("gt69_div"), pack: "toan_6_9_hsg", subject: "toan", grade: "6-9", tier: tier, type: "number",
        prompt: "Số tự nhiên $" + num + "$ có tất cả bao nhiêu ước số nguyên dương?",
        answer: String(divCount),
        explain: "Phân tích: $" + num + " = " + fac + "$. Số ước: $(" + ea + "+1) \\times (" + eb + "+1)" + (ec ? " \\times (" + ec + "+1)" : "") + " = " + divCount + "$."
      };
    }
    if (mode === 4) {
      // Hệ thức lượng tam giác vuông AH^2 = BH * CH
      var u = ri(2, 6), v = ri(u + 1, 9);
      var bh = u * u, ch = v * v, ah = u * v;
      return {
        id: uid("gt69_htl"), pack: "toan_6_9_hsg", subject: "toan", grade: "6-9", tier: tier, type: "number",
        prompt: "Cho $\\triangle ABC$ vuông tại $A$ có đường cao $AH$. Biết $BH = " + bh + "$ và $CH = " + ch + "$. Tính $AH$.",
        answer: String(ah),
        explain: "Hệ thức lượng: $AH^2 = BH \\times CH = " + bh + " \\times " + ch + " = " + (ah * ah) + " \\Rightarrow AH = " + ah + "$."
      };
    }
    if (mode === 5) {
      // Đồng dư a^n mod m
      var mod = tier === "master" ? pick([5, 7, 9]) : pick([3, 4, 5]);
      var base = mod - 1;
      var ex = ri(25, 199);
      var r = ex % 2 === 0 ? 1 : mod - 1;
      return {
        id: uid("gt69_mod"), pack: "toan_6_9_hsg", subject: "toan", grade: "6-9", tier: tier, type: "number",
        prompt: "Tìm số dư khi chia $" + base + "^{" + ex + "}$ cho $" + mod + "$.",
        answer: String(r),
        explain: "Vì $" + base + " \\equiv -1 \\pmod{" + mod + "}$ nên $" + base + "^{" + ex + "} \\equiv (-1)^{" + ex + "} \\equiv " + (r === 1 ? "1" : "-1 \\equiv " + r) + " \\pmod{" + mod + "}$."
      };
    }
    // Phương trình nghiệm nguyên xy + x + y = k
    var target = pick([5, 7, 11, 14, 15, 17, 19, 23]);
    var prod = target + 1;
    var count = 0;
    for (var d = 2; d <= prod / 2; d++) {
      if (prod % d === 0 && prod / d >= 2) count++;
    }
    return {
      id: uid("gt69_dio"), pack: "toan_6_9_hsg", subject: "toan", grade: "6-9", tier: tier, type: "number",
      prompt: "Có bao nhiêu cặp số nguyên dương $(x; y)$ thỏa mãn phương trình $x \\cdot y + x + y = " + target + "$?",
      answer: String(count),
      explain: "Biến đổi: $(x + 1) \\times (y + 1) = " + prod + "$ với $x + 1 \\ge 2, y + 1 \\ge 2$. Đếm các ước $d$ của $" + prod + "$ thỏa $2 \\le d \\le " + (prod / 2) + "$ được $" + count + "$ cặp."
    };
  }

  // =========================================================================
  // 3) TOÁN 10 HK1 (toan_10_hk1) — 6 khuôn (KHÔNG Parabol / Tổ hợp!)
  // =========================================================================
  function genToan10(tier) {
    var mode = ri(1, 6);
    if (mode === 1) {
      // Số tập con / giao hai đoạn nguyên
      if (tier === "easy") {
        var n = ri(3, 6);
        return {
          id: uid("gt10_sub"), pack: "toan_10_hk1", subject: "toan", grade: "10-HK1", tier: tier, type: "number",
          prompt: "Một tập hợp $A$ có $" + n + "$ phần tử. Hỏi tập hợp $A$ có bao nhiêu tập con?",
          answer: String(Math.pow(2, n)),
          explain: "Số tập con của tập có $n$ phần tử là $2^n = 2^" + n + " = " + Math.pow(2, n) + "$."
        };
      }
      var l1 = ri(-5, 0), r1 = ri(3, 8);
      var l2 = ri(-2, 2), r2 = ri(5, 11);
      var lo = Math.max(l1, l2), hi = Math.min(r1, r2);
      var cnt = Math.max(0, hi - lo - 1);
      return {
        id: uid("gt10_cap"), pack: "toan_10_hk1", subject: "toan", grade: "10-HK1", tier: tier, type: "number",
        prompt: "Cho hai tập $A = [" + l1 + "; " + r1 + ")$ và $B = (" + l2 + "; " + r2 + "]$. Có bao nhiêu số nguyên thuộc $A \\cap B$?",
        answer: String(cnt),
        explain: "$A \\cap B = (" + lo + "; " + hi + (r1 <= r2 ? ")" : "]") + "$. Đếm số nguyên cẩn thận được $" + (hi === r1 ? Math.max(0, hi - lo - 1) : Math.max(0, hi - lo)) + "$."
      };
    }
    if (mode === 2) {
      // Tích vô hướng hai vectơ
      var x1 = ri(-4, 6), y1 = ri(-4, 6), x2 = ri(-4, 6), y2 = ri(-4, 6);
      var dot = x1 * x2 + y1 * y2;
      return {
        id: uid("gt10_dot"), pack: "toan_10_hk1", subject: "toan", grade: "10-HK1", tier: tier, type: "number",
        prompt: "Cho $\\vec{u} = (" + x1 + "; " + y1 + ")$ và $\\vec{v} = (" + x2 + "; " + y2 + ")$. Tính tích vô hướng $\\vec{u} \\cdot \\vec{v}$.",
        answer: String(dot),
        explain: "$\\vec{u} \\cdot \\vec{v} = (" + x1 + ") \\times (" + x2 + ") + (" + y1 + ") \\times (" + y2 + ") = " + (x1 * x2) + " + (" + (y1 * y2) + ") = " + dot + "$."
      };
    }
    if (mode === 3) {
      // Định lý cosin a^2 = b^2 + c^2 - 2*b*c*cosA (với A=60° hoặc 120°)
      var b = ri(2, 5) * 2;
      var c = ri(2, 6) * 2;
      var is60 = tier !== "master" ? true : Math.random() < 0.5;
      var cosVal = is60 ? 0.5 : -0.5;
      var a2 = b * b + c * c - 2 * b * c * cosVal;
      var ang = is60 ? "60^\\circ" : "120^\\circ";
      return {
        id: uid("gt10_cos"), pack: "toan_10_hk1", subject: "toan", grade: "10-HK1", tier: tier, type: "svg_number",
        diagram: { kind: "triangle", a: "?", b: String(b), c: String(c), angle: (is60 ? "60°" : "120°") },
        prompt: "Cho $\\triangle ABC$ có $b = " + b + "$, $c = " + c + "$, $\\angle A = " + ang + "$. Tính bình phương cạnh $a^2$.",
        answer: String(a2),
        explain: "$a^2 = b^2 + c^2 - 2 \\times b \\times c \\times \\cos " + ang + " = " + (b * b) + " + " + (c * c) + " - 2 \\times " + b + " \\times " + c + " \\times (" + fmtDec(cosVal) + ") = " + a2 + "$."
      };
    }
    if (mode === 4) {
      // Thống kê: phương sai mẫu số liệu cách đều 5 phần tử
      var mean = ri(4, 15);
      var step = tier === "easy" ? 1 : tier === "medium" ? 2 : ri(2, 4);
      var arr = [mean - 2 * step, mean - step, mean, mean + step, mean + 2 * step];
      var variance = 2 * step * step; // ((2d)^2+d^2+0+d^2+(2d)^2)/5 = 10d^2/5 = 2d^2
      return {
        id: uid("gt10_var"), pack: "toan_10_hk1", subject: "toan", grade: "10-HK1", tier: tier, type: "number",
        prompt: "Tính phương sai $s^2$ của mẫu số liệu: $" + arr.join("; ") + "$.",
        answer: String(variance),
        explain: "Trung bình $\\bar{x} = " + mean + "$. Phương sai: $s^2 = \\frac{(-" + (2 * step) + ")^2 + (-" + step + ")^2 + 0^2 + " + step + "^2 + " + (2 * step) + "^2}{5} = \\frac{" + (10 * step * step) + "}{5} = " + variance + "$."
      };
    }
    if (mode === 5) {
      // Hê-rông phóng to tam giác (3,4,5) hoặc (13,14,15)
      var k = ri(1, tier === "master" ? 4 : 3);
      var sA = 3 * k, sB = 4 * k, sC = 5 * k;
      var area = 6 * k * k;
      var r = k;
      return {
        id: uid("gt10_her"), pack: "toan_10_hk1", subject: "toan", grade: "10-HK1", tier: tier, type: "number",
        prompt: "Cho $\\triangle ABC$ có độ dài ba cạnh $" + sA + "; " + sB + "; " + sC + "$. Tính bán kính đường tròn nội tiếp $r$ của tam giác.",
        answer: String(r),
        explain: "Nửa chu vi $p = \\frac{" + sA + " + " + sB + " + " + sC + "}{2} = " + (6 * k) + "$. Diện tích $S = " + area + "$. Suy ra $r = \\frac{S}{p} = \\frac{" + area + "}{" + (6 * k) + "} = " + r + "$."
      };
    }
    // Biểu thức đại số điền biểu thức kiểm thử tương đương (hỗ trợ biến x!)
    var c0 = ri(2, 6);
    var expr = "(x + " + c0 + ")^2";
    return {
      id: uid("gt10_alg"), pack: "toan_10_hk1", subject: "toan", grade: "10-HK1", tier: tier, type: "number",
      prompt: "Khai triển biểu thức $(x + " + c0 + ")^2$ thành đa thức bậc hai theo biến $x$ (dùng bàn phím Toán mini):",
      answer: "x^2 + " + (2 * c0) + "x + " + (c0 * c0),
      aliases: [expr],
      explain: "Hằng đẳng thức: $(x + " + c0 + ")^2 = x^2 + 2 \\times " + c0 + " \\cdot x + " + c0 + "^2 = x^2 + " + (2 * c0) + "x + " + (c0 * c0) + "$."
    };
  }

  // Sửa nhỏ mode 1 của genToan10 để biên đóng/mở khớp tuyệt đối với đáp án
  function genToan10Fixed(tier) {
    var q = genToan10(tier);
    if (q.id.indexOf("gt10_cap") === 0) {
      var l1 = ri(-5, -1), r1 = ri(4, 7);
      var l2 = ri(0, 2), r2 = ri(8, 12);
      // A = [l1; r1), B = (l2; r2] => A ∩ B = (l2; r1)
      var nums = [];
      for (var z = l2 + 1; z < r1; z++) nums.push(z);
      q.prompt = "Cho $A = [" + l1 + "; " + r1 + ")$ và $B = (" + l2 + "; " + r2 + "]$. Có bao nhiêu số nguyên thuộc $A \\cap B$?";
      q.answer = String(nums.length);
      q.explain = "$A \\cap B = (" + l2 + "; " + r1 + ")$ gồm các số nguyên: $" + nums.join(", ") + "$ (" + nums.length + " số).";
    }
    return q;
  }

  // =========================================================================
  // 4) VẬT LÝ (1–5 / 6–9 / 10 HK1) — KHÔNG Động lượng!
  // =========================================================================
  function genLy(grade, tier) {
    if (grade === "1-5") {
      if (Math.random() < 0.5) {
        var m2 = ri(2, 6), d2 = pick([20, 30, 40, 50, 60]);
        var mult = pick([2, 3]);
        var d1 = d2 / mult;
        var m1 = m2 * mult;
        return {
          id: uid("gl15_lev"), pack: "ly_1_5_oly", subject: "ly", grade: "1-5", tier: tier, type: "svg_number",
          diagram: { kind: "lever", m1: m1 + " kg", m2: "?", d1: d1 + " cm", d2: d2 + " cm" },
          prompt: "Đòn bẩy cân bằng: bên trái đặt $" + m1 + "\\text{ kg}$ cách điểm tựa $" + d1 + "\\text{ cm}$. Bên phải cách điểm tựa $" + d2 + "\\text{ cm}$ đặt vật nặng bao nhiêu $\\text{kg}$?",
          answer: String(m2),
          explain: "$m_1 \\times d_1 = m_2 \\times d_2 \\Rightarrow m_2 = \\frac{" + m1 + " \\times " + d1 + "}{" + d2 + "} = " + m2 + "\\text{ kg}$."
        };
      }
      var sec = pick([2, 3, 4]);
      var dist = (340 * sec) / 2;
      return {
        id: uid("gl15_echo"), pack: "ly_1_5_oly", subject: "ly", grade: "1-5", tier: tier, type: "number",
        prompt: "Bạn nghe thấy tiếng vang từ vách núi sau $" + sec + "$ giây ($v_{âm} = 340\\text{ m/s}$). Khoảng cách đến vách núi là bao nhiêu mét?",
        answer: String(dist),
        explain: "$d = \\frac{340 \\times " + sec + "}{2} = " + dist + "\\text{ m}$."
      };
    }

    if (grade === "6-9") {
      var mode = ri(1, 3);
      if (mode === 1) {
        var isPar = tier !== "easy";
        var r1 = pick([6, 12, 10, 20]), r2 = isPar ? r1 * 2 : pick([4, 8, 10]);
        var req = isPar ? (r1 * r2) / (r1 + r2) : r1 + r2;
        var curr = ri(1, 3);
        var u = Math.round(req * curr * 10) / 10;
        if (!Number.isInteger(u)) { r1 = 6; r2 = 12; req = 4; curr = ri(2, 5); u = req * curr; }
        return {
          id: uid("gl69_cir"), pack: "ly_6_9_hsg", subject: "ly", grade: "6-9", tier: tier, type: "svg_number",
          diagram: { kind: "circuit", type: isPar ? "parallel" : "series", r1: r1, r2: r2, u: u },
          prompt: "Cho mạch " + (isPar ? "song song" : "nối tiếp") + " gồm $R_1 = " + r1 + "\\,\\Omega$, $R_2 = " + r2 + "\\,\\Omega$ nối nguồn $U = " + u + "\\text{ V}$. Tính cường độ dòng mạch chính (A).",
          answer: String(curr),
          explain: "$R_{tđ} = " + req + "\\,\\Omega$. Định luật Ohm: $I = \\frac{U}{R_{tđ}} = \\frac{" + u + "}{" + req + "} = " + curr + "\\text{ A}$."
        };
      }
      if (mode === 2) {
        var r = pick([10, 15, 20, 25]), cur = ri(2, 5);
        return {
          id: uid("gl69_pow"), pack: "ly_6_9_hsg", subject: "ly", grade: "6-9", tier: tier, type: "number",
          prompt: "Một dây điện trở $R = " + r + "\\,\\Omega$ có dòng điện $I = " + cur + "\\text{ A}$ đi qua. Công suất tỏa nhiệt $P$ bằng bao nhiêu watt?",
          answer: String(cur * cur * r),
          explain: "$P = I^2 \\cdot R = " + cur + "^2 \\times " + r + " = " + (cur * cur * r) + "\\text{ W}$."
        };
      }
      var m1 = ri(1, 3), m2 = m1;
      var t1 = pick([20, 30]), t2 = pick([60, 70, 80]);
      var eq = (m1 * t1 + m2 * t2) / (m1 + m2);
      return {
        id: uid("gl69_th"), pack: "ly_6_9_hsg", subject: "ly", grade: "6-9", tier: tier, type: "number",
        prompt: "Pha $" + m1 + "\\text{ kg}$ nước ở $" + t1 + "^\\circ\\text{C}$ với $" + m2 + "\\text{ kg}$ nước ở $" + t2 + "^\\circ\\text{C}$. Bỏ qua tỏa nhiệt, nhiệt độ cân bằng là bao nhiêu $^\\circ\\text{C}$?",
        answer: String(eq),
        explain: "$t_{cb} = \\frac{" + m1 + " \\times " + t1 + " + " + m2 + " \\times " + t2 + "}{" + m1 + " + " + m2 + "} = " + eq + "^\\circ\\text{C}$."
      };
    }

    // Grade 10 HK1 (động học, rơi tự do giây cuối, ném ngang, Newton, ma sát, video)
    var m10 = ri(1, 5);
    if (m10 === 1) {
      var v0 = ri(0, 4) * 2, a = ri(2, 4), T = ri(3, 5);
      var s = v0 * T + 0.5 * a * T * T;
      return {
        id: uid("gl10_kin"), pack: "ly_10_hk1", subject: "ly", grade: "10-HK1", tier: tier, type: "video_number",
        video: { scene: "ly_kinematics", params: { v0: v0, a: a, T: T } },
        prompt: "Xem video mô phỏng: Vật xuất phát với $v_0 = " + v0 + "\\text{ m/s}$, gia tốc $a = " + a + "\\text{ m/s}^2$. Tính quãng đường đi sau $t = " + T + "\\text{ s}$ (mét).",
        answer: String(s),
        explain: "$s = v_0 \\cdot t + \\frac{1}{2} \\cdot a \\cdot t^2 = " + v0 + " \\times " + T + " + \\frac{1}{2} \\times " + a + " \\times " + T + "^2 = " + s + "\\text{ m}$."
      };
    }
    if (m10 === 2) {
      var tFall = tier === "easy" ? 2 : tier === "medium" ? 3 : ri(4, 6);
      var h = 5 * tFall * tFall;
      var lastS = h - 5 * (tFall - 1) * (tFall - 1);
      return {
        id: uid("gl10_ff"), pack: "ly_10_hk1", subject: "ly", grade: "10-HK1", tier: tier, type: "number",
        prompt: "Vật rơi tự do từ độ cao $h = " + h + "\\text{ m}$ ($g = 10\\text{ m/s}^2$). Quãng đường vật rơi trong giây cuối cùng là bao nhiêu mét?",
        answer: String(lastS),
        explain: "Thời gian rơi $t = \\sqrt{\\frac{2 \\times " + h + "}{10}} = " + tFall + "\\text{ s}$. Giây cuối: $" + h + " - \\frac{1}{2} \\times 10 \\times " + (tFall - 1) + "^2 = " + lastS + "\\text{ m}$."
      };
    }
    if (m10 === 3) {
      var tN = ri(2, 4), hN = 5 * tN * tN, v0N = ri(10, 20);
      return {
        id: uid("gl10_proj"), pack: "ly_10_hk1", subject: "ly", grade: "10-HK1", tier: tier, type: "number",
        prompt: "Ném ngang vật từ độ cao $h = " + hN + "\\text{ m}$ với $v_0 = " + v0N + "\\text{ m/s}$ ($g = 10\\text{ m/s}^2$). Tầm bay xa $L$ bằng bao nhiêu mét?",
        answer: String(v0N * tN),
        explain: "$t = \\sqrt{\\frac{2 \\times " + hN + "}{10}} = " + tN + "\\text{ s}$. Tầm xa $L = v_0 \\times t = " + v0N + " \\times " + tN + " = " + (v0N * tN) + "\\text{ m}$."
      };
    }
    if (m10 === 4) {
      var mass = ri(2, 6), mu = pick([0.2, 0.25, 0.3]);
      var fms = mass * mu * 10;
      var accel = ri(1, 5);
      var fPull = fms + mass * accel;
      return {
        id: uid("gl10_fr"), pack: "ly_10_hk1", subject: "ly", grade: "10-HK1", tier: tier, type: "number",
        prompt: "Vật $m = " + mass + "\\text{ kg}$ chịu lực kéo ngang $F = " + fPull + "\\text{ N}$, hệ số ma sát $\\mu = " + fmtDec(mu) + "$ ($g = 10\\text{ m/s}^2$). Tính gia tốc ($\\text{m/s}^2$).",
        answer: String(accel),
        explain: "$F_{ms} = " + fmtDec(mu) + " \\times " + mass + " \\times 10 = " + fms + "\\text{ N}$. Gia tốc $a = \\frac{" + fPull + " - " + fms + "}{" + mass + "} = " + accel + "\\text{ m/s}^2$."
      };
    }
    // Đồ thị v-t hình thang
    var vPeak = ri(2, 5) * 4, t1 = pick([2, 4]), t2 = pick([3, 5]);
    var distVt = 0.5 * t1 * vPeak + t2 * vPeak;
    return {
      id: uid("gl10_vt"), pack: "ly_10_hk1", subject: "ly", grade: "10-HK1", tier: tier, type: "svg_number",
      diagram: { kind: "vt_graph", points: [[0, 0], [t1, vPeak], [t1 + t2, vPeak]], xMax: t1 + t2, yMax: vPeak + 2 },
      prompt: "Từ đồ thị $v - t$, hãy tính tổng quãng đường vật đi được trong $" + (t1 + t2) + "$ giây (mét).",
      answer: String(distVt),
      explain: "Diện tích dưới đồ thị: $\\frac{1}{2} \\times " + t1 + " \\times " + vPeak + " + " + t2 + " \\times " + vPeak + " = " + distVt + "\\text{ m}$."
    };
  }

  // =========================================================================
  // 5) HÓA HỌC (1–5 / 6–9 / 10 HK1) — KHÔNG Oxi hóa–Khử / Enthalpy!
  // =========================================================================
  function genHoa(grade, tier) {
    if (grade === "1-5") {
      var salt = ri(10, 40), water = ri(40, 120);
      return {
        id: uid("gh15_mix"), pack: "hoa_1_5_oly", subject: "hoa", grade: "1-5", tier: tier, type: "number",
        prompt: "Hòa tan hoàn toàn $" + salt + "\\text{ g}$ muối ăn vào $" + water + "\\text{ g}$ nước sạch. Sau đó cô cạn hết nước thì thu được bao nhiêu gam muối khô?",
        answer: String(salt),
        explain: "Bay hơi chỉ tách nước ra khỏi dung dịch, toàn bộ $" + salt + "\\text{ g}$ muối rắn còn nguyên trong chén."
      };
    }

    if (grade === "6-9") {
      if (Math.random() < 0.5) {
        var mSol = pick([10, 15, 20, 25, 30, 40]);
        var pct = pick([10, 20, 25, 50]);
        var mDd = (mSol * 100) / pct;
        var mH2O = mDd - mSol;
        return {
          id: uid("gh69_cp"), pack: "hoa_6_9_hsg", subject: "hoa", grade: "6-9", tier: tier, type: "number",
          prompt: "Hòa tan $" + mSol + "\\text{ g}$ chất tan vào $" + mH2O + "\\text{ g}$ nước. Nồng độ phần trăm $C\\%$ của dung dịch là bao nhiêu %?",
          answer: String(pct),
          explain: "$m_{dd} = " + mSol + " + " + mH2O + " = " + mDd + "\\text{ g}$. $C\\% = \\frac{" + mSol + "}{" + mDd + "} \\times 100\\% = " + pct + "\\%$."
        };
      }
      var volMl = pick([100, 200, 250, 500]);
      var cm = pick([0.5, 1, 2]);
      var mol = (volMl / 1000) * cm;
      return {
        id: uid("gh69_cm"), pack: "hoa_6_9_hsg", subject: "hoa", grade: "6-9", tier: tier, type: "number",
        prompt: "Trong $" + volMl + "\\text{ mL}$ dung dịch $NaOH$ nồng độ $" + fmtDec(cm) + "\\text{ M}$ có bao nhiêu mol $NaOH$?",
        answer: String(mol),
        explain: "$n = C_M \\times V = " + fmtDec(cm) + " \\times " + fmtDec(volMl / 1000) + " = " + fmtDec(mol) + "\\text{ mol}$."
      };
    }

    // Grade 10 HK1 (Tổng hạt p/n/e, Đồng vị, Bohr SVG, σ/π, Liên kết Δχ)
    var m = ri(1, 4);
    if (m === 1) {
      var atoms = [
        [6, 6, "Carbon (C)"], [7, 7, "Nitrogen (N)"], [8, 8, "Oxygen (O)"],
        [11, 12, "Sodium (Na)"], [12, 12, "Magnesium (Mg)"], [13, 14, "Aluminium (Al)"],
        [15, 16, "Phosphorus (P)"], [17, 18, "Chlorine (Cl)"], [19, 20, "Potassium (K)"]
      ];
      var at = pick(atoms);
      var p = at[0], n = at[1];
      var sum = 2 * p + n, diff = 2 * p - n;
      var askA = tier === "hard" || tier === "master";
      return {
        id: uid("gh10_pne"), pack: "hoa_10_hk1", subject: "hoa", grade: "10-HK1", tier: tier, type: "number",
        prompt: "Tổng số hạt $p, n, e$ trong nguyên tử $X$ là $" + sum + "$, số hạt mang điện nhiều hơn hạt không mang điện là $" + diff + "$. Tìm " + (askA ? "số khối $A$" : "số hiệu nguyên tử $Z$") + " của $X$.",
        answer: String(askA ? p + n : p),
        explain: "$2p + n = " + sum + "$, $2p - n = " + diff + " \\Rightarrow p = " + p + ", n = " + n + " \\Rightarrow A = " + (p + n) + "$ (" + at[2] + ")."
      };
    }
    if (m === 2) {
      var iso = pick([
        { el: "Cl", a1: 35, p1: 75, a2: 37, avg: 35.5 },
        { el: "Cu", a1: 63, p1: 73, a2: 65, avg: 63.54 },
        { el: "Br", a1: 79, p1: 50, a2: 81, avg: 80 },
        { el: "B", a1: 10, p1: 20, a2: 11, avg: 10.8 }
      ]);
      var p2 = 100 - iso.p1;
      return {
        id: uid("gh10_iso"), pack: "hoa_10_hk1", subject: "hoa", grade: "10-HK1", tier: tier, type: "number",
        prompt: "Nguyên tố " + iso.el + " có $2$ đồng vị $^{" + iso.a1 + "}" + iso.el + "$ ($" + iso.p1 + "\\%$) và $^{" + iso.a2 + "}" + iso.el + "$ ($" + p2 + "\\%$). Tính nguyên tử khối trung bình $\\bar{A}$.",
        answer: String(iso.avg),
        explain: "$\\bar{A} = \\frac{" + iso.a1 + " \\times " + iso.p1 + " + " + iso.a2 + " \\times " + p2 + "}{100} = " + fmtDec(iso.avg) + "$."
      };
    }
    if (m === 3) {
      var bList = [
        { z: 6, shells: [2, 4], name: "Chu kì 2, nhóm IVA" },
        { z: 8, shells: [2, 6], name: "Chu kì 2, nhóm VIA" },
        { z: 12, shells: [2, 8, 2], name: "Chu kì 3, nhóm IIA" },
        { z: 17, shells: [2, 8, 7], name: "Chu kì 3, nhóm VIIA" }
      ];
      var item = pick(bList);
      var opts = [item.name];
      bList.forEach(function (x) { if (x.name !== item.name) opts.push(x.name); });
      return {
        id: uid("gh10_bohr"), pack: "hoa_10_hk1", subject: "hoa", grade: "10-HK1", tier: tier, type: "svg_mcq",
        diagram: { kind: "bohr", z: item.z, shells: item.shells },
        prompt: "Dựa vào mô hình vỏ nguyên tử Bohr bên trên, vị trí của nguyên tố này trong bảng tuần hoàn là:",
        options: opts.slice(0, 4),
        answer: 0,
        explain: "Có $" + item.shells.length + "$ lớp electron (chu kì " + item.shells.length + ") và $" + item.shells[item.shells.length - 1] + "$ electron lớp ngoài cùng."
      };
    }
    // Tính chất liên kết theo hiệu độ âm điện
    var pairs = [
      { f: "NaCl", c1: 0.93, c2: 3.16, type: "Liên kết ion" },
      { f: "HCl", c1: 2.2, c2: 3.16, type: "Liên kết cộng hóa trị có cực" },
      { f: "Cl₂", c1: 3.16, c2: 3.16, type: "Liên kết cộng hóa trị không cực" },
      { f: "MgO", c1: 1.31, c2: 3.44, type: "Liên kết ion" }
    ];
    var pair = pick(pairs);
    var delta = Math.abs(pair.c2 - pair.c1).toFixed(2);
    return {
      id: uid("gh10_bond"), pack: "hoa_10_hk1", subject: "hoa", grade: "10-HK1", tier: tier, type: "mcq",
      prompt: "Biết độ âm điện hai nguyên tố trong phân tử $" + pair.f + "$ lần lượt là $" + fmtDec(pair.c1) + "$ và $" + fmtDec(pair.c2) + "$. Liên kết trong $" + pair.f + "$ thuộc loại:",
      options: [pair.type, "Liên kết hydrogen", pair.type === "Liên kết ion" ? "Liên kết CHT không cực" : "Liên kết ion", "Liên kết kim loại"],
      answer: 0,
      explain: "Hiệu độ âm điện $\\Delta\\chi = |" + fmtDec(pair.c2) + " - " + fmtDec(pair.c1) + "| = " + fmtDec(delta) + "$."
    };
  }

  // =========================================================================
  // 6) TIẾNG ANH (1–5 / 6–9 / 10 HK1) — sinh đa ngữ cảnh
  // =========================================================================
  function genAnh(grade, tier) {
    var bank15 = [
      { p: "Listen! The birds ____ loudly in the garden.", o: ["are singing", "sing", "sang", "have sung"], e: "“Listen!” báo hiệu hành động đang xảy ra → Hiện tại tiếp diễn." },
      { p: "My sister goes to the club ____ Saturdays.", o: ["on", "in", "at", "by"], e: "Dùng `on` trước các thứ trong tuần." },
      { p: "How ____ apples do we need for the pie?", o: ["many", "much", "a little", "any of"], e: "`apples` là danh từ đếm được số nhiều → `How many`." }
    ];
    var bank69 = [
      { p: "If Tom ____ earlier, he wouldn't miss the train every Monday.", o: ["woke up", "wakes up", "will wake up", "had woken"], e: "Điều kiện loại 2: `If + S + V2, S + would + V`." },
      { p: "She avoids ____ too much sugar before important exams.", o: ["eating", "to eat", "eat", "ate"], e: "`avoid + V-ing`." },
      { p: "The laptop ____ I borrowed yesterday works super fast.", o: ["which", "who", "whose", "where"], e: "Đại từ quan hệ thay cho vật (`laptop`) làm tân ngữ → `which`." },
      { p: "They haven’t seen each other ____ 2022.", o: ["since", "for", "ago", "in"], e: "Mốc thời gian cụ thể (`2022`) đi với `since`." }
    ];
    var bank10 = [
      { p: "[Unit 1] Usually Dad cooks dinner, ____ tonight Mum is making pho.", o: ["but", "so", "for", "or"], e: "Hai vế tương phản trong câu ghép → `but`." },
      { p: "[Unit 2] A lot of trees ____ in the city park every spring.", o: ["are planted", "plant", "are planting", "planted"], e: "Bị động hiện tại đơn: `are + V3/ed`." },
      { p: "[Unit 4] While I ____ my homework, my friend texted me the room code.", o: ["was doing", "did", "have done", "do"], e: "`While` + quá khứ tiếp diễn cho hành động đang diễn ra." },
      { p: "[Unit 5] Modern apps allow students ____ anytime and anywhere.", o: ["to study", "studying", "study", "studied"], e: "`allow + O + to V`." }
    ];
    var chosen = grade === "1-5" ? pick(bank15) : grade === "6-9" ? pick(bank69) : pick(bank10);
    return {
      id: uid("ga_" + grade), pack: grade === "1-5" ? "anh_1_5_oly" : grade === "6-9" ? "anh_6_9_hsg" : "anh_10_hk1",
      subject: "anh", grade: grade, tier: tier, type: "mcq",
      prompt: chosen.p, options: chosen.o.slice(), answer: 0, explain: chosen.e
    };
  }

  // Video câu hỏi chuyên biệt (video_essay pack) trải đủ 6 môn
  function genVideoEssay(tier) {
    var pickIdx = ri(1, 5);
    if (pickIdx === 1) {
      var len = pick([8, 10, 12]), h = pick([4, 6, 8]);
      return {
        id: uid("gv_toan"), pack: "video_essay", subject: "toan", grade: "10-HK1", tier: tier, type: "video_number",
        video: { scene: "toan_moving_point", params: { len: len, height: h } },
        prompt: "Xem video: Điểm $M$ chạy trên cung có độ cao cực đại $h = " + h + "$ phía trên đoạn $AB = " + len + "$. Diện tích lớn nhất của $\\triangle MAB$ bằng bao nhiêu?",
        answer: String((len * h) / 2),
        explain: "$S_{max} = \\frac{1}{2} \\times AB \\times h_{max} = \\frac{1}{2} \\times " + len + " \\times " + h + " = " + ((len * h) / 2) + "$."
      };
    }
    if (pickIdx === 2) {
      var r = pick([4, 6, 8]), u = r * ri(2, 4);
      return {
        id: uid("gv_ly"), pack: "video_essay", subject: "ly", grade: "6-9", tier: tier, type: "video_number",
        video: { scene: "ly_circuit", params: { r: r, u: u } },
        prompt: "Xem video mô phỏng mạch điện ($R = " + r + "\\,\\Omega$, $U = " + u + "\\text{ V}$). Cường độ dòng điện qua mạch bằng bao nhiêu ampe?",
        answer: String(u / r),
        explain: "Định luật Ohm: $I = \\frac{U}{R} = \\frac{" + u + "}{" + r + "} = " + (u / r) + "\\text{ A}$."
      };
    }
    if (pickIdx === 3) {
      return {
        id: uid("gv_hoa"), pack: "video_essay", subject: "hoa", grade: "10-HK1", tier: tier, type: "video_mcq",
        video: { scene: "hoa_ionic_bond", params: {} },
        prompt: "Xem video: Quá trình chuyển electron từ nguyên tử Na sang Cl tạo thành loại liên kết gì?",
        options: ["Liên kết ion (tĩnh điện giữa Na⁺ và Cl⁻)", "Liên kết hydrogen", "Liên kết cộng hóa trị không cực", "Liên kết kim loại"],
        answer: 0,
        explain: "Na nhường $1e$ tạo $Na^+$, Cl nhận $1e$ tạo $Cl^-$; lực hút tĩnh điện giữa hai ion trái dấu tạo liên kết ion."
      };
    }
    if (pickIdx === 4) {
      return {
        id: uid("gv_anh"), pack: "video_essay", subject: "anh", grade: "10-HK1", tier: tier, type: "video_mcq",
        video: { scene: "anh_dialogue", params: { line1: "Have you finished the project yet?", line2: "Not yet. I ____ it since yesterday." } },
        prompt: "Watch the animated dialogue and pick the correct verb form for Minh's reply:",
        options: ["have been doing", "did", "will do", "am do"],
        answer: 0,
        explain: "Dấu hiệu `since yesterday` cho hành động kéo dài từ quá khứ đến hiện tại → Hiện tại hoàn thành (tiếp diễn)."
      };
    }
    return {
      id: uid("gv_su"), pack: "video_essay", subject: "su", grade: "6-9", tier: tier, type: "video_mcq",
      video: { scene: "su_timeline", params: {} },
      prompt: "Quan sát dòng thời gian trong video: Mốc năm **1010** gắn với sự kiện trọng đại nào?",
      options: ["Lý Công Uẩn dời đô ra Thăng Long", "Ngô Quyền chiến thắng Bạch Đằng", "Lê Lợi kết thúc khởi nghĩa Lam Sơn", "Trần Hưng Đạo thắng quân Nguyên lần 3"],
      answer: 0,
      explain: "Năm 1010, vua Lý Thái Tổ ban Chiếu dời đô từ Hoa Lư ra Đại La và đổi tên thành Thăng Long."
    };
  }

  function generate(packId, tier) {
    var t = tier || "medium";
    switch (packId) {
      case "toan_1_5_oly": return genToan15(t);
      case "toan_6_9_hsg": return genToan69(t);
      case "toan_10_hk1": return genToan10Fixed(t);
      case "ly_1_5_oly": return genLy("1-5", t);
      case "ly_6_9_hsg": return genLy("6-9", t);
      case "ly_10_hk1": return genLy("10-HK1", t);
      case "hoa_1_5_oly": return genHoa("1-5", t);
      case "hoa_6_9_hsg": return genHoa("6-9", t);
      case "hoa_10_hk1": return genHoa("10-HK1", t);
      case "anh_1_5_oly": return genAnh("1-5", t);
      case "anh_6_9_hsg": return genAnh("6-9", t);
      case "anh_10_hk1": return genAnh("10-HK1", t);
      case "video_essay": return genVideoEssay(t);
      default: return null;
    }
  }

  global.ProceduralGen = {
    generate: generate,
    numOptions: numOptions,
    supportedPacks: [
      "toan_1_5_oly", "toan_6_9_hsg", "toan_10_hk1",
      "ly_1_5_oly", "ly_6_9_hsg", "ly_10_hk1",
      "hoa_1_5_oly", "hoa_6_9_hsg", "hoa_10_hk1",
      "anh_1_5_oly", "anh_6_9_hsg", "anh_10_hk1",
      "video_essay"
    ]
  };
})(window);
