const $ = (id) => document.getElementById(id);
const TF = { M5: "5min", M15: "15min", H1: "1h", H4: "4h" };
let lastSignal = null;
let timer = null;
let lastAnalysis = null;

const GOLD_CONTRACT_OUNCES = 100;

$("apiKey").value = localStorage.getItem("td_key") || "";

function setStatus(text) {
  $("status").textContent = text;
}

async function loadCandles(tf, key) {
  const url = "https://api.twelvedata.com/time_series?symbol=XAU/USD&interval=" + TF[tf] +
    "&outputsize=200&order=ASC&apikey=" + encodeURIComponent(key);

  const res = await fetch(url);
  const data = await res.json();

  if (data.status === "error" || !data.values) {
    throw new Error(data.message || "فشل جلب البيانات");
  }

  return data.values.map(v => ({
    time: v.datetime,
    open: +v.open,
    high: +v.high,
    low: +v.low,
    close: +v.close
  }));
}

function ema(values, period) {
  const k = 2 / (period + 1);
  let value = values[0];
  const out = [value];

  for (let i = 1; i < values.length; i++) {
    value = values[i] * k + value * (1 - k);
    out.push(value);
  }

  return out;
}

function rsi(closes, period = 14) {
  let gains = 0, losses = 0;

  for (let i = closes.length - period; i < closes.length; i++) {
    const change = closes[i] - closes[i - 1];

    if (change > 0) gains += change;
    else losses -= change;
  }

  if (losses === 0) return 100;

  return 100 - 100 / (1 + (gains / period) / (losses / period));
}

function atr(candles, period = 14) {
  let sum = 0;

  for (let i = candles.length - period; i < candles.length; i++) {
    const c = candles[i];
    const prev = candles[i - 1].close;

    sum += Math.max(
      c.high - c.low,
      Math.abs(c.high - prev),
      Math.abs(c.low - prev)
    );
  }

  return sum / period;
}

function macd(closes) {
  const e12 = ema(closes, 12);
  const e26 = ema(closes, 26);
  const line = e12.map((v, i) => v - e26[i]);
  const sig = ema(line, 9);

  return {
    line: line[line.length - 1],
    signal: sig[sig.length - 1]
  };
}

function fmt(n) {
  return typeof n === "number" ? n.toFixed(2) : n;
}

function getNumber(id, fallback) {
  const value = parseFloat($(id).value);
  return isNaN(value) ? fallback : value;
}

async function analyze(manual) {
  const key = $("apiKey").value.trim();

  if (!key) {
    setStatus("اكتب مفتاح Twelve Data أولًا.");
    return;
  }

  localStorage.setItem("td_key", key);

  const mode = $("mode").value;
  const tf = $("timeframe").value;

  setStatus("جاري جلب الأسعار...");

  let candles;

  try {
    candles = await loadCandles(tf, key);
  } catch (e) {
    setStatus("خطأ: " + e.message);
    return;
  }

  const closes = candles.map(c => c.close);
  const last = candles[candles.length - 1];
  const price = last.close;

  const ema20 = ema(closes, 20).slice(-1)[0];
  const ema50 = ema(closes, 50).slice(-1)[0];
  const r = rsi(closes);
  const a = atr(candles);
  const m = macd(closes);

  let signal = "انتظار";
  let reason = "لا توجد شروط دخول واضحة حاليًا.";

  if (ema20 > ema50 && r > 50 && r < 70 && m.line > m.signal) {
    signal = "شراء";
    reason = "EMA20 فوق EMA50 + RSI " + r.toFixed(0) + " + MACD صاعد";
  } else if (ema20 < ema50 && r < 50 && r > 30 && m.line < m.signal) {
    signal = "بيع";
    reason = "EMA20 تحت EMA50 + RSI " + r.toFixed(0) + " + MACD هابط";
  }

  // منع وقف الخسارة القريب جدًا
  const minimumStop = Math.max(a * 1.5, 3);
  const stop = Math.max(
    a * (mode === "scalp" ? 1.2 : 1.8),
    minimumStop
  );

  let sl = null;
  let tp1 = null;
  let tp2 = null;

  if (signal === "شراء") {
    sl = price - stop;
    tp1 = price + stop * 1.5;
    tp2 = price + stop * 2.5;
  }

  if (signal === "بيع") {
    sl = price + stop;
    tp1 = price - stop * 1.5;
    tp2 = price - stop * 2.5;
  }

  lastAnalysis = {
    signal,
    entry: signal === "انتظار" ? null : price,
    sl,
    tp1,
    tp2,
    atr: a,
    stopDistance: signal === "انتظار" ? null : stop
  };

  $("result").style.display = "block";
  $("signal").textContent = signal;
  $("signal").className = "value " + (
    signal === "شراء" ? "buy" :
    signal === "بيع" ? "sell" : "wait"
  );

  $("time").textContent = last.time;
  $("price").textContent = fmt(price);
  $("entry").textContent = signal === "انتظار" ? "—" : fmt(price);
  $("sl").textContent = fmt(sl);
  $("tp1").textContent = fmt(tp1);
  $("tp2").textContent = fmt(tp2);
  $("atr").textContent = fmt(a);
  $("slDistance").textContent = signal === "انتظار" ? "—" : fmt(stop);
  $("reason").textContent = reason;

  setStatus("تم التحديث: " + new Date().toLocaleTimeString("ar"));

  if (signal !== "انتظار" && (manual || signal !== lastSignal)) {
    notify(
      "إشارة " + signal + " XAUUSD (" + tf + ")",
      "دخول: " + fmt(price) +
      "\nوقف: " + fmt(sl) +
      "\nهدف 1: " + fmt(tp1) +
      "\nهدف 2: " + fmt(tp2)
    );
  }

  lastSignal = signal;
}

function calculateRisk() {
  const result = $("riskResult");

  if (!lastAnalysis || lastAnalysis.signal === "انتظار" || !lastAnalysis.entry || !lastAnalysis.sl) {
    result.innerHTML = "<p class='warn'>لا توجد إشارة شراء أو بيع حاليًا. اضغط تحليل الآن وانتظر إشارة واضحة.</p>";
    return;
  }

  const capital = getNumber("capital", 1000);
  const riskPercent = getNumber("riskPercent", 1);

  const entry = lastAnalysis.entry;
  const sl = lastAnalysis.sl;
  const atrValue = lastAnalysis.atr;
  const stopDistance = lastAnalysis.stopDistance;

  const riskMoney = capital * riskPercent / 100;

  const minimumStop = Math.max(atrValue * 1.5, 3);
  const safeStop = Math.max(stopDistance, minimumStop);

  const rawLots = riskMoney / (safeStop * GOLD_CONTRACT_OUNCES);
  const lots = Math.max(0.01, Math.floor(rawLots * 100) / 100);

  const actualRisk = lots * safeStop * GOLD_CONTRACT_OUNCES;

  let warning = "";

  if (stopDistance < minimumStop) {
    warning = "<p class='warn'>تحذير: مسافة SL كانت قريبة جدًا، لذلك تم استخدام مسافة آمنة = " +
      minimumStop.toFixed(2) + " دولار.</p>";
  }

  result.innerHTML = `
    <p>المخاطرة المسموحة: <b>$${riskMoney.toFixed(2)}</b></p>
    <p>مسافة SL المستخدمة: <b>$${safeStop.toFixed(2)}</b></p>
    <p>حجم اللوت المقترح: <b>${lots.toFixed(2)}</b></p>
    <p>الخسارة التقريبية عند SL: <b>$${actualRisk.toFixed(2)}</b></p>
    ${warning}
    <p class="small">تأكد أن وسيطك يستخدم لوت XAUUSD قياسي = 100 أونصة. لا تدخل إذا كان السبريد واسعًا.</p>
  `;
}

async function notify(title, body) {
  if (!("Notification" in window) || Notification.permission !== "granted") return;

  const reg = await navigator.serviceWorker.getRegistration();

  if (reg) {
    await reg.showNotification(title, { body });
  } else {
    new Notification(title, { body });
  }
}

$("analyze").addEventListener("click", () => analyze(true));

$("monitor").addEventListener("click", () => {
  if (timer) {
    clearInterval(timer);
    timer = null;
    $("monitor").textContent = "تشغيل المراقبة التلقائية";
    setStatus("تم إيقاف المراقبة.");
  } else {
    analyze(false);
    timer = setInterval(() => analyze(false), 180000);
    $("monitor").textContent = "إيقاف المراقبة";
  }
});

$("calcRisk").addEventListener("click", calculateRisk);

$("enableAlerts").addEventListener("click", async () => {
  if (!("Notification" in window)) {
    return alert("متصفحك لا يدعم الإشعارات.");
  }

  const permission = await Notification.requestPermission();

  if (permission === "granted") {
    await navigator.serviceWorker.register("sw.js");
    alert("تم تفعيل الإشعارات.");
  } else {
    alert("لم يتم السماح بالإشعارات.");
  }
});

if ("serviceWorker" in navigator) {
  navigator.serviceWorker.register("sw.js");
}
