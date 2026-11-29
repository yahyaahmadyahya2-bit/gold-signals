const $ = (id) => document.getElementById(id);

let candles = [];

// بيانات تجريبية أولية لاختبار التطبيق
// لاحقًا سنستبدلها ببيانات XAUUSD حقيقية من API
function createDemoCandles() {
  const out = [];
  let price = 2650;

  for (let i = 0; i < 200; i++) {
    const change = (Math.random() - 0.48) * 3;
    const open = price;
    const close = price + change;
    const high = Math.max(open, close) + Math.random() * 1.5;
    const low = Math.min(open, close) - Math.random() * 1.5;

    out.push({ open, high, low, close });
    price = close;
  }

  return out;
}

function ema(values, period) {
  const k = 2 / (period + 1);
  let emaValue = values[0];
  const result = [emaValue];

  for (let i = 1; i < values.length; i++) {
    emaValue = values[i] * k + emaValue * (1 - k);
    result.push(emaValue);
  }

  return result;
}

function rsi(closes, period = 14) {
  let gains = 0;
  let losses = 0;

  for (let i = closes.length - period; i < closes.length; i++) {
    const change = closes[i] - closes[i - 1];
    if (change > 0) gains += change;
    else losses -= change;
  }

  const avgGain = gains / period;
  const avgLoss = losses / period;

  if (avgLoss === 0) return 100;

  const rs = avgGain / avgLoss;
  return 100 - (100 / (1 + rs));
}

function atr(candles, period = 14) {
  let sum = 0;

  for (let i = candles.length - period; i < candles.length; i++) {
    const c = candles[i];
    const previousClose = candles[i - 1].close;
    const trueRange = Math.max(
      c.high - c.low,
      Math.abs(c.high - previousClose),
      Math.abs(c.low - previousClose)
    );
    sum += trueRange;
  }

  return sum / period;
}

function analyze() {
  const mode = $("mode").value;
  const timeframe = $("timeframe").value;

  if (candles.length < 60) {
    candles = createDemoCandles();
  }

  const closes = candles.map((c) => c.close);
  const currentPrice = closes[closes.length - 1];

  const ema20 = ema(closes, 20).at(-1);
  const ema50 = ema(closes, 50).at(-1);
  const rsiValue = rsi(closes);
  const atrValue = atr(candles);

  let signal = "انتظار";
  let reason = "لا توجد شروط دخول واضحة حاليًا.";

  const trendUp = ema20 > ema50;
  const trendDown = ema20 < ema50;

  if (trendUp && rsiValue > 50 && rsiValue < 70) {
    signal = "شراء";
    reason = "الاتجاه صاعد: EMA20 فوق EMA50، مع زخم RSI إيجابي.";
  }

  if (trendDown && rsiValue < 50 && rsiValue > 30) {
    signal = "بيع";
    reason = "الاتجاه هابط: EMA20 تحت EMA50، مع زخم RSI سلبي.";
  }

  const stopDistance = atrValue * (mode === "scalp" ? 1.2 : 1.8);
  const target1 = stopDistance * 1.5;
  const target2 = stopDistance * 2.5;

  let entry = currentPrice;
  let sl, tp1, tp2;

  if (signal === "شراء") {
    sl = entry - stopDistance;
    tp1 = entry + target1;
    tp2 = entry + target2;
  } else if (signal === "بيع") {
    sl = entry + stopDistance;
    tp1 = entry - target1;
    tp2 = entry - target2;
  } else {
    sl = "—";
    tp1 = "—";
    tp2 = "—";
  }

  $("result").style.display = "block";
  $("signal").textContent = signal;
  $("signal").className = "value " + (
    signal === "شراء" ? "buy" :
    signal === "بيع" ? "sell" : "wait"
  );

  $("price").textContent = currentPrice.toFixed(2);
  $("entry").textContent = signal === "انتظار" ? "—" : entry.toFixed(2);
  $("sl").textContent = typeof sl === "number" ? sl.toFixed(2) : sl;
  $("tp1").textContent = typeof tp1 === "number" ? tp1.toFixed(2) : tp1;
  $("tp2").textContent = typeof tp2 === "number" ? tp2.toFixed(2) : tp2;
  $("reason").textContent = reason;

  if (signal !== "انتظار") {
    sendNotification(
      `إشارة ${signal} XAUUSD (${timeframe})`,
      `دخول: ${entry.toFixed(2)}\nوقف: ${typeof sl === "number" ? sl.toFixed(2) : sl}\nهدف 1: ${typeof tp1 === "number" ? tp1.toFixed(2) : tp1}`
    );
  }
}

async function sendNotification(title, body) {
  if (!("Notification" in window)) return;

  if (Notification.permission !== "granted") return;

  const registration = await navigator.serviceWorker.getRegistration();

  if (registration) {
    await registration.showNotification(title, { body });
  } else {
    new Notification(title, { body });
  }
}

$("analyze").addEventListener("click", analyze);

$("enableAlerts").addEventListener("click", async () => {
  if (!("Notification" in window)) {
    alert("متصفحك لا يدعم الإشعارات.");
    return;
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
