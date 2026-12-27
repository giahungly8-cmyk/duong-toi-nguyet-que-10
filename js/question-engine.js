/**
 * question-engine.js — Quản lý 20 gói câu hỏi, Shuffle Bag chống lặp localStorage,
 * xáo trộn ngẫu nhiên phương án (KHÔNG bao giờ để đáp án luôn là A),
 * Sổ tay câu sai & nhập bộ đề .json tùy chọn.
 */
(function (global) {
  "use strict";

  var SEEN_KEY = "dtnq10_seen_ids_v1";
  var MISTAKES_KEY = "dtnq10_mistakes_v1";
  var CUSTOM_PACK_KEY = "dtnq10_custom_questions_v1";

  var PACK_META = [
    // Nhóm A — Khối 10 Học kỳ 1 (Mặc định BẬT)
    { id: "toan_10_hk1", group: "A", subject: "toan", grade: "10-HK1", name: "Toán 10 HK1", defaultOn: true },
    { id: "ly_10_hk1", group: "A", subject: "ly", grade: "10-HK1", name: "Vật lý 10 HK1", defaultOn: true },
    { id: "hoa_10_hk1", group: "A", subject: "hoa", grade: "10-HK1", name: "Hóa học 10 HK1", defaultOn: true },
    { id: "van_10_hk1", group: "A", subject: "van", grade: "10-HK1", name: "Ngữ văn 10 HK1", defaultOn: true },
    { id: "anh_10_hk1", group: "A", subject: "anh", grade: "10-HK1", name: "Tiếng Anh 10 HK1 (Units 1–5)", defaultOn: true },
    { id: "su_10_hk1", group: "A", subject: "su", grade: "10-HK1", name: "Lịch sử 10 HK1", defaultOn: true },

    // Nhóm B — Khối 6–9 Nâng cao / HSG (Mặc định BẬT)
    { id: "toan_6_9_hsg", group: "B", subject: "toan", grade: "6-9", name: "Toán 6–9 HSG & Chuyên", defaultOn: true },
    { id: "ly_6_9_hsg", group: "B", subject: "ly", grade: "6-9", name: "Vật lý 6–9 (KHTN) HSG", defaultOn: true },
    { id: "hoa_6_9_hsg", group: "B", subject: "hoa", grade: "6-9", name: "Hóa học 6–9 (KHTN) HSG", defaultOn: true },
    { id: "van_6_9_hsg", group: "B", subject: "van", grade: "6-9", name: "Ngữ văn 6–9 HSG & Đọc hiểu", defaultOn: true },
    { id: "anh_6_9_hsg", group: "B", subject: "anh", grade: "6-9", name: "Tiếng Anh 6–9 Nâng cao", defaultOn: true },
    { id: "su_6_9_hsg", group: "B", subject: "su", grade: "6-9", name: "Lịch sử 6–9 HSG", defaultOn: true },

    // Nhóm C — Khối 1–5 Nâng cao / Olympic (Mặc định BẬT)
    { id: "toan_1_5_oly", group: "C", subject: "toan", grade: "1-5", name: "Toán 1–5 Olympic Tiểu học", defaultOn: true },
    { id: "ly_1_5_oly", group: "C", subject: "ly", grade: "1-5", name: "Khoa học (Lý) 1–5 Nâng cao", defaultOn: true },
    { id: "hoa_1_5_oly", group: "C", subject: "hoa", grade: "1-5", name: "Khoa học (Hóa) 1–5 Nâng cao", defaultOn: true },
    { id: "van_1_5_oly", group: "C", subject: "van", grade: "1-5", name: "Tiếng Việt 1–5 Nâng cao", defaultOn: true },
    { id: "anh_1_5_oly", group: "C", subject: "anh", grade: "1-5", name: "Tiếng Anh 1–5 Nâng cao", defaultOn: true },
    { id: "su_1_5_oly", group: "C", subject: "su", grade: "1-5", name: "Lịch sử 4–5 Nâng cao", defaultOn: true },

    // Nhóm D — Chuyên biệt & Mở rộng
    { id: "video_essay", group: "D", subject: "mix", grade: "1-10", name: "Video Mô phỏng Canvas & Tự luận", defaultOn: true },
    { id: "extended_extra", group: "D", subject: "mix", grade: "EXT", name: "Mở rộng HK2 & Lớp 11 nhẹ (Mặc định TẮT)", defaultOn: false }
  ];

  var GROUP_TITLES = {
    A: "Nhóm A — Khối 10 Học kỳ 1 (Trọng tâm)",
    B: "Nhóm B — Khối 6–9 Nâng cao / HSG",
    C: "Nhóm C — Khối 1–5 Nâng cao / Olympic",
    D: "Nhóm D — Chuyên biệt & Mở rộng"
  };

  var staticBank = [];
  var vcnvBank = [];
  var loaded = false;
  var seenIds = new Set();
  var usedInMatch = new Set();
  var mistakes = [];
  var customQuestions = [];

  function loadPersistence() {
    try {
      var s = JSON.parse(localStorage.getItem(SEEN_KEY) || "[]");
      if (Array.isArray(s)) seenIds = new Set(s);
    } catch (_) { seenIds = new Set(); }
    try {
      var m = JSON.parse(localStorage.getItem(MISTAKES_KEY) || "[]");
      if (Array.isArray(m)) mistakes = m;
    } catch (_) { mistakes = []; }
    try {
      var c = JSON.parse(localStorage.getItem(CUSTOM_PACK_KEY) || "[]");
      if (Array.isArray(c)) customQuestions = c;
    } catch (_) { customQuestions = []; }
  }

  function saveSeen() {
    try {
      localStorage.setItem(SEEN_KEY, JSON.stringify(Array.from(seenIds).slice(-1500)));
    } catch (_) { /* ignore */ }
  }

  function saveMistakes() {
    try {
      localStorage.setItem(MISTAKES_KEY, JSON.stringify(mistakes.slice(-180)));
    } catch (_) { /* ignore */ }
  }

  async function fetchJsonSafe(path) {
    var res = await fetch(path, { cache: "no-cache" });
    if (!res.ok) throw new Error("HTTP " + res.status);
    return res.json();
  }

  async function loadAllData() {
    loadPersistence();
    if (loaded && staticBank.length > 0) return true;

    try {
      var results = await Promise.all([
        fetchJsonSafe("./data/khoi_1_5.json"),
        fetchJsonSafe("./data/khoi_6_9.json"),
        fetchJsonSafe("./data/khoi_10_hk1.json"),
        fetchJsonSafe("./data/extended_extra.json"),
        fetchJsonSafe("./data/vcnv.json")
      ]);
      staticBank = [].concat(results[0], results[1], results[2], results[3]);
      vcnvBank = results[4] || [];
      loaded = true;
      return true;
    } catch (err) {
      // Dự phòng khi người dùng double-click index.html qua giao thức file://
      if (global.STATIC_DATA_BUNDLE) {
        var b = global.STATIC_DATA_BUNDLE;
        staticBank = [].concat(b.khoi_1_5 || [], b.khoi_6_9 || [], b.khoi_10_hk1 || [], b.extended_extra || []);
        vcnvBank = b.vcnv || [];
        loaded = true;
        return true;
      }
      throw err;
    }
  }

  function defaultPacksConfig() {
    var map = {};
    PACK_META.forEach(function (p) {
      map[p.id] = { enabled: p.defaultOn, tierOverride: "room" };
    });
    return map;
  }

  function normalizeCustomDist(dist) {
    var d = {
      easy: Math.max(0, Number((dist && dist.easy) || 0)),
      medium: Math.max(0, Number((dist && dist.medium) || 0)),
      hard: Math.max(0, Number((dist && dist.hard) || 0)),
      master: Math.max(0, Number((dist && dist.master) || 0))
    };
    var sum = d.easy + d.medium + d.hard + d.master;
    if (sum <= 0) return { easy: 15, medium: 40, hard: 30, master: 15 };
    return {
      easy: Math.round((d.easy * 100) / sum),
      medium: Math.round((d.medium * 100) / sum),
      hard: Math.round((d.hard * 100) / sum),
      master: Math.max(0, 100 - Math.round((d.easy * 100) / sum) - Math.round((d.medium * 100) / sum) - Math.round((d.hard * 100) / sum))
    };
  }

  function pickTier(settings, roundName, vdPoints) {
    var distMode = settings.distMode || "pure";
    if (distMode === "progressive") {
      if (roundName === "r1") return Math.random() < 0.45 ? "easy" : "medium";
      if (roundName === "r2") return "medium";
      if (roundName === "r3") return Math.random() < 0.7 ? "hard" : "medium";
      if (roundName === "r4") {
        if (vdPoints === 10) return "medium";
        if (vdPoints === 20) return "hard";
        return "master";
      }
      return "hard";
    }
    if (distMode === "custom") {
      var nd = normalizeCustomDist(settings.customDist);
      var r = Math.random() * 100;
      if (r < nd.easy) return "easy";
      if (r < nd.easy + nd.medium) return "medium";
      if (r < nd.easy + nd.medium + nd.hard) return "hard";
      return "master";
    }
    return settings.difficulty || "medium";
  }

  /**
   * Xáo trộn ngẫu nhiên mảng (Fisher–Yates) và cập nhật lại chỉ số đáp án đúng
   * Đảm bảo đáp án đúng KHÔNG bao giờ dính cứng ở A!
   */
  function shuffleQuestion(rawQ) {
    var q = JSON.parse(JSON.stringify(rawQ));
    if ((q.type === "mcq" || q.type === "svg_mcq" || q.type === "video_mcq") && Array.isArray(q.options) && q.options.length > 1) {
      var correctText = q.options[q.answer];
      var indexed = q.options.map(function (text, i) { return { text: text, orig: i }; });
      for (var i = indexed.length - 1; i > 0; i--) {
        var j = Math.floor(Math.random() * (i + 1));
        var tmp = indexed[i];
        indexed[i] = indexed[j];
        indexed[j] = tmp;
      }
      q.options = indexed.map(function (x) { return x.text; });
      q.answer = indexed.findIndex(function (x) { return x.orig === rawQ.answer; });
      if (q.answer < 0) q.answer = q.options.indexOf(correctText);
    }
    if (q.type === "order" && Array.isArray(q.options) && Array.isArray(q.answer)) {
      // Tạo mảng thứ tự hiển thị ngẫu nhiên, lưu mảng đáp án là vị trí đúng theo thứ tự chuẩn
      var tagged = q.options.map(function (text, origIdx) { return { text: text, targetPos: origIdx }; });
      for (var k = tagged.length - 1; k > 0; k--) {
        var r = Math.floor(Math.random() * (k + 1));
        var sw = tagged[k]; tagged[k] = tagged[r]; tagged[r] = sw;
      }
      // Đảm bảo ít nhất 2 phần tử khác thứ tự ban đầu
      if (tagged.every(function (it, idx) { return it.targetPos === idx; }) && tagged.length >= 2) {
        var z = tagged[0]; tagged[0] = tagged[1]; tagged[1] = z;
      }
      q.options = tagged.map(function (x) { return x.text; });
      // expected[step] = chỉ số thẻ trong q.options cần bấm ở bước step
      var seq = [];
      for (var st = 0; st < q.options.length; st++) {
        seq.push(tagged.findIndex(function (x) { return x.targetPos === st; }));
      }
      q.answer = seq;
    }
    return q;
  }

  function getEnabledPacks(settings) {
    var cfg = settings.packs || defaultPacksConfig();
    var scope = settings.scopeMixer || "mixed";
    return PACK_META.filter(function (pm) {
      var userCfg = cfg[pm.id];
      var on = userCfg ? !!userCfg.enabled : pm.defaultOn;
      if (!on) return false;
      if (scope === "10hk1" && pm.grade !== "10-HK1" && pm.id !== "video_essay") return false;
      if (scope === "1to9" && pm.grade !== "1-5" && pm.grade !== "6-9") return false;
      return true;
    }).map(function (p) { return p.id; });
  }

  function chooseGradeByScope(scope) {
    if (scope === "10hk1") return "10-HK1";
    if (scope === "1to9") return Math.random() < 0.65 ? "6-9" : "1-5";
    var r = Math.random();
    if (r < 0.55) return "10-HK1";
    if (r < 0.85) return "6-9";
    return "1-5";
  }

  function pickQuestion(settings, opts) {
    var o = opts || {};
    var tier = pickTier(settings, o.round || "r1", o.vdPoints);
    var enabledPacks = getEnabledPacks(settings);
    if (enabledPacks.length === 0) enabledPacks = ["toan_10_hk1", "ly_10_hk1", "hoa_10_hk1", "van_10_hk1", "anh_10_hk1", "su_10_hk1"];

    var packCfg = settings.packs || {};
    var allStatic = staticBank.concat(customQuestions);

    // Lọc theo môn nếu có yêu cầu (VD Khởi động đồng loạt đủ 6 môn hoặc gói Về đích)
    var candidatePacks = enabledPacks.slice();
    if (o.subject) {
      var bySubj = candidatePacks.filter(function (pid) {
        var meta = PACK_META.find(function (m) { return m.id === pid; });
        return meta && (meta.subject === o.subject || pid === "video_essay" || pid === "extended_extra");
      });
      if (bySubj.length > 0) candidatePacks = bySubj;
    }

    // Ưu tiên video cho câu Tăng tốc 4 hoặc khi yêu cầu preferVideo
    if (o.preferVideo && candidatePacks.indexOf("video_essay") !== -1 && global.ProceduralGen) {
      var vq = global.ProceduralGen.generate("video_essay", tier);
      if (vq && (!o.subject || vq.subject === o.subject)) {
        return shuffleQuestion(vq);
      }
    }

    // Tỉ lệ 42% sinh động bằng ProceduralGen nếu môn hỗ trợ (chống lặp vô hạn!)
    var scope = settings.scopeMixer || "mixed";
    var genPacks = candidatePacks.filter(function (pid) {
      return global.ProceduralGen && global.ProceduralGen.supportedPacks.indexOf(pid) !== -1;
    });
    if (!o.staticOnly && !o.preferEssay && genPacks.length > 0 && Math.random() < (o.genProb !== undefined ? o.genProb : 0.42)) {
      var targetGrade = chooseGradeByScope(scope);
      var matchingGen = genPacks.filter(function (pid) {
        var meta = PACK_META.find(function (m) { return m.id === pid; });
        return meta && meta.grade === targetGrade;
      });
      var gp = matchingGen.length > 0
        ? matchingGen[Math.floor(Math.random() * matchingGen.length)]
        : genPacks[Math.floor(Math.random() * genPacks.length)];
      var ov = packCfg[gp] && packCfg[gp].tierOverride;
      var effTier = ov && ov !== "room" ? ov : tier;
      var gq = global.ProceduralGen.generate(gp, effTier);
      if (gq) {
        if (!o.subject || gq.subject === o.subject) {
          return shuffleQuestion(gq);
        }
      }
    }

    // Lọc kho tĩnh + chống lặp localStorage
    var pool = allStatic.filter(function (q) {
      if (q.pack && candidatePacks.indexOf(q.pack) === -1 && !(o.subject && q.subject === o.subject)) return false;
      if (o.subject && q.subject !== o.subject) return false;
      if (o.preferEssay && q.type !== "essay") return false;
      if (o.noEssay && q.type === "essay") return false;
      if (usedInMatch.has(q.id)) return false;
      return true;
    });
    if (pool.length === 0) {
      pool = allStatic.filter(function (q) {
        if (o.subject && q.subject !== o.subject) return false;
        if (o.noEssay && q.type === "essay") return false;
        if (q.pack === "extended_extra" && candidatePacks.indexOf("extended_extra") === -1) return false;
        return !usedInMatch.has(q.id);
      });
    }
    if (pool.length === 0) {
      // Hết kho trong trận -> lấy lại từ kho tĩnh (ưu tiên không phải extended_extra nếu đang tắt)
      pool = allStatic.filter(function (q) {
        return q.pack !== "extended_extra" || candidatePacks.indexOf("extended_extra") !== -1;
      });
    }

    // Ưu tiên câu chưa từng mở (Shuffle Bag)
    var unseen = pool.filter(function (q) { return !seenIds.has(q.id); });
    if (unseen.length > 0) {
      pool = unseen;
    } else {
      // Đã đi hết 100% kho lọc -> xóa cờ seen cho các câu thuộc nhóm này để bắt đầu vòng mới
      pool.forEach(function (q) { seenIds.delete(q.id); });
    }

    // Ưu tiên đúng độ khó tier
    var exactTier = pool.filter(function (q) { return q.tier === tier; });
    if (exactTier.length > 0) pool = exactTier;

    var chosen = pool[Math.floor(Math.random() * pool.length)];
    if (!chosen) {
      return shuffleQuestion(global.ProceduralGen.generate("toan_10_hk1", tier));
    }

    markSeen(chosen.id);
    usedInMatch.add(chosen.id);
    return shuffleQuestion(chosen);
  }

  function markSeen(id) {
    if (!id) return;
    seenIds.add(id);
    saveSeen();
  }

  function resetMatchUsed() {
    usedInMatch = new Set();
  }

  function resetAllSeen() {
    seenIds = new Set();
    saveSeen();
  }

  function recordMistake(entry) {
    if (!entry || !entry.prompt) return;
    var item = {
      id: entry.id || ("m_" + Date.now()),
      subject: entry.subject || "toan",
      grade: entry.grade || "",
      round: entry.round || "",
      prompt: entry.prompt,
      userAnswer: entry.userAnswer !== undefined ? String(entry.userAnswer) : "(Bỏ trống/Hết giờ)",
      correctAnswer: entry.correctAnswer !== undefined ? String(entry.correctAnswer) : "",
      explain: entry.explain || "",
      at: Date.now()
    };
    mistakes.unshift(item);
    saveMistakes();
    return item;
  }

  function getProgressStats() {
    var bySubject = {};
    var byGrade = {};
    var all = staticBank.concat(customQuestions);
    all.forEach(function (q) {
      var s = q.subject || "toan";
      var g = q.grade || "10-HK1";
      if (!bySubject[s]) bySubject[s] = { total: 0, seen: 0 };
      if (!byGrade[g]) byGrade[g] = { total: 0, seen: 0 };
      bySubject[s].total++;
      byGrade[g].total++;
      if (seenIds.has(q.id)) {
        bySubject[s].seen++;
        byGrade[g].seen++;
      }
    });
    return {
      totalStatic: all.length,
      totalSeen: seenIds.size,
      bySubject: bySubject,
      byGrade: byGrade,
      vcnvCount: vcnvBank.length
    };
  }

  function importCustomJson(jsonText) {
    var arr = JSON.parse(jsonText);
    if (!Array.isArray(arr) || arr.length === 0) {
      throw new Error("File JSON phải là một mảng danh sách câu hỏi không rỗng.");
    }
    var valid = [];
    arr.forEach(function (q, idx) {
      if (!q || !q.prompt || q.answer === undefined) return;
      valid.push({
        id: q.id || ("cust_" + Date.now() + "_" + idx),
        pack: q.pack || "toan_10_hk1",
        subject: q.subject || "toan",
        grade: q.grade || "Tự nhập",
        tier: q.tier || "medium",
        type: q.type || (Array.isArray(q.options) ? "mcq" : "number"),
        options: q.options || undefined,
        parts: q.parts || undefined,
        answer: q.answer,
        aliases: q.aliases || [],
        explain: q.explain || "Câu hỏi từ bộ đề tự nhập."
      });
    });
    if (valid.length === 0) throw new Error("Không tìm thấy câu hỏi hợp lệ (cần có prompt và answer).");
    customQuestions = customQuestions.concat(valid);
    try { localStorage.setItem(CUSTOM_PACK_KEY, JSON.stringify(customQuestions)); } catch (_) {}
    return valid.length;
  }

  function clearCustomQuestions() {
    customQuestions = [];
    try { localStorage.removeItem(CUSTOM_PACK_KEY); } catch (_) {}
  }

  function getVcnvTopic(topicId) {
    if (!vcnvBank.length) return null;
    if (topicId && topicId !== "random") {
      var found = vcnvBank.find(function (t) { return t.id === topicId; });
      if (found) return JSON.parse(JSON.stringify(found));
    }
    return JSON.parse(JSON.stringify(vcnvBank[Math.floor(Math.random() * vcnvBank.length)]));
  }

  function sanitizeForPublic(q) {
    if (!q) return null;
    var pub = {
      id: q.id,
      pack: q.pack,
      subject: q.subject,
      grade: q.grade,
      tier: q.tier,
      type: q.type,
      essayLevel: q.essayLevel || null,
      prompt: q.prompt,
      options: q.options ? q.options.slice() : null,
      parts: q.parts ? q.parts.slice() : null,
      diagram: q.diagram || null,
      video: q.video || null
    };
    return pub;
  }

  function extractSecret(q) {
    if (!q) return null;
    return {
      id: q.id,
      answer: q.answer,
      aliases: q.aliases || [],
      barem: q.barem || null,
      rubric: q.rubric || null,
      explain: q.explain || ""
    };
  }

  function formatCorrectText(q, secret) {
    var ans = secret ? secret.answer : q.answer;
    if ((q.type === "mcq" || q.type === "tf" || q.type === "svg_mcq" || q.type === "video_mcq") && Array.isArray(q.options)) {
      var letter = ["A", "B", "C", "D"][ans] || "";
      return (letter ? letter + ". " : "") + (q.options[ans] !== undefined ? q.options[ans] : "");
    }
    if (q.type === "error_spot" && Array.isArray(q.parts)) {
      return "Cụm sai: “" + (q.parts[ans] || "") + "”";
    }
    if (q.type === "order" && Array.isArray(q.options) && Array.isArray(ans)) {
      return ans.map(function (idx, step) { return (step + 1) + ". " + q.options[idx]; }).join(" → ");
    }
    if (q.type === "essay") {
      return Array.isArray(secret && secret.barem) ? secret.barem.join(" • ") : "Đối chiếu Barem";
    }
    return String(ans !== undefined ? ans : "");
  }

  function gradeAnswer(q, secret, userVal) {
    var type = q.type;
    var ans = secret ? secret.answer : q.answer;
    var aliases = secret ? secret.aliases : q.aliases;
    if (userVal === null || userVal === undefined || userVal === "") return false;

    if (type === "mcq" || type === "tf" || type === "svg_mcq" || type === "video_mcq" || type === "error_spot") {
      return Number(userVal) === Number(ans);
    }
    if (type === "number" || type === "svg_number" || type === "video_number") {
      var res = global.MathParser.checkEquivalence(String(userVal), String(ans), { aliases: aliases });
      return !!res.ok;
    }
    if (type === "keyword") {
      return global.MathParser.checkKeyword(String(userVal), String(ans), aliases);
    }
    if (type === "order") {
      if (!Array.isArray(userVal) || !Array.isArray(ans) || userVal.length !== ans.length) return false;
      return ans.every(function (v, i) { return Number(userVal[i]) === Number(v); });
    }
    if (type === "essay") {
      if (secret && secret.rubric) {
        return global.MathParser.scoreShortEssay(String(userVal), secret.rubric);
      }
      return "advisory";
    }
    return false;
  }

  global.QuestionEngine = {
    PACK_META: PACK_META,
    GROUP_TITLES: GROUP_TITLES,
    loadAllData: loadAllData,
    defaultPacksConfig: defaultPacksConfig,
    normalizeCustomDist: normalizeCustomDist,
    pickQuestion: pickQuestion,
    markSeen: markSeen,
    resetMatchUsed: resetMatchUsed,
    resetAllSeen: resetAllSeen,
    recordMistake: recordMistake,
    getMistakes: function () { return mistakes.slice(); },
    clearMistakes: function () { mistakes = []; saveMistakes(); },
    getProgressStats: getProgressStats,
    importCustomJson: importCustomJson,
    clearCustomQuestions: clearCustomQuestions,
    getCustomCount: function () { return customQuestions.length; },
    getVcnvList: function () { return vcnvBank.slice(); },
    getVcnvTopic: getVcnvTopic,
    sanitizeForPublic: sanitizeForPublic,
    extractSecret: extractSecret,
    formatCorrectText: formatCorrectText,
    gradeAnswer: gradeAnswer
  };
})(window);
