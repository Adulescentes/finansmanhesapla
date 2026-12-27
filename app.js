// TasarrufPlan — Yasal Kurallı, Reel Faiz Analizli & Optimum Ödeme Planı Simülatörü

function getTodayIsoDate() {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

const DEFAULT_STATE = {
  targetAmount: 1000000,
  downPayment: 150000,
  orgFeeRate: 7,
  totalMonths: 15,
  deliveryMonth: 7,
  startDate: getTodayIsoDate(),
  paymentDay: new Date().getDate(),
  defaultInflation: 3,
  orgFeeMode: "half_plus_four", // "single" | "two" | "half_plus_four"
  orgFeeExtraInstallments: 4,
  paymentMode: "fixed", // "fixed" | "optimum" | "custom"
  optimumStep: 1000,
  initialSavings: 0,
  depositYieldEnabled: false,
};

const MIN_DELIVERY_DAYS = 181; // Teslimat başlangıçtan en az 181 gün sonra olabilir
const MIN_SAVINGS_RATIO_AT_DELIVERY = 0.45; // Teslimatta en az %45 birikim
const MAX_INSTALLMENT_RATIO = 3; // En büyük taksit / en küçük taksit <= 3
const MIN_SAVINGS_TERM_RATIO = 0.4; // Tasarruf dönemi >= toplam vadenin %40'ı
const REF_MONTHLY_SAVINGS_RATIO = MIN_SAVINGS_RATIO_AT_DELIVERY / 6; // %45 / 6 = %7,5 (peşinat ay katkısı referansı)
const THEME_STORAGE_KEY = "tasarrufplan_theme";

let state = { ...DEFAULT_STATE };
let activeFilter = "all";
let planRows = [];
let customInstallments = [];
let monthlyInflationOverrides = {}; // { [monthNumber]: number }
let selectedBudgetMonth = 1;
let budgetItems = []; // { id, type: "income"|"expense", label, amount, scope: "all"|"from"|"only", month, endMonth }
let suggestedMaxTargetAmount = null;

const currencyFormatter = new Intl.NumberFormat("tr-TR", {
  style: "currency",
  currency: "TRY",
  maximumFractionDigits: 0,
});

function formatTL(value) {
  return currencyFormatter.format(Math.round(value || 0));
}

function formatNum(value, decimals = 1) {
  return Number(value || 0).toLocaleString("tr-TR", {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

function parseIsoDate(isoStr) {
  const parts = String(isoStr || "").split("-").map(Number);
  if (parts.length !== 3 || parts.some(Number.isNaN)) {
    const today = new Date();
    return new Date(Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()));
  }
  return new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]));
}

/**
 * Başlangıç tarihine tam ay ekler.
 * monthsToAdd === 0 (1. ay) ise doğrudan başlangıç tarihini döner;
 * sonraki aylarda seçilen ödeme gününü (paymentDay) uygular (hedef ay daha kısaysa son gün).
 */
function addMonthsUTC(baseUtcDate, monthsToAdd, paymentDayOverride = null) {
  if (monthsToAdd === 0) {
    return new Date(baseUtcDate.getTime());
  }

  const startYear = baseUtcDate.getUTCFullYear();
  const startMonth = baseUtcDate.getUTCMonth();
  const preferredDay =
    paymentDayOverride != null && paymentDayOverride >= 1
      ? Math.min(31, Math.floor(paymentDayOverride))
      : baseUtcDate.getUTCDate();

  const targetTotalMonths = startYear * 12 + startMonth + monthsToAdd;
  const targetYear = Math.floor(targetTotalMonths / 12);
  const targetMonth = targetTotalMonths % 12;

  const daysInTargetMonth = new Date(Date.UTC(targetYear, targetMonth + 1, 0)).getUTCDate();
  const clampedDay = Math.min(preferredDay, daysInTargetMonth);

  return new Date(Date.UTC(targetYear, targetMonth, clampedDay));
}

function daysBetweenUTC(dateA, dateB) {
  const msPerDay = 24 * 60 * 60 * 1000;
  return Math.round((dateB.getTime() - dateA.getTime()) / msPerDay);
}

function formatDateTR(utcDate) {
  const d = String(utcDate.getUTCDate()).padStart(2, "0");
  const m = String(utcDate.getUTCMonth() + 1).padStart(2, "0");
  const y = utcDate.getUTCFullYear();
  return `${d}.${m}.${y}`;
}

// DOM Elements
const inputs = {
  targetAmount: document.getElementById("targetAmount"),
  downPayment: document.getElementById("downPayment"),
  orgFeeRate: document.getElementById("orgFeeRate"),
  totalMonths: document.getElementById("totalMonths"),
  deliveryMonth: document.getElementById("deliveryMonth"),
  startDate: document.getElementById("startDate"),
  paymentDay: document.getElementById("paymentDay"),
  defaultInflation: document.getElementById("defaultInflation"),
};

const planForm = document.getElementById("planForm");
const orgFeeCalculatedEl = document.getElementById("orgFeeCalculated");
const orgFeeInstallmentsInputEl = document.getElementById("orgFeeInstallments");
const optimumStepWrapEl = document.getElementById("optimumStepWrap");
const optimumStepInputEl = document.getElementById("optimumStep");
const rulesStripEl = document.getElementById("rulesStrip");
const planTableBody = document.getElementById("planTableBody");
const planTableFoot = document.getElementById("planTableFoot");
const rowCountLabel = document.getElementById("rowCountLabel");
const filterTabs = document.querySelectorAll(".filter-tab");
const optionGroups = document.querySelectorAll(".segmented-group");
const resetBtn = document.getElementById("resetBtn");

const themeToggleBtn = document.getElementById("themeToggleBtn");
const themeToggleIcon = document.getElementById("themeToggleIcon");
const themeToggleLabel = document.getElementById("themeToggleLabel");

const exportJsonBtn = document.getElementById("exportJsonBtn");
const importJsonBtn = document.getElementById("importJsonBtn");
const importJsonInput = document.getElementById("importJsonInput");
const generatePlanBtn = document.getElementById("generatePlanBtn");

const exportModal = document.getElementById("exportModal");
const exportModalMeta = document.getElementById("exportModalMeta");
const exportTableBody = document.getElementById("exportTableBody");
const exportTableFoot = document.getElementById("exportTableFoot");
const downloadExcelBtn = document.getElementById("downloadExcelBtn");
const downloadPdfBtn = document.getElementById("downloadPdfBtn");
const closeExportModalBtn = document.getElementById("closeExportModalBtn");
const printAreaEl = document.getElementById("printArea");

// Budget Panel DOM Elements
const budgetMonthDateEl = document.getElementById("budgetMonthDate");
const prevBudgetMonthBtn = document.getElementById("prevBudgetMonthBtn");
const nextBudgetMonthBtn = document.getElementById("nextBudgetMonthBtn");
const budgetMonthSelect = document.getElementById("budgetMonthSelect");
const initialSavingsInput = document.getElementById("initialSavings");
const depositYieldCheckbox = document.getElementById("depositYieldCheckbox");

const cashflowCardEl = document.getElementById("cashflowCard");
const cfYieldTagEl = document.getElementById("cfYieldTag");
const cfOpeningCashEl = document.getElementById("cfOpeningCash");
const cfIncomeEl = document.getElementById("cfIncome");
const cfExpenseEl = document.getElementById("cfExpense");
const cfPlanPaymentEl = document.getElementById("cfPlanPayment");
const cfClosingCashEl = document.getElementById("cfClosingCash");
const deficitBannerEl = document.getElementById("deficitBanner");

const customPlanActionWrap = document.getElementById("customPlanActionWrap");
const buildPersonalPlanBtn = document.getElementById("buildPersonalPlanBtn");
const personalPlanFeedbackEl = document.getElementById("personalPlanFeedback");
const maxTargetSuggestionEl = document.getElementById("maxTargetSuggestion");
const maxTargetSuggestionTextEl = document.getElementById("maxTargetSuggestionText");
const applyMaxTargetBtn = document.getElementById("applyMaxTargetBtn");

const incomeSectionSumEl = document.getElementById("incomeSectionSum");
const expenseSectionSumEl = document.getElementById("expenseSectionSum");
const incomeItemsListEl = document.getElementById("incomeItemsList");
const expenseItemsListEl = document.getElementById("expenseItemsList");

const addIncomeForm = document.getElementById("addIncomeForm");
const incomeLabelInput = document.getElementById("incomeLabelInput");
const incomeAmountInput = document.getElementById("incomeAmountInput");
const incomeScopeInput = document.getElementById("incomeScopeInput");

const addExpenseForm = document.getElementById("addExpenseForm");
const expenseLabelInput = document.getElementById("expenseLabelInput");
const expenseAmountInput = document.getElementById("expenseAmountInput");
const expenseScopeInput = document.getElementById("expenseScopeInput");

const pvTotalPaidEl = document.getElementById("pvTotalPaid");
const pvDeliveryWrapEl = document.getElementById("pvDeliveryWrap");
const pvDeliveryLabelEl = document.getElementById("pvDeliveryLabel");
const pvDeliveryAmountEl = document.getElementById("pvDeliveryAmount");
const pvNetDiffEl = document.getElementById("pvNetDiff");
const realInterestWrapEl = document.getElementById("realInterestWrap");
const realInterestLabelEl = document.getElementById("realInterestLabel");
const monthlyRealInterestEl = document.getElementById("monthlyRealInterest");

// Theme Management
function applyTheme(theme) {
  const normalized = theme === "light" ? "light" : "dark";
  document.documentElement.setAttribute("data-theme", normalized);
  if (normalized === "dark") {
    themeToggleIcon.textContent = "☀️";
    themeToggleLabel.textContent = "Açık Tema";
  } else {
    themeToggleIcon.textContent = "🌙";
    themeToggleLabel.textContent = "Koyu Tema";
  }
  try {
    localStorage.setItem(THEME_STORAGE_KEY, normalized);
  } catch {
    // localStorage erişilemezse sessizce geç
  }
}

function initTheme() {
  let savedTheme = "dark";
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (stored === "light" || stored === "dark") {
      savedTheme = stored;
    }
  } catch {
    savedTheme = "dark";
  }
  applyTheme(savedTheme);
}

function getCalculatedOrgFee() {
  const targetAmount = Math.max(0, Number(state.targetAmount) || 0);
  const orgFeeRate = Math.max(0, Number(state.orgFeeRate) || 0);
  return targetAmount * (orgFeeRate / 100);
}

function getMonthInflationRate(month) {
  if (Object.prototype.hasOwnProperty.call(monthlyInflationOverrides, month)) {
    return Math.max(0, Number(monthlyInflationOverrides[month]) || 0);
  }
  return Math.max(0, Number(state.defaultInflation) || 0);
}

function getOrgFeeSchedule(orgFee, totalMonths, mode, extraInstallments = state.orgFeeExtraInstallments) {
  const schedule = new Array(totalMonths).fill(0);
  if (orgFee <= 0 || totalMonths <= 0) return schedule;

  if (mode === "single" || totalMonths === 1) {
    schedule[0] = orgFee;
    return schedule;
  }

  if (mode === "two") {
    schedule[0] = orgFee / 2;
    schedule[1] = orgFee / 2;
    return schedule;
  }

  // "half_plus_four": yarısı 1. ayda peşin, kalan yarısı sonraki N ayda eşit taksit
  schedule[0] = orgFee / 2;
  const remaining = orgFee / 2;
  const requestedInstallments = Math.max(1, Math.min(24, Math.floor(Number(extraInstallments) || 1)));
  const remainingMonths = Math.min(requestedInstallments, totalMonths - 1);
  if (remainingMonths <= 0) {
    schedule[0] = orgFee;
    return schedule;
  }
  const perMonth = remaining / remainingMonths;
  for (let i = 1; i <= remainingMonths; i++) {
    schedule[i] = perMonth;
  }
  return schedule;
}

function getFixedInstallmentSchedule(targetAmount, downPayment, totalMonths) {
  const schedule = new Array(totalMonths).fill(0);
  if (totalMonths <= 0) return schedule;

  const remainingPrincipal = Math.max(0, targetAmount - downPayment);
  const monthly = remainingPrincipal / totalMonths;
  for (let i = 0; i < totalMonths; i++) {
    schedule[i] = monthly;
  }
  return schedule;
}

/**
 * Her ay için tarih ve birikimli enflasyon iskonto faktörünü önceden hesaplar.
 */
function buildTimeline(totalMonths, startDateStr, paymentDay = state.paymentDay) {
  const startUtc = parseIsoDate(startDateStr);
  const timeline = [];
  let cumulativeDiscountFactor = 1;
  let prevDate = startUtc;

  for (let i = 0; i < totalMonths; i++) {
    const month = i + 1;
    const paymentDate = addMonthsUTC(startUtc, i, paymentDay);
    const daysFromStart = daysBetweenUTC(startUtc, paymentDate);
    const deltaDays = i === 0 ? 0 : daysBetweenUTC(prevDate, paymentDate);
    const inflationPct = getMonthInflationRate(month);
    const inflationRate = inflationPct / 100;

    if (i > 0) {
      cumulativeDiscountFactor *= Math.pow(1 + inflationRate, deltaDays / 30);
    }

    timeline.push({
      month,
      paymentDate,
      paymentDateLabel: formatDateTR(paymentDate),
      daysFromStart,
      inflationPct,
      discountFactor: cumulativeDiscountFactor,
    });

    prevDate = paymentDate;
  }

  return timeline;
}

/**
 * Verilen alt sınır L ve dönem toplamı S için [startIdx, endIdx) aralığında
 * ödemeleri mümkün olduğunca son aylara yığar (L <= I_i <= 3L).
 */
function fillBackLoaded(schedule, startIdx, endIdx, targetSum, L) {
  const count = endIdx - startIdx;
  if (count <= 0) return;

  const cap = MAX_INSTALLMENT_RATIO * L;
  let extra = Math.max(0, targetSum - count * L);

  for (let i = startIdx; i < endIdx; i++) {
    schedule[i] = L;
  }

  for (let i = endIdx - 1; i >= startIdx && extra > 1e-9; i--) {
    const add = Math.min(cap - L, extra);
    schedule[i] += add;
    extra -= add;
  }
}

/**
 * Tam Global Optimum Çözücü:
 * Teslimat ayını ötelemeden ve yasal kuralları (%45 birikim & 3x taksit oranı) koruyarak
 * toplam ödemenin bugünkü değerini (dolayısıyla aylık gerçek faiz oranını)
 * en aza indirir.
 *
 * Kural 2 (%45): Teslimat günü (deliveryMonth) yapılan ödeme de %45 birikime dahildir (1..d).
 */
function getOptimumInstallmentSchedule(targetAmount, downPayment, totalMonths, deliveryMonth, timeline, stepSize = 1000) {
  const R = Math.max(0, targetAmount - downPayment);
  const schedule = new Array(totalMonths).fill(0);
  if (totalMonths <= 0 || R === 0) return schedule;

  const step = Math.max(1, Math.floor(Number(stepSize) || 1));
  const d = Math.max(1, Math.min(totalMonths, deliveryMonth)); // Teslimat ödemesi dahil (Kural 2: %45)
  const mAfter = totalMonths - d; // Teslimat sonrası kalan aylar (d+1..N)

  // Her ayın bugünkü değer ağırlığı + 0% enflasyon durumunda geç ödemeyi tercih eden mikro kırıcı
  const weights = timeline.map((t, idx) => 1 / t.discountFactor + (totalMonths - idx) * 1e-12);

  // Kural 2 alt sınırı: Peşinat + sum(I_1..I_d) >= 0.45 * T
  const sMin45 = Math.max(0, MIN_SAVINGS_RATIO_AT_DELIVERY * targetAmount - downPayment);

  // Eğer teslimat son aydaysa (mAfter === 0), tüm dönem boyunca son aylara yığ
  if (mAfter === 0) {
    const LCont = R / (MAX_INSTALLMENT_RATIO * totalMonths);
    const L = step > 1 ? Math.ceil(LCont / step) * step : LCont;
    if (L * totalMonths <= R + 1e-6) {
      fillBackLoaded(schedule, 0, totalMonths, R, L);
      return schedule;
    }
    fillBackLoaded(schedule, 0, totalMonths, R, LCont);
    return schedule;
  }

  // L için geçerli [L_min, L_max] aralığını hesapla
  let LMin = R / (MAX_INSTALLMENT_RATIO * totalMonths);
  let LMax = R / totalMonths;

  LMin = Math.max(LMin, sMin45 / (MAX_INSTALLMENT_RATIO * d));
  LMax = Math.min(LMax, (R - sMin45) / mAfter);

  // İmkansız kombinasyon için güvenli yedek
  if (LMin > LMax + 1e-6) {
    const minSavingsForRatio = (R * d) / (d + MAX_INSTALLMENT_RATIO * mAfter);
    const sFallback = Math.min(R, Math.max(sMin45, minSavingsForRatio));
    const fallbackL = Math.max(
      sFallback / (MAX_INSTALLMENT_RATIO * d),
      (R - sFallback) / (MAX_INSTALLMENT_RATIO * mAfter)
    );
    fillBackLoaded(schedule, 0, d, sFallback, Math.min(fallbackL, sFallback / d));
    fillBackLoaded(schedule, d, totalMonths, R - sFallback, Math.min(fallbackL, (R - sFallback) / mAfter));
    return schedule;
  }

  // Sürekli kırılım noktalarını topla
  const rawBreakpoints = [
    LMin,
    LMax,
    sMin45 / d,
    (R - sMin45) / (MAX_INSTALLMENT_RATIO * mAfter),
    R / (d + MAX_INSTALLMENT_RATIO * mAfter),
  ];

  for (let j = 0; j <= d; j++) {
    const denom = d + 2 * j;
    rawBreakpoints.push(sMin45 / denom, R / (denom + MAX_INSTALLMENT_RATIO * mAfter));
  }

  for (let j = 0; j <= mAfter; j++) {
    const denom = mAfter + 2 * j;
    rawBreakpoints.push((R - sMin45) / denom, R / (d + denom));
  }

  const evalCandidate = (L, quantize) => {
    const sLowCont = Math.max(sMin45, d * L, R - MAX_INSTALLMENT_RATIO * mAfter * L);
    const sHighCont = Math.min(MAX_INSTALLMENT_RATIO * d * L, R - mAfter * L);
    if (sLowCont > sHighCont + 1e-5) return null;

    let Sd = sLowCont;

    if (quantize && step > 1) {
      const remainder = R % step;
      const RGrid = R - remainder;
      const sLowGrid = Math.ceil((Math.max(sMin45, d * L, RGrid - MAX_INSTALLMENT_RATIO * mAfter * L) - 1e-9) / step) * step;
      const sHighGrid = Math.floor((Math.min(MAX_INSTALLMENT_RATIO * d * L, RGrid - mAfter * L) + 1e-9) / step) * step;
      if (sLowGrid > sHighGrid) return null;
      Sd = sLowGrid;

      const candidateSchedule = new Array(totalMonths).fill(0);
      fillBackLoaded(candidateSchedule, 0, d, Sd, L);
      fillBackLoaded(candidateSchedule, d, totalMonths, RGrid - Sd, L);

      if (remainder > 0) {
        let placed = false;
        for (let i = totalMonths - 1; i >= 0; i--) {
          if (candidateSchedule[i] + remainder <= MAX_INSTALLMENT_RATIO * L + 1e-6) {
            candidateSchedule[i] += remainder;
            placed = true;
            break;
          }
        }
        if (!placed) return null;
      }

      let obj = 0;
      for (let i = 0; i < totalMonths; i++) {
        obj += weights[i] * candidateSchedule[i];
      }
      return { obj, schedule: candidateSchedule };
    }

    const candidateSchedule = new Array(totalMonths).fill(0);
    fillBackLoaded(candidateSchedule, 0, d, Sd, L);
    fillBackLoaded(candidateSchedule, d, totalMonths, R - Sd, L);

    let obj = 0;
    for (let i = 0; i < totalMonths; i++) {
      obj += weights[i] * candidateSchedule[i];
    }
    return { obj, schedule: candidateSchedule };
  };

  // Önce adım boyutu (step > 1) ızgarasında kesin optimumu ara
  if (step > 1) {
    const qMin = Math.ceil((LMin - 1e-9) / step);
    const qMax = Math.floor((LMax + 1e-9) / step);
    const steppedCandidates = new Set();

    if (qMin <= qMax) {
      if (qMax - qMin <= 400) {
        for (let q = qMin; q <= qMax; q++) {
          steppedCandidates.add(q * step);
        }
      } else {
        steppedCandidates.add(qMin * step);
        steppedCandidates.add(qMax * step);
        rawBreakpoints.forEach((bp) => {
          if (!Number.isFinite(bp)) return;
          const qFloor = Math.floor(bp / step);
          for (let dq = -2; dq <= 2; dq++) {
            const q = qFloor + dq;
            if (q >= qMin && q <= qMax) steppedCandidates.add(q * step);
          }
        });
      }

      let bestStepped = null;
      steppedCandidates.forEach((L) => {
        const res = evalCandidate(L, true);
        if (res && (!bestStepped || res.obj < bestStepped.obj)) {
          bestStepped = res;
        }
      });

      if (bestStepped) {
        return bestStepped.schedule;
      }
    }
  }

  // Adım 1 ise veya seçilen çok büyük adım için geçerli ızgara çözümü yoksa sürekli optimuma dön
  const continuousCandidates = new Set([LMin, LMax]);
  rawBreakpoints.forEach((bp) => {
    if (Number.isFinite(bp) && bp >= LMin - 1e-7 && bp <= LMax + 1e-7) {
      continuousCandidates.add(Math.min(LMax, Math.max(LMin, bp)));
    }
  });

  let bestCont = null;
  continuousCandidates.forEach((L) => {
    const res = evalCandidate(L, false);
    if (res && (!bestCont || res.obj < bestCont.obj)) {
      bestCont = res;
    }
  });

  return bestCont ? bestCont.schedule : getFixedInstallmentSchedule(targetAmount, downPayment, totalMonths);
}

function syncCustomInstallmentsLength(totalMonths, fallbackSchedule) {
  if (customInstallments.length === 0) {
    customInstallments = fallbackSchedule.map((v) => Math.round(v));
    return;
  }

  if (customInstallments.length < totalMonths) {
    for (let i = customInstallments.length; i < totalMonths; i++) {
      customInstallments.push(Math.round(fallbackSchedule[i] || 0));
    }
  } else if (customInstallments.length > totalMonths) {
    customInstallments = customInstallments.slice(0, totalMonths);
  }
}

function generatePlanRows() {
  const targetAmount = Math.max(0, Number(state.targetAmount) || 0);
  const downPayment = Math.min(targetAmount, Math.max(0, Number(state.downPayment) || 0));
  const orgFee = getCalculatedOrgFee();
  const totalMonths = Math.max(1, Math.min(120, Math.floor(Number(state.totalMonths) || 1)));
  const deliveryMonth = Math.max(1, Math.min(120, Math.floor(Number(state.deliveryMonth) || 1)));

  const timeline = buildTimeline(totalMonths, state.startDate);
  const orgFeeSchedule = getOrgFeeSchedule(orgFee, totalMonths, state.orgFeeMode);

  let installmentSchedule;
  if (state.paymentMode === "optimum") {
    installmentSchedule = getOptimumInstallmentSchedule(
      targetAmount,
      downPayment,
      totalMonths,
      deliveryMonth,
      timeline,
      state.optimumStep
    );
  } else if (state.paymentMode === "custom") {
    const fallback = getFixedInstallmentSchedule(targetAmount, downPayment, totalMonths);
    syncCustomInstallmentsLength(totalMonths, fallback);
    installmentSchedule = customInstallments;
  } else {
    installmentSchedule = getFixedInstallmentSchedule(targetAmount, downPayment, totalMonths);
  }

  const totalPayable = targetAmount + orgFee;
  let cumulativeSavings = 0;
  let cumulativePaid = 0;
  const rows = [];

  for (let i = 0; i < totalMonths; i++) {
    const t = timeline[i];
    const month = t.month;
    const isSavingsPhase = month < deliveryMonth;
    const phase = isSavingsPhase ? "tasarruf" : "finansman";

    const downPaymentThisMonth = month === 1 ? downPayment : 0;
    const orgFeePayment = orgFeeSchedule[i] || 0;
    const installmentPayment = Math.max(0, Number(installmentSchedule[i]) || 0);
    const totalMonthlyPayment = downPaymentThisMonth + orgFeePayment + installmentPayment;

    cumulativeSavings += downPaymentThisMonth + installmentPayment;
    cumulativePaid += totalMonthlyPayment;

    const remainingTotal = Math.max(0, totalPayable - cumulativePaid);
    const presentValue = t.discountFactor > 0 ? totalMonthlyPayment / t.discountFactor : totalMonthlyPayment;

    rows.push({
      month,
      paymentDate: t.paymentDate,
      paymentDateLabel: t.paymentDateLabel,
      daysFromStart: t.daysFromStart,
      phase,
      phaseLabel: isSavingsPhase ? "Tasarruf Dönemi" : "Finansman Dönemi",
      isDeliveryMonth: month === deliveryMonth,
      downPaymentThisMonth,
      orgFeePayment,
      installmentPayment,
      cumulativeSavings,
      savingsPercent: targetAmount > 0 ? Math.min(100, (cumulativeSavings / targetAmount) * 100) : 0,
      remainingTotal,
      totalMonthlyPayment,
      inflationPct: t.inflationPct,
      discountFactor: t.discountFactor,
      presentValue,
    });
  }

  return rows;
}

/**
 * Teslimat tarihindeki iskonto faktörünü döndürür (deliveryMonth > totalMonths olsa bile güvenli hesaplar).
 */
function getDeliveryInfo() {
  const totalMonths = Math.max(1, Math.min(120, Math.floor(Number(state.totalMonths) || 1)));
  const deliveryMonth = Math.max(1, Math.min(120, Math.floor(Number(state.deliveryMonth) || 1)));
  const startUtc = parseIsoDate(state.startDate);

  if (deliveryMonth <= planRows.length) {
    const row = planRows[deliveryMonth - 1];
    return {
      date: row.paymentDate,
      dateLabel: row.paymentDateLabel,
      daysFromStart: row.daysFromStart,
      discountFactor: row.discountFactor,
    };
  }

  let df = planRows.length > 0 ? planRows[planRows.length - 1].discountFactor : 1;
  let prevDate = planRows.length > 0 ? planRows[planRows.length - 1].paymentDate : startUtc;
  const fallbackRate = Math.max(0, Number(state.defaultInflation) || 0) / 100;

  for (let m = totalMonths + 1; m <= deliveryMonth; m++) {
    const d = addMonthsUTC(startUtc, m - 1, state.paymentDay);
    const deltaDays = daysBetweenUTC(prevDate, d);
    df *= Math.pow(1 + fallbackRate, deltaDays / 30);
    prevDate = d;
  }

  return {
    date: prevDate,
    dateLabel: formatDateTR(prevDate),
    daysFromStart: daysBetweenUTC(startUtc, prevDate),
    discountFactor: df,
  };
}

/**
 * 5 yasal kuralı ve (Özel modda) toplam anapara tutarlılığını denetler.
 */
function evaluateRules() {
  const targetAmount = Math.max(0, Number(state.targetAmount) || 0);
  const downPayment = Math.min(targetAmount, Math.max(0, Number(state.downPayment) || 0));
  const totalMonths = Math.max(1, Math.min(120, Math.floor(Number(state.totalMonths) || 1)));
  const deliveryMonth = Math.max(1, Math.min(120, Math.floor(Number(state.deliveryMonth) || 1)));

  const installments = planRows.map((r) => r.installmentPayment);
  const deliveryInfo = getDeliveryInfo();
  const rules = [];

  // Kural 1: Başlangıç tarihinden en az 181 gün sonra teslimat + vade sınırı
  const rule1DaysOk = deliveryInfo.daysFromStart >= MIN_DELIVERY_DAYS;
  const rule1InRange = deliveryMonth <= totalMonths;
  const rule1Pass = rule1DaysOk && rule1InRange;
  let rule1Text = `Teslimat: ${deliveryMonth}. Ay (${deliveryInfo.dateLabel} · ${deliveryInfo.daysFromStart} gün ≥ 181)`;
  if (!rule1DaysOk) {
    rule1Text = `Teslimat en az 181 gün sonra olabilir (Seçili: ${deliveryInfo.daysFromStart} gün)`;
  } else if (!rule1InRange) {
    rule1Text = `Teslimat ayı (${deliveryMonth}) toplam vadeyi (${totalMonths}) aşamaz`;
  }
  rules.push({ id: "delivery", status: rule1Pass ? "pass" : "fail", text: rule1Text });

  // Kural 2: Teslimat esnasında (teslimat ayının ödemesi dahil) toplam finansman tutarının en az %45'i ödenmiş olmalı
  const deliveryIncludedCount = Math.max(0, Math.min(totalMonths, deliveryMonth));
  const deliveryIncludedInstallmentsSum = installments
    .slice(0, deliveryIncludedCount)
    .reduce((acc, v) => acc + v, 0);
  const savingsAtDelivery = downPayment + deliveryIncludedInstallmentsSum;
  const savingsRatioAtDelivery = targetAmount > 0 ? savingsAtDelivery / targetAmount : 0;
  const rule2Pass = targetAmount === 0 || savingsAtDelivery + 0.01 >= targetAmount * MIN_SAVINGS_RATIO_AT_DELIVERY;
  const rule2Text = rule2Pass
    ? `Teslimatta Birikim (${deliveryIncludedCount}. ay dahil): %${formatNum(savingsRatioAtDelivery * 100, 1)} (≥ %45)`
    : `Teslimatta Birikim (${deliveryIncludedCount}. ay dahil): %${formatNum(savingsRatioAtDelivery * 100, 1)} (En az %45 olmalı)`;
  rules.push({ id: "min45", status: rule2Pass ? "pass" : "fail", text: rule2Text });

  // Tasarruf dönemi (teslimat öncesi taksitler: 1..deliveryMonth-1) — Kural 4 & 5 için kullanılır
  const savingsInstallmentCount = Math.max(0, Math.min(totalMonths, deliveryMonth - 1));
  const savingsInstallmentsSum = installments
    .slice(0, savingsInstallmentCount)
    .reduce((acc, v) => acc + v, 0);

  // Kural 3: Org. ücreti ve peşinat hariç en büyük taksit <= 3 * en küçük taksit
  let rule3Pass = true;
  let rule3Text = "Taksit Oranı: 1,00x (≤ 3x)";
  if (installments.length > 0) {
    const maxInst = Math.max(...installments);
    const minInst = Math.min(...installments);
    if (maxInst === 0 && minInst === 0) {
      rule3Pass = targetAmount - downPayment === 0;
      rule3Text = rule3Pass ? "Taksit Oranı: 1,00x (≤ 3x)" : "Taksit tutarı 0 olamaz";
    } else if (minInst <= 0) {
      rule3Pass = false;
      rule3Text = "Taksit Oranı: ∞ (0 ₺ taksit bulunamaz, en fazla 3x)";
    } else {
      const ratio = maxInst / minInst;
      rule3Pass = maxInst <= MAX_INSTALLMENT_RATIO * minInst + 0.01;
      rule3Text = rule3Pass
        ? `Taksit Oranı: ${formatNum(ratio, 2)}x (≤ 3x)`
        : `Taksit Oranı: ${formatNum(ratio, 2)}x (En fazla 3x olabilir)`;
    }
  }
  rules.push({ id: "ratio3x", status: rule3Pass ? "pass" : "fail", text: rule3Text });

  // Kural 4 & 5: Tasarruf dönemi >= %40 + Peşinat oranının (%7,5 referansla) vade uzatma katkısı
  const downPaymentRatio = targetAmount > 0 ? downPayment / targetAmount : 0;
  const peşinatAyKatkisi = downPaymentRatio / REF_MONTHLY_SAVINGS_RATIO; // (Peşinat % / 7,5%)
  let maxAllowedTerm = 0;
  let rule45Pass = false;
  let rule45Text = "";

  if (savingsInstallmentCount > 0) {
    const effectiveSavingsMonths = savingsInstallmentCount + peşinatAyKatkisi;
    maxAllowedTerm = Math.floor(effectiveSavingsMonths / MIN_SAVINGS_TERM_RATIO + 1e-9);
    rule45Pass = totalMonths <= maxAllowedTerm;

    const bonusInfo =
      downPayment > 0
        ? ` (${savingsInstallmentCount} + ${formatNum(peşinatAyKatkisi, 1)} peşinat katkısı)`
        : "";

    rule45Text = rule45Pass
      ? `Azami Vade: ${totalMonths} / ${maxAllowedTerm} Ay${bonusInfo}`
      : `Vade Aşıldı: ${totalMonths} Ay > Azami ${maxAllowedTerm} Ay${bonusInfo}`;
  } else {
    rule45Pass = false;
    rule45Text = "Azami Vade: Tasarruf dönemi taksiti yok";
  }
  rules.push({ id: "maxTerm", status: rule45Pass ? "pass" : "fail", text: rule45Text });

  // Özel modda toplam anapara farkı uyarısı
  if (state.paymentMode === "custom") {
    const totalPrincipalPaid = downPayment + installments.reduce((acc, v) => acc + v, 0);
    const diff = Math.round(targetAmount - totalPrincipalPaid);
    if (Math.abs(diff) > 1) {
      rules.push({
        id: "principalDiff",
        status: "warn",
        text:
          diff > 0
            ? `Eksik Anapara: ${formatTL(diff)} daha dağıtılmalı`
            : `Fazla Anapara: ${formatTL(Math.abs(diff))} fazla girildi`,
      });
    }
  }

  return rules;
}

function renderRules() {
  const rules = evaluateRules();
  rulesStripEl.innerHTML = "";

  rules.forEach((rule) => {
    const chip = document.createElement("div");
    chip.className = `rule-chip ${rule.status}`;
    const icon = rule.status === "pass" ? "✓" : rule.status === "warn" ? "!" : "✕";
    chip.innerHTML = `<span class="rule-icon" aria-hidden="true">${icon}</span><span>${rule.text}</span>`;
    rulesStripEl.appendChild(chip);
  });
}

function renderAnalysisBar() {
  const targetAmount = Math.max(0, Number(state.targetAmount) || 0);
  const totalMonths = Math.max(1, Math.min(120, Math.floor(Number(state.totalMonths) || 1)));
  const deliveryMonth = Math.max(1, Math.min(120, Math.floor(Number(state.deliveryMonth) || 1)));
  const deliveryInfo = getDeliveryInfo();

  const totalPvPaid = planRows.reduce((acc, r) => acc + r.presentValue, 0);
  const deliveryPv = deliveryInfo.discountFactor > 0 ? targetAmount / deliveryInfo.discountFactor : targetAmount;
  const netDiff = totalPvPaid - deliveryPv;

  pvTotalPaidEl.textContent = formatTL(totalPvPaid);
  pvDeliveryLabelEl.textContent = `Teslimat (${deliveryMonth}. Ay)`;
  pvDeliveryWrapEl.title = `Teslimatta Alınan Bugünkü Değer (${deliveryMonth}. Ay · ${deliveryInfo.dateLabel})`;
  pvDeliveryAmountEl.textContent = formatTL(deliveryPv);

  pvNetDiffEl.classList.remove("analysis-positive", "analysis-negative");
  if (deliveryPv > 0) {
    const diffPct = (netDiff / deliveryPv) * 100;
    const sign = netDiff > 0 ? "+" : "";
    pvNetDiffEl.textContent = `${sign}${formatTL(netDiff)} (${sign}%${formatNum(diffPct, 1)})`;
    pvNetDiffEl.classList.add(netDiff > 0 ? "analysis-negative" : "analysis-positive");

    const ratio = totalPvPaid / deliveryPv;
    const monthlyRealRate = ratio > 0 ? (Math.pow(ratio, 1 / totalMonths) - 1) * 100 : 0;
    const rateSign = monthlyRealRate > 0 ? "+" : "";

    realInterestLabelEl.textContent = "Aylık Gerçek Faiz";
    realInterestWrapEl.title = `Toplam ${totalMonths} ay vade üzerinden aylık bileşik gerçek faiz oranı`;
    monthlyRealInterestEl.textContent = `${rateSign}%${formatNum(monthlyRealRate, 2)}`;
    monthlyRealInterestEl.classList.remove("analysis-positive", "analysis-negative");
    monthlyRealInterestEl.classList.add(monthlyRealRate > 0 ? "analysis-negative" : "analysis-positive");
  } else {
    pvNetDiffEl.textContent = formatTL(netDiff);
    realInterestLabelEl.textContent = "Aylık Gerçek Faiz";
    realInterestWrapEl.title = `Toplam ${totalMonths} ay vade üzerinden aylık bileşik gerçek faiz oranı`;
    monthlyRealInterestEl.textContent = "—";
    monthlyRealInterestEl.classList.remove("analysis-positive", "analysis-negative");
  }
}

function getFilteredRows() {
  return planRows.filter((row) => {
    if (activeFilter === "all") return true;
    return row.phase === activeFilter;
  });
}

function renderFooter(filteredRows, cashflowByMonth) {
  const sumOrgFee = filteredRows.reduce((acc, r) => acc + r.orgFeePayment, 0);
  const sumInstallments = filteredRows.reduce((acc, r) => acc + r.installmentPayment, 0);
  const sumTotalPayment = filteredRows.reduce((acc, r) => acc + r.totalMonthlyPayment, 0);
  const sumPresentValue = filteredRows.reduce((acc, r) => acc + r.presentValue, 0);

  const cfRows = filteredRows.map((r) => cashflowByMonth[r.month]).filter(Boolean);
  const sumIncome = cfRows.reduce((acc, c) => acc + c.income, 0);
  const sumExpense = cfRows.reduce((acc, c) => acc + c.expense, 0);
  const lastClosing = cfRows.length > 0 ? cfRows[cfRows.length - 1].closingCash : 0;
  const lastClosingClass = lastClosing < -0.5 ? "cf-neg" : lastClosing > 0.5 ? "cf-pos" : "";

  planTableFoot.innerHTML = `
    <tr>
      <td colspan="2">TOPLAM (${filteredRows.length} Ay)</td>
      <td class="col-num org-fee-cell">${formatTL(sumOrgFee)}</td>
      <td class="col-num">${formatTL(sumInstallments)}</td>
      <td class="col-num">—</td>
      <td class="col-num">—</td>
      <td class="col-num">${formatTL(sumTotalPayment)}</td>
      <td class="col-num">—</td>
      <td class="col-num pv-cell">${formatTL(sumPresentValue)}</td>
      <td class="col-num col-cf-start">—</td>
      <td class="col-num cf-pos">${sumIncome > 0 ? formatTL(sumIncome) : "—"}</td>
      <td class="col-num cf-neg">${sumExpense > 0 ? formatTL(sumExpense) : "—"}</td>
      <td class="col-num ${lastClosingClass}">${formatTL(lastClosing)}</td>
    </tr>
  `;
}

function getCashflowMap() {
  const map = {};
  computeCashflowSeries().forEach((c) => {
    map[c.month] = c;
  });
  return map;
}

function updateDerivedCellsInPlace() {
  const filteredRows = getFilteredRows();
  const cashflowByMonth = getCashflowMap();

  filteredRows.forEach((row) => {
    const tr = planTableBody.querySelector(`tr[data-month="${row.month}"]`);
    if (!tr) return;

    const installmentTextEl = tr.querySelector(".js-installment-text");
    const savingsValueEl = tr.querySelector(".js-savings-value");
    const savingsBarEl = tr.querySelector(".js-savings-bar");
    const savingsFillEl = tr.querySelector(".js-savings-fill");
    const remainingEl = tr.querySelector(".js-remaining-total");
    const totalPaymentEl = tr.querySelector(".js-total-payment");
    const pvEl = tr.querySelector(".js-present-value");

    const cfAbEl = tr.querySelector(".js-cf-ab");
    const cfIncEl = tr.querySelector(".js-cf-inc");
    const cfExpEl = tr.querySelector(".js-cf-exp");
    const cfAsEl = tr.querySelector(".js-cf-as");

    if (installmentTextEl) {
      installmentTextEl.textContent = row.installmentPayment > 0 ? formatTL(row.installmentPayment) : "—";
    }
    if (savingsValueEl) savingsValueEl.textContent = formatTL(row.cumulativeSavings);
    if (savingsBarEl) savingsBarEl.title = `%${row.savingsPercent.toFixed(1)}`;
    if (savingsFillEl) savingsFillEl.style.width = `${row.savingsPercent.toFixed(1)}%`;
    if (remainingEl) remainingEl.textContent = formatTL(row.remainingTotal);
    if (totalPaymentEl) totalPaymentEl.textContent = formatTL(row.totalMonthlyPayment);
    if (pvEl) pvEl.textContent = formatTL(row.presentValue);

    const cf = cashflowByMonth[row.month];
    if (cf) {
      if (cfAbEl) {
        cfAbEl.textContent = formatTL(cf.openingCash);
        cfAbEl.className = `col-num col-cf-start js-cf-ab ${cf.openingCash < -0.5 ? "cf-neg" : ""}`;
      }
      if (cfIncEl) {
        cfIncEl.textContent = cf.income > 0 ? formatTL(cf.income) : "—";
        cfIncEl.className = `col-num js-cf-inc ${cf.income > 0 ? "cf-pos" : "muted-zero"}`;
      }
      if (cfExpEl) {
        cfExpEl.textContent = cf.expense > 0 ? formatTL(cf.expense) : "—";
        cfExpEl.className = `col-num js-cf-exp ${cf.expense > 0 ? "cf-neg" : "muted-zero"}`;
      }
      if (cfAsEl) {
        cfAsEl.textContent = formatTL(cf.closingCash);
        cfAsEl.className = `col-num js-cf-as ${cf.closingCash < -0.5 ? "cf-neg" : cf.closingCash > 0.5 ? "cf-pos" : ""}`;
      }
    }
  });

  renderFooter(filteredRows, cashflowByMonth);
  renderRules();
  renderAnalysisBar();
  renderBudgetPanel();
}

function renderTable() {
  const isCustom = state.paymentMode === "custom";

  const filteredRows = getFilteredRows();
  const cashflowByMonth = getCashflowMap();
  rowCountLabel.textContent = `${filteredRows.length} ay`;
  planTableBody.innerHTML = "";

  filteredRows.forEach((row) => {
    const tr = document.createElement("tr");
    tr.dataset.month = String(row.month);
    if (row.isDeliveryMonth) tr.classList.add("delivery-row");

    const downPaymentInlineHtml =
      row.month === 1 && row.downPaymentThisMonth > 0
        ? `<span class="downpayment-inline">+ Peşinat: ${formatTL(row.downPaymentThisMonth)}</span>`
        : "";

    const deliveryTagHtml = row.isDeliveryMonth
      ? `<span class="delivery-tag">Teslimat</span>`
      : "";

    const installmentCellHtml = isCustom
      ? `<input type="number" class="installment-input" data-month="${row.month}" min="0" step="1000" value="${Math.round(row.installmentPayment)}" aria-label="${row.month}. ay taksit ödemesi" />`
      : `<span class="js-installment-text">${row.installmentPayment > 0 ? formatTL(row.installmentPayment) : "—"}</span>`;

    const shortPhaseLabel = row.phase === "tasarruf" ? "Tasarruf" : "Finansman";
    const cf = cashflowByMonth[row.month] || { openingCash: 0, income: 0, expense: 0, closingCash: 0 };
    const abClass = cf.openingCash < -0.5 ? "cf-neg" : "";
    const asClass = cf.closingCash < -0.5 ? "cf-neg" : cf.closingCash > 0.5 ? "cf-pos" : "";

    tr.innerHTML = `
      <td>
        <div class="month-cell-stack">
          <div class="month-cell">
            <span class="month-num">${row.month}. Ay</span>
            <span class="month-date">${row.paymentDateLabel}</span>
          </div>
          ${downPaymentInlineHtml}
          ${deliveryTagHtml}
        </div>
      </td>
      <td>
        <span class="phase-badge ${row.phase === "tasarruf" ? "phase-tasarruf" : "phase-finansman"}">
          ${shortPhaseLabel}
        </span>
      </td>
      <td class="col-num ${row.orgFeePayment > 0 ? "org-fee-cell" : "muted-zero"}">
        ${row.orgFeePayment > 0 ? formatTL(row.orgFeePayment) : "—"}
      </td>
      <td class="col-num ${!isCustom && row.installmentPayment <= 0 ? "muted-zero" : ""}">
        ${installmentCellHtml}
      </td>
      <td class="col-num">
        <div class="savings-cell">
          <span class="js-savings-value">${formatTL(row.cumulativeSavings)}</span>
          <div class="savings-bar js-savings-bar" title="%${row.savingsPercent.toFixed(1)}">
            <div class="savings-bar-fill js-savings-fill" style="width: ${row.savingsPercent.toFixed(1)}%"></div>
          </div>
        </div>
      </td>
      <td class="col-num js-remaining-total">${formatTL(row.remainingTotal)}</td>
      <td class="col-num total-payment-cell js-total-payment">${formatTL(row.totalMonthlyPayment)}</td>
      <td class="col-num">
        <span class="inflation-input-wrap">
          <input type="number" class="inflation-input" data-month="${row.month}" min="0" max="100" step="0.1" value="${row.inflationPct}" aria-label="${row.month}. ay enflasyon oranı" />
          <span class="inflation-pct">%</span>
        </span>
      </td>
      <td class="col-num pv-cell js-present-value" title="${row.daysFromStart} gün sonra">${formatTL(row.presentValue)}</td>
      <td class="col-num col-cf-start js-cf-ab ${abClass}">${formatTL(cf.openingCash)}</td>
      <td class="col-num js-cf-inc ${cf.income > 0 ? "cf-pos" : "muted-zero"}">${cf.income > 0 ? formatTL(cf.income) : "—"}</td>
      <td class="col-num js-cf-exp ${cf.expense > 0 ? "cf-neg" : "muted-zero"}">${cf.expense > 0 ? formatTL(cf.expense) : "—"}</td>
      <td class="col-num js-cf-as ${asClass}">${formatTL(cf.closingCash)}</td>
    `;

    planTableBody.appendChild(tr);
  });

  renderFooter(filteredRows, cashflowByMonth);
}

function syncOptionButtonsUI() {
  optionGroups.forEach((group) => {
    const groupKey = group.dataset.optionGroup;
    const currentValue = state[groupKey];
    group.querySelectorAll(".seg-btn").forEach((btn) => {
      const isActive = btn.dataset.value === currentValue;
      btn.classList.toggle("active", isActive);
      btn.setAttribute("aria-pressed", String(isActive));
    });
  });

  optimumStepWrapEl.hidden = state.paymentMode !== "optimum";
}

function recalculateAndRender() {
  orgFeeCalculatedEl.value = formatTL(getCalculatedOrgFee());
  planRows = generatePlanRows();
  renderRules();
  renderTable();
  renderAnalysisBar();
  renderBudgetPanel();
}

// ---------- Monthly Budget / Cashflow & Personal Plan Solver ----------

function escapeHtml(text) {
  const div = document.createElement("div");
  div.textContent = text;
  return div.innerHTML;
}

function isBudgetItemActiveInMonth(item, month) {
  const endMonth = item.endMonth != null ? item.endMonth : Infinity;
  if (item.scope === "all") return month >= 1 && month <= endMonth;
  if (item.scope === "from") return month >= item.month && month <= endMonth;
  return month === item.month;
}

function getScopeTagLabel(item) {
  if (item.scope === "only") return `${item.month}. Ay`;
  const start = item.scope === "all" ? 1 : item.month;
  if (item.endMonth != null) {
    return start === item.endMonth ? `${start}. Ay` : `${start}–${item.endMonth}. Ay`;
  }
  return item.scope === "all" ? "Her Ay" : `${start}. Ay+`;
}

function hasBudgetInfoEntered() {
  if ((Number(state.initialSavings) || 0) > 0) return true;
  return budgetItems.some((item) => item.type === "income" && item.amount > 0);
}

function getMonthlyIncomeExpense(month) {
  let income = 0;
  let expense = 0;
  budgetItems.forEach((item) => {
    if (!isBudgetItemActiveInMonth(item, month)) return;
    if (item.type === "income") income += item.amount;
    else expense += item.amount;
  });
  return { income, expense };
}

function computeCashflowSeries(rowsOverride = planRows) {
  const series = [];
  let openingCash = Math.max(0, Number(state.initialSavings) || 0);

  for (let i = 0; i < rowsOverride.length; i++) {
    const row = rowsOverride[i];
    const { income, expense } = getMonthlyIncomeExpense(row.month);
    const planPayment = row.totalMonthlyPayment;
    const closingCash = openingCash + income - expense - planPayment;

    const prevYieldPct =
      i > 0 && state.depositYieldEnabled && series[i - 1].closingCash > 0
        ? series[i - 1].inflationPct
        : 0;

    series.push({
      month: row.month,
      dateLabel: row.paymentDateLabel,
      inflationPct: row.inflationPct,
      openingCash,
      prevYieldPct,
      income,
      expense,
      planPayment,
      closingCash,
    });

    if (state.depositYieldEnabled && closingCash > 0) {
      openingCash = closingCash * (1 + row.inflationPct / 100);
    } else {
      openingCash = closingCash;
    }
  }

  return series;
}

function renderBudgetPanel() {
  const totalMonths = planRows.length;
  if (selectedBudgetMonth > totalMonths) selectedBudgetMonth = totalMonths;
  if (selectedBudgetMonth < 1) selectedBudgetMonth = 1;

  // Month dropdown options
  if (budgetMonthSelect.options.length !== totalMonths) {
    budgetMonthSelect.innerHTML = "";
    for (let m = 1; m <= totalMonths; m++) {
      const opt = document.createElement("option");
      opt.value = String(m);
      opt.textContent = `${m}. Ay`;
      budgetMonthSelect.appendChild(opt);
    }
  }
  budgetMonthSelect.value = String(selectedBudgetMonth);
  prevBudgetMonthBtn.disabled = selectedBudgetMonth <= 1;
  nextBudgetMonthBtn.disabled = selectedBudgetMonth >= totalMonths;

  const cashflow = computeCashflowSeries();
  const current = cashflow[selectedBudgetMonth - 1];
  if (!current) return;

  budgetMonthDateEl.textContent = `${current.month}. Ay · ${current.dateLabel}`;
  cfOpeningCashEl.textContent = formatTL(current.openingCash);
  if (current.prevYieldPct > 0) {
    cfYieldTagEl.textContent = `+%${formatNum(current.prevYieldPct, 1)} mevduat`;
    cfYieldTagEl.hidden = false;
  } else {
    cfYieldTagEl.hidden = true;
  }

  cfIncomeEl.textContent = formatTL(current.income);
  cfExpenseEl.textContent = formatTL(current.expense);
  cfPlanPaymentEl.textContent = formatTL(current.planPayment);
  cfClosingCashEl.textContent = (current.closingCash > 0 ? "+" : "") + formatTL(current.closingCash);

  const isDeficit = current.closingCash < -0.5;
  cashflowCardEl.classList.toggle("is-deficit", isDeficit);
  cfClosingCashEl.classList.toggle("cf-neg", isDeficit);
  cfClosingCashEl.classList.toggle("cf-pos", !isDeficit && current.closingCash > 0.5);

  // Deficit months across the whole plan (only show if user entered budget info)
  const showBudgetFeatures = hasBudgetInfoEntered();
  customPlanActionWrap.hidden = !showBudgetFeatures;

  const deficitMonths = cashflow.filter((c) => c.closingCash < -0.5).map((c) => c.month);
  if (showBudgetFeatures && deficitMonths.length > 0) {
    const linksHtml = deficitMonths
      .slice(0, 6)
      .map((m) => `<button type="button" class="deficit-month-link" data-jump-month="${m}">${m}. ay</button>`)
      .join(", ");
    const moreText = deficitMonths.length > 6 ? ` ve +${deficitMonths.length - 6} ay` : "";
    deficitBannerEl.innerHTML = `⚠ ${deficitMonths.length} ayda nakit açığı var: ${linksHtml}${moreText}`;
    deficitBannerEl.hidden = false;
  } else {
    deficitBannerEl.hidden = true;
  }

  // Render income & expense lists for selected month
  incomeSectionSumEl.textContent = formatTL(current.income);
  expenseSectionSumEl.textContent = formatTL(current.expense);

  const renderItemList = (listEl, type) => {
    const activeItems = budgetItems.filter(
      (item) => item.type === type && isBudgetItemActiveInMonth(item, selectedBudgetMonth)
    );
    listEl.innerHTML = "";
    if (activeItems.length === 0) {
      listEl.innerHTML = `<li class="budget-empty">Bu ay için ${type === "income" ? "gelir" : "gider"} girilmedi.</li>`;
      return;
    }

    activeItems.forEach((item) => {
      const li = document.createElement("li");
      li.className = "budget-item";
      li.innerHTML = `
        <div class="budget-item-left">
          <span class="budget-item-name" title="${escapeHtml(item.label)}">${escapeHtml(item.label)}</span>
          <span class="scope-tag">${getScopeTagLabel(item)}</span>
        </div>
        <div class="budget-item-right">
          <span>${formatTL(item.amount)}</span>
          <button type="button" class="btn-del-item" data-del-budget-id="${item.id}" title="Sil">&times;</button>
        </div>
      `;
      listEl.appendChild(li);
    });
  };

  renderItemList(incomeItemsListEl, "income");
  renderItemList(expenseItemsListEl, "expense");
}

/**
 * Verilen taksit dizisi için tüm aylarda nakit akışının >= 0 kalıp kalmadığını kontrol eder.
 */
function simulateInstallmentCashflow(installments, targetAmount, downPayment, orgFeeSchedule, timeline) {
  let openingCash = Math.max(0, Number(state.initialSavings) || 0);
  let minClosing = Infinity;

  for (let i = 0; i < installments.length; i++) {
    const month = i + 1;
    const { income, expense } = getMonthlyIncomeExpense(month);
    const downThisMonth = month === 1 ? downPayment : 0;
    const orgFeeThisMonth = orgFeeSchedule[i] || 0;
    const closing = openingCash + income - expense - downThisMonth - orgFeeThisMonth - installments[i];
    if (closing < minClosing) minClosing = closing;

    if (state.depositYieldEnabled && closing > 0) {
      openingCash = closing * (1 + timeline[i].inflationPct / 100);
    } else {
      openingCash = closing;
    }
  }

  return minClosing;
}

function hidePersonalPlanFeedback() {
  personalPlanFeedbackEl.hidden = true;
  maxTargetSuggestionEl.hidden = true;
  suggestedMaxTargetAmount = null;
}

/**
 * Verilen finansman tutarı için bütçeye ve tüm yasal kurallara uygun
 * en düşük bugünkü değerli (Peşinat + Vade + Taksit) planını arar.
 * earlyExit=true iken ilk geçerli çözüm bulunduğunda hemen döner (ikili arama hızı için).
 */
function findFeasiblePersonalPlan(targetAmount, deliveryMonth, fullTimeline, earlyExit = false) {
  if (targetAmount <= 0) return null;

  const orgFeeRate = Math.max(0, Number(state.orgFeeRate) || 0);
  const orgFee = targetAmount * (orgFeeRate / 100);
  const step = Math.max(1, Math.floor(Number(state.optimumStep) || 1000));
  const k = Math.max(1, deliveryMonth - 1);

  const month1Budget = getMonthlyIncomeExpense(1);
  const month1OrgFee = getOrgFeeSchedule(orgFee, deliveryMonth, state.orgFeeMode)[0] || 0;
  const maxMonth1CashForDown = Math.max(
    0,
    Math.max(0, Number(state.initialSavings) || 0) + month1Budget.income - month1Budget.expense - month1OrgFee
  );

  const downCandidateSet = new Set([0]);
  const currentDown = Math.min(targetAmount, Math.max(0, Number(state.downPayment) || 0));
  if (!earlyExit && currentDown <= maxMonth1CashForDown + step) {
    downCandidateSet.add(step > 1 ? Math.floor(currentDown / step) * step : currentDown);
  }

  for (let pct = 5; pct <= 40; pct += 5) {
    const rawVal = (targetAmount * pct) / 100;
    const val = step > 1 ? Math.floor(rawVal / step) * step : Math.round(rawVal);
    if (val >= 0 && val <= maxMonth1CashForDown + step) downCandidateSet.add(val);
  }
  if (maxMonth1CashForDown > 0) {
    const maxReasonableDown = Math.min(targetAmount * 0.45, maxMonth1CashForDown);
    const steppedCap = Math.min(targetAmount, Math.floor(maxReasonableDown / step) * step);
    if (steppedCap > 0) downCandidateSet.add(steppedCap);
  }
  // earlyExit modunda en yüksek peşinat + en uzun vadeleri önce denemek çok daha hızlı sonuç verir
  const downCandidates = Array.from(downCandidateSet)
    .filter((v) => v >= 0 && v <= targetAmount)
    .sort((a, b) => (earlyExit ? b - a : a - b));

  const tryPlanForConfig = (candDown, candMonths) => {
    const R = Math.max(0, targetAmount - candDown);
    const d = Math.max(1, Math.min(candMonths, deliveryMonth));
    const mAfter = candMonths - d;
    const timeline = fullTimeline.slice(0, candMonths);
    const orgFeeSchedule = getOrgFeeSchedule(orgFee, candMonths, state.orgFeeMode);
    const sMin45 = Math.max(0, MIN_SAVINGS_RATIO_AT_DELIVERY * targetAmount - candDown);

    let fixedPv = candDown;
    for (let i = 0; i < candMonths; i++) {
      fixedPv += (orgFeeSchedule[i] || 0) / timeline[i].discountFactor;
    }

    if (R === 0) {
      const zeroSched = new Array(candMonths).fill(0);
      const minCash = simulateInstallmentCashflow(zeroSched, targetAmount, candDown, orgFeeSchedule, timeline);
      if (minCash < -1) return null;
      return { totalPv: fixedPv, downPayment: candDown, totalMonths: candMonths, sched: zeroSched };
    }

    let LMin = R / (MAX_INSTALLMENT_RATIO * candMonths);
    let LMax = R / candMonths;
    if (mAfter > 0) {
      LMin = Math.max(LMin, sMin45 / (MAX_INSTALLMENT_RATIO * d));
      LMax = Math.min(LMax, (R - sMin45) / mAfter);
    }
    if (LMin > LMax + 1e-5) return null;

    const lCandidates = [];
    const qMin = Math.max(1, Math.ceil((LMin - 1e-9) / step));
    const qMax = Math.floor((LMax + 1e-9) / step);
    if (qMin <= qMax) {
      const maxPts = earlyExit ? 12 : 40;
      const stride = qMax - qMin > maxPts ? Math.ceil((qMax - qMin) / maxPts) : 1;
      for (let q = qMin; q <= qMax; q += stride) lCandidates.push(q * step);
      if (lCandidates[lCandidates.length - 1] !== qMax * step) lCandidates.push(qMax * step);
    } else {
      const pts = earlyExit ? 8 : 16;
      for (let idx = 0; idx <= pts; idx++) {
        lCandidates.push(LMin + ((LMax - LMin) * idx) / pts);
      }
    }

    const remainder = step > 1 ? R % step : 0;
    const RGrid = R - remainder;

    let bestForConfig = null;

    for (let cIdx = 0; cIdx < lCandidates.length; cIdx++) {
      const L = lCandidates[cIdx];
      const cap = MAX_INSTALLMENT_RATIO * L;
      const sLowRaw = mAfter > 0 ? Math.max(sMin45, d * L, RGrid - MAX_INSTALLMENT_RATIO * mAfter * L) : RGrid;
      const sHighRaw = mAfter > 0 ? Math.min(MAX_INSTALLMENT_RATIO * d * L, RGrid - mAfter * L) : RGrid;
      const sLow = step > 1 ? Math.ceil((sLowRaw - 1e-9) / step) * step : sLowRaw;
      const sHigh = step > 1 ? Math.floor((sHighRaw + 1e-9) / step) * step : sHighRaw;
      if (sLow > sHigh + 1e-5) continue;

      const sched = new Array(candMonths).fill(L);
      fillBackLoaded(sched, 0, d, sLow, L);
      if (mAfter > 0) {
        fillBackLoaded(sched, d, candMonths, RGrid - sLow, L);
      }

      // Nakit açığı olan aylardan fazlasını adım boyutunun katlarıyla sonraki müsait aylara kaydır
      for (let pass = 0; pass < 3; pass++) {
        let opening = Math.max(0, Number(state.initialSavings) || 0);
        let overflow = 0;

        for (let i = 0; i < candMonths; i++) {
          const month = i + 1;
          const { income, expense } = getMonthlyIncomeExpense(month);
          const fixedOut = (month === 1 ? candDown : 0) + (orgFeeSchedule[i] || 0);
          const avail = opening + income - expense - fixedOut;
          const availStepped = step > 1 ? Math.floor((avail + 1e-9) / step) * step : avail;

          if (overflow > 1e-6) {
            const roomByCap = Math.max(0, cap - sched[i]);
            const roomByCash = Math.max(0, availStepped - sched[i]);
            const rawAdd = Math.min(overflow, roomByCap, roomByCash);
            const add = step > 1 ? Math.floor((rawAdd + 1e-9) / step) * step : rawAdd;
            sched[i] += add;
            overflow -= add;
          }

          if (sched[i] > avail + 1e-6) {
            const targetVal = Math.max(L, availStepped);
            const rawCut = Math.min(sched[i] - L, Math.max(0, sched[i] - targetVal));
            const cut = step > 1 ? Math.ceil((rawCut - 1e-9) / step) * step : rawCut;
            const actualCut = Math.min(sched[i] - L, cut);
            if (actualCut > 0) {
              sched[i] -= actualCut;
              overflow += actualCut;
            }
          }

          const closing = avail - sched[i];
          opening = state.depositYieldEnabled && closing > 0
            ? closing * (1 + timeline[i].inflationPct / 100)
            : closing;
        }

        if (overflow > 1e-3) {
          for (let i = candMonths - 1; i >= 0 && overflow > 1e-3; i--) {
            const rawAdd = Math.min(overflow, Math.max(0, cap - sched[i]));
            const add = step > 1 ? Math.floor((rawAdd + 1e-9) / step) * step : rawAdd;
            sched[i] += add;
            overflow -= add;
          }
        }
      }

      // R adım boyutunun tam katı değilse (örn. 820.500 TL) artığı son uygun aya ekle
      if (remainder > 0) {
        for (let i = candMonths - 1; i >= 0; i--) {
          if (sched[i] + remainder <= cap + 1e-6) {
            sched[i] += remainder;
            break;
          }
        }
      }

      const totalSum = sched.reduce((a, b) => a + b, 0);
      const sumD = sched.slice(0, d).reduce((a, b) => a + b, 0);
      const minI = Math.min(...sched);
      const maxI = Math.max(...sched);
      const minCash = simulateInstallmentCashflow(sched, targetAmount, candDown, orgFeeSchedule, timeline);

      if (Math.abs(totalSum - R) > 2) continue;
      if (candDown + sumD + 1 < MIN_SAVINGS_RATIO_AT_DELIVERY * targetAmount) continue;
      if (minI <= 0 || maxI > MAX_INSTALLMENT_RATIO * minI + 1) continue;
      if (minCash < -1) continue;

      let instPv = 0;
      for (let i = 0; i < candMonths; i++) {
        instPv += sched[i] / timeline[i].discountFactor;
      }
      const totalPv = fixedPv + instPv;

      const found = { totalPv, downPayment: candDown, totalMonths: candMonths, sched };
      if (earlyExit) return found;

      if (!bestForConfig || totalPv < bestForConfig.totalPv) {
        bestForConfig = found;
      }
    }

    return bestForConfig;
  };

  let bestGlobal = null;

  for (let di = 0; di < downCandidates.length; di++) {
    const candDown = downCandidates[di];
    const downRatio = targetAmount > 0 ? candDown / targetAmount : 0;
    const bonusMonths = downRatio / REF_MONTHLY_SAVINGS_RATIO;
    const maxAllowedTerm = Math.min(120, Math.floor((k + bonusMonths) / MIN_SAVINGS_TERM_RATIO + 1e-9));
    if (maxAllowedTerm < deliveryMonth) continue;

    if (earlyExit) {
      // En uzun vadeden geriye doğru dene (en yüksek ödeme kapasitesi)
      for (let candMonths = maxAllowedTerm; candMonths >= deliveryMonth; candMonths--) {
        const res = tryPlanForConfig(candDown, candMonths);
        if (res) return res;
      }
    } else {
      for (let candMonths = deliveryMonth; candMonths <= maxAllowedTerm; candMonths++) {
        const res = tryPlanForConfig(candDown, candMonths);
        if (res && (!bestGlobal || res.totalPv < bestGlobal.totalPv)) {
          bestGlobal = res;
        }
      }
    }
  }

  return bestGlobal;
}

/**
 * Mevcut bütçe ve teslimat şartlarıyla alınabilecek en yüksek finansman tutarını
 * ikili arama (binary search) ile 10.000 TL hassasiyetinde hesaplar.
 */
function findMaxAffordableTargetAmount(deliveryMonth, fullTimeline) {
  const k = Math.max(1, deliveryMonth - 1);
  const maxTermForSearch = Math.min(
    fullTimeline.length,
    Math.max(deliveryMonth, Math.floor((k + 0.45 / REF_MONTHLY_SAVINGS_RATIO) / MIN_SAVINGS_TERM_RATIO + 1e-9))
  );
  // Üst sınır: izin verilen azami vade boyunca hiç taksit ödenmeden birikebilecek toplam nakit
  let maxAccumulatedCash = Math.max(0, Number(state.initialSavings) || 0);
  for (let i = 0; i < maxTermForSearch; i++) {
    const { income, expense } = getMonthlyIncomeExpense(i + 1);
    maxAccumulatedCash += Math.max(0, income - expense);
    if (state.depositYieldEnabled && maxAccumulatedCash > 0) {
      maxAccumulatedCash *= 1 + fullTimeline[i].inflationPct / 100;
    }
  }

  const unit = 10000;
  let lo = 0;
  let hi = Math.floor(maxAccumulatedCash / unit);
  if (hi <= 0) return 0;

  let bestUnits = 0;
  while (lo <= hi) {
    const mid = Math.floor((lo + hi) / 2);
    if (mid === 0) {
      lo = 1;
      continue;
    }
    const candTarget = mid * unit;
    const feasible = findFeasiblePersonalPlan(candTarget, deliveryMonth, fullTimeline, true);
    if (feasible) {
      bestUnits = mid;
      lo = mid + 1;
    } else {
      hi = mid - 1;
    }
  }

  return bestUnits * unit;
}

/**
 * Kullanıcının nakit akışı + yasal kurallara göre kişiye özel plan oluşturur.
 * Peşinat ve Toplam Vade değerlerini optimize eder; ayrıca mevcut şartlarda
 * alınabilecek en yüksek finansman tutarını hesaplayıp önerir.
 */
function buildPersonalizedPlan() {
  const targetAmount = Math.max(0, Number(state.targetAmount) || 0);
  const deliveryMonth = Math.max(7, Math.min(120, Math.floor(Number(state.deliveryMonth) || 7)));
  const orgFee = getCalculatedOrgFee();
  const k = Math.max(1, deliveryMonth - 1);

  // Maksimum vade (120 ay) boyunca tüm takvim ve enflasyon faktörlerini güvenli şekilde hazırla
  const fullTimeline = buildTimeline(120, state.startDate, state.paymentDay);

  const bestGlobal = findFeasiblePersonalPlan(targetAmount, deliveryMonth, fullTimeline, false);
  const maxAffordable = findMaxAffordableTargetAmount(deliveryMonth, fullTimeline);

  if (bestGlobal) {
    state.downPayment = bestGlobal.downPayment;
    state.totalMonths = bestGlobal.totalMonths;
    state.deliveryMonth = deliveryMonth;
    inputs.downPayment.value = state.downPayment;
    inputs.totalMonths.value = state.totalMonths;
    inputs.deliveryMonth.value = state.deliveryMonth;

    customInstallments = bestGlobal.sched.map((v) => Math.round(v));
    state.paymentMode = "custom";
    syncOptionButtonsUI();
    recalculateAndRender();
    personalPlanFeedbackEl.textContent = `Bütçenize ve kurallara uygun plan hazırlandı: Peşinat ${formatTL(state.downPayment)}, Vade ${state.totalMonths} Ay.`;
    personalPlanFeedbackEl.className = "plan-feedback ok";
    personalPlanFeedbackEl.hidden = false;
  } else {
    // Tam uyumlu plan bulunamadıysa: mevcut peşinat ve izin verilen en uzun vade ile en yakın ödenebilir dağılımı oluştur
    const fallbackDown = Math.min(targetAmount, Math.max(0, Number(state.downPayment) || 0));
    const fallbackBonus = targetAmount > 0 ? (fallbackDown / targetAmount) / REF_MONTHLY_SAVINGS_RATIO : 0;
    const fallbackMonths = Math.max(
      deliveryMonth,
      Math.min(120, Math.floor((k + fallbackBonus) / MIN_SAVINGS_TERM_RATIO + 1e-9))
    );
    const timeline = fullTimeline.slice(0, fallbackMonths);
    const orgFeeSchedule = getOrgFeeSchedule(orgFee, fallbackMonths, state.orgFeeMode);
    const bestEffort = new Array(fallbackMonths).fill(0);
    let remaining = Math.max(0, targetAmount - fallbackDown);
    let opening = Math.max(0, Number(state.initialSavings) || 0);

    const step = Math.max(1, Math.floor(Number(state.optimumStep) || 1000));
    for (let i = 0; i < fallbackMonths; i++) {
      const month = i + 1;
      const { income, expense } = getMonthlyIncomeExpense(month);
      const fixedOut = (month === 1 ? fallbackDown : 0) + (orgFeeSchedule[i] || 0);
      const avail = Math.max(0, opening + income - expense - fixedOut);
      const monthsLeft = fallbackMonths - i;
      const fairShare = remaining / monthsLeft;
      const rawPay = i === fallbackMonths - 1 ? remaining : Math.min(remaining, Math.max(0, Math.min(avail, fairShare)));
      const pay = i === fallbackMonths - 1
        ? Math.round(remaining)
        : step > 1
          ? Math.floor(rawPay / step) * step
          : Math.round(rawPay);
      bestEffort[i] = pay;
      remaining = Math.max(0, remaining - bestEffort[i]);

      const closing = opening + income - expense - fixedOut - bestEffort[i];
      opening = state.depositYieldEnabled && closing > 0
        ? closing * (1 + timeline[i].inflationPct / 100)
        : closing;
    }

    state.totalMonths = fallbackMonths;
    inputs.totalMonths.value = state.totalMonths;
    customInstallments = bestEffort;
    state.paymentMode = "custom";
    syncOptionButtonsUI();
    recalculateAndRender();
    personalPlanFeedbackEl.textContent =
      `Mevcut bütçe ile tüm yasal kurallar aynı anda sağlanamadı; ${fallbackMonths} ay vade ile en yakın ödenebilir plan yüklendi.`;
    personalPlanFeedbackEl.className = "plan-feedback warn";
    personalPlanFeedbackEl.hidden = false;
  }

  // Mevcut şartlarda alınabilecek en yüksek finansman tutarı önerisi
  if (maxAffordable > 0 && maxAffordable !== targetAmount) {
    suggestedMaxTargetAmount = maxAffordable;
    maxTargetSuggestionTextEl.innerHTML = `En yüksek alınabilir finansman: <strong>${formatTL(maxAffordable)}</strong>`;
    maxTargetSuggestionEl.hidden = false;
  } else {
    suggestedMaxTargetAmount = null;
    maxTargetSuggestionEl.hidden = true;
  }
}

// ---------- JSON Export / Import ----------

function triggerFileDownload(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function exportProjectJson() {
  const payload = {
    version: 2,
    exportedAt: new Date().toISOString(),
    state: { ...state },
    customInstallments: [...customInstallments],
    monthlyInflationOverrides: { ...monthlyInflationOverrides },
    budgetItems: budgetItems.map((item) => ({ ...item })),
    calculatedRows: planRows.map((r) => ({
      month: r.month,
      date: r.paymentDateLabel,
      phase: r.phaseLabel,
      isDeliveryMonth: r.isDeliveryMonth,
      downPayment: Math.round(r.downPaymentThisMonth),
      orgFee: Math.round(r.orgFeePayment),
      installment: Math.round(r.installmentPayment),
      cumulativeSavings: Math.round(r.cumulativeSavings),
      remainingTotal: Math.round(r.remainingTotal),
      totalMonthlyPayment: Math.round(r.totalMonthlyPayment),
      inflationPct: r.inflationPct,
      presentValue: Math.round(r.presentValue),
    })),
  };

  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: "application/json;charset=utf-8;",
  });
  triggerFileDownload(blob, `tasarrufplan-veri-${state.startDate || getTodayIsoDate()}.json`);
}

function importProjectJsonFile(file) {
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(String(reader.result || ""));
      if (!parsed || typeof parsed !== "object" || !parsed.state) {
        throw new Error("Geçersiz dosya formatı");
      }

      const incoming = parsed.state;
      state = {
        targetAmount: Math.max(0, Number(incoming.targetAmount) || 0),
        downPayment: Math.max(0, Number(incoming.downPayment) || 0),
        orgFeeRate: Math.max(0, Number(incoming.orgFeeRate) || 0),
        totalMonths: Math.max(1, Math.min(120, Math.floor(Number(incoming.totalMonths) || 1))),
        deliveryMonth: Math.max(1, Math.min(120, Math.floor(Number(incoming.deliveryMonth) || 7))),
        startDate: typeof incoming.startDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(incoming.startDate)
          ? incoming.startDate
          : getTodayIsoDate(),
        paymentDay: Math.max(1, Math.min(31, Math.floor(Number(incoming.paymentDay) || parseIsoDate(incoming.startDate).getUTCDate()))),
        defaultInflation: Math.max(0, Number(incoming.defaultInflation) || 0),
        orgFeeMode: ["single", "two", "half_plus_four"].includes(incoming.orgFeeMode)
          ? incoming.orgFeeMode
          : "half_plus_four",
        orgFeeExtraInstallments: Math.max(1, Math.min(24, Math.floor(Number(incoming.orgFeeExtraInstallments) || 4))),
        paymentMode: ["fixed", "optimum", "custom"].includes(incoming.paymentMode)
          ? incoming.paymentMode
          : "fixed",
        optimumStep: Math.max(1, Math.floor(Number(incoming.optimumStep) || 1000)),
        initialSavings: Math.max(0, Number(incoming.initialSavings) || 0),
        depositYieldEnabled: Boolean(incoming.depositYieldEnabled),
      };

      customInstallments = Array.isArray(parsed.customInstallments)
        ? parsed.customInstallments.map((v) => Math.max(0, Number(v) || 0))
        : [];

      monthlyInflationOverrides =
        parsed.monthlyInflationOverrides && typeof parsed.monthlyInflationOverrides === "object"
          ? { ...parsed.monthlyInflationOverrides }
          : {};

      budgetItems = Array.isArray(parsed.budgetItems)
        ? parsed.budgetItems
            .filter((item) => item && (item.type === "income" || item.type === "expense"))
            .map((item, idx) => ({
              id: String(item.id || `imp-${idx}`),
              type: item.type,
              label: String(item.label || "Kalem"),
              amount: Math.max(0, Number(item.amount) || 0),
              scope: ["all", "from", "only"].includes(item.scope) ? item.scope : "all",
              month: Math.max(1, Math.floor(Number(item.month) || 1)),
              endMonth: item.endMonth != null ? Math.max(1, Math.floor(Number(item.endMonth))) : null,
            }))
        : [];

      Object.entries(inputs).forEach(([key, inputEl]) => {
        inputEl.value = state[key];
      });
      optimumStepInputEl.value = state.optimumStep;
      orgFeeInstallmentsInputEl.value = state.orgFeeExtraInstallments;
      initialSavingsInput.value = state.initialSavings;
      depositYieldCheckbox.checked = state.depositYieldEnabled;
      hidePersonalPlanFeedback();

      syncOptionButtonsUI();
      recalculateAndRender();
    } catch {
      alert("Dosya okunamadı. Lütfen geçerli bir TasarrufPlan JSON dosyası seçin.");
    }
  };
  reader.readAsText(file, "utf-8");
}

// ---------- Clean Payment Plan Export (Modal + PDF + Excel) ----------

function getCleanExportSummaryText() {
  const deliveryInfo = getDeliveryInfo();
  const orgFee = getCalculatedOrgFee();
  const parts = [
    `Finansman: ${formatTL(state.targetAmount)}`,
    state.downPayment > 0 ? `Peşinat: ${formatTL(state.downPayment)}` : null,
    `Org. Ücreti: ${formatTL(orgFee)} (%${formatNum(state.orgFeeRate, 1)})`,
    `Vade: ${state.totalMonths} Ay`,
    `Teslimat: ${state.deliveryMonth}. Ay (${deliveryInfo.dateLabel})`,
  ].filter(Boolean);
  return parts.join("  ·  ");
}

function getCleanMonthLabel(row) {
  let label = `${row.month}. Ay (${row.paymentDateLabel})`;
  if (row.month === 1 && row.downPaymentThisMonth > 0) {
    label += ` + Peşinat: ${formatTL(row.downPaymentThisMonth)}`;
  }
  if (row.isDeliveryMonth) {
    label += " [Teslimat]";
  }
  return label;
}

function openExportModal() {
  exportModalMeta.textContent = getCleanExportSummaryText();
  exportTableBody.innerHTML = "";

  planRows.forEach((row) => {
    const tr = document.createElement("tr");
    if (row.isDeliveryMonth) tr.classList.add("delivery-row");

    const downPaymentInlineHtml =
      row.month === 1 && row.downPaymentThisMonth > 0
        ? `<span class="downpayment-inline">+ Peşinat: ${formatTL(row.downPaymentThisMonth)}</span>`
        : "";
    const deliveryTagHtml = row.isDeliveryMonth ? `<span class="delivery-tag">Teslimat</span>` : "";

    tr.innerHTML = `
      <td>
        <div class="month-cell">
          <span class="month-num">${row.month}. Ay</span>
          <span class="month-date">${row.paymentDateLabel}</span>
          ${downPaymentInlineHtml}
          ${deliveryTagHtml}
        </div>
      </td>
      <td>
        <span class="phase-badge ${row.phase === "tasarruf" ? "phase-tasarruf" : "phase-finansman"}">
          ${row.phaseLabel}
        </span>
      </td>
      <td class="col-num ${row.orgFeePayment > 0 ? "org-fee-cell" : "muted-zero"}">
        ${row.orgFeePayment > 0 ? formatTL(row.orgFeePayment) : "—"}
      </td>
      <td class="col-num">${row.installmentPayment > 0 ? formatTL(row.installmentPayment) : "—"}</td>
      <td class="col-num">${formatTL(row.cumulativeSavings)}</td>
    `;
    exportTableBody.appendChild(tr);
  });

  const sumOrgFee = planRows.reduce((acc, r) => acc + r.orgFeePayment, 0);
  const sumInstallments = planRows.reduce((acc, r) => acc + r.installmentPayment, 0);
  const finalSavings = planRows.length > 0 ? planRows[planRows.length - 1].cumulativeSavings : 0;

  exportTableFoot.innerHTML = `
    <tr>
      <td colspan="2">TOPLAM (${planRows.length} Ay)</td>
      <td class="col-num org-fee-cell">${formatTL(sumOrgFee)}</td>
      <td class="col-num">${formatTL(sumInstallments)}</td>
      <td class="col-num">${formatTL(finalSavings)}</td>
    </tr>
  `;

  exportModal.hidden = false;
}

function closeExportModal() {
  exportModal.hidden = true;
}

function downloadCleanPlanExcel() {
  const summaryText = getCleanExportSummaryText();
  const sumOrgFee = planRows.reduce((acc, r) => acc + r.orgFeePayment, 0);
  const sumInstallments = planRows.reduce((acc, r) => acc + r.installmentPayment, 0);
  const finalSavings = planRows.length > 0 ? planRows[planRows.length - 1].cumulativeSavings : 0;

  const rowsHtml = planRows
    .map(
      (row) => `
      <tr>
        <td>${getCleanMonthLabel(row)}</td>
        <td>${row.phaseLabel}</td>
        <td style="mso-number-format:'#,##0'; text-align:right;">${Math.round(row.orgFeePayment)}</td>
        <td style="mso-number-format:'#,##0'; text-align:right;">${Math.round(row.installmentPayment)}</td>
        <td style="mso-number-format:'#,##0'; text-align:right;">${Math.round(row.cumulativeSavings)}</td>
      </tr>`
    )
    .join("");

  const excelHtml = `
    <html xmlns:o="urn:schemas-microsoft-com:office:office"
          xmlns:x="urn:schemas-microsoft-com:office:excel"
          xmlns="http://www.w3.org/TR/REC-html40">
    <head>
      <meta charset="UTF-8" />
      <style>
        table { border-collapse: collapse; font-family: Calibri, Arial, sans-serif; font-size: 11pt; }
        th, td { border: 1px solid #cbd5e1; padding: 6px 10px; }
        th { background-color: #0f766e; color: #ffffff; font-weight: bold; }
        .meta { border: none; font-size: 10pt; color: #334155; padding: 4px 0 10px; }
        .title { border: none; font-size: 14pt; font-weight: bold; color: #0f172a; padding: 4px 0; }
        .total td { background-color: #f1f5f9; font-weight: bold; }
      </style>
    </head>
    <body>
      <table>
        <tr><td colspan="5" class="title">Ödeme Planı</td></tr>
        <tr><td colspan="5" class="meta">${summaryText}</td></tr>
        <thead>
          <tr>
            <th>Ay No / Tarih</th>
            <th>Dönem</th>
            <th>Organizasyon Ücreti (TL)</th>
            <th>Taksit Ödemesi (TL)</th>
            <th>Birikim Miktarı (TL)</th>
          </tr>
        </thead>
        <tbody>${rowsHtml}</tbody>
        <tfoot>
          <tr class="total">
            <td colspan="2">TOPLAM (${planRows.length} Ay)</td>
            <td style="mso-number-format:'#,##0'; text-align:right;">${Math.round(sumOrgFee)}</td>
            <td style="mso-number-format:'#,##0'; text-align:right;">${Math.round(sumInstallments)}</td>
            <td style="mso-number-format:'#,##0'; text-align:right;">${Math.round(finalSavings)}</td>
          </tr>
        </tfoot>
      </table>
    </body>
    </html>
  `;

  const blob = new Blob(["\uFEFF" + excelHtml], {
    type: "application/vnd.ms-excel;charset=utf-8;",
  });
  triggerFileDownload(blob, `odeme-plani-${state.startDate || getTodayIsoDate()}.xls`);
}

function printCleanPlanPdf() {
  const summaryText = getCleanExportSummaryText();
  const sumOrgFee = planRows.reduce((acc, r) => acc + r.orgFeePayment, 0);
  const sumInstallments = planRows.reduce((acc, r) => acc + r.installmentPayment, 0);
  const finalSavings = planRows.length > 0 ? planRows[planRows.length - 1].cumulativeSavings : 0;

  const rowsHtml = planRows
    .map(
      (row) => `
      <tr class="${row.isDeliveryMonth ? "delivery-print-row" : ""}">
        <td>${getCleanMonthLabel(row)}</td>
        <td>${row.phaseLabel}</td>
        <td class="num">${row.orgFeePayment > 0 ? formatTL(row.orgFeePayment) : "—"}</td>
        <td class="num">${row.installmentPayment > 0 ? formatTL(row.installmentPayment) : "—"}</td>
        <td class="num">${formatTL(row.cumulativeSavings)}</td>
      </tr>`
    )
    .join("");

  printAreaEl.innerHTML = `
    <div class="print-header">
      <h1>Ödeme Planı</h1>
      <p class="print-meta">${summaryText}</p>
    </div>
    <table class="print-table">
      <thead>
        <tr>
          <th>Ay No / Tarih</th>
          <th>Dönem</th>
          <th class="num">Organizasyon Ücreti</th>
          <th class="num">Taksit Ödemesi</th>
          <th class="num">Birikim Miktarı</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
      <tfoot>
        <tr>
          <td colspan="2">TOPLAM (${planRows.length} Ay)</td>
          <td class="num">${formatTL(sumOrgFee)}</td>
          <td class="num">${formatTL(sumInstallments)}</td>
          <td class="num">${formatTL(finalSavings)}</td>
        </tr>
      </tfoot>
    </table>
  `;

  window.print();
}

// Event Listeners
exportJsonBtn.addEventListener("click", exportProjectJson);

importJsonBtn.addEventListener("click", () => {
  importJsonInput.value = "";
  importJsonInput.click();
});

importJsonInput.addEventListener("change", (e) => {
  const file = e.target.files && e.target.files[0];
  if (file) importProjectJsonFile(file);
});

generatePlanBtn.addEventListener("click", openExportModal);
closeExportModalBtn.addEventListener("click", closeExportModal);
downloadExcelBtn.addEventListener("click", downloadCleanPlanExcel);
downloadPdfBtn.addEventListener("click", printCleanPlanPdf);

exportModal.addEventListener("click", (e) => {
  if (e.target === exportModal) closeExportModal();
});

document.addEventListener("keydown", (e) => {
  if (e.key === "Escape" && !exportModal.hidden) {
    closeExportModal();
  }
});

themeToggleBtn.addEventListener("click", () => {
  const current = document.documentElement.getAttribute("data-theme");
  applyTheme(current === "dark" ? "light" : "dark");
});

function syncStateFromParamInputs(resetInflationOverrides = false) {
  const prevDefaultInflation = state.defaultInflation;
  state.targetAmount = Math.max(0, Number(inputs.targetAmount.value) || 0);
  state.downPayment = Math.max(0, Number(inputs.downPayment.value) || 0);
  state.orgFeeRate = Math.max(0, Number(inputs.orgFeeRate.value) || 0);
  state.totalMonths = Math.max(1, Math.min(120, Math.floor(Number(inputs.totalMonths.value) || 1)));
  state.deliveryMonth = Math.max(1, Math.min(120, Math.floor(Number(inputs.deliveryMonth.value) || 1)));
  state.startDate = inputs.startDate.value || getTodayIsoDate();
  state.paymentDay = Math.max(1, Math.min(31, Math.floor(Number(inputs.paymentDay.value) || 1)));
  state.defaultInflation = Math.max(0, Number(inputs.defaultInflation.value) || 0);
  state.orgFeeExtraInstallments = Math.max(1, Math.min(24, Math.floor(Number(orgFeeInstallmentsInputEl.value) || 1)));
  state.optimumStep = Math.max(1, Math.floor(Number(optimumStepInputEl.value) || 1));

  if (resetInflationOverrides || state.defaultInflation !== prevDefaultInflation) {
    monthlyInflationOverrides = {};
  }
}

planForm.addEventListener("submit", (e) => {
  e.preventDefault();
  syncStateFromParamInputs(false);
  hidePersonalPlanFeedback();
  recalculateAndRender();
});

Object.entries(inputs).forEach(([key, inputEl]) => {
  const handleParamChange = () => {
    syncStateFromParamInputs(key === "defaultInflation");
    hidePersonalPlanFeedback();
    recalculateAndRender();
  };
  inputEl.addEventListener("input", handleParamChange);
  inputEl.addEventListener("change", handleParamChange);
});

const handleOrgFeeInstallmentsChange = () => {
  state.orgFeeExtraInstallments = Math.max(1, Math.min(24, Math.floor(Number(orgFeeInstallmentsInputEl.value) || 1)));
  state.orgFeeMode = "half_plus_four";
  syncOptionButtonsUI();
  hidePersonalPlanFeedback();
  recalculateAndRender();
};

orgFeeInstallmentsInputEl.addEventListener("input", handleOrgFeeInstallmentsChange);
orgFeeInstallmentsInputEl.addEventListener("change", handleOrgFeeInstallmentsChange);
orgFeeInstallmentsInputEl.addEventListener("focus", () => {
  if (state.orgFeeMode !== "half_plus_four") {
    state.orgFeeMode = "half_plus_four";
    syncOptionButtonsUI();
    hidePersonalPlanFeedback();
    recalculateAndRender();
  }
});

optimumStepInputEl.addEventListener("input", () => {
  state.optimumStep = Math.max(1, Math.floor(Number(optimumStepInputEl.value) || 1));
  if (state.paymentMode === "optimum") {
    recalculateAndRender();
  }
});

optionGroups.forEach((group) => {
  const groupKey = group.dataset.optionGroup;
  group.addEventListener("click", (e) => {
    const btn = e.target.closest(".seg-btn");
    if (!btn) return;

    const newValue = btn.dataset.value;
    if (state[groupKey] === newValue) return;

    if (groupKey === "paymentMode" && newValue === "custom") {
      customInstallments = planRows.map((r) => Math.round(r.installmentPayment));
    }

    state[groupKey] = newValue;
    syncOptionButtonsUI();
    recalculateAndRender();
  });
});

// Tablo içi düzenlemeler: Özel modda taksitler ve her modda aylık enflasyon (sonraki tüm aylara yansır)
planTableBody.addEventListener("input", (e) => {
  const installmentInput = e.target.closest(".installment-input");
  if (installmentInput && state.paymentMode === "custom") {
    const month = Number(installmentInput.dataset.month);
    if (!month || month < 1) return;

    const val = Math.max(0, Number(installmentInput.value) || 0);
    for (let i = month - 1; i < planRows.length; i++) {
      customInstallments[i] = val;
    }

    // Sonraki satırların input değerlerini odak kaybı olmadan güncelle
    planTableBody.querySelectorAll(".installment-input").forEach((el) => {
      if (Number(el.dataset.month) > month) {
        el.value = String(val);
      }
    });

    hidePersonalPlanFeedback();
    planRows = generatePlanRows();
    updateDerivedCellsInPlace();
    return;
  }

  const inflationInput = e.target.closest(".inflation-input");
  if (inflationInput) {
    const month = Number(inflationInput.dataset.month);
    if (!month || month < 1) return;

    const val = Math.max(0, Number(inflationInput.value) || 0);
    for (let m = month; m <= planRows.length; m++) {
      monthlyInflationOverrides[m] = val;
    }

    // Sonraki satırların enflasyon input değerlerini odak kaybı olmadan güncelle
    planTableBody.querySelectorAll(".inflation-input").forEach((el) => {
      if (Number(el.dataset.month) > month) {
        el.value = String(val);
      }
    });

    planRows = generatePlanRows();
    updateDerivedCellsInPlace();
  }
});

// Budget Panel Event Listeners
prevBudgetMonthBtn.addEventListener("click", () => {
  if (selectedBudgetMonth > 1) {
    selectedBudgetMonth -= 1;
    renderBudgetPanel();
  }
});

nextBudgetMonthBtn.addEventListener("click", () => {
  if (selectedBudgetMonth < planRows.length) {
    selectedBudgetMonth += 1;
    renderBudgetPanel();
  }
});

budgetMonthSelect.addEventListener("change", () => {
  selectedBudgetMonth = Number(budgetMonthSelect.value) || 1;
  renderBudgetPanel();
});

initialSavingsInput.addEventListener("input", () => {
  state.initialSavings = Math.max(0, Number(initialSavingsInput.value) || 0);
  hidePersonalPlanFeedback();
  updateDerivedCellsInPlace();
});

depositYieldCheckbox.addEventListener("change", () => {
  state.depositYieldEnabled = depositYieldCheckbox.checked;
  hidePersonalPlanFeedback();
  updateDerivedCellsInPlace();
});

addIncomeForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const label = incomeLabelInput.value.trim();
  const amount = Number(incomeAmountInput.value);
  const scope = incomeScopeInput.value;
  if (!label || !amount || amount <= 0) return;

  budgetItems.push({
    id: `inc-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: "income",
    label,
    amount,
    scope,
    month: selectedBudgetMonth,
    endMonth: null,
  });

  incomeLabelInput.value = "";
  incomeAmountInput.value = "";
  hidePersonalPlanFeedback();
  updateDerivedCellsInPlace();
});

addExpenseForm.addEventListener("submit", (e) => {
  e.preventDefault();
  const label = expenseLabelInput.value.trim();
  const amount = Number(expenseAmountInput.value);
  const scope = expenseScopeInput.value;
  if (!label || !amount || amount <= 0) return;

  budgetItems.push({
    id: `exp-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
    type: "expense",
    label,
    amount,
    scope,
    month: selectedBudgetMonth,
    endMonth: null,
  });

  expenseLabelInput.value = "";
  expenseAmountInput.value = "";
  hidePersonalPlanFeedback();
  updateDerivedCellsInPlace();
});

document.addEventListener("click", (e) => {
  const delBtn = e.target.closest("[data-del-budget-id]");
  if (delBtn) {
    const id = delBtn.dataset.delBudgetId;
    const targetItem = budgetItems.find((item) => item.id === id);
    if (targetItem) {
      const startMonth = targetItem.scope === "all" ? 1 : targetItem.month;
      if (targetItem.scope === "only" || selectedBudgetMonth <= startMonth) {
        budgetItems = budgetItems.filter((item) => item.id !== id);
      } else {
        // Kaldırılan ay ve sonrasını etkiler; önceki aylar korunur
        targetItem.endMonth = selectedBudgetMonth - 1;
      }
    }
    hidePersonalPlanFeedback();
    updateDerivedCellsInPlace();
    return;
  }

  const jumpBtn = e.target.closest("[data-jump-month]");
  if (jumpBtn) {
    const m = Number(jumpBtn.dataset.jumpMonth);
    if (m >= 1 && m <= planRows.length) {
      selectedBudgetMonth = m;
      renderBudgetPanel();
    }
  }
});

buildPersonalPlanBtn.addEventListener("click", buildPersonalizedPlan);

applyMaxTargetBtn.addEventListener("click", () => {
  if (!suggestedMaxTargetAmount || suggestedMaxTargetAmount <= 0) return;
  state.targetAmount = suggestedMaxTargetAmount;
  inputs.targetAmount.value = state.targetAmount;
  buildPersonalizedPlan();
});

filterTabs.forEach((tab) => {
  tab.addEventListener("click", () => {
    filterTabs.forEach((t) => {
      t.classList.remove("active");
      t.setAttribute("aria-selected", "false");
    });
    tab.classList.add("active");
    tab.setAttribute("aria-selected", "true");
    activeFilter = tab.dataset.filter;
    renderTable();
  });
});

resetBtn.addEventListener("click", () => {
  state = { ...DEFAULT_STATE, startDate: getTodayIsoDate(), paymentDay: new Date().getDate() };
  activeFilter = "all";
  customInstallments = [];
  monthlyInflationOverrides = {};
  budgetItems = [];
  selectedBudgetMonth = 1;

  Object.entries(inputs).forEach(([key, inputEl]) => {
    inputEl.value = state[key];
  });
  optimumStepInputEl.value = state.optimumStep;
  orgFeeInstallmentsInputEl.value = state.orgFeeExtraInstallments;
  initialSavingsInput.value = state.initialSavings;
  depositYieldCheckbox.checked = state.depositYieldEnabled;
  hidePersonalPlanFeedback();

  syncOptionButtonsUI();

  filterTabs.forEach((t) => {
    const isAll = t.dataset.filter === "all";
    t.classList.toggle("active", isAll);
    t.setAttribute("aria-selected", String(isAll));
  });

  recalculateAndRender();
});

// Initial Render
initTheme();
inputs.startDate.value = state.startDate;
inputs.paymentDay.value = state.paymentDay;
orgFeeInstallmentsInputEl.value = state.orgFeeExtraInstallments;
syncOptionButtonsUI();
recalculateAndRender();
