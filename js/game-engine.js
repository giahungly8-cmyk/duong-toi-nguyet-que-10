/**
 * game-engine.js — Máy trạng thái 4 vòng thi + Câu hỏi phụ chuẩn Olympia
 *
 * Bảo đảm trọn vẹn 15 lỗi đã sửa:
 * - 4s đệm đọc đề: khóa toàn bộ input / chuông / Numpad Toán / order / textarea
 * - Khung đỏ giải thích >= 6s (thanh tiến trình + Tạm dừng đọc + Tiếp tục →)
 * - Chống lộ đáp án tuyệt đối trước khi chốt/hết giờ
 * - Vòng 1 Đồng loạt (6 câu đủ 6 môn) + Chung bấm chuông (bắt buộc bấm chuông mới được chọn đáp án;
 *   khóa chuông giữ sang ĐÚNG 1 câu kế tiếp; Bot AI tranh chuông theo tính cách)
 * - Vòng 2 VCNV (4 hàng ngang + Từ khóa _ _ _ + Bot AI + sai Từ khóa nghỉ 1 hàng ngang, tối đa 2 lần đoán)
 * - Vòng 3 Tăng tốc (4 câu 33s/38s/43s/48s, tính thời gian theo serverTimestamp, câu 4 ưu tiên Video Canvas)
 * - Vòng 4 Về đích (ĐỦ cả 4 thí sinh kể cả Bot AI; gói 10/20/30 tối đa 2 cùng môn; Sao hy vọng sàn 0;
 *   10s bấm chuông cướp điểm; Dự đoán kín Đúng/Sai; Ban cố vấn live cho tự luận Cấp 3)
 * - Câu hỏi phụ (hòa điểm cao nhất → tối đa 3 câu liên môn 28s, rồi xét số câu đúng & tổng thời gian)
 */
(function (global) {
  "use strict";

  var SUBJECT_ORDER = ["toan", "ly", "hoa", "van", "anh", "su"];

  var BOT_PROFILE = {
    easy: { acc: 0.56, reactMin: 2600, reactMax: 6200 },
    medium: { acc: 0.68, reactMin: 1700, reactMax: 4800 },
    hard: { acc: 0.78, reactMin: 1100, reactMax: 3500 },
    master: { acc: 0.84, reactMin: 750, reactMax: 2600 }
  };

  var PERSONA_MOD = {
    speed: { accBias: -0.04, speedMul: 0.72, buzzProb: 0.74 },
    steady: { accBias: 0.06, speedMul: 1.0, buzzProb: 0.52 },
    risky: { accBias: -0.02, speedMul: 0.85, buzzProb: 0.82 }
  };

  var currentSecret = null;
  var timers = [];
  var botTimers = [];
  var explainTimerId = null;
  var onUiHook = null;

  function clearAllTimers() {
    timers.forEach(clearTimeout);
    timers = [];
    botTimers.forEach(clearTimeout);
    botTimers = [];
    if (explainTimerId) {
      clearTimeout(explainTimerId);
      explainTimerId = null;
    }
  }

  function schedule(fn, ms, isBot) {
    var id = setTimeout(fn, Math.max(0, ms));
    if (isBot) botTimers.push(id);
    else timers.push(id);
    return id;
  }

  function getRoom() { return global.Network.getRoom(); }
  function isHost() { return global.Network.getStatus().isHost; }

  function getSettings() {
    var r = getRoom();
    return (r && r.settings) || {};
  }

  function getPresetRules(preset) {
    if (preset === "tv") {
      return { penaltyR1Shared: -5, timeFactor: 0.85, allowLifeline: false, stealPenalty: -15 };
    }
    if (preset === "standard") {
      return { penaltyR1Shared: -5, timeFactor: 1.0, allowLifeline: false, stealPenalty: -10 };
    }
    // Mặc định: Thư giãn
    return { penaltyR1Shared: 0, timeFactor: 1.0, allowLifeline: true, stealPenalty: -5 };
  }

  function calcDurationMs(baseSec, q, settings) {
    var rules = getPresetRules(settings.rulePreset || "relaxed");
    var bonus = Number(settings.bonusSec || 0);
    if (settings.smartBonus && q) {
      if (q.tier === "hard") bonus += 2;
      if (q.tier === "master") bonus += 4;
    }
    return Math.round((baseSec * rules.timeFactor + bonus) * 1000);
  }

  function addDelta(slot, pts, reason) {
    var r = getRoom();
    if (!r || !r.seats[String(slot)]) return;
    var s = r.seats[String(slot)];
    s.score = Math.max(0, (s.score || 0) + pts);
    s.lastDelta = { pts: pts, reason: reason || "", at: global.Network.serverNow() };
    global.Network.updateSeats(r.seats);
  }

  function snapshotRoundScores(roundIndex) {
    var r = getRoom();
    if (!r) return;
    for (var i = 0; i < 4; i++) {
      var s = r.seats[String(i)];
      if (s) {
        s.roundScores = s.roundScores || [0, 0, 0, 0, 0];
        s.roundScores[roundIndex] = s.score || 0;
      }
    }
    global.Network.updateSeats(r.seats);
  }

  function activeSeatsList() {
    var r = getRoom();
    if (!r) return [];
    var out = [];
    for (var i = 0; i < 4; i++) {
      var s = r.seats[String(i)];
      if (s && s.kind !== "empty") out.push(s);
    }
    return out;
  }

  function botDecideCorrect(seat, settings) {
    var tier = settings.difficulty || "medium";
    var base = BOT_PROFILE[tier] || BOT_PROFILE.medium;
    var mod = PERSONA_MOD[seat.persona] || PERSONA_MOD.steady;
    return Math.random() < Math.min(0.92, Math.max(0.35, base.acc + mod.accBias));
  }

  function botReactDelay(seat, settings, maxMs) {
    var tier = settings.difficulty || "medium";
    var base = BOT_PROFILE[tier] || BOT_PROFILE.medium;
    var mod = PERSONA_MOD[seat.persona] || PERSONA_MOD.steady;
    var raw = (base.reactMin + Math.random() * (base.reactMax - base.reactMin)) * mod.speedMul;
    return Math.min(Math.max(700, Math.round(raw)), Math.max(900, maxMs - 1400));
  }

  function makeWrongAnswer(q, secret) {
    if (Array.isArray(q.options) && q.options.length > 1) {
      var opts = [];
      for (var i = 0; i < q.options.length; i++) if (i !== secret.answer) opts.push(i);
      return opts[Math.floor(Math.random() * opts.length)];
    }
    if (q.type === "error_spot" && Array.isArray(q.parts)) {
      var es = [];
      for (var j = 0; j < q.parts.length; j++) if (j !== secret.answer) es.push(j);
      return es[Math.floor(Math.random() * es.length)];
    }
    return "0";
  }

  // Tạo hàm hiển thị khung đỏ/xanh giải thích >= 6s (hỗ trợ Tạm dừng đọc & Tiếp tục)
  function showRevealThen(revealObj, nextFn, minMs) {
    if (!isHost()) return;
    clearAllTimers();
    var r = getRoom();
    if (!r) return;
    var dur = Math.max(global.GAME_CONFIG.EXPLAIN_MIN_MS, minMs || global.GAME_CONFIG.EXPLAIN_MIN_MS);
    var now = global.Network.serverNow();
    var match = Object.assign({}, r.match, {
      subPhase: "reveal",
      timer: {
        readStartAt: 0,
        readEndAt: 0,
        phaseStartAt: now,
        phaseEndAt: now + dur,
        paused: false,
        pausedRemainingMs: 0,
        durationMs: dur
      },
      revealPending: true
    });
    pendingNextFn = nextFn;
    global.Network.publishReveal(revealObj);
    global.Network.publishMatch(match);

    if (explainTimerId) clearTimeout(explainTimerId);
    explainTimerId = setTimeout(function () {
      var curMatch = getRoom().match;
      if (curMatch && curMatch.timer && curMatch.timer.paused) return;
      var fn = pendingNextFn;
      pendingNextFn = null;
      if (fn) fn();
    }, dur);
  }

  var pendingNextFn = null;

  function togglePauseReveal() {
    if (!isHost()) {
      global.Network.sendAction({ type: "explain_pause" });
      return;
    }
    var r = getRoom();
    if (!r || !r.match || r.match.subPhase !== "reveal") return;
    var tm = r.match.timer;
    var now = global.Network.serverNow();
    if (!tm.paused) {
      tm.paused = true;
      tm.pausedRemainingMs = Math.max(1000, tm.phaseEndAt - now);
      if (explainTimerId) { clearTimeout(explainTimerId); explainTimerId = null; }
    } else {
      tm.paused = false;
      tm.phaseStartAt = now;
      tm.phaseEndAt = now + tm.pausedRemainingMs;
      explainTimerId = setTimeout(function () {
        var fn = pendingNextFn;
        pendingNextFn = null;
        if (fn) fn();
      }, tm.pausedRemainingMs);
    }
    global.Network.publishMatch(Object.assign({}, r.match, { timer: tm }));
  }

  function continueRevealNow() {
    if (!isHost()) {
      global.Network.sendAction({ type: "explain_continue" });
      return;
    }
    var r = getRoom();
    if (!r || !r.match || r.match.subPhase !== "reveal") return;
    if (explainTimerId) { clearTimeout(explainTimerId); explainTimerId = null; }
    var fn = pendingNextFn;
    pendingNextFn = null;
    if (fn) fn();
  }

  function logMistakeIfHost(q, secret, userAnswer, roundLabel, seatObj) {
    // Lưu câu sai của máy chủ nếu là chính mình, hoặc lưu vào matchMistakes để cả phòng xem lại sau trận
    var entry = {
      id: q.id,
      subject: q.subject,
      grade: q.grade,
      round: roundLabel,
      prompt: q.prompt,
      userAnswer: userAnswer,
      correctAnswer: global.QuestionEngine.formatCorrectText(q, secret),
      explain: secret.explain || "",
      byName: seatObj ? seatObj.name : ""
    };
    var r = getRoom();
    r.match.matchMistakes = r.match.matchMistakes || [];
    r.match.matchMistakes.push(entry);
    // Nếu là ghế của chính mình (hoặc Solo) -> lưu Sổ tay câu sai localStorage
    if (!seatObj || seatObj.playerId === global.Network.getStatus().playerId) {
      global.QuestionEngine.recordMistake(entry);
    }
  }

  // =========================================================================
  // BẮT ĐẦU TRẬN ĐẤU
  // =========================================================================
  function startMatch() {
    if (!isHost()) return;
    clearAllTimers();
    global.QuestionEngine.resetMatchUsed();
    var r = getRoom();
    if (!r) return;

    // Reset điểm & cờ đầu trận (giữ nguyên người & Bot)
    for (var i = 0; i < 4; i++) {
      var s = r.seats[String(i)];
      if (!s) continue;
      s.score = 0;
      s.roundScores = [0, 0, 0, 0, 0];
      s.lockedNext = false;
      s.lifelineUsed = false;
      s.starUsed = false;
      s.vcnvMissRow = false;
      s.vcnvGuessesLeft = 2;
      s.stats = { correct: 0, totalTimeMs: 0, steals: 0, ttFast: 0, vcnvWin: 0, predHit: 0, wrongCount: 0 };
    }
    global.Network.updateSeats(r.seats);
    global.Network.publishMeta({ status: "intro" });
    global.Network.publishMatch({
      phase: "intro",
      round: "intro",
      subPhase: "intro",
      matchMistakes: [],
      timer: { readStartAt: 0, readEndAt: 0, phaseStartAt: 0, phaseEndAt: 0, paused: false }
    });
    if (global.SoundFX) global.SoundFX.playIntro();

    schedule(function () {
      global.Network.publishMeta({ status: "playing" });
      startRound1();
    }, 3100);
  }

  // =========================================================================
  // VÒNG 1: KHỞI ĐỘNG (Đồng loạt 6 câu + Chung bấm chuông)
  // =========================================================================
  var r1Queue = [];
  var r1Idx = 0;
  var r1SharedTotal = 10;
  var r1SharedIdx = 0;

  function startRound1() {
    var settings = getSettings();
    var isBlitz = settings.matchLength === "blitz";
    r1Queue = SUBJECT_ORDER.slice(); // 6 câu đủ 6 môn
    r1Idx = 0;
    r1SharedTotal = isBlitz ? 5 : 10;
    r1SharedIdx = 0;
    if (global.SoundFX) global.SoundFX.startBgm("r1");
    runR1SoloNext();
  }

  function runR1SoloNext() {
    if (!isHost()) return;
    if (r1Idx >= r1Queue.length) {
      startR1Shared();
      return;
    }
    var subj = r1Queue[r1Idx++];
    var settings = getSettings();
    var q = global.QuestionEngine.pickQuestion(settings, { round: "r1", subject: subj, noEssay: true });
    var pub = global.QuestionEngine.sanitizeForPublic(q);
    var sec = global.QuestionEngine.extractSecret(q);
    currentSecret = { q: q, secret: sec };

    var isCalc = subj === "toan" || subj === "ly" || subj === "hoa";
    var durMs = calcDurationMs(isCalc ? 23 : 18, q, settings);
    var now = global.Network.serverNow();
    var readEnd = now + global.GAME_CONFIG.READ_LOCK_MS;
    var phaseEnd = readEnd + durMs;
    var roundKey = "r1_solo_" + r1Idx;

    global.Network.clearRoundAnswers(roundKey);
    global.Network.publishQuestion(pub, sec);
    global.Network.publishMatch(Object.assign({}, getRoom().match, {
      phase: "playing",
      round: "r1",
      subPhase: "r1_solo",
      roundKey: roundKey,
      qNumber: r1Idx,
      qTotal: r1Queue.length,
      buzzKey: "",
      buzzWinner: null,
      buzzDeltaMs: null,
      timer: { readStartAt: now, readEndAt: readEnd, phaseStartAt: readEnd, phaseEndAt: phaseEnd, paused: false, durationMs: durMs }
    }));

    // Lên lịch trả lời cho các Bot AI (sau 4s đệm đọc đề) — KHÔNG ghi đè slot của Host!
    activeSeatsList().forEach(function (seat) {
      if (seat.kind !== "bot") return;
      var delay = botReactDelay(seat, settings, durMs);
      schedule(function () {
        var ok = botDecideCorrect(seat, settings);
        recordBotAnswerDirectly(roundKey, seat, ok ? sec.answer : makeWrongAnswer(q, sec), delay);
        if (checkAllAnswered(roundKey)) resolveR1Solo(roundKey);
      }, global.GAME_CONFIG.READ_LOCK_MS + delay, true);
    });

    // Hết giờ thì chấm điểm đồng loạt
    schedule(function () {
      resolveR1Solo(roundKey);
    }, global.GAME_CONFIG.READ_LOCK_MS + durMs + 150);
  }

  function recordBotAnswerDirectly(roundKey, seat, value, elapsedMs) {
    var r = getRoom();
    if (!r) return;
    r.answers = r.answers || {};
    r.answers[roundKey] = r.answers[roundKey] || {};
    r.answers[roundKey][seat.playerId] = {
      slot: seat.slot,
      value: value,
      submittedAt: global.Network.serverNow(),
      elapsedMs: elapsedMs,
      isBot: true
    };
  }

  function checkAllAnswered(roundKey) {
    var r = getRoom();
    if (!r) return false;
    var ansMap = (r.answers && r.answers[roundKey]) || {};
    var seats = activeSeatsList();
    return seats.every(function (s) { return !!ansMap[s.playerId]; });
  }

  function resolveR1Solo(roundKey) {
    if (!isHost()) return;
    var r = getRoom();
    if (!r || r.match.subPhase !== "r1_solo") return;
    clearAllTimers();
    var cs = currentSecret;
    var ansMap = (r.answers && r.answers[roundKey]) || {};
    var myWrong = false;
    var myAnsText = "(Hết giờ)";
    var results = {};

    activeSeatsList().forEach(function (seat) {
      var sub = ansMap[seat.playerId];
      var ok = sub ? global.QuestionEngine.gradeAnswer(cs.q, cs.secret, sub.value) : false;
      results[seat.slot] = { ok: !!ok, value: sub ? sub.value : null };
      if (ok) {
        addDelta(seat.slot, 10, "Khởi động");
        seat.stats.correct++;
        seat.stats.totalTimeMs += (sub && sub.elapsedMs) || Math.max(500, (sub ? sub.submittedAt : r.match.timer.phaseEndAt) - r.match.timer.readEndAt);
      } else {
        seat.stats.wrongCount++;
        if (seat.playerId === global.Network.getStatus().playerId) {
          myWrong = true;
          myAnsText = sub ? String(sub.value) : "(Hết giờ)";
        }
      }
    });

    var correctText = global.QuestionEngine.formatCorrectText(cs.q, cs.secret);
    if (myWrong) {
      logMistakeIfHost(cs.q, cs.secret, myAnsText, "Khởi động (Đồng loạt)");
    }

    var mySeat = r.seats[String(global.Network.getStatus().mySlot)];
    var myOk = mySeat ? (results[mySeat.slot] && results[mySeat.slot].ok) : false;
    if (global.SoundFX) { if (myOk) global.SoundFX.playCorrect(); else global.SoundFX.playWrong(); }

    showRevealThen({
      qId: cs.q.id,
      answer: cs.secret.answer,
      correctText: correctText,
      explain: cs.secret.explain,
      results: results,
      isCorrectForMe: myOk,
      headline: myOk ? "Chính xác! +10 điểm" : "Chưa đúng / Hết giờ — Xem đáp án chuẩn"
    }, runR1SoloNext, 6000);
  }

  // --- Lượt chung bấm chuông (Khóa chuông GIỮ SANG ĐÚNG 1 CÂU KẾ TIẾP!) ---
  var lockedQueueCarry = {}; // { [slot]: true } — người vừa sai ở câu trước

  function startR1Shared() {
    lockedQueueCarry = {};
    runR1SharedNext();
  }

  function runR1SharedNext() {
    if (!isHost()) return;
    if (r1SharedIdx >= r1SharedTotal) {
      snapshotRoundScores(1);
      startRound2Vcnv();
      return;
    }
    r1SharedIdx++;
    var r = getRoom();
    // Áp dụng khóa chuông của đúng câu này (chuyển từ câu trước sang!)
    for (var i = 0; i < 4; i++) {
      if (r.seats[String(i)]) {
        r.seats[String(i)].lockedNext = !!lockedQueueCarry[i];
      }
    }
    lockedQueueCarry = {}; // Sẵn sàng nhận người bị khóa cho câu SAU
    global.Network.updateSeats(r.seats);

    var settings = getSettings();
    var q = global.QuestionEngine.pickQuestion(settings, { round: "r1", noEssay: true });
    var pub = global.QuestionEngine.sanitizeForPublic(q);
    var sec = global.QuestionEngine.extractSecret(q);
    currentSecret = { q: q, secret: sec };

    var buzzKey = "r1s_" + r1SharedIdx;
    var now = global.Network.serverNow();
    var readEnd = now + global.GAME_CONFIG.READ_LOCK_MS;
    var waitBuzzMs = 11000;
    global.Network.clearBuzz(buzzKey);
    global.Network.publishQuestion(pub, sec);
    global.Network.publishMatch(Object.assign({}, r.match, {
      phase: "playing",
      round: "r1",
      subPhase: "r1_shared_buzz",
      roundKey: buzzKey,
      qNumber: r1SharedIdx,
      qTotal: r1SharedTotal,
      buzzKey: buzzKey,
      buzzWinner: null,
      buzzDeltaMs: null,
      timer: { readStartAt: now, readEndAt: readEnd, phaseStartAt: readEnd, phaseEndAt: readEnd + waitBuzzMs, paused: false, durationMs: waitBuzzMs }
    }));

    // Bot AI tranh chuông sau 4s đệm đọc đề (chỉ Bot không bị khóa)
    activeSeatsList().forEach(function (seat) {
      if (seat.kind !== "bot" || seat.lockedNext) return;
      var mod = PERSONA_MOD[seat.persona] || PERSONA_MOD.steady;
      if (Math.random() > mod.buzzProb) return;
      var delay = botReactDelay(seat, settings, waitBuzzMs);
      schedule(function () {
        var m = getRoom().match;
        if (!m || m.subPhase !== "r1_shared_buzz" || m.buzzKey !== buzzKey || m.buzzWinner) return;
        onR1SharedWinner({ playerId: seat.playerId, slot: seat.slot, name: seat.name, at: global.Network.serverNow() }, buzzKey, true);
      }, global.GAME_CONFIG.READ_LOCK_MS + delay, true);
    });

    // Không ai bấm chuông -> chốt lộ đáp án
    schedule(function () {
      var m = getRoom().match;
      if (m && m.subPhase === "r1_shared_buzz" && !m.buzzWinner) {
        showRevealThen({
          qId: q.id,
          answer: sec.answer,
          correctText: global.QuestionEngine.formatCorrectText(q, sec),
          explain: sec.explain,
          isCorrectForMe: false,
          headline: "Hết thời gian giành chuông!"
        }, runR1SharedNext, 6000);
      }
    }, global.GAME_CONFIG.READ_LOCK_MS + waitBuzzMs + 150);
  }

  function onR1SharedWinner(winner, buzzKey, isBot) {
    if (!isHost()) return;
    var r = getRoom();
    if (!r || r.match.subPhase !== "r1_shared_buzz" || r.match.buzzKey !== buzzKey) return;
    clearAllTimers();
    if (global.SoundFX) global.SoundFX.playBuzz();

    var ansMs = calcDurationMs(13, currentSecret.q, getSettings());
    var now = global.Network.serverNow();
    global.Network.publishMatch(Object.assign({}, r.match, {
      subPhase: "r1_shared_ans",
      buzzWinner: winner,
      activeSeat: winner.slot,
      timer: { readStartAt: 0, readEndAt: 0, phaseStartAt: now, phaseEndAt: now + ansMs, paused: false, durationMs: ansMs }
    }));

    if (isBot) {
      var seat = r.seats[String(winner.slot)];
      schedule(function () {
        var ok = botDecideCorrect(seat, getSettings());
        resolveR1SharedAnswer(winner.slot, ok ? currentSecret.secret.answer : makeWrongAnswer(currentSecret.q, currentSecret.secret));
      }, 1600 + Math.random() * 1600, true);
    }

    schedule(function () {
      resolveR1SharedAnswer(winner.slot, null);
    }, ansMs + 150);
  }

  function resolveR1SharedAnswer(slot, userVal) {
    if (!isHost()) return;
    var r = getRoom();
    if (!r || r.match.subPhase !== "r1_shared_ans") return;
    clearAllTimers();
    var cs = currentSecret;
    var seat = r.seats[String(slot)];
    var ok = userVal !== null && global.QuestionEngine.gradeAnswer(cs.q, cs.secret, userVal);
    var rules = getPresetRules(getSettings().rulePreset || "relaxed");

    if (ok) {
      addDelta(slot, 10, "Bấm chuông");
      seat.stats.correct++;
      if (global.SoundFX) global.SoundFX.playCorrect();
    } else {
      seat.stats.wrongCount++;
      if (rules.penaltyR1Shared !== 0) addDelta(slot, rules.penaltyR1Shared, "Phạt chuông");
      // KHÓA CHUÔNG ĐÚNG 1 CÂU KẾ TIẾP (chuyển sang câu sau, KHÔNG xóa ngay cuối câu này!)
      lockedQueueCarry[slot] = true;
      if (global.SoundFX) global.SoundFX.playWrong();
      logMistakeIfHost(cs.q, cs.secret, userVal === null ? "(Hết giờ)" : String(userVal), "Khởi động (Bấm chuông)", seat);
    }

    var isMe = seat.playerId === global.Network.getStatus().playerId;
    showRevealThen({
      qId: cs.q.id,
      answer: cs.secret.answer,
      correctText: global.QuestionEngine.formatCorrectText(cs.q, cs.secret),
      explain: cs.secret.explain,
      results: (function () { var m = {}; m[slot] = { ok: ok }; return m; })(),
      isCorrectForMe: isMe && ok,
      headline: ok
        ? seat.name + " trả lời ĐÚNG! +10 điểm"
        : seat.name + " trả lời SAI" + (rules.penaltyR1Shared ? " (" + rules.penaltyR1Shared + "đ)" : "") + " — khóa chuông câu kế tiếp!"
    }, runR1SharedNext, 6000);
  }

  // =========================================================================
  // VÒNG 2: VƯỢT CHƯỚNG NGẠI VẬT (4 hàng ngang + 1 ô trung tâm + Bot AI + Phạt nghỉ 1 hàng)
  // =========================================================================
  var vcnvState = null;

  function startRound2Vcnv() {
    if (!isHost()) return;
    clearAllTimers();
    var settings = getSettings();
    var topic = global.QuestionEngine.getVcnvTopic(settings.vcnvTopicId || "random");
    var r = getRoom();
    for (var i = 0; i < 4; i++) {
      if (r.seats[String(i)]) {
        r.seats[String(i)].vcnvMissRow = false;
        r.seats[String(i)].vcnvGuessesLeft = 2;
      }
    }
    global.Network.updateSeats(r.seats);

    vcnvState = {
      topicId: topic.id,
      title: topic.title,
      svgKey: topic.svgKey,
      keywordLenMask: buildKeywordMask(topic.keyword),
      keywordSecret: topic.keyword,
      keywordAliases: topic.aliases || [],
      keywordExplain: topic.explain,
      openedTiles: [false, false, false, false],
      centerOpened: false,
      solvedKeyword: false,
      winnerName: "",
      rowStatus: ["idle", "idle", "idle", "idle"], // idle | active | solved | missed
      rowRevealedAnswers: ["", "", "", ""],
      currentRow: -1
    };
    if (global.SoundFX) global.SoundFX.startBgm("r2");
    openNextVcnvRow(0);
  }

  function buildKeywordMask(kw) {
    return String(kw || "").trim().split(/\s+/).map(function (w) {
      return w.replace(/./g, "_");
    }).join(" ");
  }

  function countUnopenedTiles() {
    return vcnvState.openedTiles.filter(function (x) { return !x; }).length;
  }

  function getPublicVcnv() {
    return {
      title: vcnvState.title,
      svgKey: vcnvState.svgKey,
      keywordMask: vcnvState.keywordLenMask,
      keywordRevealed: vcnvState.solvedKeyword ? vcnvState.keywordSecret : "",
      openedTiles: vcnvState.openedTiles.slice(),
      centerOpened: vcnvState.centerOpened,
      solvedKeyword: vcnvState.solvedKeyword,
      winnerName: vcnvState.winnerName,
      rowStatus: vcnvState.rowStatus.slice(),
      rowRevealedAnswers: vcnvState.rowRevealedAnswers.slice(),
      currentRow: vcnvState.currentRow,
      rowsMeta: vcnvState.rows.map(function (rw) {
        return { subject: rw.subject, len: rw.answer.replace(/\s+/g, "").length };
      })
    };
  }

  function openNextVcnvRow(idx) {
    if (!isHost()) return;
    if (vcnvState.solvedKeyword) {
      finishVcnv();
      return;
    }
    var topic = global.QuestionEngine.getVcnvTopic(vcnvState.topicId);
    vcnvState.rows = topic.rows;
    if (idx >= 4) {
      // Mở ô trung tâm rồi cho 10s cuối đoán Từ khóa
      vcnvState.centerOpened = true;
      if (global.SoundFX) global.SoundFX.playFlip();
      var finalNow = global.Network.serverNow();
      global.Network.publishMatch(Object.assign({}, getRoom().match, {
        round: "r2",
        subPhase: "r2_final_kw",
        vcnv: getPublicVcnv(),
        timer: { readStartAt: 0, readEndAt: 0, phaseStartAt: finalNow, phaseEndAt: finalNow + 12000, paused: false, durationMs: 12000 }
      }));
      schedule(finishVcnv, 12200);
      return;
    }

    // Xóa phạt nghỉ hàng ngang cũ chỉ SAU khi đã bỏ qua 1 hàng ngang!
    var r = getRoom();
    var suspendedSlots = {};
    for (var s = 0; s < 4; s++) {
      var st = r.seats[String(s)];
      if (st && st.vcnvMissRow) {
        suspendedSlots[s] = true;
        st.vcnvMissRow = false; // Phục hồi cho hàng ngang KẾ TIẾP nữa
      }
    }
    global.Network.updateSeats(r.seats);

    vcnvState.currentRow = idx;
    vcnvState.rowStatus[idx] = "active";
    var row = vcnvState.rows[idx];
    var qObj = {
      id: "vcnv_" + vcnvState.topicId + "_r" + idx,
      subject: row.subject || "mix",
      grade: "VCNV",
      tier: "medium",
      type: "keyword",
      prompt: "Hàng ngang số " + (idx + 1) + " (" + row.answer.replace(/\s+/g, "").length + " chữ cái): " + row.clue
    };
    var secObj = { id: qObj.id, answer: row.answer, aliases: row.aliases || [], explain: "Đáp án hàng ngang " + (idx + 1) + ": " + row.answer };
    currentSecret = { q: qObj, secret: secObj };

    var durMs = calcDurationMs(28, qObj, getSettings());
    var now = global.Network.serverNow();
    var readEnd = now + global.GAME_CONFIG.READ_LOCK_MS;
    var rk = "r2_row_" + idx;
    global.Network.clearRoundAnswers(rk);
    global.Network.publishQuestion(global.QuestionEngine.sanitizeForPublic(qObj), secObj);
    global.Network.publishMatch(Object.assign({}, r.match, {
      phase: "playing",
      round: "r2",
      subPhase: "r2_row",
      roundKey: rk,
      vcnv: getPublicVcnv(),
      suspendedSlots: suspendedSlots,
      buzzKey: "vcnv_kw",
      timer: { readStartAt: now, readEndAt: readEnd, phaseStartAt: readEnd, phaseEndAt: readEnd + durMs, paused: false, durationMs: durMs }
    }));

    // Bot AI trả lời hàng ngang & cân nhắc bấm chuông Từ khóa
    activeSeatsList().forEach(function (seat) {
      if (seat.kind !== "bot" || suspendedSlots[seat.slot]) return;
      var delay = botReactDelay(seat, getSettings(), durMs);
      schedule(function () {
        if (!getRoom().match || getRoom().match.subPhase !== "r2_row" || vcnvState.currentRow !== idx) return;
        var ok = botDecideCorrect(seat, getSettings());
        recordBotAnswerDirectly(rk, seat, ok ? row.answer : "chưa rõ", delay);
        // Sau khi mở >= 2 mảnh, Bot cân nhắc bấm chuông Từ khóa
        var openedCnt = vcnvState.openedTiles.filter(Boolean).length;
        if (openedCnt >= 2 && seat.vcnvGuessesLeft > 0 && Math.random() < (openedCnt * 0.14)) {
          handleKeywordGuess(seat.slot, ok ? vcnvState.keywordSecret : "sai");
        }
      }, global.GAME_CONFIG.READ_LOCK_MS + delay, true);
    });

    schedule(function () { resolveVcnvRow(idx, rk); }, global.GAME_CONFIG.READ_LOCK_MS + durMs + 150);
  }

  function resolveVcnvRow(idx, rk) {
    if (!isHost() || vcnvState.solvedKeyword) return;
    var r = getRoom();
    if (!r || r.match.subPhase !== "r2_row") return;
    clearAllTimers();
    var row = vcnvState.rows[idx];
    var ansMap = (r.answers && r.answers[rk]) || {};
    var anyOk = false;
    var myWrong = false;
    var myAns = "(Hết giờ)";

    activeSeatsList().forEach(function (seat) {
      var sub = ansMap[seat.playerId];
      if (!sub) {
        if (seat.playerId === global.Network.getStatus().playerId && !(r.match.suspendedSlots && r.match.suspendedSlots[seat.slot])) myWrong = true;
        return;
      }
      var ok = global.MathParser.checkKeyword(String(sub.value), row.answer, row.aliases);
      if (ok) {
        anyOk = true;
        addDelta(seat.slot, 10, "Hàng ngang");
        seat.stats.correct++;
      } else {
        seat.stats.wrongCount++;
        if (seat.playerId === global.Network.getStatus().playerId) { myWrong = true; myAns = String(sub.value); }
      }
    });

    if (anyOk) {
      vcnvState.openedTiles[idx] = true;
      vcnvState.rowStatus[idx] = "solved";
      vcnvState.rowRevealedAnswers[idx] = row.answer;
      if (global.SoundFX) global.SoundFX.playFlip();
    } else {
      vcnvState.rowStatus[idx] = "missed";
      vcnvState.rowRevealedAnswers[idx] = row.answer;
    }

    if (myWrong) {
      logMistakeIfHost(currentSecret.q, currentSecret.secret, myAns, "VCNV Hàng " + (idx + 1));
    }

    showRevealThen({
      qId: currentSecret.q.id,
      answer: row.answer,
      correctText: row.answer,
      explain: anyOk ? "Đã mở mảnh ghép số " + (idx + 1) + "!" : "Chưa ai giải trúng hàng ngang " + (idx + 1) + ".",
      isCorrectForMe: !myWrong,
      headline: anyOk ? "Đáp án hàng ngang " + (idx + 1) + ": " + row.answer : "Bỏ lỡ mảnh ghép " + (idx + 1)
    }, function () {
      openNextVcnvRow(idx + 1);
    }, 6000);
  }

  function handleKeywordGuess(slot, guessText) {
    if (!isHost() || !vcnvState || vcnvState.solvedKeyword) return;
    var r = getRoom();
    var seat = r.seats[String(slot)];
    if (!seat || seat.vcnvGuessesLeft <= 0) return;

    seat.vcnvGuessesLeft--;
    var ok = global.MathParser.checkKeyword(String(guessText), vcnvState.keywordSecret, vcnvState.keywordAliases);
    if (ok) {
      var opened = vcnvState.openedTiles.filter(Boolean).length;
      var pts = opened <= 1 ? 50 : opened === 2 ? 40 : opened === 3 ? 30 : 20;
      vcnvState.solvedKeyword = true;
      vcnvState.openedTiles = [true, true, true, true];
      vcnvState.centerOpened = true;
      vcnvState.winnerName = seat.name;
      addDelta(slot, pts, "Từ khóa VCNV");
      seat.stats.vcnvWin++;
      seat.stats.correct++;
      if (global.SoundFX) global.SoundFX.playStar();
      clearAllTimers();
      showRevealThen({
        qId: "vcnv_kw_" + vcnvState.topicId,
        answer: vcnvState.keywordSecret,
        correctText: vcnvState.keywordSecret,
        explain: vcnvState.keywordExplain,
        isCorrectForMe: seat.playerId === global.Network.getStatus().playerId,
        headline: seat.name + " giải trúng TỪ KHÓA! +" + pts + " điểm"
      }, finishVcnv, 6500);
    } else {
      // Đoán sai Từ khóa KHÔNG loại cả vòng: nghỉ đúng 1 hàng ngang kế tiếp!
      seat.vcnvMissRow = true;
      global.Network.updateSeats(r.seats);
      if (global.SoundFX) global.SoundFX.playWrong();
      var m = r.match;
      global.Network.publishMatch(Object.assign({}, m, {
        toastMsg: seat.name + " đoán sai Từ khóa — nghỉ 1 hàng ngang kế tiếp! (Còn " + seat.vcnvGuessesLeft + " lượt)"
      }));
      global.Network.clearBuzz("vcnv_kw_" + vcnvState.currentRow + "_2");
      global.Network.clearBuzz("vcnv_kw_" + vcnvState.currentRow + "_1");
    }
  }

  function finishVcnv() {
    if (!isHost()) return;
    clearAllTimers();
    if (!vcnvState.solvedKeyword) {
      vcnvState.openedTiles = [true, true, true, true];
      vcnvState.centerOpened = true;
      showRevealThen({
        qId: "vcnv_end",
        answer: vcnvState.keywordSecret,
        correctText: vcnvState.keywordSecret,
        explain: vcnvState.keywordExplain,
        isCorrectForMe: false,
        headline: "Từ khóa Chướng ngại vật là: " + vcnvState.keywordSecret
      }, function () {
        snapshotRoundScores(2);
        startRound3TT();
      }, 6000);
      return;
    }
    snapshotRoundScores(2);
    startRound3TT();
  }

  // =========================================================================
  // VÒNG 3: TĂNG TỐC (4 câu 33s–38s–43s–48s, tính tốc độ theo serverTimestamp)
  // =========================================================================
  var ttIdx = 0;

  function startRound3TT() {
    ttIdx = 0;
    if (global.SoundFX) global.SoundFX.startBgm("r3");
    runTTNext();
  }

  function runTTNext() {
    if (!isHost()) return;
    if (ttIdx >= 4) {
      snapshotRoundScores(3);
      startRound4VD();
      return;
    }
    ttIdx++;
    var settings = getSettings();
    var baseSec = [33, 38, 43, 48][ttIdx - 1];
    var q = global.QuestionEngine.pickQuestion(settings, {
      round: "r3",
      preferVideo: ttIdx === 4,
      noEssay: true
    });
    var pub = global.QuestionEngine.sanitizeForPublic(q);
    var sec = global.QuestionEngine.extractSecret(q);
    currentSecret = { q: q, secret: sec };

    var durMs = calcDurationMs(baseSec, q, settings);
    var now = global.Network.serverNow();
    var readEnd = now + global.GAME_CONFIG.READ_LOCK_MS;
    var rk = "r3_" + ttIdx;
    global.Network.clearRoundAnswers(rk);
    global.Network.publishQuestion(pub, sec);
    global.Network.publishMatch(Object.assign({}, getRoom().match, {
      phase: "playing",
      round: "r3",
      subPhase: "r3_play",
      roundKey: rk,
      qNumber: ttIdx,
      qTotal: 4,
      ttBoard: [],
      timer: { readStartAt: now, readEndAt: readEnd, phaseStartAt: readEnd, phaseEndAt: readEnd + durMs, paused: false, durationMs: durMs }
    }));

    activeSeatsList().forEach(function (seat) {
      if (seat.kind !== "bot") return;
      var delay = botReactDelay(seat, settings, durMs);
      schedule(function () {
        var ok = botDecideCorrect(seat, settings);
        recordBotAnswerDirectly(rk, seat, ok ? sec.answer : makeWrongAnswer(q, sec), delay);
      }, global.GAME_CONFIG.READ_LOCK_MS + delay, true);
    });

    schedule(function () { resolveTT(rk); }, global.GAME_CONFIG.READ_LOCK_MS + durMs + 200);
  }

  var ttDoneKey = "";
  function resolveTT(rk) {
    if (!isHost()) return;
    var r = getRoom();
    if (!r || r.match.subPhase !== "r3_play") return;
    var doneKey = rk + "@" + r.match.timer.readEndAt;
    if (ttDoneKey === doneKey) return; // chặn gọi lặp khi publishMatch phát lại trạng thái
    ttDoneKey = doneKey;
    clearAllTimers();
    var cs = currentSecret;
    var ansMap = (r.answers && r.answers[rk]) || {};
    var readEnd = r.match.timer.readEndAt;

    var correctList = [];
    var results = {};
    var myWrong = false;
    var myAns = "(Hết giờ)";

    activeSeatsList().forEach(function (seat) {
      var sub = ansMap[seat.playerId];
      var ok = sub ? global.QuestionEngine.gradeAnswer(cs.q, cs.secret, sub.value) : false;
      var elapsed = sub ? Math.max(100, sub.elapsedMs || (sub.submittedAt - readEnd)) : 999999;
      results[seat.slot] = { ok: !!ok, elapsedMs: elapsed };
      if (ok) {
        correctList.push({ seat: seat, elapsedMs: elapsed });
      } else {
        seat.stats.wrongCount++;
        if (seat.playerId === global.Network.getStatus().playerId) {
          myWrong = true;
          myAns = sub ? String(sub.value) : "(Hết giờ)";
        }
      }
    });

    correctList.sort(function (a, b) { return a.elapsedMs - b.elapsedMs; });
    var prizes = [40, 30, 20, 10];
    var board = correctList.map(function (it, idx) {
      var p = prizes[idx] || 10;
      addDelta(it.seat.slot, p, "Tăng tốc #" + (idx + 1));
      it.seat.stats.correct++;
      it.seat.stats.totalTimeMs += it.elapsedMs;
      if (idx === 0) it.seat.stats.ttFast++;
      return { name: it.seat.name, slot: it.seat.slot, pts: p, sec: (it.elapsedMs / 1000).toFixed(2) };
    });

    if (myWrong) {
      logMistakeIfHost(cs.q, cs.secret, myAns, "Tăng tốc câu " + ttIdx);
    }
    var mySeat = r.seats[String(global.Network.getStatus().mySlot)];
    var myOk = mySeat ? (results[mySeat.slot] && results[mySeat.slot].ok) : false;
    if (global.SoundFX) { if (myOk) global.SoundFX.playCorrect(); else global.SoundFX.playWrong(); }

    global.Network.publishMatch(Object.assign({}, r.match, { ttBoard: board }));
    showRevealThen({
      qId: cs.q.id,
      answer: cs.secret.answer,
      correctText: global.QuestionEngine.formatCorrectText(cs.q, cs.secret),
      explain: cs.secret.explain,
      ttBoard: board,
      results: results,
      isCorrectForMe: myOk,
      headline: board.length ? ("Nhanh nhất: " + board[0].name + " (" + board[0].sec + "s, +" + board[0].pts + "đ)") : "Chưa có ai trả lời đúng câu Tăng tốc này!"
    }, runTTNext, 6500);
  }

  // =========================================================================
  // VÒNG 4: VỀ ĐÍCH (ĐỦ CẢ 4 THÍ SINH + Gói 10/20/30 + Sao hy vọng + Cướp 10s + Dự đoán kín + Ban cố vấn)
  // =========================================================================
  var vdOrder = [];
  var vdTurnIdx = 0;
  var vdPackage = []; // [{ pts, subject }]
  var vdQIdx = 0;
  var vdStarActive = false;
  var vdPredictions = {}; // { [slot]: true|false }

  function startRound4VD() {
    if (!isHost()) return;
    clearAllTimers();
    vdOrder = activeSeatsList().map(function (s) { return s.slot; });
    vdTurnIdx = 0;
    if (global.SoundFX) global.SoundFX.startBgm("r4");
    startVdTurn();
  }

  function startVdTurn() {
    if (!isHost()) return;
    if (vdTurnIdx >= vdOrder.length) {
      snapshotRoundScores(4);
      checkTieBreakerOrFinish();
      return;
    }
    var slot = vdOrder[vdTurnIdx];
    var r = getRoom();
    var seat = r.seats[String(slot)];
    vdPackage = [];
    vdQIdx = 0;
    vdStarActive = false;

    var isBlitz = getSettings().matchLength === "blitz";
    var ptsList = isBlitz ? [20, 30] : [10, 20, 30];

    if (seat.kind === "bot") {
      // Bot tự chọn gói nhanh (tối đa 2 câu cùng môn)
      var pool = SUBJECT_ORDER.slice();
      var cnt = {};
      vdPackage = ptsList.map(function (pts) {
        var valid = pool.filter(function (sb) { return (cnt[sb] || 0) < 2; });
        var sub = valid[Math.floor(Math.random() * valid.length)];
        cnt[sub] = (cnt[sub] || 0) + 1;
        return { pts: pts, subject: sub };
      });
      runVdQuestion();
      return;
    }

    global.Network.publishMatch(Object.assign({}, r.match, {
      phase: "playing",
      round: "r4",
      subPhase: "r4_pick",
      activeSeat: slot,
      vdPtsList: ptsList,
      starActive: false,
      timer: { readStartAt: 0, readEndAt: 0, phaseStartAt: global.Network.serverNow(), phaseEndAt: global.Network.serverNow() + 25000, paused: false, durationMs: 25000 }
    }));

    // Nếu người chơi chưa chọn sau 25s -> tự gán gói cân bằng
    schedule(function () {
      var m = getRoom().match;
      if (m && m.subPhase === "r4_pick" && m.activeSeat === slot) {
        vdPackage = ptsList.map(function (pts, idx) { return { pts: pts, subject: SUBJECT_ORDER[(idx + slot) % 6] }; });
        runVdQuestion();
      }
    }, 25200);
  }

  function submitVdPackage(slot, pkg) {
    if (!isHost()) {
      global.Network.sendAction({ type: "vd_pick", slot: slot, pkg: pkg });
      return;
    }
    var r = getRoom();
    if (!r || r.match.subPhase !== "r4_pick" || r.match.activeSeat !== slot) return;
    // Kiểm tra tối đa 2 câu cùng môn
    var count = {};
    for (var i = 0; i < pkg.length; i++) {
      count[pkg[i].subject] = (count[pkg[i].subject] || 0) + 1;
      if (count[pkg[i].subject] > 2) return;
    }
    clearAllTimers();
    vdPackage = pkg;
    vdQIdx = 0;
    runVdQuestion();
  }

  function activateStarOfHope(slot) {
    if (!isHost()) {
      global.Network.sendAction({ type: "vd_star", slot: slot });
      return;
    }
    var r = getRoom();
    var seat = r.seats[String(slot)];
    if (!seat || seat.starUsed || r.match.activeSeat !== slot) return;
    seat.starUsed = true;
    vdStarActive = true;
    global.Network.updateSeats(r.seats);
    if (global.SoundFX) global.SoundFX.playStar();
    global.Network.publishMatch(Object.assign({}, r.match, { starActive: true }));
  }

  function runVdQuestion() {
    if (!isHost()) return;
    if (vdQIdx >= vdPackage.length) {
      vdTurnIdx++;
      startVdTurn();
      return;
    }
    var item = vdPackage[vdQIdx];
    vdQIdx++;
    var r = getRoom();
    var slot = vdOrder[vdTurnIdx];
    var seat = r.seats[String(slot)];
    vdPredictions = {};

    // Bot tự bật Sao hy vọng nếu đang ở câu 20 hoặc 30 cuối
    if (seat.kind === "bot" && !seat.starUsed && (item.pts === 30 || vdQIdx === vdPackage.length)) {
      if (Math.random() < (seat.persona === "risky" ? 0.8 : 0.45)) {
        seat.starUsed = true;
        vdStarActive = true;
        if (global.SoundFX) global.SoundFX.playStar();
      }
    }

    var settings = getSettings();
    var q = global.QuestionEngine.pickQuestion(settings, {
      round: "r4",
      subject: item.subject,
      vdPoints: item.pts,
      noEssay: !(settings.advisoryEnabled !== false && item.pts === 30 && Math.random() < 0.25)
    });
    var pub = global.QuestionEngine.sanitizeForPublic(q);
    var sec = global.QuestionEngine.extractSecret(q);
    currentSecret = { q: q, secret: sec, vdPts: item.pts, star: vdStarActive, ownerSlot: slot };
    vdStarActive = false; // chỉ áp dụng đúng 1 câu!

    var baseSec = item.pts === 10 ? 23 : item.pts === 20 ? 33 : (q.type.indexOf("video") === 0 ? 55 : 48);
    var durMs = calcDurationMs(baseSec, q, settings);
    var now = global.Network.serverNow();
    var readEnd = now + global.GAME_CONFIG.READ_LOCK_MS;

    global.Network.publishQuestion(pub, sec);
    global.Network.publishMatch(Object.assign({}, r.match, {
      phase: "playing",
      round: "r4",
      subPhase: "r4_play",
      activeSeat: slot,
      vdPts: item.pts,
      vdQIdx: vdQIdx,
      vdQTotal: vdPackage.length,
      starActive: currentSecret.star,
      buzzKey: "",
      buzzWinner: null,
      predictions: {},
      timer: { readStartAt: now, readEndAt: readEnd, phaseStartAt: readEnd, phaseEndAt: readEnd + durMs, paused: false, durationMs: durMs }
    }));

    if (seat.kind === "bot") {
      var d = botReactDelay(seat, settings, durMs);
      schedule(function () {
        var ok = botDecideCorrect(seat, settings);
        if (q.type === "essay") {
          handleVdSubmission(slot, ok ? (sec.barem ? sec.barem.join("; ") : "Đúng trọng tâm") : "Chưa nêu đủ ý");
        } else {
          handleVdSubmission(slot, ok ? sec.answer : makeWrongAnswer(q, sec));
        }
      }, global.GAME_CONFIG.READ_LOCK_MS + d, true);
    }

    schedule(function () {
      handleVdSubmission(slot, null);
    }, global.GAME_CONFIG.READ_LOCK_MS + durMs + 200);
  }

  function submitPrediction(slot, guessBool) {
    if (!isHost()) {
      global.Network.sendAction({ type: "vd_predict", slot: slot, guess: !!guessBool });
      return;
    }
    vdPredictions[slot] = !!guessBool;
    var r = getRoom();
    if (r && r.match) {
      global.Network.publishMatch(Object.assign({}, r.match, { predictions: Object.assign({}, vdPredictions) }));
    }
  }

  function handleVdSubmission(slot, userVal) {
    if (!isHost()) return;
    var r = getRoom();
    if (!r || r.match.subPhase !== "r4_play" || r.match.activeSeat !== slot) return;
    clearAllTimers();
    var cs = currentSecret;
    var owner = r.seats[String(slot)];

    // Nếu câu tự luận Cấp 3 & bật Ban cố vấn -> mở bình chọn 14s
    if (cs.q.type === "essay" && getSettings().advisoryEnabled !== false && userVal !== null) {
      openAdvisoryVote(owner, String(userVal));
      return;
    }

    var ok = userVal !== null && global.QuestionEngine.gradeAnswer(cs.q, cs.secret, userVal);
    if (ok) {
      var gain = cs.star ? cs.vdPts * 2 : cs.vdPts;
      addDelta(slot, gain, cs.star ? "Về đích ★" : "Về đích");
      owner.stats.correct++;
      scorePredictions(true);
      if (global.SoundFX) global.SoundFX.playCorrect();
      showRevealThen({
        qId: cs.q.id,
        answer: cs.secret.answer,
        correctText: global.QuestionEngine.formatCorrectText(cs.q, cs.secret),
        explain: cs.secret.explain,
        isCorrectForMe: owner.playerId === global.Network.getStatus().playerId,
        headline: owner.name + " trả lời ĐÚNG! +" + gain + " điểm" + (cs.star ? " (Ngôi sao hy vọng ★)" : "")
      }, runVdQuestion, 6000);
      return;
    }

    // Sai -> trừ 50% giá trị nếu bật Sao hy vọng (sàn điểm 0)
    owner.stats.wrongCount++;
    var penalty = cs.star ? Math.round(cs.vdPts * 0.5) : 0;
    if (penalty > 0) addDelta(slot, -penalty, "Sai Sao hy vọng");
    scorePredictions(false);
    if (global.SoundFX) global.SoundFX.playWrong();
    logMistakeIfHost(cs.q, cs.secret, userVal === null ? "(Hết giờ)" : String(userVal), "Về đích " + cs.vdPts + "đ", owner);

    // Mở 10s BẤM CHUÔNG CƯỚP ĐIỂM cho 3 thí sinh còn lại!
    openStealWindow(slot, penalty);
  }

  function scorePredictions(actualOk) {
    var r = getRoom();
    if (!r) return;
    Object.keys(vdPredictions).forEach(function (sl) {
      if (vdPredictions[sl] === actualOk && r.seats[sl]) {
        r.seats[sl].stats.predHit = (r.seats[sl].stats.predHit || 0) + 1;
      }
    });
    global.Network.updateSeats(r.seats);
  }

  function openAdvisoryVote(owner, answerText) {
    var r = getRoom();
    var qKey = "vote_" + currentSecret.q.id;
    var now = global.Network.serverNow();
    var voteMs = 14000;
    global.Network.publishMatch(Object.assign({}, r.match, {
      subPhase: "r4_vote",
      voteKey: qKey,
      anonAnswer: answerText,
      barem: currentSecret.secret.barem || ["Trình bày đúng ý chính"],
      timer: { readStartAt: 0, readEndAt: 0, phaseStartAt: now, phaseEndAt: now + voteMs, paused: false, durationMs: voteMs }
    }));

    // Bot bỏ phiếu tự động dựa trên barem
    activeSeatsList().forEach(function (seat) {
      if (seat.kind !== "bot" || seat.slot === owner.slot) return;
      schedule(function () {
        var r2 = getRoom();
        r2.votes = r2.votes || {};
        r2.votes[qKey] = r2.votes[qKey] || {};
        var sc = answerText.toLowerCase().indexOf("chưa") !== -1 ? 0 : (Math.random() < 0.7 ? 1 : 0.5);
        r2.votes[qKey][seat.playerId] = { score: sc, slot: seat.slot, at: global.Network.serverNow() };
      }, 2200 + Math.random() * 2500, true);
    });

    schedule(function () { finalizeAdvisoryVote(owner, qKey); }, voteMs + 150);
  }

  function finalizeAdvisoryVote(owner, qKey) {
    if (!isHost()) return;
    var r = getRoom();
    if (!r || r.match.subPhase !== "r4_vote") return;
    clearAllTimers();
    var votes = (r.votes && r.votes[qKey]) || {};
    var vals = Object.keys(votes).map(function (k) { return Number(votes[k].score); });
    var avg = vals.length > 0 ? vals.reduce(function (a, b) { return a + b; }, 0) / vals.length : 0.5;
    var mult = avg >= 0.75 ? 1 : avg >= 0.35 ? 0.5 : 0;
    var cs = currentSecret;
    var delta = 0;
    if (mult > 0) {
      delta = Math.round(cs.vdPts * mult * (cs.star ? 2 : 1));
      addDelta(owner.slot, delta, "Ban cố vấn (" + Math.round(mult * 100) + "%)");
      owner.stats.correct++;
      scorePredictions(mult >= 0.5);
    } else {
      delta = cs.star ? -Math.round(cs.vdPts * 0.5) : 0;
      if (delta !== 0) addDelta(owner.slot, delta, "Sai Sao hy vọng");
      scorePredictions(false);
      logMistakeIfHost(cs.q, cs.secret, r.match.anonAnswer || "", "Về đích (Tự luận)", owner);
    }
    showRevealThen({
      qId: cs.q.id,
      answer: cs.secret.explain,
      correctText: "Ban cố vấn chấm: " + Math.round(mult * 100) + "% (" + (delta >= 0 ? "+" : "") + delta + "đ)",
      explain: cs.secret.explain,
      isCorrectForMe: owner.playerId === global.Network.getStatus().playerId && mult > 0,
      headline: owner.name + " nhận " + Math.round(mult * 100) + "% điểm từ Ban cố vấn!"
    }, runVdQuestion, 6500);
  }

  function openStealWindow(ownerSlot, ownerPenalty) {
    var r = getRoom();
    var cs = currentSecret;
    var buzzKey = "vd_steal_" + vdTurnIdx + "_" + vdQIdx;
    global.Network.clearBuzz(buzzKey);
    var now = global.Network.serverNow();
    var stealMs = 10000;
    global.Network.publishMatch(Object.assign({}, r.match, {
      subPhase: "r4_steal_buzz",
      buzzKey: buzzKey,
      buzzWinner: null,
      stealOwnerSlot: ownerSlot,
      timer: { readStartAt: 0, readEndAt: 0, phaseStartAt: now, phaseEndAt: now + stealMs, paused: false, durationMs: stealMs }
    }));

    activeSeatsList().forEach(function (seat) {
      if (seat.kind !== "bot" || seat.slot === ownerSlot) return;
      var mod = PERSONA_MOD[seat.persona] || PERSONA_MOD.steady;
      if (Math.random() > mod.buzzProb * 0.75) return;
      schedule(function () {
        var m = getRoom().match;
        if (!m || m.subPhase !== "r4_steal_buzz" || m.buzzWinner) return;
        onStealWinner({ playerId: seat.playerId, slot: seat.slot, name: seat.name, at: global.Network.serverNow() }, buzzKey, true);
      }, 1500 + Math.random() * 4500, true);
    });

    schedule(function () {
      var m = getRoom().match;
      if (m && m.subPhase === "r4_steal_buzz" && !m.buzzWinner) {
        showRevealThen({
          qId: cs.q.id,
          answer: cs.secret.answer,
          correctText: global.QuestionEngine.formatCorrectText(cs.q, cs.secret),
          explain: cs.secret.explain,
          isCorrectForMe: false,
          headline: "Không ai cướp điểm" + (ownerPenalty ? " (chủ gói -" + ownerPenalty + "đ)" : "")
        }, runVdQuestion, 6000);
      }
    }, stealMs + 150);
  }

  function onStealWinner(winner, buzzKey, isBot) {
    if (!isHost()) return;
    var r = getRoom();
    if (!r || r.match.subPhase !== "r4_steal_buzz" || r.match.buzzKey !== buzzKey) return;
    clearAllTimers();
    if (global.SoundFX) global.SoundFX.playBuzz();
    var ansMs = 10000;
    var now = global.Network.serverNow();
    global.Network.publishMatch(Object.assign({}, r.match, {
      subPhase: "r4_steal_ans",
      buzzWinner: winner,
      activeSeat: winner.slot,
      timer: { readStartAt: 0, readEndAt: 0, phaseStartAt: now, phaseEndAt: now + ansMs, paused: false, durationMs: ansMs }
    }));

    if (isBot) {
      var seat = r.seats[String(winner.slot)];
      schedule(function () {
        var ok = botDecideCorrect(seat, getSettings());
        resolveStealAnswer(winner.slot, ok ? currentSecret.secret.answer : makeWrongAnswer(currentSecret.q, currentSecret.secret));
      }, 1600 + Math.random() * 1400, true);
    }

    schedule(function () { resolveStealAnswer(winner.slot, null); }, ansMs + 150);
  }

  function resolveStealAnswer(slot, userVal) {
    if (!isHost()) return;
    var r = getRoom();
    if (!r || r.match.subPhase !== "r4_steal_ans") return;
    clearAllTimers();
    var cs = currentSecret;
    var thief = r.seats[String(slot)];
    var rules = getPresetRules(getSettings().rulePreset || "relaxed");
    var ok = userVal !== null && global.QuestionEngine.gradeAnswer(cs.q, cs.secret, userVal);

    if (ok) {
      addDelta(slot, cs.vdPts, "Cướp điểm!");
      thief.stats.steals = (thief.stats.steals || 0) + 1;
      thief.stats.correct++;
      if (global.SoundFX) global.SoundFX.playCorrect();
    } else {
      addDelta(slot, rules.stealPenalty, "Cướp hụt");
      thief.stats.wrongCount++;
      if (global.SoundFX) global.SoundFX.playWrong();
      logMistakeIfHost(cs.q, cs.secret, userVal === null ? "(Hết giờ)" : String(userVal), "Cướp điểm Về đích", thief);
    }

    showRevealThen({
      qId: cs.q.id,
      answer: cs.secret.answer,
      correctText: global.QuestionEngine.formatCorrectText(cs.q, cs.secret),
      explain: cs.secret.explain,
      isCorrectForMe: thief.playerId === global.Network.getStatus().playerId && ok,
      headline: ok
        ? thief.name + " CƯỚP ĐIỂM THÀNH CÔNG! +" + cs.vdPts + " điểm"
        : thief.name + " cướp chưa trúng (" + rules.stealPenalty + "đ)"
    }, runVdQuestion, 6000);
  }

  // =========================================================================
  // CÂU HỎI PHỤ (Tự động kích hoạt khi hòa điểm cao nhất sau 4 vòng)
  // =========================================================================
  var tieSlots = [];
  var tieIdx = 0;

  function checkTieBreakerOrFinish() {
    var list = activeSeatsList().slice().sort(function (a, b) { return b.score - a.score; });
    if (list.length < 2 || list[0].score > list[1].score) {
      finishMatch();
      return;
    }
    var topScore = list[0].score;
    tieSlots = list.filter(function (s) { return s.score === topScore; }).map(function (s) { return s.slot; });
    tieIdx = 0;
    runTieNext();
  }

  function runTieNext() {
    if (!isHost()) return;
    if (tieIdx >= 3) {
      // Hết 3 câu vẫn hòa -> phân định theo tổng câu đúng rồi tổng thời gian nhanh hơn
      finishMatch();
      return;
    }
    tieIdx++;
    var settings = getSettings();
    var q = global.QuestionEngine.pickQuestion(settings, { round: "tie", noEssay: true });
    var pub = global.QuestionEngine.sanitizeForPublic(q);
    var sec = global.QuestionEngine.extractSecret(q);
    currentSecret = { q: q, secret: sec };
    var buzzKey = "tie_" + tieIdx;
    global.Network.clearBuzz(buzzKey);

    var durMs = calcDurationMs(28, q, settings);
    var now = global.Network.serverNow();
    var readEnd = now + global.GAME_CONFIG.READ_LOCK_MS;
    global.Network.publishQuestion(pub, sec);
    global.Network.publishMatch(Object.assign({}, getRoom().match, {
      phase: "playing",
      round: "tie",
      subPhase: "tie_buzz",
      tieSlots: tieSlots,
      qNumber: tieIdx,
      qTotal: 3,
      buzzKey: buzzKey,
      buzzWinner: null,
      timer: { readStartAt: now, readEndAt: readEnd, phaseStartAt: readEnd, phaseEndAt: readEnd + durMs, paused: false, durationMs: durMs }
    }));

    tieSlots.forEach(function (sl) {
      var seat = getRoom().seats[String(sl)];
      if (!seat || seat.kind !== "bot") return;
      schedule(function () {
        var m = getRoom().match;
        if (m && m.subPhase === "tie_buzz" && !m.buzzWinner) {
          onTieWinner({ playerId: seat.playerId, slot: sl, name: seat.name, at: global.Network.serverNow() }, buzzKey, true);
        }
      }, global.GAME_CONFIG.READ_LOCK_MS + botReactDelay(seat, settings, durMs), true);
    });

    schedule(function () {
      var m = getRoom().match;
      if (m && m.subPhase === "tie_buzz" && !m.buzzWinner) {
        showRevealThen({
          qId: q.id, answer: sec.answer,
          correctText: global.QuestionEngine.formatCorrectText(q, sec),
          explain: sec.explain, isCorrectForMe: false,
          headline: "Chưa ai bấm chuông Câu hỏi phụ " + tieIdx
        }, runTieNext, 6000);
      }
    }, global.GAME_CONFIG.READ_LOCK_MS + durMs + 150);
  }

  function onTieWinner(winner, buzzKey, isBot) {
    if (!isHost()) return;
    var r = getRoom();
    if (!r || r.match.subPhase !== "tie_buzz" || r.match.buzzKey !== buzzKey) return;
    clearAllTimers();
    if (global.SoundFX) global.SoundFX.playBuzz();
    var now = global.Network.serverNow();
    global.Network.publishMatch(Object.assign({}, r.match, {
      subPhase: "tie_ans",
      buzzWinner: winner,
      activeSeat: winner.slot,
      timer: { readStartAt: 0, readEndAt: 0, phaseStartAt: now, phaseEndAt: now + 12000, paused: false, durationMs: 12000 }
    }));
    if (isBot) {
      var seat = r.seats[String(winner.slot)];
      schedule(function () {
        var ok = botDecideCorrect(seat, getSettings());
        resolveTieAnswer(winner.slot, ok ? currentSecret.secret.answer : makeWrongAnswer(currentSecret.q, currentSecret.secret));
      }, 1700, true);
    }
    schedule(function () { resolveTieAnswer(winner.slot, null); }, 12200);
  }

  function resolveTieAnswer(slot, userVal) {
    if (!isHost()) return;
    var r = getRoom();
    if (!r || r.match.subPhase !== "tie_ans") return;
    clearAllTimers();
    var cs = currentSecret;
    var seat = r.seats[String(slot)];
    var ok = userVal !== null && global.QuestionEngine.gradeAnswer(cs.q, cs.secret, userVal);
    if (ok) {
      addDelta(slot, 1, "Thắng Câu hỏi phụ!");
      finishMatch();
      return;
    }
    logMistakeIfHost(cs.q, cs.secret, userVal === null ? "(Hết giờ)" : String(userVal), "Câu hỏi phụ " + tieIdx, seat);
    showRevealThen({
      qId: cs.q.id, answer: cs.secret.answer,
      correctText: global.QuestionEngine.formatCorrectText(cs.q, cs.secret),
      explain: cs.secret.explain, isCorrectForMe: false,
      headline: seat.name + " trả lời chưa chính xác ở Câu hỏi phụ " + tieIdx
    }, runTieNext, 6000);
  }

  function finishMatch() {
    if (!isHost()) return;
    clearAllTimers();
    var r = getRoom();
    var ranked = activeSeatsList().slice().sort(function (a, b) {
      if (b.score !== a.score) return b.score - a.score;
      if ((b.stats.correct || 0) !== (a.stats.correct || 0)) return (b.stats.correct || 0) - (a.stats.correct || 0);
      return (a.stats.totalTimeMs || 0) - (b.stats.totalTimeMs || 0);
    });
    var badges = computeBadges(ranked);
    if (global.SoundFX) {
      global.SoundFX.stopBgm();
      global.SoundFX.playFanfare();
    }
    global.Network.publishMeta({ status: "results" });
    global.Network.publishMatch(Object.assign({}, r.match, {
      phase: "results",
      round: "results",
      subPhase: "results",
      rankings: ranked.map(function (s) { return s.slot; }),
      badges: badges,
      finishedAt: global.Network.serverNow()
    }));
    if (onUiHook) onUiHook("match_finished", { ranked: ranked, badges: badges });
  }

  function computeBadges(ranked) {
    var out = {};
    var add = function (slot, label) {
      out[slot] = out[slot] || [];
      out[slot].push(label);
    };
    var maxTt = 0, maxSteal = 0, maxVcnv = 0, maxPred = 0;
    ranked.forEach(function (s) {
      maxTt = Math.max(maxTt, s.stats.ttFast || 0);
      maxSteal = Math.max(maxSteal, s.stats.steals || 0);
      maxVcnv = Math.max(maxVcnv, s.stats.vcnvWin || 0);
      maxPred = Math.max(maxPred, s.stats.predHit || 0);
    });
    ranked.forEach(function (s) {
      if (maxTt > 0 && s.stats.ttFast === maxTt) add(s.slot, "⚡ Tia Chớp Tăng Tốc");
      if (maxVcnv > 0 && s.stats.vcnvWin === maxVcnv) add(s.slot, "🧩 Thợ Săn VCNV");
      if (maxSteal > 0 && s.stats.steals === maxSteal) add(s.slot, "👑 Vua Cướp Điểm");
      if (maxPred > 0 && s.stats.predHit === maxPred) add(s.slot, "🔮 Bắt Bài Chuẩn");
      if (s.stats.correct >= 4 && s.stats.wrongCount === 0) add(s.slot, "🛡️ Chiến Thần Không Sai");
    });
    return out;
  }

  // =========================================================================
  // TRỢ GIÚP (+10s / 50-50)
  // =========================================================================
  function useLifeline(kind) {
    var status = global.Network.getStatus();
    if (status.role !== "contestant" || status.mySlot < 0) return { ok: false, msg: "Khán giả không có quyền trợ giúp." };
    var rules = getPresetRules(getSettings().rulePreset || "relaxed");
    if (!rules.allowLifeline) return { ok: false, msg: "Preset luật này không bật quyền trợ giúp." };
    var r = getRoom();
    var seat = r.seats[String(status.mySlot)];
    if (!seat || seat.lifelineUsed) return { ok: false, msg: "Bạn đã dùng hết quyền trợ giúp trận này." };
    if (r.match.round !== "r3" && r.match.round !== "r4") {
      return { ok: false, msg: "Chỉ dùng trợ giúp ở Tăng tốc hoặc Về đích." };
    }
    var q = r.currentQuestion;
    if (kind === "5050") {
      if (!q || !Array.isArray(q.options) || q.options.length < 4 || q.type === "order") {
        return { ok: false, msg: "Không thể dùng 50/50 cho dạng câu hỏi này." };
      }
      if (!isHost()) {
        global.Network.sendAction({ type: "lifeline", kind: "5050", slot: status.mySlot });
        return { ok: true, pending: true };
      }
      var wrongIdx = [];
      for (var i = 0; i < q.options.length; i++) {
        if (i !== currentSecret.secret.answer) wrongIdx.push(i);
      }
      wrongIdx.sort(function () { return Math.random() - 0.5; });
      seat.lifelineUsed = true;
      global.Network.updateSeats(r.seats);
      global.Network.publishMatch(Object.assign({}, r.match, { eliminated: wrongIdx.slice(0, 2) }));
      return { ok: true, eliminated: wrongIdx.slice(0, 2) };
    }
    if (kind === "plus10") {
      if (!isHost()) {
        global.Network.sendAction({ type: "lifeline", kind: "plus10", slot: status.mySlot });
        return { ok: true, pending: true };
      }
      seat.lifelineUsed = true;
      global.Network.updateSeats(r.seats);
      var tm = Object.assign({}, r.match.timer);
      tm.phaseEndAt += 10000;
      tm.durationMs += 10000;
      global.Network.publishMatch(Object.assign({}, r.match, { timer: tm }));
      return { ok: true };
    }
    return { ok: false };
  }

  // =========================================================================
  // XỬ LÝ HÀNH ĐỘNG TỪ CLIENT GỬI LÊN HOST & SỰ KIỆN ĐÁP ÁN / CHUÔNG
  // =========================================================================
  function onRemoteAction(pid, action) {
    if (!isHost() || !action) return;
    var r = getRoom();
    if (!r) return;
    var seat = null;
    for (var i = 0; i < 4; i++) {
      if (r.seats[String(i)] && r.seats[String(i)].playerId === pid) { seat = r.seats[String(i)]; break; }
    }
    if (!seat) return;
    if (action.type === "vd_pick") submitVdPackage(seat.slot, action.pkg);
    else if (action.type === "vd_star") activateStarOfHope(seat.slot);
    else if (action.type === "vd_predict") submitPrediction(seat.slot, action.guess);
    else if (action.type === "vcnv_kw") handleKeywordGuess(seat.slot, action.guess);
    else if (action.type === "explain_pause") togglePauseReveal();
    else if (action.type === "explain_continue") continueRevealNow();
    else if (action.type === "ans_direct") {
      if (r.match.subPhase === "r1_shared_ans" && r.match.activeSeat === seat.slot) resolveR1SharedAnswer(seat.slot, action.value);
      else if (r.match.subPhase === "r4_play" && r.match.activeSeat === seat.slot) handleVdSubmission(seat.slot, action.value);
      else if (r.match.subPhase === "r4_steal_ans" && r.match.activeSeat === seat.slot) resolveStealAnswer(seat.slot, action.value);
      else if (r.match.subPhase === "tie_ans" && r.match.activeSeat === seat.slot) resolveTieAnswer(seat.slot, action.value);
    } else if (action.type === "lifeline") {
      if (action.kind === "plus10" && !seat.lifelineUsed) {
        seat.lifelineUsed = true;
        global.Network.updateSeats(r.seats);
        var tm = Object.assign({}, r.match.timer);
        tm.phaseEndAt += 10000;
        tm.durationMs += 10000;
        global.Network.publishMatch(Object.assign({}, r.match, { timer: tm }));
      } else if (action.kind === "5050" && !seat.lifelineUsed && currentSecret) {
        var wrongIdx = [];
        for (var j = 0; j < currentSecret.q.options.length; j++) {
          if (j !== currentSecret.secret.answer) wrongIdx.push(j);
        }
        wrongIdx.sort(function () { return Math.random() - 0.5; });
        seat.lifelineUsed = true;
        global.Network.updateSeats(r.seats);
        global.Network.publishMatch(Object.assign({}, r.match, { eliminated: wrongIdx.slice(0, 2) }));
      }
    }
  }

  function submitCurrentAnswer(val) {
    var status = global.Network.getStatus();
    if (status.role !== "contestant" || status.mySlot < 0) return;
    var r = getRoom();
    if (!r || !r.match) return;
    var m = r.match;
    var now = global.Network.serverNow();
    if (m.timer && now < m.timer.readEndAt) return; // Khóa cứng trong 4s đọc đề!

    if (m.subPhase === "r1_solo" || m.subPhase === "r2_row" || m.subPhase === "r3_play") {
      global.Network.submitAnswer(m.roundKey, { value: val, elapsedMs: Math.max(100, now - m.timer.readEndAt) });
      // Host kiểm tra nếu TẤT CẢ thí sinh đã trả lời thì chốt sớm mượt mà
      if (isHost() && checkAllAnswered(m.roundKey)) {
        if (m.subPhase === "r1_solo") resolveR1Solo(m.roundKey);
        else if (m.subPhase === "r2_row") resolveVcnvRow(vcnvState.currentRow, m.roundKey);
        else if (m.subPhase === "r3_play") resolveTT(m.roundKey);
      }
      return;
    }

    if (m.subPhase === "r1_shared_ans" || m.subPhase === "r4_play" || m.subPhase === "r4_steal_ans" || m.subPhase === "tie_ans") {
      if (m.activeSeat !== status.mySlot) return;
      if (isHost()) {
        if (m.subPhase === "r1_shared_ans") resolveR1SharedAnswer(status.mySlot, val);
        else if (m.subPhase === "r4_play") handleVdSubmission(status.mySlot, val);
        else if (m.subPhase === "r4_steal_ans") resolveStealAnswer(status.mySlot, val);
        else if (m.subPhase === "tie_ans") resolveTieAnswer(status.mySlot, val);
      } else {
        global.Network.sendAction({ type: "ans_direct", value: val });
      }
    }
  }

  async function pressBuzz() {
    var status = global.Network.getStatus();
    if (status.role !== "contestant" || status.mySlot < 0) return { won: false, reason: "spectator" };
    var r = getRoom();
    if (!r || !r.match) return { won: false };
    var m = r.match;
    var now = global.Network.serverNow();
    if (m.timer && now < m.timer.readEndAt) return { won: false, reason: "locked_read" };
    var seat = r.seats[String(status.mySlot)];
    if (!seat) return { won: false };

    if (m.subPhase === "r1_shared_buzz") {
      if (seat.lockedNext) return { won: false, reason: "locked_penalty" };
      var res = await global.Network.attemptBuzz(m.buzzKey, { slot: seat.slot, name: seat.name });
      if (res.won && isHost()) {
        onR1SharedWinner(res.winner, m.buzzKey, false);
      }
      return res;
    }
    if (m.subPhase === "r4_steal_buzz") {
      if (seat.slot === m.stealOwnerSlot) return { won: false, reason: "owner" };
      var res2 = await global.Network.attemptBuzz(m.buzzKey, { slot: seat.slot, name: seat.name });
      if (res2.won && isHost()) {
        onStealWinner(res2.winner, m.buzzKey, false);
      }
      return res2;
    }
    if (m.subPhase === "tie_buzz") {
      if (Array.isArray(m.tieSlots) && m.tieSlots.indexOf(seat.slot) === -1) return { won: false };
      var res3 = await global.Network.attemptBuzz(m.buzzKey, { slot: seat.slot, name: seat.name });
      if (res3.won && isHost()) {
        onTieWinner(res3.winner, m.buzzKey, false);
      }
      return res3;
    }
    return { won: false };
  }

  function guessVcnvKeyword(text) {
    var status = global.Network.getStatus();
    if (status.role !== "contestant" || status.mySlot < 0) return;
    var r = getRoom();
    if (!r || !r.match || r.match.round !== "r2") return;
    if (r.match.timer && global.Network.serverNow() < r.match.timer.readEndAt) return;
    if (isHost()) handleKeywordGuess(status.mySlot, text);
    else global.Network.sendAction({ type: "vcnv_kw", guess: text });
  }

  // Host nhận sự kiện buzz winner đồng bộ qua Firebase / BroadcastChannel từ máy khách
  function checkRemoteBuzzWinner() {
    if (!isHost()) return;
    var r = getRoom();
    if (!r || !r.match || !r.buzz || !r.match.buzzKey) return;
    var bk = r.match.buzzKey;
    var bucket = r.buzz[bk];
    if (!bucket || !bucket.winner || r.match.buzzWinner) return;
    if (r.match.subPhase === "r1_shared_buzz") onR1SharedWinner(bucket.winner, bk, false);
    else if (r.match.subPhase === "r4_steal_buzz") onStealWinner(bucket.winner, bk, false);
    else if (r.match.subPhase === "tie_buzz") onTieWinner(bucket.winner, bk, false);
  }

  function checkAllAnsweredFromState() {
    if (!isHost()) return;
    var r = getRoom();
    if (!r || !r.match || !r.match.roundKey) return;
    if (["r1_solo", "r2_row", "r3_play"].indexOf(r.match.subPhase) === -1) return;
    if (checkAllAnswered(r.match.roundKey)) {
      if (r.match.subPhase === "r1_solo") resolveR1Solo(r.match.roundKey);
      else if (r.match.subPhase === "r2_row") resolveVcnvRow(vcnvState.currentRow, r.match.roundKey);
      else if (r.match.subPhase === "r3_play") resolveTT(r.match.roundKey);
    }
  }

  global.GameEngine = {
    SUBJECT_ORDER: SUBJECT_ORDER,
    setUiHook: function (fn) { onUiHook = fn; },
    startMatch: startMatch,
    stopAll: clearAllTimers,
    submitCurrentAnswer: submitCurrentAnswer,
    pressBuzz: pressBuzz,
    guessVcnvKeyword: guessVcnvKeyword,
    submitVdPackage: submitVdPackage,
    activateStarOfHope: activateStarOfHope,
    submitPrediction: submitPrediction,
    togglePauseReveal: togglePauseReveal,
    continueRevealNow: continueRevealNow,
    useLifeline: useLifeline,
    onRemoteAction: onRemoteAction,
    checkRemoteBuzzWinner: checkRemoteBuzzWinner,
    checkAllAnsweredFromState: checkAllAnsweredFromState
  };
})(window);
