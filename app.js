// FinansmanHesapla — Konuşma Tabanlı Akıllı Arayüz, Sol Geçmiş Menüsü & Gelir/Gider Sayfası (Tasarım Prototipi)

const THEME_STORAGE_KEY = "finansmanhesapla_theme";

const appContainer = document.getElementById("appContainer");
const chatStage = document.getElementById("chatStage");
const drawerBackdrop = document.getElementById("drawerBackdrop");
const historySidebar = document.getElementById("historySidebar");
const historyList = document.getElementById("historyList");
const sidebarPlanAction = document.getElementById("sidebarPlanAction");
const sidebarOpenPlanBtn = document.getElementById("sidebarOpenPlanBtn");
const openSidebarBtn = document.getElementById("openSidebarBtn");
const closeSidebarBtn = document.getElementById("closeSidebarBtn");
const newChatBtn = document.getElementById("newChatBtn");

const stageLayout = document.getElementById("stageLayout");
const chatColumn = document.getElementById("chatColumn");
const heroGreeting = document.getElementById("heroGreeting");
const messageThread = document.getElementById("messageThread");
const choicesArea = document.getElementById("choicesArea");

const budgetPage = document.getElementById("budgetPage");
const backToChatBtn = document.getElementById("backToChatBtn");
const completeBudgetBtn = document.getElementById("completeBudgetBtn");

const budgetInitialSavingsValEl = document.getElementById("budgetInitialSavingsVal");
const budgetIncomeKpiLabelEl = document.getElementById("budgetIncomeKpiLabel");
const budgetExpenseKpiLabelEl = document.getElementById("budgetExpenseKpiLabel");
const budgetNetKpiLabelEl = document.getElementById("budgetNetKpiLabel");
const budgetIncomeTotalEl = document.getElementById("budgetIncomeTotal");
const budgetExpenseTotalEl = document.getElementById("budgetExpenseTotal");
const budgetNetCapacityEl = document.getElementById("budgetNetCapacity");
const budgetIncomeCountEl = document.getElementById("budgetIncomeCount");
const budgetExpenseCountEl = document.getElementById("budgetExpenseCount");
const budgetIncomeListEl = document.getElementById("budgetIncomeList");
const budgetExpenseListEl = document.getElementById("budgetExpenseList");

const budgetIncomeForm = document.getElementById("budgetIncomeForm");
const bIncomeLabel = document.getElementById("bIncomeLabel");
const bIncomeAmount = document.getElementById("bIncomeAmount");
const addIncomeThisMonthBtn = document.getElementById("addIncomeThisMonthBtn");

const budgetExpenseForm = document.getElementById("budgetExpenseForm");
const bExpenseLabel = document.getElementById("bExpenseLabel");
const bExpenseAmount = document.getElementById("bExpenseAmount");
const addExpenseThisMonthBtn = document.getElementById("addExpenseThisMonthBtn");

const monthsRailListEl = document.getElementById("monthsRailList");

const notesPanel = document.getElementById("notesPanel");
const notesToggleBtn = document.getElementById("notesToggleBtn");
const notesList = document.getElementById("notesList");
const notesCount = document.getElementById("notesCount");
const restartBtn = document.getElementById("restartBtn");
const themeToggleBtn = document.getElementById("themeToggleBtn");
const themeIcon = document.getElementById("themeIcon");
const themeLabel = document.getElementById("themeLabel");

// Payment Plan Overlay Elements
const planOverlay = document.getElementById("planOverlay");
const planWindowMeta = document.getElementById("planWindowMeta");
const planRulesBar = document.getElementById("planRulesBar");
const planPreviewHead = document.getElementById("planPreviewHead");
const planPreviewBody = document.getElementById("planPreviewBody");
const planPreviewFoot = document.getElementById("planPreviewFoot");
const closePlanWindowBtn = document.getElementById("closePlanWindowBtn");
const sharePlanBtn = document.getElementById("sharePlanBtn");
const exportPdfBtn = document.getElementById("exportPdfBtn");
const shareFeedback = document.getElementById("shareFeedback");
const printAreaEl = document.getElementById("printArea");

const MONTH_SHORT_TR = ["Oca", "Şub", "Mar", "Nis", "May", "Haz", "Tem", "Ağu", "Eyl", "Eki", "Kas", "Ara"];
const MONTH_FULL_TR = [
  "Ocak", "Şubat", "Mart", "Nisan", "Mayıs", "Haziran",
  "Temmuz", "Ağustos", "Eylül", "Ekim", "Kasım", "Aralık",
];

// Yasal Kural Sabitleri
const MIN_DELIVERY_DAYS = 181;
const MIN_SAVINGS_RATIO_AT_DELIVERY = 0.45;
const MAX_INSTALLMENT_RATIO = 3;
const MIN_SAVINGS_TERM_RATIO = 0.4;
const REF_MONTHLY_SAVINGS_RATIO = MIN_SAVINGS_RATIO_AT_DELIVERY / 6; // %7,5
const DEFAULT_MONTHLY_INFLATION_PCT = 3;
const PLAN_STEP = 1000;

let latestComputedPlan = null;

let isBusy = false;
let conversationStarted = false;
let activeView = "chat"; // "chat" | "budget"
let collected = {};
let notes = [];
let budgetEntries = []; // { id, type: "income"|"expense", label, amount, scope: "from"|"only", startMonth, endMonth }
let selectedBudgetMonth = 1;
let isNotesCompact = false;
let isPlanReady = false;
let sessions = []; // { id, title }
let activeSessionId = null;

const currencyFormatter = new Intl.NumberFormat("tr-TR", {
  maximumFractionDigits: 0,
});

function formatNumberTR(val) {
  return currencyFormatter.format(Math.round(val || 0));
}

function formatTL(val) {
  return `${formatNumberTR(val)} ₺`;
}

function parseFormattedNumber(rawStr) {
  const digits = String(rawStr || "").replace(/\D/g, "");
  return digits ? Number(digits) : 0;
}

/**
 * Yazarken otomatik binlik ayıraç (örn. 300000 -> 300.000) uygular.
 */
function attachThousandsFormatter(inputEl) {
  inputEl.addEventListener("input", () => {
    const raw = inputEl.value;
    const digits = raw.replace(/\D/g, "");
    if (!digits) {
      inputEl.value = "";
      return;
    }
    const formatted = currencyFormatter.format(Number(digits));
    inputEl.value = formatted;
  });
}

function getTodayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function formatIsoToTR(isoStr) {
  const parts = String(isoStr || "").split("-");
  if (parts.length !== 3) return isoStr;
  return `${parts[2]}.${parts[1]}.${parts[0]}`;
}

function parseIsoDate(isoStr) {
  const parts = String(isoStr || "").split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    const now = new Date();
    return new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
  }
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
}

function getMonthDateUTC(monthIndex) {
  const base = parseIsoDate(collected.startDate || getTodayIsoDate());
  if (monthIndex <= 1) return base;
  const preferredDay = Math.max(1, Math.min(31, Number(collected.paymentDay) || base.getUTCDate()));
  const totalMonths = base.getUTCFullYear() * 12 + base.getUTCMonth() + (monthIndex - 1);
  const year = Math.floor(totalMonths / 12);
  const month = totalMonths % 12;
  const maxDay = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(preferredDay, maxDay)));
}

function formatShortMonthYearTR(utcDate) {
  return `${MONTH_SHORT_TR[utcDate.getUTCMonth()]} ${utcDate.getUTCFullYear()}`;
}

function daysBetweenUTC(dateA, dateB) {
  return Math.round((dateB.getTime() - dateA.getTime()) / (24 * 60 * 60 * 1000));
}

function formatNum(val, decimals = 1) {
  return Number(val || 0).toLocaleString("tr-TR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function formatFullDateTR(utcDate) {
  const d = String(utcDate.getUTCDate()).padStart(2, "0");
  const m = String(utcDate.getUTCMonth() + 1).padStart(2, "0");
  return `${d}.${m}.${utcDate.getUTCFullYear()}`;
}

function getNextMonthIso(day) {
  const now = new Date();
  const y = now.getMonth() === 11 ? now.getFullYear() + 1 : now.getFullYear();
  const m = (now.getMonth() + 1) % 12;
  return `${y}-${String(m + 1).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
}

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

function getPurposeGrammar() {
  if (collected.purpose === "Taşıt") {
    return { acc: "Taşıtı", noun: "taşıt" };
  }
  if (collected.purpose === "Konut") {
    return { acc: "Konutu", noun: "konut" };
  }
  return { acc: "finansmanı", noun: "seçenek" };
}

const SPARK_SVG = `
  <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M12 3l1.9 5.8a2 2 0 0 0 1.3 1.3L21 12l-5.8 1.9a2 2 0 0 0-1.3 1.3L12 21l-1.9-5.8a2 2 0 0 0-1.3-1.3L3 12l5.8-1.9a2 2 0 0 0 1.3-1.3L12 3z" />
  </svg>
`;

const CHAT_ICON_SVG = `
  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
    <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
  </svg>
`;

// ---------- Tema Yönetimi ----------

function applyTheme(theme) {
  const normalized = theme === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", normalized);
  if (normalized === "dark") {
    themeIcon.textContent = "☀️";
    themeLabel.textContent = "Açık Tema";
  } else {
    themeIcon.textContent = "🌙";
    themeLabel.textContent = "Koyu Tema";
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, normalized);
  } catch {
    // sessizce geç
  }
}

function initTheme() {
  let saved = "dark";
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "light" || stored === "dark") saved = stored;
  } catch {
    saved = "dark";
  }
  applyTheme(saved);
}

// ---------- Görünüm & Sol Geçmiş Menüsü ----------

function syncNotesStagePadding() {
  const notesVisible = !notesPanel.hidden && activeView === "chat";
  chatStage.classList.toggle("has-notes-visible", notesVisible && !isNotesCompact);
  chatStage.classList.toggle("has-notes-compact", notesVisible && isNotesCompact);
}

function setNotesCompact(compact) {
  isNotesCompact = Boolean(compact);
  notesPanel.classList.toggle("is-compact", isNotesCompact);
  syncNotesStagePadding();
}

function setActiveView(view) {
  activeView = view;
  const showBudget = view === "budget";
  chatColumn.hidden = showBudget;
  budgetPage.hidden = !showBudget;
  stageLayout.classList.toggle("is-budget-view", showBudget);

  // Gelir/gider sayfasında Notlarım görünmez; sohbete dönünce geri açılır
  if (showBudget) {
    notesPanel.hidden = true;
    stageLayout.classList.remove("has-notes");
  } else if (notes.length > 0) {
    notesPanel.hidden = false;
    stageLayout.classList.add("has-notes");
  }

  syncNotesStagePadding();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

function getConversationTitle() {
  if (collected.targetAmountMode === "auto_max") {
    return "Maddi güce göre azami finansman hesaplaması";
  }
  return `${formatNumberTR(collected.targetAmount)}₺ finansman hesaplaması`;
}

function openMobileDrawer() {
  historySidebar.classList.add("is-drawer-open");
  drawerBackdrop.hidden = false;
}

function closeMobileDrawer() {
  historySidebar.classList.remove("is-drawer-open");
  drawerBackdrop.hidden = true;
}

function openHistorySidebarWithCurrentSession() {
  const title = getConversationTitle();
  const id = `session-${Date.now()}`;
  sessions.unshift({ id, title });
  activeSessionId = id;

  historySidebar.hidden = false;
  openSidebarBtn.hidden = false;
  appContainer.classList.add("has-sidebar");
  renderHistoryList();
}

function renderHistoryList() {
  historyList.innerHTML = "";
  sessions.forEach((s) => {
    const li = document.createElement("li");
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `history-item-btn ${s.id === activeSessionId ? "active" : ""}`;
    btn.innerHTML = `
      <span class="history-item-icon">${CHAT_ICON_SVG}</span>
      <span class="history-item-title">${escapeHtml(s.title)}</span>
    `;
    btn.addEventListener("click", () => {
      activeSessionId = s.id;
      renderHistoryList();
      closeMobileDrawer();
      setActiveView("chat");
    });
    li.appendChild(btn);
    historyList.appendChild(li);
  });
}

// ---------- "Notlarım" Yönetimi ----------

function addAssistantNote(segments) {
  if (notes.length === 0) {
    notesPanel.hidden = false;
    stageLayout.classList.add("has-notes");
    syncNotesStagePadding();
  }

  notes.push(segments);
  notesCount.textContent = `${notes.length} not`;

  const li = document.createElement("li");
  li.className = "note-item";
  li.innerHTML = segments
    .map((seg) =>
      seg.highlight
        ? `<span class="note-highlight">${escapeHtml(seg.text)}</span>`
        : escapeHtml(seg.text)
    )
    .join("");
  notesList.appendChild(li);
  notesList.scrollTop = notesList.scrollHeight;
}

// ---------- Gelir & Gider Sayfası ----------

function getBudgetMonthCount() {
  if (collected.totalMonths && collected.totalMonths >= 12) {
    return Math.min(120, collected.totalMonths);
  }
  return 36;
}

function isBudgetEntryActiveInMonth(item, month) {
  if (item.scope === "only") return month === item.startMonth;
  const end = item.endMonth != null ? item.endMonth : Infinity;
  return month >= item.startMonth && month <= end;
}

function getBudgetEntryScopeText(item) {
  if (item.scope === "only") return `${item.startMonth}. Ay`;
  if (item.endMonth != null) {
    return item.startMonth === item.endMonth
      ? `${item.startMonth}. Ay`
      : `${item.startMonth}–${item.endMonth}. Ay`;
  }
  return item.startMonth === 1 ? "Her Ay" : `${item.startMonth}. Ay+`;
}

function renderMonthsRail() {
  const monthCount = getBudgetMonthCount();
  if (selectedBudgetMonth > monthCount) selectedBudgetMonth = monthCount;
  if (selectedBudgetMonth < 1) selectedBudgetMonth = 1;

  monthsRailListEl.innerHTML = "";

  for (let m = 1; m <= monthCount; m++) {
    let inc = 0;
    let exp = 0;
    budgetEntries.forEach((item) => {
      if (!isBudgetEntryActiveInMonth(item, m)) return;
      if (item.type === "income") inc += item.amount;
      else exp += item.amount;
    });

    const net = inc - exp;
    const dotClass = inc === 0 && exp === 0 ? "" : net >= 0 ? "pos" : "neg";

    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = `month-pill-btn ${m === selectedBudgetMonth ? "active" : ""}`;
    const dateTag = formatShortMonthYearTR(getMonthDateUTC(m));
    btn.innerHTML = `
      <span class="month-pill-text">
        <span>${m}. Ay</span>
        <span class="month-pill-date">${dateTag}</span>
      </span>
      <span class="month-pill-dot ${dotClass}" aria-hidden="true"></span>
    `;
    btn.addEventListener("click", () => {
      selectedBudgetMonth = m;
      renderBudgetEntries();
    });
    monthsRailListEl.appendChild(btn);
  }
}

function renderBudgetEntries() {
  renderMonthsRail();

  const incomes = budgetEntries.filter(
    (e) => e.type === "income" && isBudgetEntryActiveInMonth(e, selectedBudgetMonth)
  );
  const expenses = budgetEntries.filter(
    (e) => e.type === "expense" && isBudgetEntryActiveInMonth(e, selectedBudgetMonth)
  );

  const incSum = incomes.reduce((acc, e) => acc + e.amount, 0);
  const expSum = expenses.reduce((acc, e) => acc + e.amount, 0);
  const netCapacity = incSum - expSum;

  budgetInitialSavingsValEl.textContent = formatTL(collected.initialSavings || 0);
  budgetIncomeKpiLabelEl.textContent = `${selectedBudgetMonth}. Ay Gelir`;
  budgetExpenseKpiLabelEl.textContent = `${selectedBudgetMonth}. Ay Gider`;
  budgetNetKpiLabelEl.textContent = `${selectedBudgetMonth}. Ay Net Kapasite`;

  budgetIncomeTotalEl.textContent = formatTL(incSum);
  budgetExpenseTotalEl.textContent = formatTL(expSum);
  budgetNetCapacityEl.textContent = `${netCapacity > 0 ? "+" : ""}${formatTL(netCapacity)}`;
  budgetNetCapacityEl.classList.toggle("budget-sum-pos", netCapacity > 0);
  budgetNetCapacityEl.classList.toggle("budget-sum-neg", netCapacity < 0);

  budgetIncomeCountEl.textContent = `${incomes.length} kalem`;
  budgetExpenseCountEl.textContent = `${expenses.length} kalem`;

  const renderList = (el, items, emptyText) => {
    el.innerHTML = "";
    if (items.length === 0) {
      el.innerHTML = `<li class="budget-entry-empty">${emptyText}</li>`;
      return;
    }
    items.forEach((item) => {
      const li = document.createElement("li");
      li.className = "budget-entry-item";
      li.innerHTML = `
        <div class="budget-entry-left">
          <span class="budget-entry-name">${escapeHtml(item.label)}</span>
          <span class="budget-entry-scope">${escapeHtml(getBudgetEntryScopeText(item))}</span>
        </div>
        <div class="budget-entry-right">
          <span>${formatTL(item.amount)}</span>
          <button type="button" class="budget-entry-del" data-del-entry="${item.id}" title="Bu ay ve sonrasından kaldır">&times;</button>
        </div>
      `;
      el.appendChild(li);
    });
  };

  renderList(budgetIncomeListEl, incomes, `${selectedBudgetMonth}. ay için gelir kalemi yok.`);
  renderList(budgetExpenseListEl, expenses, `${selectedBudgetMonth}. ay için gider kalemi yok.`);
}

// ---------- Mesaj & Akış Yardımcıları ----------

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function scrollToBottom() {
  window.scrollTo({
    top: document.documentElement.scrollHeight,
    behavior: "smooth",
  });
}

function appendUserMessage(text) {
  const row = document.createElement("div");
  row.className = "msg msg-user";
  row.innerHTML = `<div class="msg-content"></div>`;
  row.querySelector(".msg-content").textContent = text;
  messageThread.appendChild(row);
  scrollToBottom();
}

function appendStaticAssistantMessage(html) {
  const row = document.createElement("div");
  row.className = "msg msg-assistant";
  row.innerHTML = `
    <div class="msg-avatar">${SPARK_SVG}</div>
    <div class="msg-content">${html}</div>
  `;
  messageThread.appendChild(row);
}

async function streamAssistantMessage(text, noteHtml = "") {
  const row = document.createElement("div");
  row.className = "msg msg-assistant";
  row.innerHTML = `
    <div class="msg-avatar">${SPARK_SVG}</div>
    <div class="msg-content">
      <div class="typing-dots" aria-label="Yazıyor">
        <span></span><span></span><span></span>
      </div>
    </div>
  `;
  messageThread.appendChild(row);
  scrollToBottom();

  await sleep(340);

  const contentEl = row.querySelector(".msg-content");
  contentEl.innerHTML = "";
  const textSpan = document.createElement("span");
  const cursor = document.createElement("span");
  cursor.className = "stream-cursor";
  contentEl.appendChild(textSpan);
  contentEl.appendChild(cursor);

  const words = text.split(" ");
  let built = "";
  for (let i = 0; i < words.length; i++) {
    built += (i === 0 ? "" : " ") + words[i];
    textSpan.textContent = built;
    if (i % 4 === 0) scrollToBottom();
    await sleep(22);
  }

  cursor.remove();

  if (noteHtml) {
    const noteEl = document.createElement("span");
    noteEl.className = "msg-note";
    noteEl.innerHTML = noteHtml;
    contentEl.appendChild(noteEl);
  }

  scrollToBottom();
}

function renderChoices(choices, layout, onSelect, customInputConfig = null, inlineInputChoice = null) {
  choicesArea.classList.remove("is-hiding");
  choicesArea.innerHTML = "";

  if ((choices && choices.length > 0) || inlineInputChoice) {
    const wrapper = document.createElement("div");
    wrapper.className = layout === "grid" ? "choices-grid" : "choices-stack";

    if (choices) {
      choices.forEach((choice, idx) => {
        const btn = document.createElement("button");
        btn.type = "button";
        btn.className = "choice-btn";
        btn.style.animationDelay = `${idx * 45}ms`;
        btn.innerHTML = `
          <span class="choice-label">
            ${choice.icon ? `<span class="choice-icon" aria-hidden="true">${choice.icon}</span>` : ""}
            <span>${choice.label}</span>
          </span>
          <span class="enter-badge" aria-hidden="true">↵</span>
        `;
        btn.addEventListener("click", () => {
          if (isBusy) return;
          onSelect(choice);
        });
        wrapper.appendChild(btn);
      });
    }

    if (inlineInputChoice) {
      const form = document.createElement("form");
      form.className = "choice-inline-card";
      form.noValidate = true;
      form.style.animationDelay = `${(choices ? choices.length : 0) * 45}ms`;

      const textWrap = document.createElement("span");
      textWrap.className = "choice-inline-text";

      const prefixSpan = document.createElement("span");
      prefixSpan.textContent = inlineInputChoice.prefix;

      const input = document.createElement("input");
      input.type = "number";
      input.className = "choice-inline-input";
      input.min = String(inlineInputChoice.min ?? 1);
      input.max = String(inlineInputChoice.max ?? 24);
      input.step = "1";
      input.value = String(inlineInputChoice.defaultValue ?? 4);
      input.setAttribute("aria-label", inlineInputChoice.ariaLabel || "Sayı");

      const suffixSpan = document.createElement("span");
      suffixSpan.textContent = inlineInputChoice.suffix;

      textWrap.appendChild(prefixSpan);
      textWrap.appendChild(input);
      textWrap.appendChild(suffixSpan);

      const submitBtn = document.createElement("button");
      submitBtn.type = "submit";
      submitBtn.className = "choice-inline-submit";
      submitBtn.title = "Seç";
      submitBtn.innerHTML = `<span class="enter-badge" aria-hidden="true">↵</span>`;

      form.appendChild(textWrap);
      form.appendChild(submitBtn);

      form.addEventListener("click", (e) => {
        if (isBusy || e.target === input) return;
        inlineInputChoice.onSubmit(input.value);
      });

      form.addEventListener("submit", (e) => {
        e.preventDefault();
        if (isBusy) return;
        inlineInputChoice.onSubmit(input.value);
      });

      wrapper.appendChild(form);
    }

    choicesArea.appendChild(wrapper);
  }

  if (customInputConfig) {
    const form = document.createElement("form");
    form.className = "custom-input-form";
    form.noValidate = true;

    const input = document.createElement("input");
    if (customInputConfig.formatThousands) {
      input.type = "text";
      input.inputMode = "numeric";
      attachThousandsFormatter(input);
    } else {
      input.type = customInputConfig.type || "number";
    }
    input.placeholder = customInputConfig.placeholder || "Farklı bir değer yazın...";
    if (customInputConfig.min != null && !customInputConfig.formatThousands) input.min = String(customInputConfig.min);
    if (customInputConfig.max != null && !customInputConfig.formatThousands) input.max = String(customInputConfig.max);
    if (customInputConfig.step != null && !customInputConfig.formatThousands) input.step = String(customInputConfig.step);
    if (customInputConfig.defaultValue != null) input.value = String(customInputConfig.defaultValue);

    form.appendChild(input);

    if (customInputConfig.unit) {
      const unitSpan = document.createElement("span");
      unitSpan.className = "custom-input-unit";
      unitSpan.textContent = customInputConfig.unit;
      form.appendChild(unitSpan);
    }

    const submitBtn = document.createElement("button");
    submitBtn.type = "submit";
    submitBtn.className = "custom-submit-btn";
    submitBtn.innerHTML = `<span>Gönder</span><span aria-hidden="true">↵</span>`;
    form.appendChild(submitBtn);

    form.addEventListener("submit", (e) => {
      e.preventDefault();
      if (isBusy) return;
      const raw = input.value.trim();
      if (!raw) return;
      const val = customInputConfig.formatThousands ? parseFormattedNumber(raw) : raw;
      customInputConfig.onSubmit(val);
    });

    choicesArea.appendChild(form);
  }

  scrollToBottom();
}

async function clearChoices() {
  choicesArea.classList.add("is-hiding");
  await sleep(150);
  choicesArea.innerHTML = "";
}

function transitionToChatLayout() {
  if (conversationStarted) return;
  conversationStarted = true;

  appContainer.classList.remove("is-landing");
  heroGreeting.hidden = true;
  messageThread.hidden = false;
  restartBtn.hidden = false;

  appendStaticAssistantMessage("Selam 👋");
}

// ---------- Konuşma Adımları ----------

function showWelcomeStep() {
  renderChoices(
    [
      { id: "start_plan", label: "Selam, finansman planı hesaplamak istiyorum" },
      { id: "just_looking", label: "Selam, seçeneklere göz atıyorum" },
    ],
    "stack",
    async (choice) => {
      isBusy = true;
      await clearChoices();
      transitionToChatLayout();
      appendUserMessage(choice.label);
      await askPurposeStep();
      isBusy = false;
    }
  );
}

async function askPurposeStep() {
  await streamAssistantMessage(
    "Sebebi ziyaretiniz nedir? Hangi hedef için tasarruf finansman planı oluşturmak istiyorsunuz?"
  );

  renderChoices(
    [
      { id: "tasit", label: "Taşıt", icon: "🚗" },
      { id: "konut", label: "Konut", icon: "🏠" },
      { id: "diger", label: "Diğer", icon: "✨" },
    ],
    "grid",
    async (choice) => {
      isBusy = true;
      await clearChoices();
      collected.purpose = choice.label;
      appendUserMessage(`${choice.icon} ${choice.label}`);

      addAssistantNote([
        { text: choice.label, highlight: true },
        { text: " hesaplaması yapacağım." },
      ]);

      await askTargetAmountStep();
      isBusy = false;
    }
  );
}

async function askTargetAmountStep() {
  const presets =
    collected.purpose === "Konut"
      ? [2000000, 3000000, 4000000]
      : [1000000, 1500000, 2000000];

  await streamAssistantMessage(
    `${collected.purpose} için hedeflediğiniz finansman tutarı ne kadar? İsterseniz gelir ve giderlerinize göre hesap yaparak hedef finansman tutarını azami seviyeye otomatik olarak getirebilirim.`
  );

  const handleAmount = async (value, isAutoMax = false) => {
    isBusy = true;
    await clearChoices();

    if (isAutoMax) {
      collected.targetAmountMode = "auto_max";
      collected.targetAmount = null;
      appendUserMessage("Gelir ve giderime göre azami tutarı otomatik hesapla");
      addAssistantNote([
        { text: "Hedef bütçeyi kullanıcının " },
        { text: "gelir ve giderine göre azami seviyede", highlight: true },
        { text: " otomatik belirleyeceğim." },
      ]);
    } else {
      const num = Math.max(10000, Math.round(Number(value) || 0));
      collected.targetAmountMode = "fixed";
      collected.targetAmount = num;
      appendUserMessage(formatTL(num));
      addAssistantNote([
        { text: "Kullanıcı hedef bütçeyi " },
        { text: formatTL(num), highlight: true },
        { text: " olarak belirledi." },
      ]);
    }

    await askDownPaymentStep();
    isBusy = false;
  };

  const choiceList = [
    ...presets.map((val) => ({ id: String(val), label: formatTL(val), value: val })),
    {
      id: "auto_max",
      label: "Gelir ve giderime göre azami tutarı otomatik hesapla",
      icon: "⚡",
      isAutoMax: true,
    },
  ];

  renderChoices(
    choiceList,
    "stack",
    (choice) => handleAmount(choice.value, Boolean(choice.isAutoMax)),
    {
      formatThousands: true,
      placeholder: "Farklı bir finansman tutarı yazın (örn. 1.250.000)",
      unit: "₺",
      onSubmit: (num) => handleAmount(num, false),
    }
  );
}

async function askDownPaymentStep() {
  await streamAssistantMessage(
    "Şu anda peşinat olarak tamamını veya bir kısmını kullanabileceğiniz birikiminiz var mı? Peşinat ödemesi yapmak, ödeme planınızın toplam vadesini uzatmaya yardımcı olabilir."
  );

  const handleSavings = async (val, displayLabel) => {
    const num = Math.max(0, Math.round(Number(val) || 0));
    isBusy = true;
    await clearChoices();
    collected.initialSavings = num;
    appendUserMessage(displayLabel || (num === 0 ? "Birikimim yok (0 ₺)" : formatTL(num)));

    if (num === 0) {
      addAssistantNote([
        { text: "Başlangıç birikimi " },
        { text: "yok (0 ₺)", highlight: true },
        { text: "; planı peşinatsız düşüneceğim." },
      ]);
    } else {
      addAssistantNote([
        { text: "Başlangıç sermayesi / peşinat için " },
        { text: formatTL(num), highlight: true },
        { text: " birikim mevcut." },
      ]);
    }

    await askDeliveryStep();
    isBusy = false;
  };

  const quickAmounts = collected.targetAmount
    ? [Math.round(collected.targetAmount * 0.15), Math.round(collected.targetAmount * 0.3)]
    : [250000, 500000];

  renderChoices(
    [
      { id: "0", label: "Hayır, şu an birikimim yok", value: 0 },
      { id: "q1", label: `${formatTL(quickAmounts[0])} birikimim var`, value: quickAmounts[0] },
      { id: "q2", label: `${formatTL(quickAmounts[1])} birikimim var`, value: quickAmounts[1] },
    ],
    "stack",
    (choice) => handleSavings(choice.value, choice.label),
    {
      formatThousands: true,
      placeholder: "Mevcut birikim tutarınızı yazın (örn. 300.000)",
      unit: "₺",
      onSubmit: (num) => handleSavings(num),
    }
  );
}

async function askDeliveryStep() {
  const { acc, noun } = getPurposeGrammar();
  await streamAssistantMessage(
    `Hedeflediğiniz ${acc} teslim almak için ne kadar bekleyebilirsiniz?`
  );

  const handleDelivery = async (mode, customVal = null) => {
    isBusy = true;
    await clearChoices();

    if (mode === "earliest") {
      collected.deliveryMode = "earliest";
      appendUserMessage("Olabilecek en erken vakitte teslim almak istiyorum");
      addAssistantNote([
        { text: "Teslimatı " },
        { text: "olabilecek en erken vakitte", highlight: true },
        { text: " istiyor." },
      ]);
    } else if (mode === "flexible") {
      collected.deliveryMode = "flexible";
      const label = `Biraz daha iyi bir ${noun} için biraz daha bekleyebilirim`;
      appendUserMessage(label);
      addAssistantNote([
        { text: `Daha iyi bir ${noun} için ` },
        { text: "teslimatta biraz esnek", highlight: true },
        { text: " davranabilir." },
      ]);
    } else {
      const month = Math.max(7, Math.min(120, Math.floor(Number(customVal) || 7)));
      collected.deliveryMode = "fixed";
      collected.deliveryMonth = month;
      appendUserMessage(`${month}. Ay`);
      addAssistantNote([
        { text: "Teslimat zamanı " },
        { text: `${month}. ay`, highlight: true },
        { text: " olarak hedeflendi." },
      ]);
    }

    await askTermStep();
    isBusy = false;
  };

  renderChoices(
    [
      { id: "earliest", label: "Olabilecek en erken vakitte teslim almak istiyorum" },
      { id: "flexible", label: `Biraz daha iyi bir ${noun} için biraz daha bekleyebilirim` },
    ],
    "stack",
    (choice) => handleDelivery(choice.id),
    {
      type: "number",
      placeholder: "Bekleyebileceğiniz süreyi ay olarak yazın (en az 7)",
      min: 7,
      max: 120,
      step: 1,
      unit: ". Ay",
      onSubmit: (raw) => handleDelivery("fixed", raw),
    }
  );
}

async function askTermStep() {
  await streamAssistantMessage(
    "Toplam ödemeyi kaç ay vadeye yaymayı planlıyorsunuz?"
  );

  const handleTermChoice = async (mode, customVal = null) => {
    isBusy = true;
    await clearChoices();

    if (mode === "shortest") {
      collected.termMode = "shortest";
      appendUserMessage("Ödeme gücüme göre en kısa sürede borcumu bitirmek isterim");
      addAssistantNote([
        { text: "Vade hedefi: " },
        { text: "ödeme gücüne göre en kısa süre", highlight: true },
        { text: "." },
      ]);
    } else if (mode === "longest") {
      collected.termMode = "longest";
      appendUserMessage("Teslimat tarihimi değiştirme, olabilecek en uzun vadede yavaş yavaş ödeyeyim");
      addAssistantNote([
        { text: "Vade hedefi: " },
        { text: "teslimatı ötelemeden en uzun vade", highlight: true },
        { text: "." },
      ]);
    } else {
      const months = Math.max(1, Math.min(120, Math.floor(Number(customVal) || 15)));
      collected.termMode = "fixed";
      collected.totalMonths = months;
      appendUserMessage(`${months} Ay`);
      addAssistantNote([
        { text: "Toplam vade süresi " },
        { text: `${months} ay`, highlight: true },
        { text: " olarak kaydedildi." },
      ]);
    }

    await askInstallmentStyleStep();
    isBusy = false;
  };

  const termChoices = [];
  if (collected.targetAmountMode === "auto_max") {
    termChoices.push({
      id: "shortest",
      label: "Ödeme gücüme göre en kısa sürede borcumu bitirmek isterim",
    });
  }
  termChoices.push({
    id: "longest",
    label: "Teslimat tarihimi değiştirme, olabilecek en uzun vadede yavaş yavaş ödeyeyim",
  });

  renderChoices(
    termChoices,
    "stack",
    (choice) => handleTermChoice(choice.id),
    {
      type: "number",
      placeholder: "Vade süresini ay olarak yazın (örn. 24)",
      min: 1,
      max: 120,
      step: 1,
      unit: "Ay",
      onSubmit: (raw) => handleTermChoice("fixed", raw),
    }
  );
}

async function askInstallmentStyleStep() {
  await streamAssistantMessage("Taksit düzeninin nasıl olmasını istersiniz?");

  const handleStyle = async (style, incMonth = null, displayLabel = "") => {
    isBusy = true;
    await clearChoices();
    collected.installmentStyle = style;
    if (incMonth != null) collected.increaseCalendarMonth = incMonth;
    appendUserMessage(displayLabel);

    addAssistantNote([
      { text: "Taksit düzeni: " },
      { text: displayLabel, highlight: true },
      { text: "." },
    ]);

    await askOrgFeeRateStep();
    isBusy = false;
  };

  renderChoices(
    [
      { id: "fixed", label: "Sabit taksit" },
      { id: "optimum", label: "Benim için en iyi" },
    ],
    "stack",
    (choice) => handleStyle(choice.id, null, choice.label),
    null,
    {
      prefix: "Her yılın",
      suffix: ". ayında artış",
      defaultValue: 1,
      min: 1,
      max: 12,
      ariaLabel: "Yıllık artış ayı (1-12)",
      onSubmit: (raw) => {
        const m = Math.max(1, Math.min(12, Math.floor(Number(raw) || 1)));
        const mName = MONTH_FULL_TR[m - 1];
        handleStyle("annual_step", m, `Her yılın ${m}. ayında (${mName}) artış`);
      },
    }
  );
}

async function askOrgFeeRateStep() {
  await streamAssistantMessage(
    "Güncel organizasyon ücreti oranı yasalar tarafından %10 olarak belirlendi. Bu oranla mı devam etmek istersiniz yoksa farklı bir oran mı girmek istersiniz?"
  );

  const handleRate = async (val, customLabel = null) => {
    const rate = Math.max(0, Math.min(100, Number(val) || 0));
    isBusy = true;
    await clearChoices();
    collected.orgFeeRate = rate;
    appendUserMessage(customLabel || `%${rate}`);

    addAssistantNote([
      { text: "Organizasyon ücreti oranı " },
      { text: `%${rate}`, highlight: true },
      { text: " olarak belirlendi." },
    ]);

    await askOrgFeeModeStep();
    isBusy = false;
  };

  renderChoices(
    [{ id: "10", label: "Evet, %10 ile devam edelim.", value: 10 }],
    "stack",
    (choice) => handleRate(choice.value, choice.label),
    {
      type: "number",
      placeholder: "Farklı bir oran yazın (örn. 7)",
      min: 0,
      max: 100,
      step: "any",
      unit: "%",
      onSubmit: (raw) => handleRate(raw),
    }
  );
}

async function askOrgFeeModeStep() {
  await streamAssistantMessage(
    "Organizasyon ücretini nasıl ödemeyi tercih edersiniz?"
  );

  const handleOrgMode = async (mode, extraInstallments = null, label = "") => {
    isBusy = true;
    await clearChoices();
    collected.orgFeeMode = mode;
    if (extraInstallments != null) {
      collected.orgFeeExtraInstallments = extraInstallments;
    }
    appendUserMessage(label);

    addAssistantNote([
      { text: "Organizasyon ücreti " },
      { text: label, highlight: true },
      { text: " şeklinde ödenecek." },
    ]);

    await askStartDateStep();
    isBusy = false;
  };

  renderChoices(
    [
      { id: "single", label: "Tamamı peşin" },
      { id: "two", label: "2 taksit" },
    ],
    "stack",
    (choice) => handleOrgMode(choice.id, null, choice.label),
    null,
    {
      prefix: "Yarısı peşin, yarısı",
      suffix: "taksit",
      defaultValue: 4,
      min: 1,
      max: 24,
      ariaLabel: "Kalan organizasyon ücreti taksit sayısı",
      onSubmit: (raw) => {
        const count = Math.max(1, Math.min(24, Math.floor(Number(raw) || 4)));
        handleOrgMode("half_plus_custom", count, `Yarısı peşin, yarısı ${count} taksit`);
      },
    }
  );
}

async function askStartDateStep() {
  const todayIso = getTodayIsoDate();
  const next1Iso = getNextMonthIso(1);
  const next15Iso = getNextMonthIso(15);

  await streamAssistantMessage(
    "Kafanızda hiçbir soru işareti kalmasa, ne zaman müşteri olmak isterdiniz?"
  );

  const handleDate = async (iso, displayText) => {
    isBusy = true;
    await clearChoices();
    collected.startDate = iso;
    const formatted = formatIsoToTR(iso);
    appendUserMessage(displayText || formatted);

    addAssistantNote([
      { text: "Müşteri olma (başlangıç) tarihi " },
      { text: formatted, highlight: true },
      { text: " olarak not edildi." },
    ]);

    await askPaymentDayStep();
    isBusy = false;
  };

  renderChoices(
    [
      { id: "today", label: `Bugün (${formatIsoToTR(todayIso)})`, value: todayIso },
      { id: "next1", label: `Gelecek Ayın 1'i (${formatIsoToTR(next1Iso)})`, value: next1Iso },
      { id: "next15", label: `Gelecek Ayın 15'i (${formatIsoToTR(next15Iso)})`, value: next15Iso },
    ],
    "stack",
    (choice) => handleDate(choice.value, choice.label),
    {
      type: "date",
      defaultValue: todayIso,
      onSubmit: (raw) => handleDate(raw),
    }
  );
}

async function askPaymentDayStep() {
  await streamAssistantMessage(
    "Müşteri olduktan sonra ödemelerinizi hangi gün yapmak sizin için daha konforlu olur?"
  );

  renderChoices(
    [],
    "stack",
    () => {},
    {
      type: "number",
      placeholder: "Ayın kaçıncı günü? (1–31)",
      min: 1,
      max: 31,
      step: 1,
      unit: ". Gün",
      onSubmit: async (raw) => {
        const day = Math.max(1, Math.min(31, Math.floor(Number(raw) || 1)));
        isBusy = true;
        await clearChoices();
        collected.paymentDay = day;
        appendUserMessage(`Her ayın ${day}. günü`);

        addAssistantNote([
          { text: "Ödemeler her ayın " },
          { text: `${day}. günü`, highlight: true },
          { text: " yapılacak." },
        ]);

        if (collected.targetAmountMode === "auto_max") {
          await askDepositYieldStep();
        } else {
          await finishInterviewStep();
        }
        isBusy = false;
      },
    }
  );
}

async function askDepositYieldStep() {
  await streamAssistantMessage(
    "Ay sonunda gelir ve giderlerinizden artan paranın mevduatta değerlendirilmesini hesaba katalım mı?"
  );

  renderChoices(
    [
      { id: "yes", label: "Evet, mevduat getirisini hesaba kat", value: true },
      { id: "no", label: "Hayır, kalan para olduğu gibi kalsın", value: false },
    ],
    "stack",
    async (choice) => {
      isBusy = true;
      await clearChoices();
      collected.depositYield = choice.value;
      appendUserMessage(choice.label);

      if (choice.value) {
        addAssistantNote([
          { text: "Ay sonu artan bakiye " },
          { text: "mevduatta değerlendirilecek", highlight: true },
          { text: "." },
        ]);
      } else {
        addAssistantNote([
          { text: "Ay sonu artan bakiye " },
          { text: "mevduatsız (olduğu gibi)", highlight: true },
          { text: " devredecek." },
        ]);
      }

      await finishInterviewStep();
      isBusy = false;
    }
  );
}

async function finishInterviewStep() {
  // Sol tarafta konuşma geçmişi menüsünü aç ve bu hesaplamayı ekle
  openHistorySidebarWithCurrentSession();

  const needsBudgetPage =
    collected.targetAmountMode === "auto_max" || collected.termMode === "shortest";

  if (needsBudgetPage) {
    await streamAssistantMessage(
      "Tamam, şimdi sizi gelir ve giderlerinizi girebileceğiniz sayfaya yönlendiriyorum. Tamamladığınızda yine burada olacağım. Soldaki menüden konuşmanın üzerine tıklayarak geri gelebilirsiniz."
    );

    renderChoices(
      [{ id: "open_budget", label: "Gelir ve gider sayfasını aç" }],
      "stack",
      () => setActiveView("budget")
    );

    await sleep(1400);
    renderBudgetEntries();
    setActiveView("budget");
  } else {
    latestComputedPlan = computeRealPaymentPlan();
    isPlanReady = true;
    sidebarPlanAction.hidden = false;
    setNotesCompact(true);

    await streamAssistantMessage(
      `Tamam, planınızı hazırladım. ${formatTL(latestComputedPlan.targetAmount)} finansman için ${latestComputedPlan.totalMonths} ay vade ve ${latestComputedPlan.deliveryMonth}. ay teslimatla ödeme tablonuz hazır.`
    );

    renderChoices(
      [
        { id: "open_plan", label: "Ödeme Planını Görüntüle", icon: "📄" },
        { id: "restart", label: "Yeni bir hesaplama başlat" },
      ],
      "stack",
      (choice) => {
        if (choice.id === "open_plan") openPlanWindow();
        else resetConversation(false);
      }
    );
  }
}

// ---------- Gerçek Hesaplama Motoru (Yasal Kurallar + Optimum + Yıllık Artış + Nakit Akışı) ----------

function buildTimeline(totalMonths) {
  const startUtc = parseIsoDate(collected.startDate || getTodayIsoDate());
  const timeline = [];
  let df = 1;
  let prevDate = startUtc;
  const rate = DEFAULT_MONTHLY_INFLATION_PCT / 100;

  for (let m = 1; m <= totalMonths; m++) {
    const dt = getMonthDateUTC(m);
    const daysFromStart = daysBetweenUTC(startUtc, dt);
    const deltaDays = m === 1 ? 0 : daysBetweenUTC(prevDate, dt);
    if (m > 1) {
      df *= Math.pow(1 + rate, deltaDays / 30);
    }
    timeline.push({
      month: m,
      date: dt,
      dateLabel: formatFullDateTR(dt),
      daysFromStart,
      discountFactor: df,
    });
    prevDate = dt;
  }
  return timeline;
}

function getEarliestLegalDeliveryMonth(timeline) {
  for (let i = 0; i < timeline.length; i++) {
    if (timeline[i].month >= 7 && timeline[i].daysFromStart >= MIN_DELIVERY_DAYS) {
      return timeline[i].month;
    }
  }
  return 7;
}

function getOrgFeeSchedule(orgFee, totalMonths) {
  const schedule = new Array(totalMonths).fill(0);
  if (orgFee <= 0 || totalMonths <= 0) return schedule;

  const mode = collected.orgFeeMode || "half_plus_custom";
  if (mode === "single" || totalMonths === 1) {
    schedule[0] = orgFee;
    return schedule;
  }
  if (mode === "two") {
    schedule[0] = orgFee / 2;
    schedule[1] = orgFee / 2;
    return schedule;
  }
  schedule[0] = orgFee / 2;
  const extraCount = Math.max(1, Math.min(24, Math.floor(Number(collected.orgFeeExtraInstallments) || 4)));
  const count = Math.min(extraCount, totalMonths - 1);
  if (count <= 0) {
    schedule[0] = orgFee;
    return schedule;
  }
  const perMonth = (orgFee / 2) / count;
  for (let i = 1; i <= count; i++) schedule[i] = perMonth;
  return schedule;
}

function getMaxAllowedTerm(deliveryMonth, downPayment, targetAmount) {
  const k = Math.max(1, deliveryMonth - 1);
  const downRatio = targetAmount > 0 ? downPayment / targetAmount : 0;
  const bonusMonths = downRatio / REF_MONTHLY_SAVINGS_RATIO;
  return Math.min(120, Math.floor((k + bonusMonths) / MIN_SAVINGS_TERM_RATIO + 1e-9));
}

function fillBackLoaded(schedule, startIdx, endIdx, targetSum, L) {
  const count = endIdx - startIdx;
  if (count <= 0) return;
  const cap = MAX_INSTALLMENT_RATIO * L;
  let extra = Math.max(0, targetSum - count * L);
  for (let i = startIdx; i < endIdx; i++) schedule[i] = L;
  for (let i = endIdx - 1; i >= startIdx && extra > 1e-9; i--) {
    const add = Math.min(cap - L, extra);
    schedule[i] += add;
    extra -= add;
  }
}

function buildFixedSchedule(targetAmount, downPayment, totalMonths) {
  const R = Math.max(0, targetAmount - downPayment);
  const step = PLAN_STEP;
  const raw = R / totalMonths;
  const base = Math.floor(raw / step) * step;
  const sched = new Array(totalMonths).fill(base);
  let rem = Math.round(R - base * totalMonths);
  for (let i = totalMonths - 1; i >= 0 && rem > 0; i--) {
    const add = Math.min(step, rem);
    sched[i] += add;
    rem -= add;
  }
  return sched;
}

/**
 * Her yılın x. ayında artış gösteren ve 3 kat sınırına uyan taksit dağılımı.
 */
function buildAnnualStepSchedule(targetAmount, downPayment, totalMonths, deliveryMonth, timeline, increaseCalMonth) {
  const R = Math.max(0, targetAmount - downPayment);
  if (totalMonths <= 0 || R === 0) return new Array(totalMonths).fill(0);

  const tiers = new Array(totalMonths).fill(0);
  let currentTier = 0;
  for (let i = 1; i < totalMonths; i++) {
    const prevM = timeline[i - 1].date.getUTCMonth() + 1;
    const currM = timeline[i].date.getUTCMonth() + 1;
    if (currM === increaseCalMonth && prevM !== increaseCalMonth) {
      currentTier += 1;
    }
    tiers[i] = currentTier;
  }

  const maxTier = tiers[totalMonths - 1];
  if (maxTier === 0) {
    return buildFixedSchedule(targetAmount, downPayment, totalMonths);
  }

  const d = Math.max(1, Math.min(totalMonths, deliveryMonth));
  const sMin45 = Math.max(0, MIN_SAVINGS_RATIO_AT_DELIVERY * targetAmount - downPayment);
  const maxGrowthPerYear = Math.pow(MAX_INSTALLMENT_RATIO, 1 / maxTier);

  // %45 şartını bozmadan mümkün olan en yüksek yıllık artış oranını (en düşük PV) seç
  let bestSched = null;
  let bestPv = Infinity;
  const samples = 25;

  for (let s = 0; s <= samples; s++) {
    const g = 1 + ((maxGrowthPerYear - 1) * s) / samples;
    const rawWeights = tiers.map((t) => Math.pow(g, t));
    const wSum = rawWeights.reduce((a, b) => a + b, 0);
    const sched = rawWeights.map((w) => Math.round((R * w) / wSum / PLAN_STEP) * PLAN_STEP);

    // Yuvarlama farkını son aya ekle
    const diff = Math.round(R - sched.reduce((a, b) => a + b, 0));
    sched[totalMonths - 1] = Math.max(0, sched[totalMonths - 1] + diff);

    const sumD = sched.slice(0, d).reduce((a, b) => a + b, 0);
    const minI = Math.min(...sched);
    const maxI = Math.max(...sched);
    if (minI <= 0 || maxI > MAX_INSTALLMENT_RATIO * minI + 1) continue;
    if (sumD + 1 < sMin45) continue;

    let pv = 0;
    for (let i = 0; i < totalMonths; i++) pv += sched[i] / timeline[i].discountFactor;
    if (pv < bestPv) {
      bestPv = pv;
      bestSched = sched;
    }
  }

  // Eğer hiçbir artış %45'i tutturamadıysa en küçük artışla (g=1.2 veya sabit) üret
  if (bestSched) return bestSched;
  const gFallback = Math.min(1.25, maxGrowthPerYear);
  const rawWeights = tiers.map((t) => Math.pow(gFallback, t));
  const wSum = rawWeights.reduce((a, b) => a + b, 0);
  const sched = rawWeights.map((w) => Math.round((R * w) / wSum / PLAN_STEP) * PLAN_STEP);
  sched[totalMonths - 1] = Math.max(0, sched[totalMonths - 1] + Math.round(R - sched.reduce((a, b) => a + b, 0)));
  return sched;
}

/**
 * Tam Global Optimum çözücü (1000 TL adım boyutuyla).
 */
function buildOptimumSchedule(targetAmount, downPayment, totalMonths, deliveryMonth, timeline) {
  const R = Math.max(0, targetAmount - downPayment);
  if (totalMonths <= 0 || R === 0) return new Array(totalMonths).fill(0);

  const step = PLAN_STEP;
  const d = Math.max(1, Math.min(totalMonths, deliveryMonth));
  const mAfter = totalMonths - d;
  const sMin45 = Math.max(0, MIN_SAVINGS_RATIO_AT_DELIVERY * targetAmount - downPayment);
  const weights = timeline.map((t, idx) => 1 / t.discountFactor + (totalMonths - idx) * 1e-12);

  if (mAfter === 0) {
    const sched = new Array(totalMonths).fill(0);
    const L = Math.ceil((R / (MAX_INSTALLMENT_RATIO * totalMonths)) / step) * step;
    fillBackLoaded(sched, 0, totalMonths, R, Math.min(L, R / totalMonths));
    return sched;
  }

  let LMin = Math.max(R / (MAX_INSTALLMENT_RATIO * totalMonths), sMin45 / (MAX_INSTALLMENT_RATIO * d));
  let LMax = Math.min(R / totalMonths, (R - sMin45) / mAfter);
  if (LMin > LMax + 1e-5) {
    return buildFixedSchedule(targetAmount, downPayment, totalMonths);
  }

  const remainder = R % step;
  const RGrid = R - remainder;
  const qMin = Math.max(1, Math.ceil((LMin - 1e-9) / step));
  const qMax = Math.floor((LMax + 1e-9) / step);
  const lList = [];
  if (qMin <= qMax) {
    const stride = qMax - qMin > 120 ? Math.ceil((qMax - qMin) / 120) : 1;
    for (let q = qMin; q <= qMax; q += stride) lList.push(q * step);
    if (lList[lList.length - 1] !== qMax * step) lList.push(qMax * step);
  } else {
    lList.push(LMin, LMax);
  }

  let bestObj = Infinity;
  let bestSched = null;

  lList.forEach((L) => {
    const sLow = Math.ceil((Math.max(sMin45, d * L, RGrid - MAX_INSTALLMENT_RATIO * mAfter * L) - 1e-9) / step) * step;
    const sHigh = Math.floor((Math.min(MAX_INSTALLMENT_RATIO * d * L, RGrid - mAfter * L) + 1e-9) / step) * step;
    if (sLow > sHigh) return;

    const sched = new Array(totalMonths).fill(0);
    fillBackLoaded(sched, 0, d, sLow, L);
    fillBackLoaded(sched, d, totalMonths, RGrid - sLow, L);
    if (remainder > 0) {
      for (let i = totalMonths - 1; i >= 0; i--) {
        if (sched[i] + remainder <= MAX_INSTALLMENT_RATIO * L + 1e-6) {
          sched[i] += remainder;
          break;
        }
      }
    }

    let obj = 0;
    for (let i = 0; i < totalMonths; i++) obj += weights[i] * sched[i];
    if (obj < bestObj) {
      bestObj = obj;
      bestSched = sched;
    }
  });

  return bestSched || buildFixedSchedule(targetAmount, downPayment, totalMonths);
}

function getBudgetIncomeExpenseForMonth(month) {
  let income = 0;
  let expense = 0;
  budgetEntries.forEach((item) => {
    if (!isBudgetEntryActiveInMonth(item, month)) return;
    if (item.type === "income") income += item.amount;
    else expense += item.amount;
  });
  return { income, expense };
}

function simulateCashflowForSchedule(installments, downPayment, orgSchedule, timeline) {
  let opening = Math.max(0, Number(collected.initialSavings) || 0);
  const closings = [];
  let minClosing = Infinity;

  for (let i = 0; i < installments.length; i++) {
    const m = i + 1;
    const { income, expense } = getBudgetIncomeExpenseForMonth(m);
    const fixedOut = (m === 1 ? downPayment : 0) + (orgSchedule[i] || 0);
    const closing = opening + income - expense - fixedOut - installments[i];
    closings.push(closing);
    if (closing < minClosing) minClosing = closing;

    opening = collected.depositYield && closing > 0
      ? closing * (1 + DEFAULT_MONTHLY_INFLATION_PCT / 100)
      : closing;
  }

  return { minClosing, closings };
}

function buildScheduleByStyle(targetAmount, downPayment, totalMonths, deliveryMonth, timeline) {
  const style = collected.installmentStyle || "optimum";
  if (style === "fixed") {
    return buildFixedSchedule(targetAmount, downPayment, totalMonths);
  }
  if (style === "annual_step") {
    return buildAnnualStepSchedule(
      targetAmount,
      downPayment,
      totalMonths,
      deliveryMonth,
      timeline,
      collected.increaseCalendarMonth || 1
    );
  }
  return buildOptimumSchedule(targetAmount, downPayment, totalMonths, deliveryMonth, timeline);
}

function findBudgetFeasiblePlanForTarget(targetAmount, fullTimeline, earliestDelivery, earlyExit = false) {
  if (targetAmount <= 0) return null;
  const orgFeeRate = collected.orgFeeRate != null ? collected.orgFeeRate : 10;
  const orgFee = targetAmount * (orgFeeRate / 100);
  const initSavings = Math.max(0, Number(collected.initialSavings) || 0);

  const deliveryCandidates =
    collected.deliveryMode === "fixed"
      ? [Math.max(earliestDelivery, collected.deliveryMonth || earliestDelivery)]
      : collected.deliveryMode === "flexible"
        ? [earliestDelivery, earliestDelivery + 2, earliestDelivery + 4, earliestDelivery + 6]
        : [earliestDelivery];

  const m1Budget = getBudgetIncomeExpenseForMonth(1);
  const m1Org = getOrgFeeSchedule(orgFee, earliestDelivery)[0] || 0;
  const maxM1Cash = Math.max(0, initSavings + m1Budget.income - m1Budget.expense - m1Org);

  const downSet = new Set([0]);
  for (let pct = 5; pct <= 40; pct += 5) {
    const v = Math.floor((targetAmount * pct) / 100 / PLAN_STEP) * PLAN_STEP;
    if (v >= 0 && v <= maxM1Cash + PLAN_STEP) downSet.add(v);
  }
  const cappedM1 = Math.floor(Math.min(targetAmount * 0.45, maxM1Cash) / PLAN_STEP) * PLAN_STEP;
  if (cappedM1 > 0) downSet.add(cappedM1);
  const downList = Array.from(downSet).sort((a, b) => (earlyExit ? b - a : a - b));

  let best = null;

  for (const dMonth of deliveryCandidates) {
    for (const candDown of downList) {
      const maxTerm = getMaxAllowedTerm(dMonth, candDown, targetAmount);
      if (maxTerm < dMonth) continue;

      let termList = [];
      if (collected.termMode === "fixed" && collected.totalMonths) {
        const fixedT = Math.min(maxTerm, Math.max(dMonth, collected.totalMonths));
        termList = [fixedT];
      } else if (collected.termMode === "shortest") {
        for (let t = dMonth; t <= maxTerm; t++) termList.push(t);
      } else {
        for (let t = maxTerm; t >= dMonth; t--) termList.push(t);
      }

      for (const candMonths of termList) {
        const tl = fullTimeline.slice(0, candMonths);
        const orgSched = getOrgFeeSchedule(orgFee, candMonths);
        const sched = buildScheduleByStyle(targetAmount, candDown, candMonths, dMonth, tl);

        const d = Math.min(candMonths, dMonth);
        const sumD = sched.slice(0, d).reduce((a, b) => a + b, 0);
        const minI = Math.min(...sched);
        const maxI = Math.max(...sched);
        if (candDown + sumD + 1 < MIN_SAVINGS_RATIO_AT_DELIVERY * targetAmount) continue;
        if (minI <= 0 || maxI > MAX_INSTALLMENT_RATIO * minI + 1) continue;

        const { minClosing } = simulateCashflowForSchedule(sched, candDown, orgSched, tl);
        if (minClosing < -1) continue;

        let totalPv = candDown;
        for (let i = 0; i < candMonths; i++) {
          totalPv += (sched[i] + orgSched[i]) / tl[i].discountFactor;
        }

        const candidate = { targetAmount, downPayment: candDown, totalMonths: candMonths, deliveryMonth: dMonth, sched, totalPv };
        if (earlyExit) return candidate;

        if (!best) {
          best = candidate;
        } else if (collected.termMode === "shortest") {
          if (candidate.totalMonths < best.totalMonths || (candidate.totalMonths === best.totalMonths && candidate.totalPv < best.totalPv)) {
            best = candidate;
          }
        } else if (candidate.totalPv < best.totalPv) {
          best = candidate;
        }
      }
    }
  }

  return best;
}

function computeRealPaymentPlan() {
  const fullTimeline = buildTimeline(120);
  const earliestDelivery = getEarliestLegalDeliveryMonth(fullTimeline);
  const orgFeeRate = collected.orgFeeRate != null ? collected.orgFeeRate : 10;
  const hasBudget = collected.targetAmountMode === "auto_max" && budgetEntries.some((e) => e.type === "income");

  let targetAmount = collected.targetAmount || 1500000;
  let downPayment = Math.min(targetAmount, Math.max(0, Number(collected.initialSavings) || 0));
  let deliveryMonth =
    collected.deliveryMode === "fixed"
      ? Math.max(earliestDelivery, collected.deliveryMonth || earliestDelivery)
      : earliestDelivery;
  let totalMonths = 15;
  let sched = null;

  if (hasBudget) {
    // Mevcut gelir/gidere göre alınabilecek en yüksek finansman tutarını ikili arama ile bul
    let maxCash = Math.max(0, Number(collected.initialSavings) || 0);
    for (let m = 1; m <= 48; m++) {
      const { income, expense } = getBudgetIncomeExpenseForMonth(m);
      maxCash += Math.max(0, income - expense);
      if (collected.depositYield && maxCash > 0) {
        maxCash *= 1 + DEFAULT_MONTHLY_INFLATION_PCT / 100;
      }
    }

    const unit = 10000;
    let lo = 1;
    let hi = Math.max(1, Math.floor(maxCash / unit));
    let bestUnits = 0;

    while (lo <= hi) {
      const mid = Math.floor((lo + hi) / 2);
      const ok = findBudgetFeasiblePlanForTarget(mid * unit, fullTimeline, earliestDelivery, true);
      if (ok) {
        bestUnits = mid;
        lo = mid + 1;
      } else {
        hi = mid - 1;
      }
    }

    if (bestUnits > 0) {
      const optimal = findBudgetFeasiblePlanForTarget(bestUnits * unit, fullTimeline, earliestDelivery, false);
      if (optimal) {
        targetAmount = optimal.targetAmount;
        downPayment = optimal.downPayment;
        totalMonths = optimal.totalMonths;
        deliveryMonth = optimal.deliveryMonth;
        sched = optimal.sched;
      }
    }
  }

  if (!sched) {
    const maxTerm = getMaxAllowedTerm(deliveryMonth, downPayment, targetAmount);
    if (collected.termMode === "fixed" && collected.totalMonths) {
      totalMonths = Math.max(deliveryMonth, Math.min(120, collected.totalMonths));
      if (collected.deliveryMode === "flexible" && totalMonths > maxTerm) {
        while (deliveryMonth < totalMonths && getMaxAllowedTerm(deliveryMonth, downPayment, targetAmount) < totalMonths) {
          deliveryMonth += 1;
        }
      }
    } else {
      totalMonths = Math.max(deliveryMonth, Math.min(120, maxTerm));
    }

    const tl = fullTimeline.slice(0, totalMonths);
    sched = buildScheduleByStyle(targetAmount, downPayment, totalMonths, deliveryMonth, tl);
  }

  const timeline = fullTimeline.slice(0, totalMonths);
  const orgFee = targetAmount * (orgFeeRate / 100);
  const orgSchedule = getOrgFeeSchedule(orgFee, totalMonths);
  const totalPayable = targetAmount + orgFee;
  const cashSim = hasBudget ? simulateCashflowForSchedule(sched, downPayment, orgSchedule, timeline) : null;

  let cumSavings = 0;
  let cumPaid = 0;
  let totalPvPaid = 0;
  const rows = [];

  for (let i = 0; i < totalMonths; i++) {
    const t = timeline[i];
    const m = t.month;
    const isTasarruf = m < deliveryMonth;
    const downThis = m === 1 ? downPayment : 0;
    const orgThis = orgSchedule[i] || 0;
    const instThis = sched[i] || 0;
    const totalThis = downThis + orgThis + instThis;

    cumSavings += downThis + instThis;
    cumPaid += totalThis;
    const pvThis = totalThis / t.discountFactor;
    totalPvPaid += pvThis;

    rows.push({
      month: m,
      dateLabel: t.dateLabel,
      daysFromStart: t.daysFromStart,
      isTasarruf,
      phaseLabel: isTasarruf ? "Tasarruf" : "Finansman",
      isDelivery: m === deliveryMonth,
      downThis,
      orgThis,
      instThis,
      cumSavings,
      remaining: Math.max(0, totalPayable - cumPaid),
      totalThis,
      closingCash: cashSim ? cashSim.closings[i] : null,
    });
  }

  // Yasal Kural Kontrolleri & Reel Faiz
  const deliveryRow = rows[Math.min(rows.length - 1, deliveryMonth - 1)];
  const deliveryDays = deliveryRow ? deliveryRow.daysFromStart : 0;
  const deliveryDf = timeline[Math.min(timeline.length - 1, deliveryMonth - 1)].discountFactor;
  const deliveryPv = targetAmount / deliveryDf;
  const monthlyRealRate = deliveryPv > 0 ? (Math.pow(totalPvPaid / deliveryPv, 1 / totalMonths) - 1) * 100 : 0;

  const dCount = Math.min(totalMonths, deliveryMonth);
  const savingsAtDelivery = downPayment + sched.slice(0, dCount).reduce((a, b) => a + b, 0);
  const savingsPct = targetAmount > 0 ? (savingsAtDelivery / targetAmount) * 100 : 0;
  const minI = Math.min(...sched);
  const maxI = Math.max(...sched);
  const ratio = minI > 0 ? maxI / minI : Infinity;
  const maxAllowedTerm = getMaxAllowedTerm(deliveryMonth, downPayment, targetAmount);

  const ruleChips = [
    {
      pass: deliveryDays >= MIN_DELIVERY_DAYS,
      text: `Teslimat: ${deliveryMonth}. Ay (${deliveryDays} gün)`,
    },
    {
      pass: savingsAtDelivery + 1 >= MIN_SAVINGS_RATIO_AT_DELIVERY * targetAmount,
      text: `Teslimatta Birikim: %${formatNum(savingsPct, 1)}`,
    },
    {
      pass: minI > 0 && maxI <= MAX_INSTALLMENT_RATIO * minI + 1,
      text: `Taksit Oranı: ${Number.isFinite(ratio) ? formatNum(ratio, 2) + "x" : "∞"}`,
    },
    {
      pass: totalMonths <= maxAllowedTerm,
      text: `Vade: ${totalMonths} / ${maxAllowedTerm} Ay`,
    },
    {
      info: true,
      text: `Aylık Reel Faiz: ${monthlyRealRate > 0 ? "+" : ""}%${formatNum(monthlyRealRate, 2)}`,
    },
  ];

  if (cashSim) {
    ruleChips.push({
      pass: cashSim.minClosing >= -1,
      text: cashSim.minClosing >= -1 ? "Nakit Akışı: Uygun" : "Nakit Akışı: Açık Var",
    });
  }

  const metaText = [
    `${collected.purpose || "Finansman"}: ${formatTL(targetAmount)}`,
    downPayment > 0 ? `Peşinat: ${formatTL(downPayment)}` : "Peşinatsız",
    `Org. Ücreti: ${formatTL(orgFee)} (%${orgFeeRate})`,
    `Vade: ${totalMonths} Ay`,
    `Teslimat: ${deliveryMonth}. Ay (${deliveryRow ? deliveryRow.dateLabel : ""})`,
  ].join("  ·  ");

  return {
    rows,
    ruleChips,
    metaText,
    targetAmount,
    downPayment,
    orgFee,
    totalMonths,
    deliveryMonth,
    hasBudget,
  };
}

function openPlanWindow() {
  const plan = latestComputedPlan || computeRealPaymentPlan();
  latestComputedPlan = plan;

  planWindowMeta.textContent = plan.metaText;
  shareFeedback.hidden = true;

  planRulesBar.innerHTML = plan.ruleChips
    .map((c) => {
      const cls = c.info ? "info" : c.pass ? "pass" : "fail";
      const icon = c.info ? "•" : c.pass ? "✓" : "✕";
      return `<span class="plan-rule-chip ${cls}"><span>${icon}</span><span>${escapeHtml(c.text)}</span></span>`;
    })
    .join("");

  planPreviewHead.innerHTML = `
    <tr>
      <th>Ay / Tarih</th>
      <th>Dönem</th>
      <th class="num">Org. Ücreti</th>
      <th class="num">Taksit</th>
      <th class="num">Birikim</th>
      <th class="num">Kalan</th>
      <th class="num">Toplam</th>
      ${plan.hasBudget ? '<th class="num">Ay Sonu</th>' : ""}
    </tr>
  `;

  planPreviewBody.innerHTML = "";

  plan.rows.forEach((r) => {
    const tr = document.createElement("tr");
    if (r.isDelivery) tr.classList.add("delivery-row");

    const downNote = r.downThis > 0 ? ` <span class="delivery-mini-tag">+ Peşinat: ${formatTL(r.downThis)}</span>` : "";
    const delNote = r.isDelivery ? `<span class="delivery-mini-tag">Teslimat</span>` : "";
    const cashCell = plan.hasBudget
      ? `<td class="num ${r.closingCash < -0.5 ? "budget-sum-neg" : "budget-sum-pos"}">${formatTL(r.closingCash)}</td>`
      : "";

    tr.innerHTML = `
      <td><strong>${r.month}. Ay</strong> · ${r.dateLabel}${downNote}${delNote}</td>
      <td><span class="phase-pill ${r.isTasarruf ? "tasarruf" : "finansman"}">${r.phaseLabel}</span></td>
      <td class="num">${r.orgThis > 0 ? formatTL(r.orgThis) : "—"}</td>
      <td class="num">${formatTL(r.instThis)}</td>
      <td class="num">${formatTL(r.cumSavings)}</td>
      <td class="num">${formatTL(r.remaining)}</td>
      <td class="num"><strong>${formatTL(r.totalThis)}</strong></td>
      ${cashCell}
    `;
    planPreviewBody.appendChild(tr);
  });

  const sumOrg = plan.rows.reduce((a, r) => a + r.orgThis, 0);
  const sumInst = plan.rows.reduce((a, r) => a + r.instThis, 0);
  const sumTotal = plan.rows.reduce((a, r) => a + r.totalThis, 0);
  const lastCash = plan.hasBudget && plan.rows.length > 0 ? plan.rows[plan.rows.length - 1].closingCash : null;

  planPreviewFoot.innerHTML = `
    <tr>
      <td colspan="2">TOPLAM (${plan.rows.length} Ay)</td>
      <td class="num">${formatTL(sumOrg)}</td>
      <td class="num">${formatTL(sumInst)}</td>
      <td class="num">—</td>
      <td class="num">—</td>
      <td class="num">${formatTL(sumTotal)}</td>
      ${plan.hasBudget ? `<td class="num">${formatTL(lastCash)}</td>` : ""}
    </tr>
  `;

  planOverlay.hidden = false;
  requestAnimationFrame(() => {
    planOverlay.classList.add("is-open");
  });
}

function closePlanWindow() {
  planOverlay.classList.remove("is-open");
  setTimeout(() => {
    planOverlay.hidden = true;
  }, 240);
}

function exportPlanToPdf() {
  const { rows, metaText } = latestComputedPlan || computeRealPaymentPlan();
  const sumOrg = rows.reduce((a, r) => a + r.orgThis, 0);
  const sumInst = rows.reduce((a, r) => a + r.instThis, 0);
  const sumTotal = rows.reduce((a, r) => a + r.totalThis, 0);

  const rowsHtml = rows
    .map(
      (r) => `
      <tr>
        <td>${r.month}. Ay (${r.dateLabel})${r.downThis > 0 ? ` + Peşinat: ${formatTL(r.downThis)}` : ""}${r.isDelivery ? " [Teslimat]" : ""}</td>
        <td>${r.isTasarruf ? "Tasarruf Dönemi" : "Finansman Dönemi"}</td>
        <td class="num">${r.orgThis > 0 ? formatTL(r.orgThis) : "—"}</td>
        <td class="num">${formatTL(r.instThis)}</td>
        <td class="num">${formatTL(r.cumSavings)}</td>
        <td class="num">${formatTL(r.remaining)}</td>
        <td class="num">${formatTL(r.totalThis)}</td>
      </tr>`
    )
    .join("");

  printAreaEl.innerHTML = `
    <div class="print-header">
      <h1>FinansmanHesapla — Ödeme Planı</h1>
      <p class="print-meta">${escapeHtml(metaText)}</p>
    </div>
    <table class="print-table">
      <thead>
        <tr>
          <th>Ay / Tarih</th>
          <th>Dönem</th>
          <th class="num">Organizasyon Ücreti</th>
          <th class="num">Taksit Ödemesi</th>
          <th class="num">Birikim Miktarı</th>
          <th class="num">Kalan Tutar</th>
          <th class="num">Aylık Toplam</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
      <tfoot>
        <tr>
          <td colspan="2">TOPLAM (${rows.length} Ay)</td>
          <td class="num">${formatTL(sumOrg)}</td>
          <td class="num">${formatTL(sumInst)}</td>
          <td class="num">—</td>
          <td class="num">—</td>
          <td class="num">${formatTL(sumTotal)}</td>
        </tr>
      </tfoot>
    </table>
  `;

  window.print();
}

async function sharePlanPage() {
  const { metaText } = latestComputedPlan || computeRealPaymentPlan();
  const shareText = `FinansmanHesapla Ödeme Planı — ${metaText}`;
  const shareUrl = window.location.href;

  if (navigator.share) {
    try {
      await navigator.share({
        title: "FinansmanHesapla — Ödeme Planı",
        text: shareText,
        url: shareUrl,
      });
      return;
    } catch {
      // Kullanıcı iptal ettiyse sessizce geç
    }
  }

  try {
    await navigator.clipboard.writeText(`${shareText}\n${shareUrl}`);
    shareFeedback.textContent = "Plan özeti ve bağlantı panoya kopyalandı ✓";
    shareFeedback.hidden = false;
  } catch {
    shareFeedback.textContent = "Paylaşım için tarayıcı adres çubuğunu kopyalayabilirsiniz.";
    shareFeedback.hidden = false;
  }
}

function resetConversation(hideSidebar = false) {
  if (isBusy) return;
  conversationStarted = false;
  collected = {};
  notes = [];
  budgetEntries = [];
  selectedBudgetMonth = 1;
  isPlanReady = false;
  latestComputedPlan = null;
  setNotesCompact(false);
  notesPanel.classList.remove("is-collapsed");
  notesToggleBtn.setAttribute("aria-expanded", "true");
  sidebarPlanAction.hidden = true;
  closeMobileDrawer();

  setActiveView("chat");
  appContainer.classList.add("is-landing");
  stageLayout.classList.remove("has-notes");
  heroGreeting.hidden = false;
  messageThread.hidden = true;
  messageThread.innerHTML = "";
  notesPanel.hidden = true;
  notesList.innerHTML = "";
  notesCount.textContent = "0 not";
  restartBtn.hidden = true;

  if (hideSidebar) {
    historySidebar.hidden = true;
    openSidebarBtn.hidden = true;
    appContainer.classList.remove("has-sidebar");
    sessions = [];
    activeSessionId = null;
    historyList.innerHTML = "";
  }

  renderBudgetEntries();
  showWelcomeStep();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

// ---------- Event Listeners ----------

themeToggleBtn.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme");
  applyTheme(current === "dark" ? "light" : "dark");
});

restartBtn.addEventListener("click", () => resetConversation(false));
newChatBtn.addEventListener("click", () => {
  closeMobileDrawer();
  resetConversation(false);
});
backToChatBtn.addEventListener("click", () => setActiveView("chat"));

openSidebarBtn.addEventListener("click", openMobileDrawer);
closeSidebarBtn.addEventListener("click", closeMobileDrawer);
drawerBackdrop.addEventListener("click", closeMobileDrawer);

notesToggleBtn.addEventListener("click", () => {
  if (window.innerWidth > 1120) return;
  const collapsed = notesPanel.classList.toggle("is-collapsed");
  notesToggleBtn.setAttribute("aria-expanded", String(!collapsed));
});

completeBudgetBtn.addEventListener("click", async () => {
  const incSum = budgetEntries.filter((e) => e.type === "income").reduce((a, b) => a + b.amount, 0);
  const expSum = budgetEntries.filter((e) => e.type === "expense").reduce((a, b) => a + b.amount, 0);

  if (incSum > 0 || expSum > 0) {
    addAssistantNote([
      { text: "Gelir/gider özeti: " },
      { text: `${formatTL(incSum)} gelir`, highlight: true },
      { text: ", " },
      { text: `${formatTL(expSum)} gider`, highlight: true },
      { text: "." },
    ]);
  }

  latestComputedPlan = computeRealPaymentPlan();
  if (collected.targetAmountMode === "auto_max") {
    addAssistantNote([
      { text: "Bütçeye göre azami finansman: " },
      { text: formatTL(latestComputedPlan.targetAmount), highlight: true },
      { text: ` (${latestComputedPlan.totalMonths} ay vade).` },
    ]);
  }

  isPlanReady = true;
  sidebarPlanAction.hidden = false;
  setNotesCompact(true);

  setActiveView("chat");
  if (!isBusy) {
    isBusy = true;
    await clearChoices();
    await streamAssistantMessage(
      `Teşekkürler, gelir ve gider bilgilerinizi analiz ettim. Mevcut bütçenizle ${formatTL(latestComputedPlan.targetAmount)} finansman, ${formatTL(latestComputedPlan.downPayment)} peşinat, ${latestComputedPlan.totalMonths} ay vade ve ${latestComputedPlan.deliveryMonth}. ay teslimatla planınız hazır.`
    );
    renderChoices(
      [
        { id: "open_plan", label: "Ödeme Planını Görüntüle", icon: "📄" },
        { id: "edit_budget", label: "Gelir ve giderleri düzenle" },
        { id: "restart", label: "Yeni bir hesaplama başlat" },
      ],
      "stack",
      (choice) => {
        if (choice.id === "open_plan") openPlanWindow();
        else if (choice.id === "edit_budget") setActiveView("budget");
        else resetConversation(false);
      }
    );
    isBusy = false;
  }
});

sidebarOpenPlanBtn.addEventListener("click", () => {
  closeMobileDrawer();
  openPlanWindow();
});
closePlanWindowBtn.addEventListener("click", closePlanWindow);
exportPdfBtn.addEventListener("click", exportPlanToPdf);
sharePlanBtn.addEventListener("click", sharePlanPage);

planOverlay.addEventListener("click", (e) => {
  if (e.target === planOverlay) closePlanWindow();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape") {
    if (!planOverlay.hidden) closePlanWindow();
    else closeMobileDrawer();
  }
});

attachThousandsFormatter(bIncomeAmount);
attachThousandsFormatter(bExpenseAmount);

function addBudgetEntry(type, scopeMode) {
  const labelEl = type === "income" ? bIncomeLabel : bExpenseLabel;
  const amountEl = type === "income" ? bIncomeAmount : bExpenseAmount;

  const label = labelEl.value.trim();
  const amount = parseFormattedNumber(amountEl.value);
  if (!label || amount <= 0) return;

  budgetEntries.push({
    id: `${type === "income" ? "inc" : "exp"}-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type,
    label,
    amount,
    scope: scopeMode === "only" ? "only" : "from",
    startMonth: selectedBudgetMonth,
    endMonth: scopeMode === "only" ? selectedBudgetMonth : null,
  });

  labelEl.value = "";
  amountEl.value = "";
  renderBudgetEntries();
}

document.querySelectorAll(".quick-chips").forEach((group) => {
  const target = group.dataset.presetTarget;
  group.addEventListener("click", (e) => {
    const chip = e.target.closest(".quick-chip");
    if (!chip) return;
    if (target === "income") {
      bIncomeLabel.value = chip.dataset.preset;
      bIncomeAmount.focus();
    } else {
      bExpenseLabel.value = chip.dataset.preset;
      bExpenseAmount.focus();
    }
  });
});

budgetIncomeForm.addEventListener("submit", (e) => {
  e.preventDefault();
  addBudgetEntry("income", "from");
});

addIncomeThisMonthBtn.addEventListener("click", () => {
  addBudgetEntry("income", "only");
});

budgetExpenseForm.addEventListener("submit", (e) => {
  e.preventDefault();
  addBudgetEntry("expense", "from");
});

addExpenseThisMonthBtn.addEventListener("click", () => {
  addBudgetEntry("expense", "only");
});

document.addEventListener("click", (e) => {
  const delBtn = e.target.closest("[data-del-entry]");
  if (!delBtn) return;
  const id = delBtn.dataset.delEntry;
  const item = budgetEntries.find((entry) => entry.id === id);
  if (item) {
    if (item.scope === "only" || selectedBudgetMonth <= item.startMonth) {
      budgetEntries = budgetEntries.filter((entry) => entry.id !== id);
    } else {
      // Yalnızca seçili ay ve sonrasını etkiler; önceki aylar korunur
      item.endMonth = selectedBudgetMonth - 1;
    }
  }
  renderBudgetEntries();
});

// Initial Render
initTheme();
renderBudgetEntries();
showWelcomeStep();
