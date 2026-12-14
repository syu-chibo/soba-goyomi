// soba-goyomi の npm run build:check で作ったもの。直接は直さない

// scripts/check-schedule.ts
import { readFileSync } from "node:fs";

// src/lib/dates.ts
var MONTHS_EN = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
var monthNameEn = (month) => MONTHS_EN[month - 1];
var DAY_MS = 24 * 60 * 60 * 1e3;
var JST_OFFSET_MS = 9 * 60 * 60 * 1e3;
var pad = (value) => String(value).padStart(2, "0");
function makeKey(year, month, day) {
  return `${year}-${pad(month)}-${pad(day)}`;
}
function toUtc(key) {
  const [year, month, day] = key.split("-").map(Number);
  return Date.UTC(year, month - 1, day);
}
function fromUtc(ms) {
  return new Date(ms).toISOString().slice(0, 10);
}
function addDays(key, days) {
  return fromUtc(toUtc(key) + days * DAY_MS);
}
function diffDays(from, to) {
  return Math.round((toUtc(to) - toUtc(from)) / DAY_MS);
}
function weekdayOf(key) {
  return new Date(toUtc(key)).getUTCDay();
}
var yearOf = (key) => Number(key.slice(0, 4));
var monthOf = (key) => Number(key.slice(5, 7));
var dayOf = (key) => Number(key.slice(8, 10));
function isDateKey(text) {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) && !Number.isNaN(toUtc(text)) && fromUtc(toUtc(text)) === text;
}
function daysInMonth(year, month) {
  return new Date(Date.UTC(year, month, 0)).getUTCDate();
}
function nthWeekday(year, month, weekday, nth) {
  if (nth === -1) {
    const last = makeKey(year, month, daysInMonth(year, month));
    return addDays(last, -((weekdayOf(last) - weekday + 7) % 7));
  }
  const first = makeKey(year, month, 1);
  return addDays(first, (weekday - weekdayOf(first) + 7) % 7 + (nth - 1) * 7);
}
function todayInJapan(now = Date.now()) {
  return fromUtc(now + JST_OFFSET_MS);
}
function minutesOf(time) {
  const [hour, minute] = time.split(":").map(Number);
  return hour * 60 + minute;
}
function timeOf(minutes) {
  return `${pad(Math.floor(minutes / 60))}:${pad(minutes % 60)}`;
}
function formatTime(time) {
  return time.replace(/^0/, "");
}
var ZONE_LABELS = {
  et: { ja: "米東部", en: "US Eastern" },
  london: { ja: "ロンドン", en: "London" },
  frankfurt: { ja: "フランクフルト", en: "Frankfurt" },
  utc: { ja: "協定世界時", en: "UTC" },
  jst: { ja: "日本時間", en: "Japan time" }
};
function usSummer(year) {
  return { start: nthWeekday(year, 3, 0, 2), end: nthWeekday(year, 11, 0, 1) };
}
function euSummer(year) {
  return { start: nthWeekday(year, 3, 0, -1), end: nthWeekday(year, 10, 0, -1) };
}
function utcOffset(key, zone) {
  if (zone === "utc") return 0;
  if (zone === "jst") return 9;
  const { start, end } = zone === "et" ? usSummer(yearOf(key)) : euSummer(yearOf(key));
  const summer = key >= start && key < end ? 1 : 0;
  return (zone === "et" ? -5 : zone === "frankfurt" ? 1 : 0) + summer;
}
function toJst(key, time, zone) {
  const total = minutesOf(time) + (9 - utcOffset(key, zone)) * 60;
  const dayShift = Math.floor(total / (24 * 60));
  return { date: addDays(key, dayShift), time: timeOf(total - dayShift * 24 * 60) };
}

// src/data/holidays.ts
var isWeekend = (key) => weekdayOf(key) === 0 || weekdayOf(key) === 6;
function createMarketDays({ jp, us, uk }) {
  const ukHolidays = new Set(uk);
  return {
    jp: (key) => !isWeekend(key) && !jp[key],
    us: (key) => !isWeekend(key) && !us[key],
    uk: (key) => !isWeekend(key) && !ukHolidays.has(key)
  };
}
function onOrBefore(key, isOpen) {
  let current = key;
  while (!isOpen(current)) current = addDays(current, -1);
  return current;
}
function businessDaysBefore(key, count, isOpen) {
  let current = key;
  for (let left = count; left > 0; left--) current = onOrBefore(addDays(current, -1), isOpen);
  return current;
}
function nthBusinessDay(year, month, nth, isOpen) {
  let current = makeKey(year, month, 1);
  let found = isOpen(current) ? 1 : 0;
  while (found < nth) {
    current = addDays(current, 1);
    if (isOpen(current)) found++;
  }
  return current;
}
function nthLastBusinessDay(year, month, nth, isOpen) {
  const last = onOrBefore(makeKey(year, month, daysInMonth(year, month)), isOpen);
  return businessDaysBefore(last, nth - 1, isOpen);
}

// src/lib/i18n.ts
var translator = (lang) => (ja, en) => lang === "ja" ? ja : en;

// src/data/build.ts
var monthIndex = (key) => yearOf(key) * 12 + monthOf(key) - 1;
function monthsBetween(start, end) {
  return Array.from({ length: monthIndex(end) - monthIndex(start) + 1 }, (_, offset) => {
    const index = monthIndex(start) + offset;
    return { year: Math.floor(index / 12), month: index % 12 + 1 };
  });
}
var OVERSEAS_DAY_KINDS = /* @__PURE__ */ new Set(["fomc", "opec", "us-opex", "vix", "gold-option", "gold-notice", "wti", "us-holiday", "us-early"]);
var isQuarterMonth = (month) => month % 3 === 0;
var US_GDP_LABELS = {
  advance: { ja: "速報値", en: "advance estimate" },
  second: { ja: "改定値", en: "second estimate" },
  third: { ja: "確報値", en: "third estimate" }
};
var JP_GDP_LABELS = {
  first: { ja: "1次速報", en: "1st preliminary" },
  second: { ja: "2次速報", en: "2nd preliminary" }
};
function quarterLabel(code) {
  const year = code.slice(0, 4);
  const quarter = Number(code.slice(5));
  return { ja: `${year}年${quarter * 3 - 2}〜${quarter * 3}月期`, en: `Q${quarter} ${year}` };
}
var previousMonth = (key) => (monthOf(key) + 10) % 12 + 1;
var monthlyOpex = (year, month, isUsOpen) => onOrBefore(nthWeekday(year, month, 5, 3), isUsOpen);
function vixExpiry(year, month, isUsOpen) {
  const next = month === 12 ? { year: year + 1, month: 1 } : { year, month: month + 1 };
  return onOrBefore(addDays(monthlyOpex(next.year, next.month, isUsOpen), -30), isUsOpen);
}
function wtiLastDay(year, month, isUsOpen) {
  const base = makeKey(year, month, 25);
  return businessDaysBefore(base, isUsOpen(base) ? 3 : 4, isUsOpen);
}
function goldOptionExpiry(year, month, isUsOpen) {
  const base = nthLastBusinessDay(year, month, 4, isUsOpen);
  const isBeforeClosedDay = !isUsOpen(addDays(base, 1));
  return isBeforeClosedDay ? businessDaysBefore(base, 1, isUsOpen) : base;
}
function compareEvents(a, b) {
  if (a.date !== b.date) return a.date < b.date ? -1 : 1;
  if (a.time !== b.time) return (a.time ?? "") < (b.time ?? "") ? -1 : 1;
  return b.importance - a.importance;
}
function buildCalendar(schedule, lang) {
  const days = createMarketDays(schedule.holidays);
  const months = monthsBetween(schedule.rangeStart, schedule.rangeEnd);
  const events = buildEvents(schedule, days, months, lang);
  return { schedule, days, months, events, eventById: Object.fromEntries(events.map((event) => [event.id, event])) };
}
function buildEvents(schedule, days, months, lang) {
  const tr = translator(lang);
  const events = [];
  const addDay = (kindId, date, title, options) => {
    const isLocalDate = OVERSEAS_DAY_KINDS.has(kindId);
    events.push({ id: `${kindId}_${date}`, kindId, title, date, time: null, isLocalDate, ...options });
  };
  const addTimed = (kindId, localDate, time, zone, title, options) => {
    const jst = toJst(localDate, time, zone);
    const localDay = tr(`${monthOf(localDate)}/${dayOf(localDate)}`, `${monthNameEn(monthOf(localDate))} ${dayOf(localDate)},`);
    const localTime = zone === "jst" ? void 0 : `${ZONE_LABELS[zone][lang]} ${localDay} ${formatTime(time)}`;
    events.push({ id: `${kindId}_${localDate}`, kindId, title, date: jst.date, time: jst.time, localTime, ...options });
  };
  for (const date of schedule.fomc) {
    addTimed("fomc", date, "14:00", "et", tr("FOMC 政策金利の発表", "FOMC rate decision"), {
      importance: 3,
      basis: "official",
      note: tr("発表の30分後に議長の会見があります。", "The Fed Chair holds a press conference 30 minutes later.")
    });
    addTimed("fomc-minutes", addDays(date, 21), "14:00", "et", tr(`FOMC議事要旨（${monthOf(date)}月会合分）`, `FOMC minutes (${monthNameEn(monthOf(date))} meeting)`), {
      importance: 2,
      basis: "rule"
    });
  }
  for (const { date, note } of schedule.fomcStrategy) {
    addDay("fomc", date, tr("FOMC 戦略を議論する会合", "FOMC strategy meeting"), { importance: 1, basis: "official", note: note[lang] });
  }
  for (const date of schedule.boj) {
    addDay("boj", date, tr("日銀 金融政策の発表", "BOJ policy decision"), {
      importance: 3,
      basis: "official",
      timeLabel: tr("昼ごろ", "Midday"),
      note: schedule.bojOutlook.includes(date) ? tr("「経済・物価情勢の展望」（展望レポート）も公表されます。", "The quarterly Outlook Report is released as well.") : void 0
    });
  }
  for (const date of schedule.bojOpinions) {
    addTimed("boj-opinions", date, "08:50", "jst", tr("日銀「主な意見」", "BOJ Summary of Opinions"), { importance: 1, basis: "official" });
  }
  for (const date of schedule.ecb) {
    addTimed("ecb", date, "14:15", "frankfurt", tr("ECB 政策金利の発表", "ECB rate decision"), {
      importance: 2,
      basis: "official",
      note: tr("発表の30分後に総裁の会見があります。", "The ECB President holds a press conference 30 minutes later.")
    });
  }
  for (const date of schedule.boe) {
    addTimed("boe", date, "12:00", "london", tr("英中銀 政策金利の発表", "BOE rate decision"), { importance: 2, basis: "official" });
  }
  for (const { date, note } of schedule.opec) {
    addDay("opec", date, tr("OPECプラス閣僚会合", "OPEC+ ministerial meeting"), {
      importance: 2,
      basis: "estimate",
      timeLabel: tr("時刻未定", "TBA"),
      note: note[lang]
    });
  }
  const addUsMonthly = (kindId, dates, title, importance) => {
    for (const date of dates) {
      addTimed(kindId, date, "08:30", "et", tr(`${title.ja}（${previousMonth(date)}月分）`, `${title.en} (${monthNameEn(previousMonth(date))})`), {
        importance,
        basis: "official"
      });
    }
  };
  addUsMonthly("us-jobs", schedule.usJobs, { ja: "米雇用統計", en: "US jobs report" }, 3);
  addUsMonthly("us-cpi", schedule.usCpi, { ja: "米消費者物価指数", en: "US CPI" }, 3);
  addUsMonthly("us-ppi", schedule.usPpi, { ja: "米生産者物価指数", en: "US PPI" }, 1);
  addUsMonthly("us-retail", schedule.usRetail, { ja: "米小売売上高", en: "US retail sales" }, 2);
  addUsMonthly("us-pce", schedule.usPce, { ja: "米PCE物価指数", en: "US PCE price index" }, 2);
  for (const { date, quarter, estimate } of schedule.usGdp) {
    const label = US_GDP_LABELS[estimate];
    const period = quarterLabel(quarter);
    addTimed("us-gdp", date, "08:30", "et", tr(`米GDP ${label.ja}（${period.ja}）`, `US GDP, ${label.en} (${period.en})`), {
      importance: estimate === "advance" ? 2 : 1,
      basis: "official"
    });
  }
  for (const { date, survey, official: isOfficial } of schedule.tankan) {
    const month = monthOf(survey);
    addTimed("jp-tankan", date, "08:50", "jst", tr(`日銀短観（${month}月調査）`, `BOJ Tankan (${monthNameEn(month)} survey)`), {
      importance: 2,
      basis: isOfficial ? "official" : "estimate",
      note: isOfficial ? void 0 : tr(
        "公表日はまだ発表されていません。例年どおり月初に公表される場合の見込みです。",
        "The release date has not been announced. This assumes the usual release at the start of the month."
      )
    });
  }
  for (const date of [...schedule.jpCpi, ...schedule.jpCpiEstimate]) {
    const isOfficial = schedule.jpCpi.includes(date);
    addTimed("jp-cpi", date, "08:30", "jst", tr(`全国消費者物価指数（${previousMonth(date)}月分）`, `Japan CPI (${monthNameEn(previousMonth(date))})`), {
      importance: 2,
      basis: isOfficial ? "official" : "estimate",
      note: isOfficial ? void 0 : tr(
        "公表日はまだ発表されていません。19日を含む週の金曜日という慣例による見込みです。",
        "The release date has not been announced. This assumes the usual Friday of the week containing the 19th."
      )
    });
  }
  for (const { date, quarter, estimate } of schedule.jpGdp) {
    const label = JP_GDP_LABELS[estimate];
    const period = quarterLabel(quarter);
    addTimed("jp-gdp", date, "08:50", "jst", tr(`日本のGDP ${label.ja}（${period.ja}）`, `Japan GDP, ${label.en} (${period.en})`), {
      importance: estimate === "first" ? 2 : 1,
      basis: "official"
    });
  }
  const gotobiDates = /* @__PURE__ */ new Set();
  for (const { year, month } of months) {
    const isQuarter = isQuarterMonth(month);
    const manufacturing = nthBusinessDay(year, month, 1, days.us);
    const services = nthBusinessDay(year, month, 3, days.us);
    const ismOptions = {
      importance: 2,
      basis: "rule",
      note: month === 1 ? tr("年始は公表日がずれることがあります。", "The January release can shift around the New Year.") : void 0
    };
    const surveyMonth = previousMonth(manufacturing);
    const surveyMonthEn = monthNameEn(surveyMonth);
    addTimed("us-ism-m", manufacturing, "10:00", "et", tr(`ISM製造業景況感指数（${surveyMonth}月分）`, `ISM Manufacturing PMI (${surveyMonthEn})`), ismOptions);
    addTimed("us-ism-s", services, "10:00", "et", tr(`ISMサービス業景況感指数（${surveyMonth}月分）`, `ISM Services PMI (${surveyMonthEn})`), ismOptions);
    addDay("jp-sq", onOrBefore(nthWeekday(year, month, 5, 2), days.jp), isQuarter ? tr("メジャーSQ", "Major SQ (Nikkei 225 settlement)") : tr("SQ（オプションの清算日）", "SQ (Nikkei 225 options settlement)"), {
      importance: isQuarter ? 3 : 2,
      basis: "official"
    });
    const opex = monthlyOpex(year, month, days.us);
    addDay("us-opex", opex, isQuarter ? tr("米国株 先物・オプションの同時満期", "US quarterly expiration (triple witching)") : tr("米国株オプションの満期日", "US monthly options expiration"), {
      importance: isQuarter ? 3 : 2,
      basis: "rule",
      note: tr(
        `${weekdayOf(opex) === 5 ? "" : "第3金曜が休業日のため、前の営業日に早まります。"}取引が終わるのは日本時間の翌朝です。`,
        `${weekdayOf(opex) === 5 ? "" : "Moved to the previous business day because the third Friday is a holiday. "}Trading ends the following morning, Japan time.`
      )
    });
    addDay("vix", vixExpiry(year, month, days.us), tr("VIXの満期日", "VIX expiration"), { importance: 1, basis: "rule" });
    const lastFriday = nthWeekday(year, month, 5, -1);
    addTimed("crypto-option", lastFriday, "08:00", "utc", isQuarter ? tr("暗号資産オプションの四半期満期", "Crypto options quarterly expiry") : tr("暗号資産オプションの満期", "Crypto options monthly expiry"), {
      importance: isQuarter ? 3 : 2,
      basis: "rule"
    });
    const cmeDay = onOrBefore(lastFriday, (key) => days.us(key) && days.uk(key));
    addTimed("crypto-cme", cmeDay, "16:00", "london", tr("CMEビットコイン先物の取引最終日", "CME Bitcoin futures last trading day"), { importance: 1, basis: "rule" });
    addDay("gold-option", goldOptionExpiry(year, month, days.us), tr("NY金オプションの満期日", "COMEX gold options expiration"), { importance: 1, basis: "rule" });
    if (month % 2 === 1) {
      addDay("gold-notice", nthLastBusinessDay(year, month, 1, days.us), tr(`NY金先物 受け渡し通知開始日（${month + 1}月限）`, `COMEX gold first notice day (${monthNameEn(month + 1)} contract)`), {
        importance: 2,
        basis: "rule"
      });
    }
    addDay("wti", wtiLastDay(year, month, days.us), tr(`WTI原油先物の取引最終日（${month % 12 + 1}月限）`, `WTI crude futures last trading day (${monthNameEn(month % 12 + 1)} contract)`), { importance: 2, basis: "rule" });
    const isRightsSeason = month === 3 || month === 9;
    addDay("jp-rights", nthLastBusinessDay(year, month, 3, days.jp), tr(`${month}月末の権利付最終日`, `Last cum-dividend day (${monthNameEn(month)}-end record)`), {
      importance: isRightsSeason ? 3 : isQuarter ? 2 : 1,
      basis: "rule"
    });
    addDay("jp-rights", nthLastBusinessDay(year, month, 2, days.jp), tr(`${month}月末の権利落ち日`, `Ex-dividend day (${monthNameEn(month)}-end record)`), {
      importance: isRightsSeason ? 2 : 1,
      basis: "rule",
      short: tr("権利落ち", "Ex-div")
    });
    for (const day of [5, 10, 15, 20, 25, 30]) {
      gotobiDates.add(onOrBefore(makeKey(year, month, Math.min(day, daysInMonth(year, month))), days.jp));
    }
  }
  for (const date of gotobiDates) addTimed("gotobi", date, "09:55", "jst", tr("ゴトー日の仲値", "Gotobi day: Tokyo fixing"), { importance: 1, basis: "rule" });
  for (const { date, contract } of schedule.oseGold) {
    addDay("ose-gold", date, tr(
      `大阪 金標準先物の取引最終日（${yearOf(contract)}年${monthOf(contract)}月限）`,
      `OSE gold futures last trading day (${monthNameEn(monthOf(contract))} ${yearOf(contract)} contract)`
    ), { importance: 2, basis: "official" });
  }
  for (const [date, name] of Object.entries(schedule.holidays.jp)) {
    addDay("jp-holiday", date, tr(`東証は休み（${name.ja}）`, `Tokyo market closed (${name.en})`), { importance: 1, basis: "official" });
  }
  for (const [date, name] of Object.entries(schedule.holidays.us)) {
    addDay("us-holiday", date, tr(`米国市場は休み（${name.ja}）`, `US markets closed (${name.en})`), { importance: 2, basis: "official" });
  }
  for (const [date, name] of Object.entries(schedule.holidays.usEarlyClose)) {
    addDay("us-early", date, tr(`米国市場は短縮取引（${name.ja}）`, `US markets close early (${name.en})`), {
      importance: 1,
      basis: "official",
      note: tr("取引は日本時間の翌3時に終わります。", "Trading ends at 3:00 the next day, Japan time.")
    });
  }
  for (let year = yearOf(schedule.rangeStart); year <= yearOf(schedule.rangeEnd); year++) {
    addDay("jp-yearend", nthBusinessDay(year, 1, 1, days.jp), tr("大発会", "First trading day of the year (Tokyo)"), { importance: 1, basis: "official" });
    addDay("jp-yearend", nthLastBusinessDay(year, 12, 1, days.jp), tr("大納会", "Last trading day of the year (Tokyo)"), {
      importance: 1,
      basis: "official",
      short: tr("大納会", "TSE last")
    });
    const us = usSummer(year);
    const eu = euSummer(year);
    addDay("dst", addDays(us.start, 1), tr("米国が夏時間に", "US daylight saving time starts"), {
      importance: 2,
      basis: "rule",
      note: tr(
        "米国株の取引は、日本時間22時30分から翌5時になります。米国の指標発表も1時間早まります。",
        "US stocks trade from 22:30 to 5:00 the next day, Japan time. US data releases also come one hour earlier."
      )
    });
    addDay("dst", addDays(eu.start, 1), tr("欧州が夏時間に", "European summer time starts"), {
      importance: 1,
      basis: "rule",
      note: tr("ロンドン市場の取引は、日本時間16時から翌0時30分になります。", "London stocks trade from 16:00 to 0:30 the next day, Japan time.")
    });
    addDay("dst", addDays(eu.end, 1), tr("欧州が冬時間に", "European summer time ends"), {
      importance: 1,
      basis: "rule",
      note: tr("ロンドン市場の取引は、日本時間17時から翌1時30分になります。", "London stocks trade from 17:00 to 1:30 the next day, Japan time.")
    });
    addDay("dst", addDays(us.end, 1), tr("米国が冬時間に", "US daylight saving time ends"), {
      importance: 2,
      basis: "rule",
      note: tr(
        "米国株の取引は、日本時間23時30分から翌6時になります。米国の指標発表も1時間遅くなります。",
        "US stocks trade from 23:30 to 6:00 the next day, Japan time. US data releases also come one hour later."
      )
    });
  }
  return events.filter((event) => event.date >= schedule.rangeStart && event.date <= schedule.rangeEnd).sort(compareEvents);
}

// src/data/schedule.ts
var FORMAT_VERSION = 1;
var MAX_RANGE_DAYS = 366 * 3;
var MAX_ITEMS = 200;
var MAX_TEXT_LENGTH = 500;
var DATE_LISTS = [
  "fomc",
  "boj",
  "bojOutlook",
  "bojOpinions",
  "ecb",
  "boe",
  "usJobs",
  "usCpi",
  "usPpi",
  "usRetail",
  "usPce",
  "jpCpi",
  "jpCpiEstimate"
];
var US_GDP_ESTIMATES = ["advance", "second", "third"];
var JP_GDP_ESTIMATES = ["first", "second"];
function fail(path, expected) {
  throw new Error(`日程ファイルの ${path} が正しくありません（${expected}）`);
}
function toFields(value, path) {
  if (typeof value !== "object" || value === null || Array.isArray(value)) fail(path, "まとまりが必要");
  return value;
}
function toDate(value, path) {
  if (typeof value !== "string" || !isDateKey(value)) fail(path, "実在する日付を YYYY-MM-DD で");
  return value;
}
function toText(value, path) {
  if (typeof value !== "string" || value === "" || value.length > MAX_TEXT_LENGTH) fail(path, `1〜${MAX_TEXT_LENGTH}文字の文字列`);
  return value;
}
function toLocalized(value, path) {
  const fields = toFields(value, path);
  return { ja: toText(fields.ja, `${path}.ja`), en: toText(fields.en, `${path}.en`) };
}
function toPattern(value, path, pattern, example) {
  if (typeof value !== "string" || !pattern.test(value)) fail(path, `${example} の形`);
  return value;
}
var toQuarter = (value, path) => toPattern(value, path, /^\d{4}Q[1-4]$/, "2027Q1");
var toYearMonth = (value, path) => toPattern(value, path, /^\d{4}-(0[1-9]|1[0-2])$/, "2027-03");
function toOneOf(value, path, choices) {
  const found = choices.find((choice) => choice === value);
  if (!found) fail(path, choices.join("・"));
  return found;
}
function toBoolean(value, path) {
  if (typeof value !== "boolean") fail(path, "true か false");
  return value;
}
function toList(value, path, read2, dateOf) {
  if (!Array.isArray(value) || value.length > MAX_ITEMS) fail(path, `${MAX_ITEMS}件までの一覧`);
  const items = value.map((item, index) => read2(item, `${path}[${index}]`));
  if (new Set(items.map(dateOf)).size !== items.length) fail(path, "日付の重複なし");
  return items;
}
var toDates = (value, path) => toList(value, path, toDate, (date) => date);
function toRecords(value, path, readRest) {
  return toList(
    value,
    path,
    (item, itemPath) => {
      const fields = toFields(item, itemPath);
      return { date: toDate(fields.date, `${itemPath}.date`), ...readRest(fields, itemPath) };
    },
    (item) => item.date
  );
}
function toHolidays(value, path) {
  const entries = Object.entries(toFields(value, path));
  if (entries.length > MAX_ITEMS) fail(path, `${MAX_ITEMS}件まで`);
  return Object.fromEntries(entries.map(([date, name]) => [toDate(date, path), toLocalized(name, `${path}.${date}`)]));
}
function parseSchedule(value) {
  const root = toFields(value, "全体");
  if (root.formatVersion !== FORMAT_VERSION) fail("formatVersion", String(FORMAT_VERSION));
  const rangeStart = toDate(root.rangeStart, "rangeStart");
  const rangeEnd = toDate(root.rangeEnd, "rangeEnd");
  const days = diffDays(rangeStart, rangeEnd);
  if (days <= 0 || days > MAX_RANGE_DAYS) fail("rangeEnd", "rangeStart より後で、3年以内");
  const holidays = toFields(root.holidays, "holidays");
  const readNote = (fields, path) => ({ note: toLocalized(fields.note, `${path}.note`) });
  const readGdp = (estimates) => (fields, path) => ({
    quarter: toQuarter(fields.quarter, `${path}.quarter`),
    estimate: toOneOf(fields.estimate, `${path}.estimate`, estimates)
  });
  const schedule = {
    ...Object.fromEntries(DATE_LISTS.map((name) => [name, toDates(root[name], name)])),
    updatedAt: toDate(root.updatedAt, "updatedAt"),
    rangeStart,
    rangeEnd,
    pending: toLocalized(root.pending, "pending"),
    fomcStrategy: toRecords(root.fomcStrategy, "fomcStrategy", readNote),
    opec: toRecords(root.opec, "opec", readNote),
    usGdp: toRecords(root.usGdp, "usGdp", readGdp(US_GDP_ESTIMATES)),
    jpGdp: toRecords(root.jpGdp, "jpGdp", readGdp(JP_GDP_ESTIMATES)),
    tankan: toRecords(root.tankan, "tankan", (fields, path) => ({
      survey: toYearMonth(fields.survey, `${path}.survey`),
      official: toBoolean(fields.official, `${path}.official`)
    })),
    oseGold: toRecords(root.oseGold, "oseGold", (fields, path) => ({ contract: toYearMonth(fields.contract, `${path}.contract`) })),
    holidays: {
      jp: toHolidays(holidays.jp, "holidays.jp"),
      us: toHolidays(holidays.us, "holidays.us"),
      usEarlyClose: toHolidays(holidays.usEarlyClose, "holidays.usEarlyClose"),
      uk: toDates(holidays.uk, "holidays.uk"),
      ukEarlyClose: toDates(holidays.ukEarlyClose, "holidays.ukEarlyClose")
    }
  };
  if (schedule.jpCpiEstimate.some((date) => schedule.jpCpi.includes(date))) fail("jpCpiEstimate", "jpCpi と重ならない日付");
  if (schedule.fomcStrategy.some(({ date }) => schedule.fomc.includes(date))) fail("fomcStrategy", "fomc と重ならない日付");
  return schedule;
}

// scripts/check-schedule.ts
var MAX_REMOVED = 15;
var MAX_ADDED = 30;
var problems = [];
var expect = (isOk, message) => {
  if (!isOk) problems.push(message);
};
var read = (path) => parseSchedule(JSON.parse(readFileSync(path, "utf8")));
function checkContents(schedule) {
  const { days, months, events } = buildCalendar(schedule, "ja");
  const datesOf = (items) => items.map(({ date }) => date);
  expect(schedule.updatedAt <= todayInJapan(), `updatedAt（${schedule.updatedAt}）が未来の日付です`);
  expect(new Set(events.map(({ id }) => id)).size === events.length, "同じ予定が2つあります");
  const isWeekday = (key) => weekdayOf(key) >= 1 && weekdayOf(key) <= 5;
  const openDays = [
    ["fomc", [...schedule.fomc, ...datesOf(schedule.fomcStrategy)], days.us],
    ["boj", [...schedule.boj, ...schedule.bojOpinions, ...datesOf(schedule.tankan)], days.jp],
    ["ecb", schedule.ecb, isWeekday],
    ["boe", schedule.boe, days.uk],
    // 雇用統計は、株式市場が休みの聖金曜日にも発表されることがある
    ["usJobs", schedule.usJobs, isWeekday],
    ["米国の指標", [...schedule.usCpi, ...schedule.usPpi, ...schedule.usRetail, ...schedule.usPce, ...datesOf(schedule.usGdp)], days.us],
    ["日本の指標", [...schedule.jpCpi, ...schedule.jpCpiEstimate, ...datesOf(schedule.jpGdp)], days.jp],
    ["oseGold", datesOf(schedule.oseGold), days.jp]
  ];
  for (const [name, dates, isOpen] of openDays) {
    for (const date of dates) expect(isOpen(date), `${name} の ${date} は休みの日です`);
  }
  expect(schedule.bojOutlook.every((date) => schedule.boj.includes(date)), "bojOutlook に、boj にない日付があります");
  const monthKeys = months.map(({ year, month }) => `${year}-${String(month).padStart(2, "0")}`).join();
  const monthly = {
    usJobs: schedule.usJobs,
    usCpi: schedule.usCpi,
    usPpi: schedule.usPpi,
    usRetail: schedule.usRetail,
    usPce: schedule.usPce,
    usGdp: datesOf(schedule.usGdp),
    "jpCpi と jpCpiEstimate": [...schedule.jpCpi, ...schedule.jpCpiEstimate]
  };
  for (const [name, dates] of Object.entries(monthly)) {
    const actual = [...dates].sort().map((date) => date.slice(0, 7)).join();
    expect(actual === monthKeys, `${name} が、掲載期間の月に1回ずつになっていません`);
  }
  const meetings = { fomc: [...schedule.fomc, ...datesOf(schedule.fomcStrategy)], boj: schedule.boj, ecb: schedule.ecb, boe: schedule.boe };
  for (let year = yearOf(schedule.rangeStart); year <= yearOf(schedule.rangeEnd); year++) {
    if (schedule.rangeStart > `${year}-01-01` || schedule.rangeEnd < `${year}-12-31`) continue;
    for (const [name, dates] of Object.entries(meetings)) {
      const count = dates.filter((date) => yearOf(date) === year).length;
      expect(count >= 7 && count <= 10, `${name} の${year}年の会合が${count}回です`);
    }
    for (const market of ["jp", "us"]) {
      const count = Object.keys(schedule.holidays[market]).filter((date) => yearOf(date) === year).length;
      expect(count >= 8, `holidays.${market} の${year}年の休業日が${count}日しかありません`);
    }
  }
}
function checkChanges(current, next, isLargeAllowed) {
  expect(next.updatedAt >= current.updatedAt, `updatedAt が公開中のもの（${current.updatedAt}）より古くなっています`);
  expect(next.rangeEnd >= current.rangeEnd, `rangeEnd が公開中のもの（${current.rangeEnd}）より短くなっています`);
  const start = current.rangeStart > next.rangeStart ? current.rangeStart : next.rangeStart;
  const listOf = (schedule) => new Map(
    buildCalendar(schedule, "ja").events.filter(({ date }) => date >= start && date <= current.rangeEnd).map(({ id, date, title }) => [id, `${date} ${title}`])
  );
  const before = listOf(current);
  const after = listOf(next);
  const removed = [...before].filter(([id]) => !after.has(id));
  const added = [...after].filter(([id]) => !before.has(id));
  console.log(`消えた予定 ${removed.length}件、増えた予定 ${added.length}件`);
  for (const [, text] of removed) console.log(`  - ${text}`);
  for (const [, text] of added) console.log(`  + ${text}`);
  if (current.rangeEnd !== next.rangeEnd) console.log(`  掲載期間の終わり：${current.rangeEnd} → ${next.rangeEnd}`);
  if (isLargeAllowed) return;
  expect(removed.length <= MAX_REMOVED, `一度に${removed.length}件の予定が消えます（自動で公開できるのは${MAX_REMOVED}件まで）`);
  expect(added.length <= MAX_ADDED, `一度に${added.length}件の予定が増えます（自動で公開できるのは${MAX_ADDED}件まで）`);
}
var [nextPath, currentPath] = process.argv.slice(2).filter((arg) => !arg.startsWith("--"));
try {
  if (!nextPath) throw new Error("調べる日程ファイルを指定してください");
  const next = read(nextPath);
  checkContents(next);
  if (currentPath) checkChanges(read(currentPath), next, process.argv.includes("--allow-large"));
} catch (error) {
  problems.push(error instanceof Error ? error.message : String(error));
}
for (const problem of problems) console.error(`NG  ${problem}`);
console.log(problems.length ? "不合格：公開できません" : "合格");
process.exit(problems.length ? 1 : 0);
