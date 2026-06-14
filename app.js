/* ============================================================
   SCI802 Flashcards — application logic
   - SM-2 spaced repetition (SuperMemo-2)
   - localStorage persistence
   - module filtering, due/new queue, keyboard control
   ============================================================ */
(function () {
  "use strict";

  const { MODULES, CARDS } = window.SCI802;

  const SRS_KEY = "sci802-srs-v1";       // { cardId: state }
  const PREF_KEY = "sci802-prefs-v1";    // { theme, scope }
  const DAY = 86400000;                  // ms in a day
  const NEW_PER_SESSION = 25;            // cap new cards introduced per scope

  /* ---------- persistence ---------- */
  function load(key, fallback) {
    try { return JSON.parse(localStorage.getItem(key)) || fallback; }
    catch (e) { return fallback; }
  }
  function save(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch (e) {}
  }

  let srs = load(SRS_KEY, {});           // review states keyed by card id
  let prefs = load(PREF_KEY, { theme: "light", scope: "all" });

  /* ---------- SM-2 ---------- */
  // quality per rating button
  const Q = { again: 0, hard: 3, good: 4, easy: 5 };

  function freshState() {
    return { ef: 2.5, reps: 0, interval: 0, due: 0, seen: false };
  }

  // Pure SM-2 update; returns the new state.
  function schedule(state, rating) {
    const s = Object.assign(freshState(), state);
    const q = Q[rating];

    if (q < 3) {
      // lapse — relearn within this session
      s.reps = 0;
      s.interval = 0;
    } else {
      s.reps += 1;
      if (s.reps === 1) s.interval = 1;
      else if (s.reps === 2) s.interval = 6;
      else s.interval = Math.round(s.interval * s.ef);
      if (rating === "easy" && s.reps >= 3) s.interval = Math.round(s.interval * 1.15);
    }

    // update ease factor (floor 1.3)
    s.ef = Math.max(1.3, s.ef + (0.1 - (5 - q) * (0.08 + (5 - q) * 0.02)));
    s.ef = Math.round(s.ef * 100) / 100;

    s.seen = true;
    s.due = Date.now() + s.interval * DAY;
    return s;
  }

  // Human-readable preview of the next interval for a rating.
  function previewInterval(cardId, rating) {
    const cur = srs[cardId] || freshState();
    const next = schedule(cur, rating);
    if (next.interval === 0) return "<10m";
    if (next.interval === 1) return "1d";
    if (next.interval < 30) return next.interval + "d";
    const months = Math.round(next.interval / 30);
    if (months < 12) return months + "mo";
    return Math.round(next.interval / 365 * 10) / 10 + "y";
  }

  /* ---------- card status helpers ---------- */
  function status(cardId) {
    const s = srs[cardId];
    if (!s || !s.seen) return "new";
    if (s.interval >= 21) return "mastered";
    return "learning";
  }
  function isDue(cardId, now) {
    const s = srs[cardId];
    return s && s.seen && s.due <= now;
  }

  /* ---------- scope / queue ---------- */
  let scope = prefs.scope || "all";      // "all" or a module number (string)
  let queue = [];                        // array of card ids for this session
  let current = null;                    // current card id
  let flipped = false;
  let reviewAhead = false;               // when true, ignore due dates & introduce all

  function inScope(card) {
    return scope === "all" || String(card.module) === String(scope);
  }

  function buildQueue() {
    const now = Date.now();
    const pool = CARDS.filter(inScope);

    const due = [];
    const fresh = [];
    for (const c of pool) {
      if (isDue(c.id, now)) due.push(c.id);
      else if (status(c.id) === "new") fresh.push(c.id);
    }

    shuffleArr(due);
    shuffleArr(fresh);

    let newCards = reviewAhead ? fresh : fresh.slice(0, NEW_PER_SESSION);
    let q = due.concat(newCards);

    if (reviewAhead && q.length === 0) {
      // nothing due and nothing new -> let the user re-review everything in scope
      q = pool.map((c) => c.id);
      shuffleArr(q);
    }
    queue = q;
    current = queue[0] || null;
    flipped = false;
    reviewAhead = false;
  }

  function shuffleArr(a) {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(Math.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  }

  /* ---------- DOM refs ---------- */
  const $ = (id) => document.getElementById(id);
  const el = {
    moduleList: $("moduleList"),
    ringFill: $("ringFill"), ringPct: $("ringPct"),
    cDue: $("cDue"), cNew: $("cNew"), cLearning: $("cLearning"), cMastered: $("cMastered"),
    scopeName: $("scopeName"), scopeKicker: $("scopeKicker"), queuePos: $("queuePos"),
    card: $("card"), frontText: $("frontText"), backText: $("backText"),
    frontModule: $("frontModule"), backModule: $("backModule"),
    flipCta: $("flipCta"), ratings: $("ratings"), controls: $("controls"),
    studyArea: $("studyArea"), emptyState: $("emptyState"),
    emptyTitle: $("emptyTitle"), emptyMsg: $("emptyMsg"),
    toast: $("toast"), btnTheme: $("btnTheme"), themeIcon: $("themeIcon")
  };

  const RING_LEN = 2 * Math.PI * 33; // r=33

  /* ---------- rendering ---------- */
  function cardById(id) { return CARDS.find((c) => c.id === id); }

  function renderModules() {
    const now = Date.now();
    const dueByMod = {};
    for (const c of CARDS) {
      if (isDue(c.id, now)) dueByMod[c.module] = (dueByMod[c.module] || 0) + 1;
    }
    const totalDue = Object.values(dueByMod).reduce((a, b) => a + b, 0);

    const frag = document.createDocumentFragment();

    const allBtn = makeModRow("all", "•", "All modules", totalDue);
    frag.appendChild(allBtn);

    Object.keys(MODULES).forEach((m) => {
      frag.appendChild(makeModRow(m, m, MODULES[m], dueByMod[m] || 0));
    });

    el.moduleList.innerHTML = "";
    el.moduleList.appendChild(frag);
  }

  function makeModRow(key, num, name, due) {
    const b = document.createElement("button");
    b.className = "mod" + (String(scope) === String(key) ? " active" : "");
    b.innerHTML =
      `<span class="num">${num}</span>` +
      `<span class="name">${name}</span>` +
      `<span class="badge ${due ? "" : "zero"}">${due}</span>`;
    b.addEventListener("click", () => setScope(key));
    return b;
  }

  function renderStats() {
    const now = Date.now();
    let due = 0, news = 0, learning = 0, mastered = 0;
    for (const c of CARDS) {
      const st = status(c.id);
      if (st === "new") news++;
      else if (st === "learning") learning++;
      else mastered++;
      if (isDue(c.id, now)) due++;
    }
    el.cDue.textContent = due;
    el.cNew.textContent = news;
    el.cLearning.textContent = learning;
    el.cMastered.textContent = mastered;

    const pct = Math.round((mastered / CARDS.length) * 100);
    el.ringPct.textContent = pct + "%";
    el.ringFill.setAttribute("stroke-dashoffset", RING_LEN * (1 - pct / 100));
  }

  function renderScopeHead() {
    el.scopeName.textContent = scope === "all" ? "All modules" : MODULES[scope];
    el.scopeKicker.textContent = scope === "all" ? "Studying" : "Module " + scope;
  }

  function renderCard() {
    const hasCard = !!current;
    el.studyArea.hidden = !hasCard;
    el.emptyState.hidden = hasCard;

    renderScopeHead();

    if (!hasCard) {
      const pool = CARDS.filter(inScope);
      const newRemaining = pool.filter((c) => status(c.id) === "new").length;
      const btn = $("btnReviewAhead");
      if (!pool.length) {
        el.emptyTitle.textContent = "Nothing here yet";
        el.emptyMsg.textContent = "This scope has no cards.";
        btn.hidden = true;
      } else if (newRemaining > 0) {
        el.emptyTitle.textContent = "Session complete";
        el.emptyMsg.textContent =
          `${newRemaining} new card${newRemaining === 1 ? "" : "s"} still to learn in this scope. ` +
          `Start another batch whenever you’re ready.`;
        btn.hidden = false;
        btn.textContent = "Learn new cards";
      } else {
        el.emptyTitle.textContent = "All caught up";
        el.emptyMsg.textContent =
          "Every card in this scope is scheduled for a future date. Switch modules, or review ahead to study before cards are due.";
        btn.hidden = false;
        btn.textContent = "Review ahead anyway";
      }
      return;
    }

    const c = cardById(current);
    el.frontModule.textContent = "Module " + c.module;
    el.backModule.textContent = "Module " + c.module;
    el.frontText.textContent = c.front;
    el.backText.textContent = c.back;

    el.card.classList.toggle("flipped", flipped);
    el.flipCta.hidden = flipped;
    el.ratings.hidden = !flipped;

    if (flipped) {
      ["again", "hard", "good", "easy"].forEach((r) => {
        el.ratings.querySelector(`[data-ivl="${r}"]`).textContent = previewInterval(current, r);
      });
    }

    const total = queue.length;
    el.queuePos.innerHTML = `<b>${total}</b> in queue`;
    el.card.setAttribute("aria-label",
      flipped ? "Answer shown — rate your recall" : "Question — press space to reveal answer");
  }

  function renderAll() {
    renderModules();
    renderStats();
    renderCard();
  }

  /* ---------- actions ---------- */
  function setScope(key) {
    scope = key;
    prefs.scope = key;
    save(PREF_KEY, prefs);
    buildQueue();
    renderAll();
  }

  function flip() {
    if (!current) return;
    flipped = true;
    renderCard();
  }

  function rate(rating) {
    if (!current || !flipped) return;
    const id = current;
    const newState = schedule(srs[id] || freshState(), rating);
    srs[id] = newState;
    save(SRS_KEY, srs);

    // remove current from queue
    queue.shift();

    // "Again" (and short lapses) re-enter later in this session
    if (newState.interval === 0) {
      const pos = Math.min(queue.length, 4 + Math.floor(Math.random() * 3));
      queue.splice(pos, 0, id);
    }

    current = queue[0] || null;
    flipped = false;

    if (!current) toast("Queue finished — nicely done.");
    renderAll();
  }

  function shuffle() {
    if (queue.length > 1) {
      shuffleArr(queue);
      current = queue[0];
      flipped = false;
      renderCard();
      toast("Shuffled");
    }
  }

  function resetProgress() {
    if (!confirm("Erase all study progress for every module? This can’t be undone.")) return;
    srs = {};
    save(SRS_KEY, srs);
    buildQueue();
    renderAll();
    toast("Progress reset");
  }

  function doReviewAhead() {
    reviewAhead = true;
    buildQueue();
    renderAll();
    if (!current) toast("No cards available to review.");
  }

  let toastTimer;
  function toast(msg) {
    el.toast.textContent = msg;
    el.toast.classList.add("show");
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.toast.classList.remove("show"), 1800);
  }

  /* ---------- theme ---------- */
  const SUN = '<circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19"/>';
  const MOON = '<path d="M21 12.8A8.5 8.5 0 1111.2 3a6.5 6.5 0 009.8 9.8z"/>';
  function applyTheme(t) {
    document.documentElement.setAttribute("data-theme", t);
    el.themeIcon.innerHTML = t === "dark" ? SUN : MOON;
    prefs.theme = t;
    save(PREF_KEY, prefs);
  }
  function toggleTheme() {
    applyTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark");
  }

  /* ---------- events ---------- */
  el.card.addEventListener("click", () => { if (!flipped) flip(); });
  el.flipCta.addEventListener("click", flip);
  el.ratings.querySelectorAll(".rate").forEach((b) =>
    b.addEventListener("click", () => rate(b.dataset.q)));
  $("btnShuffle").addEventListener("click", shuffle);
  $("btnReset").addEventListener("click", resetProgress);
  $("btnReviewAhead").addEventListener("click", doReviewAhead);
  el.btnTheme.addEventListener("click", toggleTheme);

  document.addEventListener("keydown", (e) => {
    if (e.target.matches("input, textarea")) return;
    if (e.code === "Space" || e.code === "Enter") {
      if (!flipped && current) { e.preventDefault(); flip(); }
      return;
    }
    if (flipped) {
      if (e.key === "1") rate("again");
      else if (e.key === "2") rate("hard");
      else if (e.key === "3") rate("good");
      else if (e.key === "4") rate("easy");
    }
  });

  /* ---------- init ---------- */
  applyTheme(prefs.theme === "dark" ? "dark" : "light");
  if (scope !== "all" && !MODULES[scope]) scope = "all";
  buildQueue();
  renderAll();
})();
