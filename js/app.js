(() => {
  "use strict";

  const STORAGE_KEY = "hcm_quiz_100_v1";
  const LETTERS = ["A", "B", "C", "D"];

  const defaultStore = () => ({
    customQuestions: null,
    mastered: [],
    wrong: [],
    bookmarks: [],
    bestScore: 0,
    bestStreak: 0,
    sound: true,
    history: []
  });

  function loadStore() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return defaultStore();
      return { ...defaultStore(), ...JSON.parse(raw) };
    } catch {
      return defaultStore();
    }
  }

  function saveStore() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(store));
    } catch {
      /* ignore quota errors */
    }
  }

  const store = loadStore();

  function getQuestions() {
    return Array.isArray(store.customQuestions) && store.customQuestions.length
      ? store.customQuestions
      : window.HCM_100_QUESTIONS;
  }

  function isTrapQuestion(q) {
    const note = (q.note || "").toLowerCase();
    return note.includes("bẫy") || note.includes("nhầm") || note.includes("kiểm tra");
  }

  // Lightweight Web Audio sound effects (Quizizz-like feedback, no external files)
  let audioCtx = null;
  function playTone(type) {
    if (!store.sound) return;
    try {
      const Ctx = window.AudioContext || window.webkitAudioContext;
      if (!Ctx) return;
      if (!audioCtx) audioCtx = new Ctx();
      if (audioCtx.state === "suspended") audioCtx.resume();
      const now = audioCtx.currentTime;
      const playNote = (freq, start, dur, wave = "sine", vol = 0.08) => {
        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, now + start);
        gain.gain.setValueAtTime(vol, now + start);
        gain.gain.exponentialRampToValueAtTime(0.001, now + start + dur);
        osc.connect(gain);
        gain.connect(audioCtx.destination);
        osc.start(now + start);
        osc.stop(now + start + dur);
      };
      if (type === "correct") {
        playNote(587.33, 0, 0.11, "triangle", 0.09);
        playNote(880, 0.09, 0.18, "triangle", 0.1);
      } else if (type === "streak") {
        playNote(523.25, 0, 0.09, "triangle", 0.09);
        playNote(659.25, 0.08, 0.09, "triangle", 0.09);
        playNote(783.99, 0.16, 0.1, "triangle", 0.09);
        playNote(1046.5, 0.25, 0.22, "triangle", 0.11);
      } else if (type === "wrong") {
        playNote(240, 0, 0.15, "sawtooth", 0.06);
        playNote(185, 0.12, 0.22, "sawtooth", 0.06);
      } else if (type === "powerup") {
        playNote(660, 0, 0.08, "sine", 0.08);
        playNote(990, 0.07, 0.14, "sine", 0.09);
      }
    } catch {
      /* ignore audio errors */
    }
  }

  function shuffleArray(arr) {
    const copy = arr.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  const $ = (id) => document.getElementById(id);
  let toastTimer = null;
  function showToast(msg) {
    const el = $("toast");
    el.textContent = msg;
    el.classList.add("is-visible");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.remove("is-visible"), 2400);
  }

  // Lobby config state
  const config = {
    mode: "practice", // practice | exam
    cat: "all",
    count: "20", // 10 | 20 | 30 | 50 | 100 | 1-50 | 51-100
    perQSeconds: 30 // 0 | 20 | 30 | 45
  };

  // Active quiz session state
  let session = null;
  let timerInterval = null;
  let reviewFilter = "all";

  // Flashcards state
  let fcDeck = [];
  let fcIdx = 0;
  let fcFlipped = false;
  let bankHideAnswers = false;

  function showView(viewId) {
    document.querySelectorAll(".view").forEach((v) => v.classList.remove("is-active"));
    $(viewId).classList.add("is-active");

    document.querySelectorAll(".nav-pill[data-nav]").forEach((btn) => {
      const map = { lobby: "viewLobby", flashcards: "viewFlashcards", bank: "viewBank" };
      btn.classList.toggle("is-active", map[btn.dataset.nav] === viewId);
    });
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function stopTimer() {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
    }
  }

  function updateSoundButton() {
    $("btnSoundToggle").textContent = store.sound ? "🔊 Âm thanh" : "🔇 Đã tắt tiếng";
  }

  // ==================== LOBBY ====================
  function renderLobby() {
    const qs = getQuestions();
    const cats = ["Lý luận", "Điền từ", "Mốc năm", "Tác phẩm"];
    const counts = { all: qs.length };
    cats.forEach((c) => {
      counts[c] = qs.filter((q) => q.cat === c).length;
    });

    const catRow = $("catChips");
    catRow.innerHTML = [
      { key: "all", label: `Tất cả (${counts.all})` },
      ...cats.map((c) => ({ key: c, label: `${c} (${counts[c]})` }))
    ]
      .map(
        (item) =>
          `<button type="button" class="chip ${config.cat === item.key ? "is-active" : ""}" data-cat="${escapeHtml(item.key)}">${escapeHtml(item.label)}</button>`
      )
      .join("");

    catRow.querySelectorAll(".chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        config.cat = btn.dataset.cat;
        renderLobby();
      });
    });

    const countOptions = [
      { key: "10", label: "10 câu" },
      { key: "20", label: "20 câu" },
      { key: "30", label: "30 câu" },
      { key: "50", label: "50 câu" },
      { key: "100", label: "Tất cả (100)" },
      { key: "1-50", label: "Câu 1 → 50" },
      { key: "51-100", label: "Câu 51 → 100" }
    ];
    const countRow = $("countChips");
    countRow.innerHTML = countOptions
      .map(
        (item) =>
          `<button type="button" class="chip ${config.count === item.key ? "is-active" : ""}" data-count="${item.key}">${item.label}</button>`
      )
      .join("");
    countRow.querySelectorAll(".chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        config.count = btn.dataset.count;
        renderLobby();
      });
    });

    const timerOptions = [
      { key: 20, label: "20 giây" },
      { key: 30, label: "30 giây" },
      { key: 45, label: "45 giây" },
      { key: 0, label: "Không giới hạn" }
    ];
    const timerRow = $("timerChips");
    timerRow.innerHTML = timerOptions
      .map(
        (item) =>
          `<button type="button" class="chip ${config.perQSeconds === item.key ? "is-active" : ""}" data-sec="${item.key}">${item.label}</button>`
      )
      .join("");
    timerRow.querySelectorAll(".chip").forEach((btn) => {
      btn.addEventListener("click", () => {
        config.perQSeconds = Number(btn.dataset.sec);
        renderLobby();
      });
    });

    // KPIs
    const trapCount = qs.filter(isTrapQuestion).length;
    $("kpiMastered").textContent = `${store.mastered.length}/${qs.length}`;
    $("kpiWrong").textContent = String(store.wrong.length);
    $("kpiBestScore").textContent = store.bestScore.toLocaleString("vi-VN");
    $("kpiBestStreak").textContent = `${store.bestStreak} 🔥`;
    $("wrongBtnCount").textContent = String(store.wrong.length);
    $("bookmarkBtnCount").textContent = String(store.bookmarks.length);
    $("trapBtnCount").textContent = String(trapCount);
    $("btnDrillWrong").disabled = store.wrong.length === 0;
    $("btnDrillBookmarks").disabled = store.bookmarks.length === 0;

    // History
    const histEl = $("historyList");
    if (!store.history.length) {
      histEl.innerHTML = `<div style="font-size:13px;color:var(--ink-muted);">Chưa có lượt làm bài nào. Hãy bắt đầu lượt đầu tiên!</div>`;
    } else {
      histEl.innerHTML = store.history
        .slice(0, 6)
        .map(
          (h) => `
          <div class="history-row">
            <div>
              <strong>${escapeHtml(h.label)}</strong>
              <div style="color:var(--ink-muted);font-size:12px;">${escapeHtml(h.date)} · ${h.correct}/${h.total} đúng · Streak ${h.bestStreak}</div>
            </div>
            <div style="text-align:right;font-weight:800;color:${h.accuracy >= 80 ? "var(--success)" : h.accuracy >= 50 ? "var(--warning)" : "var(--danger)"};">
              ${h.accuracy}%
              <div style="font-size:11.5px;color:var(--ink-muted);font-weight:600;">${h.grade10}/10</div>
            </div>
          </div>`
        )
        .join("");
    }
  }

  // ==================== BUILD & START SESSION ====================
  function prepareQuestionItem(rawQ, shuffleOpts) {
    const indexed = rawQ.opts.map((text, idx) => ({ text, isCorrect: idx === rawQ.ans }));
    const arranged = shuffleOpts ? shuffleArray(indexed) : indexed;
    return {
      raw: rawQ,
      options: arranged.map((o) => o.text),
      correctIdx: arranged.findIndex((o) => o.isCorrect),
      selectedIdx: null,
      eliminated: [],
      pointsEarned: 0,
      isRedemption: false,
      shieldSavedOnce: false
    };
  }

  function startSession(customPool, customLabel, forcedMode) {
    stopTimer();
    const qs = getQuestions();
    const mode = forcedMode || config.mode;
    const shuffleQ = $("optShuffleQ").checked;
    const shuffleOpts = $("optShuffleOpts").checked;
    const enablePowerups = $("optPowerups").checked && mode === "practice";
    const showNote = $("optShowNote").checked;

    let pool = customPool ? customPool.slice() : qs.slice();
    let label = customLabel;

    if (!customPool) {
      if (config.cat !== "all") {
        pool = pool.filter((q) => q.cat === config.cat);
      }
      if (config.count === "1-50") {
        pool = pool.filter((q) => q.id >= 1 && q.id <= 50);
        label = `${mode === "exam" ? "Thi thử" : "Quizizz"} · Câu 1–50`;
      } else if (config.count === "51-100") {
        pool = pool.filter((q) => q.id >= 51 && q.id <= 100);
        label = `${mode === "exam" ? "Thi thử" : "Quizizz"} · Câu 51–100`;
      } else {
        const limit = Number(config.count);
        if (shuffleQ) pool = shuffleArray(pool);
        if (limit < pool.length) pool = pool.slice(0, limit);
        label = `${mode === "exam" ? "Thi thử" : "Quizizz"} · ${config.cat === "all" ? "Tất cả" : config.cat} (${pool.length} câu)`;
      }
      if ((config.count === "1-50" || config.count === "51-100") && shuffleQ) {
        pool = shuffleArray(pool);
      }
    } else if (shuffleQ) {
      pool = shuffleArray(pool);
    }

    if (!pool.length) {
      showToast("Không có câu hỏi nào phù hợp bộ lọc này.");
      return;
    }

    const items = pool.map((q) => prepareQuestionItem(q, shuffleOpts));
    const examTotalSeconds = Math.max(300, items.length * 40);

    session = {
      mode,
      label,
      items,
      index: 0,
      score: 0,
      streak: 0,
      bestStreak: 0,
      enablePowerups,
      showNote,
      perQSeconds: config.perQSeconds,
      qTimeLeft: config.perQSeconds,
      examTimeLeft: examTotalSeconds,
      frozen: false,
      doubleArmed: false,
      shieldArmed: false,
      powerups: {
        p5050: 2,
        pDouble: 2,
        pFreeze: 2,
        pShield: 1
      },
      finished: false,
      isRedemptionRun: Boolean(customLabel && customLabel.includes("Redemption"))
    };

    showView("viewQuiz");
    renderQuizStage();
    startSessionTimer();
  }

  function startSessionTimer() {
    stopTimer();
    if (!session || session.finished) return;

    if (session.mode === "exam") {
      updateTimerUI();
      timerInterval = setInterval(() => {
        if (!session || session.finished) return stopTimer();
        session.examTimeLeft -= 1;
        updateTimerUI();
        if (session.examTimeLeft <= 0) {
          stopTimer();
          showToast("Hết giờ thi! Hệ thống tự động chấm bài.");
          finishSession();
        }
      }, 1000);
      return;
    }

    // Practice mode per-question timer
    if (!session.perQSeconds) {
      $("hudTimer").textContent = "⏱ Không giới hạn";
      $("timerBarWrap").style.display = "none";
      return;
    }
    $("timerBarWrap").style.display = "block";
    session.qTimeLeft = session.perQSeconds;
    session.frozen = false;
    updateTimerUI();

    timerInterval = setInterval(() => {
      if (!session || session.finished) return stopTimer();
      const item = session.items[session.index];
      if (item.selectedIdx !== null || session.frozen) return;
      session.qTimeLeft = Math.max(0, +(session.qTimeLeft - 0.2).toFixed(1));
      updateTimerUI();
      if (session.qTimeLeft <= 0) {
        handlePracticeTimeout();
      }
    }, 200);
  }

  function formatMMSS(sec) {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const r = s % 60;
    return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
  }

  function updateTimerUI() {
    if (!session) return;
    const bar = $("timerBarFill");
    if (session.mode === "exam") {
      $("hudTimer").textContent = `⏱ ${formatMMSS(session.examTimeLeft)}`;
      const total = Math.max(300, session.items.length * 40);
      const pct = Math.max(0, (session.examTimeLeft / total) * 100);
      $("timerBarWrap").style.display = "block";
      bar.style.width = `${pct}%`;
      bar.classList.toggle("is-low", session.examTimeLeft <= 60);
      bar.classList.remove("is-frozen");
    } else if (session.perQSeconds) {
      $("hudTimer").textContent = session.frozen
        ? `❄️ ${Math.ceil(session.qTimeLeft)}s`
        : `⏱ ${Math.ceil(session.qTimeLeft)}s`;
      const pct = (session.qTimeLeft / session.perQSeconds) * 100;
      bar.style.width = `${pct}%`;
      bar.classList.toggle("is-frozen", session.frozen);
      bar.classList.toggle("is-low", !session.frozen && pct <= 28);
    }
  }

  function handlePracticeTimeout() {
    const item = session.items[session.index];
    if (item.selectedIdx !== null) return;
    item.selectedIdx = -1; // timeout marker
    session.streak = 0;
    session.doubleArmed = false;
    session.shieldArmed = false;
    recordQuestionOutcome(item.raw.id, false);
    playTone("wrong");
    renderQuizStage();
  }

  function recordQuestionOutcome(qId, isCorrect) {
    if (isCorrect) {
      if (!store.mastered.includes(qId)) store.mastered.push(qId);
      store.wrong = store.wrong.filter((id) => id !== qId);
    } else {
      if (!store.wrong.includes(qId)) store.wrong.push(qId);
    }
    saveStore();
  }

  function renderQuizStage() {
    if (!session) return;
    const item = session.items[session.index];
    const isPractice = session.mode === "practice";
    const answered = item.selectedIdx !== null;

    // HUD
    $("hudProgress").textContent = `Câu ${session.index + 1} / ${session.items.length}`;
    $("hudScore").style.display = isPractice ? "inline-flex" : "none";
    $("hudStreak").style.display = isPractice ? "inline-flex" : "none";
    $("hudScore").textContent = `🏆 ${session.score.toLocaleString("vi-VN")} điểm`;
    $("hudStreak").textContent = `🔥 ${session.streak}`;
    $("btnSubmitExam").style.display = isPractice ? "none" : "inline-flex";

    // Bookmark button
    const isBookmarked = store.bookmarks.includes(item.raw.id);
    $("btnFlagQ").textContent = isBookmarked ? "★ Đã đánh dấu" : "☆ Đánh dấu";
    $("btnFlagQ").classList.toggle("btn-soft", isBookmarked);

    // Layout (show navigator sidebar in exam mode or when <= 100 questions)
    $("stageLayout").classList.toggle("is-single", false);

    // Question Header
    $("qCatBadge").textContent = item.raw.cat;
    $("qIdBadge").textContent = `Câu gốc #${item.raw.id}`;
    $("qRedemptionBadge").style.display = session.isRedemptionRun ? "inline-flex" : "none";
    $("qPrompt").textContent = item.raw.q;

    // Options Tiles
    const grid = $("tilesGrid");
    grid.innerHTML = item.options
      .map((optText, idx) => {
        const classes = ["tile-btn"];
        if (item.eliminated.includes(idx)) classes.push("is-eliminated");

        if (isPractice && answered) {
          if (idx === item.correctIdx) classes.push("is-correct");
          else if (idx === item.selectedIdx) classes.push("is-wrong");
          else classes.push("is-dimmed");
        } else if (!isPractice && item.selectedIdx === idx) {
          classes.push("is-selected");
        }

        const disabled = (isPractice && answered) || item.eliminated.includes(idx);
        return `
          <button type="button" class="${classes.join(" ")}" data-color="${idx}" data-idx="${idx}" ${disabled ? "disabled" : ""}>
            <span class="tile-key">${LETTERS[idx]}</span>
            <span class="tile-text">${escapeHtml(optText)}</span>
          </button>`;
      })
      .join("");

    grid.querySelectorAll(".tile-btn").forEach((btn) => {
      btn.addEventListener("click", () => handleSelectOption(Number(btn.dataset.idx)));
    });

    // Power-ups bar
    const puBar = $("powerupBar");
    if (session.enablePowerups && isPractice) {
      puBar.style.display = "flex";
      $("pu5050Count").textContent = String(session.powerups.p5050);
      $("puDoubleCount").textContent = String(session.powerups.pDouble);
      $("puFreezeCount").textContent = String(session.powerups.pFreeze);
      $("puShieldCount").textContent = String(session.powerups.pShield);

      $("pu5050").disabled = answered || session.powerups.p5050 <= 0 || item.eliminated.length > 0;
      $("puDouble").disabled = answered || session.powerups.pDouble <= 0 || session.doubleArmed;
      $("puDouble").classList.toggle("is-armed", session.doubleArmed);
      $("puFreeze").disabled = answered || session.powerups.pFreeze <= 0 || !session.perQSeconds || session.frozen;
      $("puFreeze").classList.toggle("is-armed", session.frozen);
      $("puShield").disabled = answered || session.powerups.pShield <= 0 || session.shieldArmed;
      $("puShield").classList.toggle("is-armed", session.shieldArmed);
    } else {
      puBar.style.display = "none";
    }

    // Feedback banner (Practice mode only)
    const fb = $("feedbackBanner");
    if (isPractice && answered) {
      const isRight = item.selectedIdx === item.correctIdx;
      const isTimeout = item.selectedIdx === -1;
      fb.style.display = "block";
      fb.classList.toggle("is-correct", isRight);
      fb.classList.toggle("is-wrong", !isRight);

      $("feedbackTitle").textContent = isRight
        ? session.streak >= 3
          ? `🔥 Tuyệt vời! Chuỗi ${session.streak} câu đúng liên tiếp!`
          : "✓ Chính xác!"
        : isTimeout
          ? "⏰ Hết giờ cho câu này!"
          : `✕ Chưa đúng! Đáp án đúng là ${LETTERS[item.correctIdx]}.`;
      $("feedbackPoints").textContent = isRight ? `+${item.pointsEarned} điểm` : "+0 điểm";

      const noteHtml =
        session.showNote && item.raw.note
          ? `<strong>💡 Mẹo nhớ / Giải thích:</strong> ${escapeHtml(item.raw.note)}`
          : `Đáp án đúng: <strong>${LETTERS[item.correctIdx]}. ${escapeHtml(item.options[item.correctIdx])}</strong>`;
      $("feedbackNote").innerHTML = noteHtml;
    } else {
      fb.style.display = "none";
    }

    // Navigation controls
    $("btnPrevQ").disabled = session.index === 0;
    const isLast = session.index === session.items.length - 1;
    $("btnNextQ").textContent = isLast
      ? isPractice
        ? "Xem kết quả tổng kết →"
        : "Nộp bài & Chấm điểm →"
      : "Câu tiếp theo →";

    // Question Navigator Grid
    const navGrid = $("navGrid");
    let doneCount = 0;
    navGrid.innerHTML = session.items
      .map((it, i) => {
        const cls = ["q-cell"];
        if (i === session.index) cls.push("is-current");
        if (store.bookmarks.includes(it.raw.id)) cls.push("is-flagged");
        if (it.selectedIdx !== null) {
          doneCount++;
          if (isPractice) {
            cls.push(it.selectedIdx === it.correctIdx ? "is-correct" : "is-wrong");
          } else {
            cls.push("is-answered");
          }
        }
        return `<button type="button" class="${cls.join(" ")}" data-goto="${i}">${i + 1}</button>`;
      })
      .join("");
    $("navStats").textContent = `${doneCount}/${session.items.length} đã làm`;

    navGrid.querySelectorAll(".q-cell").forEach((btn) => {
      btn.addEventListener("click", () => goToQuestion(Number(btn.dataset.goto)));
    });
  }

  function handleSelectOption(optIdx) {
    if (!session || session.finished) return;
    const item = session.items[session.index];

    if (session.mode === "exam") {
      item.selectedIdx = optIdx;
      renderQuizStage();
      return;
    }

    if (item.selectedIdx !== null) return;

    // Practice mode logic
    const isCorrect = optIdx === item.correctIdx;

    if (!isCorrect && session.shieldArmed) {
      // Shield power-up saves the user once!
      session.shieldArmed = false;
      item.eliminated.push(optIdx);
      item.shieldSavedOnce = true;
      playTone("powerup");
      showToast("🛡️ Cứu mạng đã kích hoạt! Đáp án sai vừa bị loại, hãy chọn lại.");
      renderQuizStage();
      return;
    }

    item.selectedIdx = optIdx;

    if (isCorrect) {
      session.streak += 1;
      if (session.streak > session.bestStreak) session.bestStreak = session.streak;

      const speedRatio = session.perQSeconds ? Math.max(0, session.qTimeLeft / session.perQSeconds) : 0.75;
      const basePts = Math.round(600 + 400 * speedRatio);
      const streakBonus = Math.min(300, (session.streak - 1) * 50);
      let earned = basePts + streakBonus;
      if (session.doubleArmed) {
        earned *= 2;
        session.doubleArmed = false;
      }
      item.pointsEarned = earned;
      session.score += earned;
      recordQuestionOutcome(item.raw.id, true);
      playTone(session.streak >= 3 && session.streak % 3 === 0 ? "streak" : "correct");
    } else {
      session.streak = 0;
      session.doubleArmed = false;
      item.pointsEarned = 0;
      recordQuestionOutcome(item.raw.id, false);
      playTone("wrong");
    }

    session.frozen = false;
    renderQuizStage();
  }

  function goToQuestion(targetIdx) {
    if (!session) return;
    if (targetIdx < 0 || targetIdx >= session.items.length) return;
    session.index = targetIdx;
    session.doubleArmed = false;
    session.shieldArmed = false;
    session.frozen = false;
    if (session.mode === "practice" && session.perQSeconds) {
      session.qTimeLeft = session.perQSeconds;
      updateTimerUI();
    }
    renderQuizStage();
  }

  function finishSession() {
    if (!session) return;
    stopTimer();
    session.finished = true;

    let correctCount = 0;
    const wrongRaw = [];

    session.items.forEach((item) => {
      const ok = item.selectedIdx === item.correctIdx;
      if (ok) correctCount += 1;
      else wrongRaw.push(item.raw);
      if (session.mode === "exam") {
        recordQuestionOutcome(item.raw.id, ok);
      }
    });

    const total = session.items.length;
    const accuracy = Math.round((correctCount / total) * 100);
    const grade10 = ((correctCount / total) * 10).toFixed(1);

    if (session.mode === "exam") {
      session.score = correctCount * 1000;
    }

    if (session.score > store.bestScore) store.bestScore = session.score;
    if (session.bestStreak > store.bestStreak) store.bestStreak = session.bestStreak;

    const nowStr = new Date().toLocaleString("vi-VN", {
      day: "2-digit",
      month: "2-digit",
      hour: "2-digit",
      minute: "2-digit"
    });
    store.history.unshift({
      label: session.label,
      date: nowStr,
      correct: correctCount,
      total,
      accuracy,
      grade10,
      bestStreak: session.bestStreak
    });
    store.history = store.history.slice(0, 20);
    saveStore();

    // Render summary
    $("sumHeading").textContent =
      accuracy >= 90
        ? "Xuất sắc! Bạn đã nắm rất chắc bộ đề!"
        : accuracy >= 70
          ? "Làm rất tốt! Ôn thêm vài câu sai là đạt tối đa."
          : "Hoàn thành lượt ôn — hãy làm lại các câu sai ngay nhé!";
    $("sumSubtitle").textContent = `${session.label} · Đúng ${correctCount}/${total} câu (${accuracy}%)`;
    $("sumAccuracyFill").style.width = `${accuracy}%`;
    $("sumAccuracy").textContent = `${accuracy}%`;
    $("sumGrade10").textContent = `${grade10}/10`;
    $("sumPoints").textContent = session.score.toLocaleString("vi-VN");
    $("sumBestStreak").textContent = `${session.bestStreak} 🔥`;

    const redeemBtn = $("btnRedeemWrong");
    redeemBtn.style.display = wrongRaw.length > 0 ? "inline-flex" : "none";
    redeemBtn.textContent = `♻️ Làm lại ${wrongRaw.length} câu sai ngay (Redemption)`;
    redeemBtn.onclick = () => startSession(wrongRaw, `Redemption · Gỡ ${wrongRaw.length} câu sai`, "practice");

    reviewFilter = "all";
    document.querySelectorAll("#reviewFilterChips .chip").forEach((c) => {
      c.classList.toggle("is-active", c.dataset.rfilter === "all");
    });
    renderSummaryReview();
    showView("viewSummary");
  }

  function renderSummaryReview() {
    if (!session) return;
    const filtered = session.items.filter((item) => {
      const ok = item.selectedIdx === item.correctIdx;
      if (reviewFilter === "wrong") return !ok;
      if (reviewFilter === "correct") return ok;
      return true;
    });

    const el = $("reviewList");
    if (!filtered.length) {
      el.innerHTML = `<div class="card" style="text-align:center;color:var(--ink-muted);">Không có câu hỏi nào trong mục lọc này.</div>`;
      return;
    }

    el.innerHTML = filtered
      .map((item) => {
        const ok = item.selectedIdx === item.correctIdx;
        const chosenText =
          item.selectedIdx === null || item.selectedIdx === -1
            ? "Chưa chọn / Hết giờ"
            : `${LETTERS[item.selectedIdx]}. ${item.options[item.selectedIdx]}`;
        const correctText = `${LETTERS[item.correctIdx]}. ${item.options[item.correctIdx]}`;
        return `
          <div class="review-item ${ok ? "is-correct" : "is-wrong"}">
            <div style="display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
              <span class="cat-badge">Câu gốc #${item.raw.id} · ${escapeHtml(item.raw.cat)}</span>
              <span style="font-size:12.5px;font-weight:800;color:${ok ? "var(--success)" : "var(--danger)"};">${ok ? "✓ Đúng" : "✕ Sai"}</span>
            </div>
            <div style="font-weight:700;margin-bottom:8px;">${escapeHtml(item.raw.q)}</div>
            ${!ok ? `<div style="font-size:13.5px;color:var(--danger);margin-bottom:4px;">Bạn chọn: ${escapeHtml(chosenText)}</div>` : ""}
            <div style="font-size:13.5px;color:var(--success);font-weight:700;margin-bottom:6px;">Đáp án đúng: ${escapeHtml(correctText)}</div>
            ${item.raw.note ? `<div style="font-size:13px;color:var(--ink-muted);background:var(--bg);padding:8px 11px;border-radius:8px;">💡 ${escapeHtml(item.raw.note)}</div>` : ""}
          </div>`;
      })
      .join("");
  }

  // ==================== FLASHCARDS ====================
  function buildFlashcards() {
    const qs = getQuestions();
    const filter = $("fcCatSelect").value;
    if (filter === "all") fcDeck = qs.slice();
    else if (filter === "wrong") fcDeck = qs.filter((q) => store.wrong.includes(q.id));
    else if (filter === "trap") fcDeck = qs.filter(isTrapQuestion);
    else fcDeck = qs.filter((q) => q.cat === filter);

    fcIdx = 0;
    fcFlipped = false;
    renderFlashcard();
  }

  function renderFlashcard() {
    const card = $("fcCard");
    if (!fcDeck.length) {
      card.classList.remove("is-flipped");
      $("fcMeta").textContent = "Trống";
      $("fcIndex").textContent = "0 / 0";
      $("fcBody").textContent = "Không có thẻ nào trong nhóm này.";
      $("fcSideHint").textContent = "";
      $("fcStatus").textContent = "";
      return;
    }

    const q = fcDeck[fcIdx];
    card.classList.toggle("is-flipped", fcFlipped);
    $("fcMeta").textContent = `Câu #${q.id} · ${q.cat}`;
    $("fcIndex").textContent = `${fcIdx + 1} / ${fcDeck.length}`;

    if (!fcFlipped) {
      $("fcBody").innerHTML = escapeHtml(q.q);
      $("fcSideHint").textContent = "Nhấn vào thẻ hoặc phím Space để xem đáp án đúng";
    } else {
      $("fcBody").innerHTML = `
        <div style="font-size:13px;font-weight:700;color:var(--success);text-transform:uppercase;margin-bottom:6px;">Đáp án đúng</div>
        <div style="font-size:19px;font-weight:800;margin-bottom:14px;">${LETTERS[q.ans]}. ${escapeHtml(q.opts[q.ans])}</div>
        ${q.note ? `<div style="font-size:14px;font-weight:500;color:var(--ink);background:rgba(255,255,255,0.75);padding:10px 12px;border-radius:10px;">💡 ${escapeHtml(q.note)}</div>` : ""}`;
      $("fcSideHint").textContent = "Nhấn để quay lại câu hỏi";
    }

    const isMastered = store.mastered.includes(q.id);
    const isWrong = store.wrong.includes(q.id);
    $("fcStatus").textContent = isMastered ? "✓ Đã thuộc" : isWrong ? "⚠️ Cần ôn lại" : "";
  }

  // ==================== BANK / SEARCH ====================
  function renderBank() {
    const qs = getQuestions();
    const keyword = ($("bankSearch").value || "").trim().toLowerCase();
    const cat = $("bankCatFilter").value;

    const filtered = qs.filter((q) => {
      if (cat === "trap" && !isTrapQuestion(q)) return false;
      else if (cat === "wrong" && !store.wrong.includes(q.id)) return false;
      else if (cat === "bookmark" && !store.bookmarks.includes(q.id)) return false;
      else if (!["all", "trap", "wrong", "bookmark"].includes(cat) && q.cat !== cat) return false;

      if (!keyword) return true;
      const hay = `${q.id} ${q.cat} ${q.q} ${q.opts.join(" ")} ${q.note || ""}`.toLowerCase();
      return hay.includes(keyword);
    });

    $("bankCountText").textContent = `Hiển thị ${filtered.length} / ${qs.length} câu hỏi`;

    const listEl = $("bankList");
    if (!filtered.length) {
      listEl.innerHTML = `<div class="card" style="text-align:center;color:var(--ink-muted);">Không tìm thấy câu hỏi nào khớp từ khóa.</div>`;
      return;
    }

    listEl.innerHTML = filtered
      .map((q) => {
        const star = store.bookmarks.includes(q.id);
        return `
          <div class="review-item">
            <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px;">
              <div style="display:flex;gap:6px;flex-wrap:wrap;">
                <span class="cat-badge">Câu #${q.id}</span>
                <span class="cat-badge">${escapeHtml(q.cat)}</span>
                ${isTrapQuestion(q) ? `<span class="cat-badge" style="background:var(--warning-soft);color:var(--warning);">⚠️ Hay nhầm</span>` : ""}
              </div>
              <button type="button" class="btn btn-xs ${star ? "btn-soft" : ""}" data-star="${q.id}">${star ? "★ Đã lưu" : "☆ Đánh dấu"}</button>
            </div>
            <div style="font-weight:700;margin-bottom:8px;">${escapeHtml(q.q)}</div>
            <div style="display:grid;gap:4px;font-size:13.5px;margin-bottom:8px;">
              ${q.opts
                .map((opt, idx) => {
                  const isAns = idx === q.ans && !bankHideAnswers;
                  return `<div style="padding:4px 8px;border-radius:6px;${isAns ? "background:var(--success-soft);color:var(--success);font-weight:700;" : "color:var(--ink-muted);"}">${LETTERS[idx]}. ${escapeHtml(opt)}</div>`;
                })
                .join("")}
            </div>
            ${!bankHideAnswers && q.note ? `<div style="font-size:13px;color:var(--ink-muted);background:var(--bg);padding:8px 10px;border-radius:8px;">💡 ${escapeHtml(q.note)}</div>` : ""}
          </div>`;
      })
      .join("");

    listEl.querySelectorAll("[data-star]").forEach((btn) => {
      btn.addEventListener("click", () => {
        const id = Number(btn.dataset.star);
        if (store.bookmarks.includes(id)) store.bookmarks = store.bookmarks.filter((x) => x !== id);
        else store.bookmarks.push(id);
        saveStore();
        renderBank();
      });
    });
  }

  // ==================== EVENT BINDINGS ====================
  function bindEvents() {
    $("btnBrandHome").addEventListener("click", () => {
      stopTimer();
      renderLobby();
      showView("viewLobby");
    });

    document.querySelectorAll(".nav-pill[data-nav]").forEach((btn) => {
      btn.addEventListener("click", () => {
        stopTimer();
        if (btn.dataset.nav === "lobby") {
          renderLobby();
          showView("viewLobby");
        } else if (btn.dataset.nav === "flashcards") {
          buildFlashcards();
          showView("viewFlashcards");
        } else if (btn.dataset.nav === "bank") {
          renderBank();
          showView("viewBank");
        }
      });
    });

    $("btnSoundToggle").addEventListener("click", () => {
      store.sound = !store.sound;
      saveStore();
      updateSoundButton();
      if (store.sound) playTone("powerup");
    });

    document.querySelectorAll("#modeSelector .mode-choice").forEach((btn) => {
      btn.addEventListener("click", () => {
        config.mode = btn.dataset.mode;
        document.querySelectorAll("#modeSelector .mode-choice").forEach((b) => {
          b.classList.toggle("is-selected", b === btn);
        });
      });
    });

    $("btnStartQuiz").addEventListener("click", () => startSession(null, null, null));

    $("btnDrillWrong").addEventListener("click", () => {
      const pool = getQuestions().filter((q) => store.wrong.includes(q.id));
      startSession(pool, `Ôn câu làm sai (${pool.length} câu)`, "practice");
    });

    $("btnDrillBookmarks").addEventListener("click", () => {
      const pool = getQuestions().filter((q) => store.bookmarks.includes(q.id));
      startSession(pool, `Ôn câu đánh dấu sao (${pool.length} câu)`, "practice");
    });

    $("btnDrillTraps").addEventListener("click", () => {
      const pool = getQuestions().filter(isTrapQuestion);
      startSession(pool, `Luyện câu bẫy hay nhầm (${pool.length} câu)`, "practice");
    });

    $("btnResetProgress").addEventListener("click", () => {
      if (!confirm("Bạn có chắc muốn xóa toàn bộ tiến độ, câu sai và lịch sử làm bài?")) return;
      store.mastered = [];
      store.wrong = [];
      store.bookmarks = [];
      store.bestScore = 0;
      store.bestStreak = 0;
      store.history = [];
      saveStore();
      renderLobby();
      showToast("Đã đặt lại toàn bộ tiến độ.");
    });

    // Quiz stage buttons
    $("btnQuitQuiz").addEventListener("click", () => {
      stopTimer();
      renderLobby();
      showView("viewLobby");
    });

    $("btnFlagQ").addEventListener("click", () => {
      if (!session) return;
      const id = session.items[session.index].raw.id;
      if (store.bookmarks.includes(id)) {
        store.bookmarks = store.bookmarks.filter((x) => x !== id);
        showToast("Đã bỏ đánh dấu sao.");
      } else {
        store.bookmarks.push(id);
        showToast("Đã đánh dấu sao câu hỏi này.");
      }
      saveStore();
      renderQuizStage();
    });

    $("btnPrevQ").addEventListener("click", () => goToQuestion(session.index - 1));
    $("btnNextQ").addEventListener("click", () => {
      if (!session) return;
      if (session.index < session.items.length - 1) goToQuestion(session.index + 1);
      else finishSession();
    });
    $("btnSubmitExam").addEventListener("click", () => {
      const unanswered = session.items.filter((i) => i.selectedIdx === null).length;
      if (unanswered > 0 && !confirm(`Bạn còn ${unanswered} câu chưa chọn. Vẫn muốn nộp bài?`)) return;
      finishSession();
    });

    // Power-ups
    $("pu5050").addEventListener("click", () => {
      if (!session || session.powerups.p5050 <= 0) return;
      const item = session.items[session.index];
      if (item.selectedIdx !== null || item.eliminated.length > 0) return;
      const wrongIndices = [0, 1, 2, 3].filter((i) => i !== item.correctIdx);
      item.eliminated = shuffleArray(wrongIndices).slice(0, 2);
      session.powerups.p5050 -= 1;
      playTone("powerup");
      showToast("✂️ Đã loại bỏ 2 đáp án sai!");
      renderQuizStage();
    });

    $("puDouble").addEventListener("click", () => {
      if (!session || session.powerups.pDouble <= 0 || session.doubleArmed) return;
      session.powerups.pDouble -= 1;
      session.doubleArmed = true;
      playTone("powerup");
      showToast("⚡ Đã bật x2 Điểm cho câu này!");
      renderQuizStage();
    });

    $("puFreeze").addEventListener("click", () => {
      if (!session || session.powerups.pFreeze <= 0 || session.frozen || !session.perQSeconds) return;
      session.powerups.pFreeze -= 1;
      session.frozen = true;
      playTone("powerup");
      showToast("❄️ Đã đóng băng đồng hồ cho câu này!");
      updateTimerUI();
      renderQuizStage();
    });

    $("puShield").addEventListener("click", () => {
      if (!session || session.powerups.pShield <= 0 || session.shieldArmed) return;
      session.powerups.pShield -= 1;
      session.shieldArmed = true;
      playTone("powerup");
      showToast("🛡️ Đã bật Cứu mạng: chọn sai sẽ được chọn lại!");
      renderQuizStage();
    });

    // Summary
    $("btnPlayAgain").addEventListener("click", () => startSession(null, null, null));
    $("btnBackLobby").addEventListener("click", () => {
      renderLobby();
      showView("viewLobby");
    });

    document.querySelectorAll("#reviewFilterChips .chip").forEach((chip) => {
      chip.addEventListener("click", () => {
        reviewFilter = chip.dataset.rfilter;
        document.querySelectorAll("#reviewFilterChips .chip").forEach((c) => c.classList.toggle("is-active", c === chip));
        renderSummaryReview();
      });
    });

    // Flashcards
    $("fcCatSelect").addEventListener("change", buildFlashcards);
    $("btnFcShuffle").addEventListener("click", () => {
      fcDeck = shuffleArray(fcDeck);
      fcIdx = 0;
      fcFlipped = false;
      renderFlashcard();
      showToast("Đã trộn thứ tự thẻ.");
    });
    $("fcCard").addEventListener("click", () => {
      if (!fcDeck.length) return;
      fcFlipped = !fcFlipped;
      renderFlashcard();
    });
    $("btnFcPrev").addEventListener("click", () => {
      if (!fcDeck.length) return;
      fcIdx = (fcIdx - 1 + fcDeck.length) % fcDeck.length;
      fcFlipped = false;
      renderFlashcard();
    });
    $("btnFcNext").addEventListener("click", () => {
      if (!fcDeck.length) return;
      fcIdx = (fcIdx + 1) % fcDeck.length;
      fcFlipped = false;
      renderFlashcard();
    });
    $("btnFcMarkKnown").addEventListener("click", () => {
      if (!fcDeck.length) return;
      recordQuestionOutcome(fcDeck[fcIdx].id, true);
      showToast("✓ Đã đánh dấu thuộc câu này.");
      fcIdx = (fcIdx + 1) % fcDeck.length;
      fcFlipped = false;
      renderFlashcard();
    });
    $("btnFcMarkWrong").addEventListener("click", () => {
      if (!fcDeck.length) return;
      recordQuestionOutcome(fcDeck[fcIdx].id, false);
      showToast("Đã thêm vào kho câu cần ôn lại.");
      fcIdx = (fcIdx + 1) % fcDeck.length;
      fcFlipped = false;
      renderFlashcard();
    });

    // Bank
    $("bankSearch").addEventListener("input", renderBank);
    $("bankCatFilter").addEventListener("change", renderBank);
    $("btnBankToggleAns").addEventListener("click", () => {
      bankHideAnswers = !bankHideAnswers;
      renderBank();
    });

    $("btnExportJson").addEventListener("click", () => {
      const dataStr = JSON.stringify(getQuestions(), null, 2);
      const blob = new Blob([dataStr], { type: "application/json;charset=utf-8" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "quiz-tu-tuong-hcm-100.json";
      a.click();
      URL.revokeObjectURL(url);
      showToast("Đã tải xuống file JSON 100 câu hỏi.");
    });

    $("inputImportJson").addEventListener("change", (ev) => {
      const file = ev.target.files?.[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(String(reader.result));
          if (!Array.isArray(parsed) || !parsed.length) throw new Error("Empty");
          const valid = parsed.every(
            (q) => typeof q.q === "string" && Array.isArray(q.opts) && q.opts.length >= 2 && typeof q.ans === "number"
          );
          if (!valid) throw new Error("Invalid format");
          store.customQuestions = parsed.map((q, idx) => ({
            id: q.id ?? idx + 1,
            cat: q.cat || "Lý luận",
            q: q.q,
            opts: q.opts,
            ans: q.ans,
            note: q.note || ""
          }));
          saveStore();
          renderBank();
          renderLobby();
          showToast(`Đã nhập thành công ${store.customQuestions.length} câu hỏi!`);
        } catch {
          showToast("File JSON không đúng định dạng câu hỏi.");
        }
      };
      reader.readAsText(file);
      ev.target.value = "";
    });

    // Keyboard shortcuts
    document.addEventListener("keydown", (e) => {
      if (e.target.matches("input, textarea, select")) return;

      if ($("viewQuiz").classList.contains("is-active") && session && !session.finished) {
        if (["1", "2", "3", "4"].includes(e.key)) {
          const idx = Number(e.key) - 1;
          const item = session.items[session.index];
          if (!item.eliminated.includes(idx)) handleSelectOption(idx);
        } else if (e.key === "Enter" || e.key === "ArrowRight") {
          e.preventDefault();
          $("btnNextQ").click();
        } else if (e.key === "ArrowLeft") {
          if (session.index > 0) goToQuestion(session.index - 1);
        }
      } else if ($("viewFlashcards").classList.contains("is-active")) {
        if (e.code === "Space") {
          e.preventDefault();
          $("fcCard").click();
        } else if (e.key === "ArrowRight") {
          $("btnFcNext").click();
        } else if (e.key === "ArrowLeft") {
          $("btnFcPrev").click();
        }
      }
    });
  }

  updateSoundButton();
  bindEvents();
  renderLobby();
})();
