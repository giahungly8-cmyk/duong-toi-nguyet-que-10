/**
 * math-parser.js
 * - Bộ phân tích & chấm tương đương đại số AN TOÀN (KHÔNG dùng eval / new Function)
 * - Hỗ trợ dấu nhân tường minh (×, ·, *) LẪN phép nhân ngầm (2x, 3y, 2(x+1), (x+1)(x-1), 2√(3), 3π, xy)
 * - Phân biệt chính xác ký tự dấu nhân '×' (U+00D7) với biến 'x'
 * - Hỗ trợ kiểm thử ngẫu nhiên đa điểm cho biểu thức chứa biến x, y
 * - Chuẩn hóa văn bản tiếng Việt / viết tắt tiếng Anh & renderer offline formatMath()
 */
(function (global) {
  "use strict";

  var FUNCS = {
    sqrt: Math.sqrt,
    abs: Math.abs,
    sin: Math.sin,
    cos: Math.cos,
    tan: Math.tan,
    ln: Math.log,
    log: function (v) { return Math.log(v) / Math.LN10; }
  };

  function escapeHtml(s) {
    return String(s || "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  /**
   * Tiền xử lý biểu thức người dùng/đề: giữ nguyên 'x' biến số,
   * chỉ chuyển ký tự dấu nhân '×' (U+00D7), '·' (U+00B7), '∗', dấu chia '÷', dấu trừ Unicode '−', dấu phẩy thập phân.
   */
  function preprocessExpr(raw) {
    var s = String(raw || "").trim();
    if (!s) return "";
    // Bỏ $ bao quanh nếu có
    s = s.replace(/\$/g, "");
    // Hỗ trợ một số lệnh LaTeX đơn giản nếu nằm trong đáp án
    s = s
      .replace(/\\times/g, "×")
      .replace(/\\cdot/g, "·")
      .replace(/\\div/g, "÷")
      .replace(/\\pi/g, "π")
      .replace(/\\sqrt\s*\{([^}]*)\}/g, "sqrt($1)")
      .replace(/\\frac\s*\{([^}]*)\}\s*\{([^}]*)\}/g, "(($1)/($2))");

    // Chuyển đổi ký tự phép toán Unicode (KHÔNG chạm vào chữ 'x'!)
    s = s
      .replace(/[×·∗✕✖]/g, "*")
      .replace(/[÷]/g, "/")
      .replace(/[−–—]/g, "-")
      .replace(/√\s*\(/g, "sqrt(")
      .replace(/√\s*(\d+(?:[.,]\d+)?)/g, "sqrt($1)")
      .replace(/√\s*([a-zA-Zπ])/g, "sqrt($1)")
      .replace(/π/g, "pi");

    // Chuẩn hóa dấu phẩy thập phân tiếng Việt (ví dụ 0,5 -> 0.5, nhưng tránh ảnh hưởng trong tương lai nếu có list)
    s = s.replace(/(\d),(\d)/g, "$1.$2");
    // Bỏ dấu '=' ở đầu nếu học sinh gõ "= 12"
    s = s.replace(/^\s*=\s*/, "");
    // Bỏ khoảng trắng thừa
    s = s.replace(/\s+/g, "");
    // Bỏ dấu ngoặc vuông/nhọn -> ngoặc tròn
    s = s.replace(/\[/g, "(").replace(/\]/g, ")").replace(/\{/g, "(").replace(/\}/g, ")");
    // Chuẩn hóa ** -> ^
    s = s.replace(/\*\*/g, "^");
    // Chuyển chữ hoa biến X, Y -> x, y (sau khi đã đổi '×' sang '*')
    s = s.replace(/X/g, "x").replace(/Y/g, "y");
    // Chữ pi không phân biệt hoa thường
    s = s.replace(/PI/gi, "pi").replace(/SQRT/gi, "sqrt").replace(/ABS/gi, "abs")
      .replace(/SIN/gi, "sin").replace(/COS/gi, "cos").replace(/TAN/gi, "tan");
    return s;
  }

  function tokenize(raw) {
    var s = preprocessExpr(raw);
    if (!s) return [];
    var tokens = [];
    var i = 0;

    while (i < s.length) {
      var ch = s[i];
      if ((ch >= "0" && ch <= "9") || ch === ".") {
        var numStr = "";
        var dotSeen = false;
        while (i < s.length && ((s[i] >= "0" && s[i] <= "9") || s[i] === ".")) {
          if (s[i] === ".") {
            if (dotSeen) throw new Error("Số thập phân không hợp lệ");
            dotSeen = true;
          }
          numStr += s[i];
          i++;
        }
        var numVal = parseFloat(numStr);
        if (!isFinite(numVal)) throw new Error("Số không hợp lệ");
        tokens.push({ type: "num", value: numVal });
        continue;
      }

      if (ch === "+" || ch === "-" || ch === "*" || ch === "/" || ch === "^") {
        tokens.push({ type: "op", value: ch });
        i++;
        continue;
      }

      if (ch === "(" || ch === ")") {
        tokens.push({ type: "paren", value: ch });
        i++;
        continue;
      }

      if (/[a-zA-Z]/.test(ch)) {
        var word = "";
        while (i < s.length && /[a-zA-Z]/.test(s[i])) {
          word += s[i];
          i++;
        }
        var low = word.toLowerCase();
        if (low === "pi") {
          tokens.push({ type: "const", value: Math.PI });
        } else if (low === "e") {
          tokens.push({ type: "const", value: Math.E });
        } else if (FUNCS[low]) {
          tokens.push({ type: "func", value: low });
        } else {
          // Tách chuỗi biến ghép như "xy" -> x, y (phục vụ nhân ngầm)
          for (var j = 0; j < low.length; j++) {
            var v = low[j];
            if (v === "x" || v === "y" || v === "a" || v === "b" || v === "n" || v === "t" || v === "m") {
              tokens.push({ type: "var", value: v });
            } else {
              throw new Error("Ký hiệu không hỗ trợ: " + v);
            }
          }
        }
        continue;
      }

      if (ch === "%") {
        tokens.push({ type: "op", value: "/" });
        tokens.push({ type: "num", value: 100 });
        i++;
        continue;
      }

      throw new Error("Ký tự không hợp lệ: " + ch);
    }

    // Chèn toán tử '*' cho PHÉP NHÂN NGẦM (implicit multiplication)
    var out = [];
    for (var k = 0; k < tokens.length; k++) {
      var cur = tokens[k];
      if (out.length > 0) {
        var prev = out[out.length - 1];
        var prevCanMul =
          prev.type === "num" ||
          prev.type === "var" ||
          prev.type === "const" ||
          (prev.type === "paren" && prev.value === ")");
        var curCanMul =
          cur.type === "num" ||
          cur.type === "var" ||
          cur.type === "const" ||
          cur.type === "func" ||
          (cur.type === "paren" && cur.value === "(");
        if (prevCanMul && curCanMul) {
          out.push({ type: "op", value: "*" });
        }
      }
      out.push(cur);
    }
    return out;
  }

  function parseToAst(raw) {
    var tokens = tokenize(raw);
    if (tokens.length === 0) throw new Error("Biểu thức rỗng");
    var pos = 0;

    function peek() { return tokens[pos] || null; }
    function consume() { return tokens[pos++]; }

    function parseExpr() {
      var node = parseTerm();
      while (peek() && peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
        var op = consume().value;
        var right = parseTerm();
        node = { type: "bin", op: op, left: node, right: right };
      }
      return node;
    }

    function parseTerm() {
      var node = parseUnary();
      while (peek() && peek().type === "op" && (peek().value === "*" || peek().value === "/")) {
        var op = consume().value;
        var right = parseUnary();
        node = { type: "bin", op: op, left: node, right: right };
      }
      return node;
    }

    function parseUnary() {
      if (peek() && peek().type === "op" && (peek().value === "+" || peek().value === "-")) {
        var op = consume().value;
        var arg = parseUnary();
        return op === "-" ? { type: "neg", arg: arg } : arg;
      }
      return parsePower();
    }

    function parsePower() {
      var base = parsePrimary();
      if (peek() && peek().type === "op" && peek().value === "^") {
        consume();
        var exp = parseUnary(); // Cho phép 2^-3, -x^2 = -(x^2)
        return { type: "bin", op: "^", left: base, right: exp };
      }
      return base;
    }

    function parsePrimary() {
      var tok = peek();
      if (!tok) throw new Error("Thiếu toán hạng");

      if (tok.type === "num" || tok.type === "const") {
        consume();
        return { type: "num", value: tok.value };
      }
      if (tok.type === "var") {
        consume();
        return { type: "var", name: tok.value };
      }
      if (tok.type === "func") {
        var fn = consume().value;
        var arg;
        if (peek() && peek().type === "paren" && peek().value === "(") {
          consume();
          arg = parseExpr();
          if (!peek() || peek().type !== "paren" || peek().value !== ")") {
            throw new Error("Thiếu dấu đóng ngoặc ')'");
          }
          consume();
        } else {
          arg = parseUnary();
        }
        return { type: "func", name: fn, arg: arg };
      }
      if (tok.type === "paren" && tok.value === "(") {
        consume();
        var inner = parseExpr();
        if (!peek() || peek().type !== "paren" || peek().value !== ")") {
          throw new Error("Thiếu dấu đóng ngoặc ')'");
        }
        consume();
        return inner;
      }
      throw new Error("Cú pháp không hợp lệ");
    }

    var ast = parseExpr();
    if (pos < tokens.length) {
      throw new Error("Dư ký tự trong biểu thức");
    }
    return ast;
  }

  function evalAst(node, env) {
    if (!node) return NaN;
    switch (node.type) {
      case "num": return node.value;
      case "var": return env && Object.prototype.hasOwnProperty.call(env, node.name) ? env[node.name] : NaN;
      case "neg": return -evalAst(node.arg, env);
      case "func": {
        var v = evalAst(node.arg, env);
        var fn = FUNCS[node.name];
        return fn ? fn(v) : NaN;
      }
      case "bin": {
        var l = evalAst(node.left, env);
        var r = evalAst(node.right, env);
        if (node.op === "+") return l + r;
        if (node.op === "-") return l - r;
        if (node.op === "*") return l * r;
        if (node.op === "/") return r === 0 ? NaN : l / r;
        if (node.op === "^") return Math.pow(l, r);
      }
    }
    return NaN;
  }

  function collectVars(node, set) {
    if (!node) return set;
    if (node.type === "var") set.add(node.name);
    else if (node.type === "neg" || node.type === "func") collectVars(node.arg, set);
    else if (node.type === "bin") {
      collectVars(node.left, set);
      collectVars(node.right, set);
    }
    return set;
  }

  function evalSimple(expr, env) {
    var ast = parseToAst(expr);
    return evalAst(ast, env || {});
  }

  /**
   * So sánh tương đương đại số giữa đáp án người chơi và đáp án chuẩn.
   * Hỗ trợ danh sách aliases (ví dụ ["1/2", "0,5"]).
   */
  function checkEquivalence(userRaw, expectedRaw, options) {
    var opts = options || {};
    var tol = typeof opts.tol === "number" ? opts.tol : 1e-4;
    var candidates = Array.isArray(expectedRaw) ? expectedRaw : [expectedRaw];
    if (Array.isArray(opts.aliases)) candidates = candidates.concat(opts.aliases);

    var uAst;
    try {
      uAst = parseToAst(userRaw);
    } catch (_) {
      return { ok: false, reason: "parse_error" };
    }

    var uVars = collectVars(uAst, new Set());
    var testPoints = [
      { x: 1.37, y: 2.13, a: 1.5, b: 2.2, n: 3, t: 1.8, m: 2.4 },
      { x: 2.71, y: 0.89, a: 2.7, b: 1.4, n: 4, t: 2.3, m: 1.6 },
      { x: -1.43, y: 3.17, a: 3.1, b: 0.8, n: 5, t: 3.2, m: 0.9 },
      { x: 0.63, y: -1.27, a: 0.9, b: 2.8, n: 2, t: 0.7, m: 3.1 },
      { x: 3.41, y: 1.59, a: 1.8, b: 3.3, n: 6, t: 4.1, m: 2.2 },
      { x: -0.77, y: -2.03, a: 2.4, b: 1.9, n: 7, t: 1.2, m: 2.7 },
      { x: 4.13, y: 2.67, a: 3.5, b: 1.1, n: 8, t: 2.9, m: 1.3 }
    ];

    for (var c = 0; c < candidates.length; c++) {
      var cand = String(candidates[c] || "").trim();
      if (!cand) continue;
      var eAst;
      try {
        eAst = parseToAst(cand);
      } catch (_) {
        continue;
      }

      var allVars = collectVars(eAst, new Set(uVars));
      if (allVars.size === 0) {
        var uv = evalAst(uAst, {});
        var ev = evalAst(eAst, {});
        if (isFinite(uv) && isFinite(ev)) {
          var scale = Math.max(1, Math.abs(ev));
          if (Math.abs(uv - ev) <= tol * scale) {
            return { ok: true, value: uv, expected: ev };
          }
        }
      } else {
        var validCount = 0;
        var matchCount = 0;
        for (var p = 0; p < testPoints.length; p++) {
          var pt = testPoints[p];
          var uRes = evalAst(uAst, pt);
          var eRes = evalAst(eAst, pt);
          if (isFinite(uRes) && isFinite(eRes)) {
            validCount++;
            var sc = Math.max(1, Math.abs(eRes));
            if (Math.abs(uRes - eRes) <= Math.max(tol, 1e-5) * sc) {
              matchCount++;
            }
          } else if (isNaN(uRes) && isNaN(eRes)) {
            // Cùng không xác định tại điểm âm của căn bậc hai
            continue;
          } else {
            validCount++;
          }
        }
        if (validCount >= 3 && matchCount === validCount) {
          return { ok: true, symbolic: true };
        }
      }
    }
    return { ok: false, reason: "mismatch" };
  }

  /**
   * Chuẩn hóa văn bản tiếng Việt & rút gọn tiếng Anh cho câu keyword / tự luận Cấp 2.
   */
  function normalizeText(str) {
    var s = String(str || "").toLowerCase().trim();
    if (!s) return "";
    // Chuẩn hóa contractions tiếng Anh
    s = s
      .replace(/['’]/g, "'")
      .replace(/\bwon't\b/g, "will not")
      .replace(/\bcan't\b/g, "cannot")
      .replace(/\bdon't\b/g, "do not")
      .replace(/\bdoesn't\b/g, "does not")
      .replace(/\bdidn't\b/g, "did not")
      .replace(/\bisn't\b/g, "is not")
      .replace(/\baren't\b/g, "are not")
      .replace(/\bwasn't\b/g, "was not")
      .replace(/\bweren't\b/g, "were not")
      .replace(/\bhaven't\b/g, "have not")
      .replace(/\bhasn't\b/g, "has not")
      .replace(/\bit's\b/g, "it is")
      .replace(/\bi'm\b/g, "i am")
      .replace(/\bn't\b/g, " not")
      .replace(/'re\b/g, " are")
      .replace(/'ve\b/g, " have")
      .replace(/'ll\b/g, " will");
    // Bỏ dấu tiếng Việt
    s = s.replace(/đ/g, "d").replace(/Đ/g, "d");
    if (s.normalize) {
      s = s.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    }
    s = s.replace(/[^a-z0-9\s]/g, " ").replace(/\s+/g, " ").trim();
    return s;
  }

  function checkKeyword(userRaw, answer, aliases) {
    var u = normalizeText(userRaw);
    if (!u) return false;
    var list = [answer].concat(Array.isArray(aliases) ? aliases : []);
    for (var i = 0; i < list.length; i++) {
      var target = normalizeText(list[i]);
      if (target && u === target) return true;
    }
    return false;
  }

  /**
   * Chấm tự luận Cấp 2 theo từ khóa bắt buộc (keywords: [{words:[...], weight?}]).
   */
  function scoreShortEssay(userRaw, rubric) {
    var u = normalizeText(userRaw);
    if (!u) return 0;
    if (!Array.isArray(rubric) || rubric.length === 0) return 0;
    var hit = 0;
    for (var i = 0; i < rubric.length; i++) {
      var group = rubric[i];
      var words = Array.isArray(group) ? group : (group.aliases || [group]);
      for (var j = 0; j < words.length; j++) {
        var w = normalizeText(words[j]);
        if (w && u.indexOf(w) !== -1) {
          hit++;
          break;
        }
      }
    }
    var ratio = hit / rubric.length;
    if (ratio >= 0.85) return 1;
    if (ratio >= 0.45) return 0.5;
    return 0;
  }

  /**
   * formatMath(): chuyển đổi biểu thức Toán/Lý/Hóa chứa $...$ hoặc ký hiệu LaTeX
   * thành HTML sắc nét ngay cả khi 100% OFFLINE (đủ ×, ·, ÷, ±, ≤, ≥, ≠, ≈, √, phân số, mũ, chỉ số).
   */
  function renderLatexSnippet(tex) {
    var s = String(tex || "");
    // Căn trước, phân số sau
    s = s.replace(/\\dfrac/g, "\\frac").replace(/\\sqrt\s*\{([^{}]+)\}/g, "√($1)")
      .replace(/\\mathbb\{R\}/g, "ℝ").replace(/\\mathbb\{Z\}/g, "ℤ").replace(/\\mathbb\{N\}/g, "ℕ")
      .replace(/\\forall/g, "∀").replace(/\\exists/g, "∃").replace(/\\dots/g, "…").replace(/\\equiv/g, "≡")
      .replace(/\\lfloor/g, "⌊").replace(/\\rfloor/g, "⌋").replace(/\\propto/g, "∝").replace(/\\lim/g, "lim")
      .replace(/\\pmod\{([^{}]+)\}/g, "(mod $1)");
    for (var pass = 0; pass < 2; pass++) {
      s = s.replace(/\\frac\s*\{([^{}]+)\}\s*\{([^{}]+)\}/g, '<span class="frac"><span>$1</span><span>$2</span></span>');
    }
    s = s
      .replace(/\\sqrt\s*\{([^{}]+)\}/g, "√($1)")
      .replace(/\\times/g, "×")
      .replace(/\\cdot/g, "·")
      .replace(/\\div/g, "÷")
      .replace(/\\pm/g, "±")
      .replace(/\\le(?:q)?(?![a-z])/g, "≤")
      .replace(/\\ge(?:q)?/g, "≥")
      .replace(/\\ne(?:q)?/g, "≠")
      .replace(/\\approx/g, "≈")
      .replace(/\\infty/g, "∞")
      .replace(/\\in\b/g, "∈")
      .replace(/\\notin\b/g, "∉")
      .replace(/\\subset\b/g, "⊂")
      .replace(/\\cup\b/g, "∪")
      .replace(/\\cap\b/g, "∩")
      .replace(/\\emptyset\b/g, "∅")
      .replace(/\\Rightarrow/g, "⇒")
      .replace(/\\Leftrightarrow/g, "⇔")
      .replace(/\\rightarrow|\\to\b/g, "→")
      .replace(/\\perp/g, "⊥")
      .replace(/\\parallel/g, "∥")
      .replace(/\\triangle/g, "△")
      .replace(/\\angle/g, "∠")
      .replace(/\\circ/g, "°")
      .replace(/\\degree/g, "°")
      .replace(/\\pi\b/g, "π")
      .replace(/\\alpha\b/g, "α")
      .replace(/\\beta\b/g, "β")
      .replace(/\\gamma\b/g, "γ")
      .replace(/\\delta\b/g, "δ")
      .replace(/\\Delta/g, "Δ")
      .replace(/\\theta\b/g, "θ")
      .replace(/\\chi\b/g, "χ")
      .replace(/\\sigma\b/g, "σ")
      .replace(/\\lambda\b/g, "λ")
      .replace(/\\mu\b/g, "μ")
      .replace(/\\Omega\b/g, "Ω")
      .replace(/\\bar\{([^{}]+)\}/g, "<span style=\"text-decoration:overline\">$1</span>")
      .replace(/\\vec\{([^{}]+)\}/g, "$1⃗")
      .replace(/\\text\{([^{}]+)\}/g, "$1")
      .replace(/\\sin\b/g, "sin")
      .replace(/\\cos\b/g, "cos")
      .replace(/\\tan\b/g, "tan")
      .replace(/\\log\b/g, "log")
      .replace(/\\ln\b/g, "ln")
      .replace(/\^\{([^{}]+)\}/g, "<sup>$1</sup>")
      .replace(/\^([a-zA-Z0-9+\-]+)/g, "<sup>$1</sup>")
      .replace(/_\{([^{}]+)\}/g, "<sub>$1</sub>")
      .replace(/_([a-zA-Z0-9+\-]+)/g, "<sub>$1</sub>")
      .replace(/\\,/g, " ")
      .replace(/\\;/g, " ")
      .replace(/\\left|\\right/g, "")
      .replace(/\\\{/g, "{")
      .replace(/\\\}/g, "}");
    return s;
  }

  function formatMath(text) {
    if (text === null || text === undefined) return "";
    var raw = String(text);
    // Nếu có đoạn $...$ thì render riêng từng đoạn, còn ngoài vẫn dịch \times, \div...
    var parts = raw.split(/(\$[^$]+\$)/g);
    return parts.map(function (part) {
      if (part.length >= 2 && part[0] === "$" && part[part.length - 1] === "$") {
        var inner = escapeHtml(part.slice(1, -1));
        return '<span class="math-expr">' + renderLatexSnippet(inner) + "</span>";
      }
      var safe = escapeHtml(part);
      // Cũng hỗ trợ LaTeX rời ngoài dấu $
      if (safe.indexOf("\\") !== -1) {
        safe = renderLatexSnippet(safe);
      }
      // Xuống dòng sạch
      return safe.replace(/\n/g, "<br>");
    }).join("");
  }

  global.MathParser = {
    preprocessExpr: preprocessExpr,
    tokenize: tokenize,
    parseToAst: parseToAst,
    evalSimple: evalSimple,
    checkEquivalence: checkEquivalence,
    normalizeText: normalizeText,
    checkKeyword: checkKeyword,
    scoreShortEssay: scoreShortEssay,
    formatMath: formatMath,
    escapeHtml: escapeHtml
  };
})(window);
