/**
 * Stranger Card Exchange — tiny i18n engine (zero dependencies)
 * -------------------------------------------------------------
 * How it works:
 *   • Elements declare what they display with attributes:
 *       data-i18n                → textContent
 *       data-i18n-placeholder    → placeholder attribute
 *       data-i18n-aria-label     → aria-label attribute
 *   • JavaScript calls t("key", { var: value }) for dynamic strings.
 *   • The chosen language is persisted in localStorage.
 *
 * ➜ To add a language (e.g. Japanese):
 *   1. copy the whole `en` block below, rename the key to "ja",
 *   2. translate every value — keep `tag.*` keys and {placeholders} intact,
 *   3. register it in LANGUAGES with its native label.
 * The header switcher picks it up automatically.
 */

const DICTS = {
  en: {
    "meta.title": "Stranger Card Exchange · Leave a note, get one back",

    "a11y.skip": "Skip to content",

    "app.title": "Stranger Card Exchange",
    "app.tagline": "Leave a warm note for a stranger — receive one back.",
    "app.demoBanner":
      "Demo mode: Supabase isn't connected yet — cards live only in this browser. See README.md to go live.",
    "lang.aria": "Switch language",

    "step0.start": "Start",
    "step0.back": "Back to start",
    "step0.github": "♥ Open source on GitHub",
    "step0.how1": "Pick the tags that match your vibe",
    "step0.how2": "Write a warm card for a stranger",
    "step0.how3": "Receive one back that gets you",

    "stepper.step1": "Your vibe",
    "stepper.step2": "Write",
    "stepper.step3": "Receive",

    "step1.title": "How are you, really?",
    "step1.subtitle":
      "All optional — share as much or as little as you like. Everyone gets a card.",
    "step1.roleTitle": "Your role or stage",
    "step1.roleHint": "Optional — pick one, or skip.",
    "step1.stateTitle": "How you feel right now",
    "step1.stateHint": "Optional — pick up to 2.",
    "step1.counter": "Selected {n}",
    "step1.cta": "Next: write a card",

    "step2.title": "Write a card for a stranger",
    "step2.subtitle": "Your words will land on someone's screen exactly when they need them.",
    "step2.targetTitle": "Who is it for?",
    "step2.targetHint": "Pre-filled from your vibe — adjust freely, or send to anyone.",
    "step2.roleTitle": "Their role or stage",
    "step2.stateTitle": "Their current state",
    "step2.anyoneQuick": "🎁 Send to anyone",
    "step2.templateTitle": "Pick the paper",
    "step2.messageLabel": "Your message",
    "step2.messagePlaceholder":
      "Dear stranger,\n\nWhatever today looks like for you — I hope this finds you at the right moment…",
    "step2.signatureLabel": "Sign as (optional)",
    "step2.signaturePlaceholder": "A Kind Stranger",
    "step2.previewTitle": "Live preview",
    "step2.previewHint": "Your words will appear here…",
    "step2.back": "Back",
    "step2.cta": "Send it into the world",
    "step2.sending": "Sending…",
    "step2.errEmpty": "Write a few words first 💌",
    "step2.errTooShort": "A few more words, please — at least 15 characters. 💌",
    "step2.errTooRepetitive": "That looks like a test run — write something from the heart. 💌",
    "step2.langLabel": "Card language",
    "step2.langSuggestTo": "Switch to {lang}",

    "fontSize.label": "Font size",
    "fontSize.auto": "Auto",
    "fontSize.sm": "Small",
    "fontSize.md": "Medium",
    "fontSize.lg": "Large",

    "step3.title": "You've got mail!",
    "step3.subtitle": "A stranger left this for someone like you.",
    "step3.cardFor": "For you",
    "step3.openHint": "Tap to open",
    "step3.warmth": "Send Warmth ❤️",
    "step3.warmthSent": "Warmth sent ❤️",
    "step3.warmthToast": "Your warmth was delivered ❤️",
    "step3.again": "Write another",
    "step3.empty":
      "Every matching card has been claimed — but yours is on the wall now. Come back a little later.",
    "step3.stillEmpty": "Still nothing new — come back a little later 🕊️",
    "step3.retry": "Look again",
    "step3.downloadImage": "Download Image 🖼️",
    "step3.imageSaved": "Card image downloaded 🖼️",
    "step3.copyFallbackToast": "Couldn't export an image — card text copied instead 📋",
    "step3.txtFallbackToast": "Couldn't export an image — downloaded as a text file instead 📄",

    "card.anonSignature": "A Kind Stranger",
    "card.writtenAgo": "Written {ago} · {period}",
    "card.fromStrangerAlso": "From a stranger also in {tags}",
    "card.otherLangHint": "This card is written in {lang} — warmth needs no translation ❤️",

    "toast.maxTags": "You can pick up to {n} tags.",
    "toast.cooldown": "Easy there — next exchange in {s}s.",
    "toast.error": "Something went wrong. Please try again.",

    "footer.note": "No accounts, no feeds. Just words between strangers.",
    "footer.oss": "♥ Add your own card template — see CONTRIBUTING.md",

    "time.justNow": "just now",
    "time.minutesAgo": "{n} min ago",
    "time.hoursAgo": "{n} h ago",
    "time.daysAgo": "{n} days ago",
    "time.morning": "Morning",
    "time.afternoon": "Afternoon",
    "time.evening": "Evening",
    "time.lateNight": "Late Night",
    "langName.en": "English",
    "langName.zh-TW": "Traditional Chinese",
    "langShort.en": "EN",
    "langShort.zh-TW": "繁中",

    "tag.high_school_exam": "High School & Exams",
    "tag.university_grad": "University & Grad School",
    "tag.entry_worker": "Fresh Graduate / New Job",
    "tag.working_pro": "Working Life",
    "tag.job_seeking_pivot": "Job Hunting & Pivots",
    "tag.caregiver_parent": "New Parent / Caregiving",
    "tag.taking_break": "On a Break",
    "tag.just_human": "Just Human",
    "tag.burned_out": "Running on Empty",
    "tag.anxious_unsure": "Anxious & Unsure",
    "tag.need_courage": "Need a Little Courage",
    "tag.late_night_up": "Late-Night Awake",
    "tag.relationship_tangle": "Relationship Tangles",
    "tag.small_joy": "Small Joys",
    "tag.anyone": "Anyone",
  },

  "zh-TW": {
    "meta.title": "陌生人卡片交換 · 留一張暖卡，換一張回來",

    "a11y.skip": "跳到主要內容",

    "app.title": "陌生人卡片交換",
    "app.tagline": "留一張暖卡給陌生人，也換一張回來。",
    "app.demoBanner":
      "示範模式：尚未連接 Supabase，卡片只會存在這個瀏覽器。正式上線請參考 README.md。",
    "lang.aria": "切換語言",

    "step0.start": "開始",
    "step0.back": "回到首頁",
    "step0.github": "♥ GitHub 開源專案",
    "step0.how1": "選擇貼近你近況的標籤",
    "step0.how2": "寫一張給陌生人的暖卡",
    "step0.how3": "換回一封懂你的信",

    "stepper.step1": "你的近況",
    "stepper.step2": "寫卡片",
    "stepper.step3": "收卡片",

    "step1.title": "你現在，還好嗎？",
    "step1.subtitle": "全部可選——想說多少都可以，每個人都會換到一張卡片。",
    "step1.roleTitle": "你的身分與階段",
    "step1.roleHint": "可選，最多 1 個，也可以跳過。",
    "step1.stateTitle": "你現在的狀態",
    "step1.stateHint": "可選，最多 2 個。",
    "step1.counter": "已選 {n}",
    "step1.cta": "下一步：寫張卡片",

    "step2.title": "寫一張給陌生人的卡片",
    "step2.subtitle": "你的文字，會在某個人最需要的時刻，剛好出現在螢幕上。",
    "step2.targetTitle": "想寫給誰？",
    "step2.targetHint": "已依你的近況預填——可自由增減，或送給任何人。",
    "step2.roleTitle": "對方的身分與階段",
    "step2.stateTitle": "對方的當下狀態",
    "step2.anyoneQuick": "🎁 送給任何人",
    "step2.templateTitle": "挑一種信紙",
    "step2.messageLabel": "卡片內容",
    "step2.messagePlaceholder":
      "親愛的陌生人：\n\n不管你今天過得如何，希望這張卡片，剛好落在你需要的時刻……",
    "step2.signatureLabel": "署名（選填）",
    "step2.signaturePlaceholder": "一位善意的陌生人",
    "step2.previewTitle": "即時預覽",
    "step2.previewHint": "你寫的字會出現在這裡……",
    "step2.back": "返回",
    "step2.cta": "把卡片送進世界",
    "step2.sending": "傳送中……",
    "step2.errEmpty": "先寫幾句話吧 💌",
    "step2.errTooShort": "再多寫幾個字吧——至少 15 個字。💌",
    "step2.errTooRepetitive": "這看起來像隨手測試——寫點真心話吧。💌",
    "step2.langLabel": "卡片語言",
    "step2.langSuggestTo": "切換為{lang}",

    "fontSize.label": "字體大小",
    "fontSize.auto": "自動",
    "fontSize.sm": "精巧",
    "fontSize.md": "適中",
    "fontSize.lg": "舒適大字",

    "step3.title": "你收到一張卡片！",
    "step3.subtitle": "一位陌生人為「像你這樣的人」寫下了這段話。",
    "step3.cardFor": "給你",
    "step3.openHint": "點一下開啟",
    "step3.warmth": "送出溫暖 ❤️",
    "step3.warmthSent": "已送出溫暖 ❤️",
    "step3.warmthToast": "你的溫暖已經送達 ❤️",
    "step3.again": "再交換一張",
    "step3.empty":
      "符合的卡片都被領完了——不過你的卡片已經掛上卡片牆，稍後再回來看看。",
    "step3.stillEmpty": "暫時還沒有新卡片——晚點再來看看 🕊️",
    "step3.retry": "再找一次",
    "step3.downloadImage": "下載卡片圖 🖼️",
    "step3.imageSaved": "卡片圖片已下載 🖼️",
    "step3.copyFallbackToast": "圖片匯出失敗——已為你複製卡片內容 📋",
    "step3.txtFallbackToast": "圖片匯出失敗——已改下載純文字檔 📄",

    "card.anonSignature": "一位善意的陌生人",
    "card.writtenAgo": "寫於{ago}的{period}",
    "card.fromStrangerAlso": "來自一位同樣在 {tags} 的陌生人",
    "card.otherLangHint": "這張卡片以{lang}寫成——溫暖不需要翻譯 ❤️",

    "toast.maxTags": "最多只能選 {n} 個標籤。",
    "toast.cooldown": "別急——再 {s} 秒才能交換。",
    "toast.error": "發生錯誤，請再試一次。",

    "footer.note": "沒有帳號、沒有動態牆，只有陌生人之間的文字。",
    "footer.oss": "♥ 想設計自己的卡片模板？請看 CONTRIBUTING.md",

    "time.justNow": "剛剛",
    "time.minutesAgo": "{n} 分鐘前",
    "time.hoursAgo": "{n} 小時前",
    "time.daysAgo": "{n} 天前",
    "time.morning": "清晨",
    "time.afternoon": "午間",
    "time.evening": "傍晚",
    "time.lateNight": "深夜",
    "langName.en": "英文",
    "langName.zh-TW": "繁體中文",
    "langShort.en": "EN",
    "langShort.zh-TW": "繁中",

    "tag.high_school_exam": "升學・大考",
    "tag.university_grad": "大學・研究所",
    "tag.entry_worker": "新鮮人・剛入職",
    "tag.working_pro": "上班族日常",
    "tag.job_seeking_pivot": "求職・轉職・創業",
    "tag.caregiver_parent": "新手爸媽・家庭照顧",
    "tag.taking_break": "休息充電中",
    "tag.just_human": "只想當個人類",
    "tag.burned_out": "有點累・快沒電",
    "tag.anxious_unsure": "焦慮・對下一步迷惘",
    "tag.need_courage": "需要一點勇氣",
    "tag.late_night_up": "深夜還沒睡",
    "tag.relationship_tangle": "人際・感情卡關",
    "tag.small_joy": "小確幸・想傳遞善意",
    "tag.anyone": "任何人",
  },
};

/** Languages shown in the header switcher (label stays in its own language). */
export const LANGUAGES = [
  { code: "en", label: "EN" },
  { code: "zh-TW", label: "繁中" },
];

const STORAGE_KEY = "scx.lang";

const ATTR_HANDLERS = [
  ["data-i18n", (el, text) => (el.textContent = text)],
  ["data-i18n-placeholder", (el, text) => el.setAttribute("placeholder", text)],
  ["data-i18n-aria-label", (el, text) => el.setAttribute("aria-label", text)],
  ["data-i18n-title", (el, text) => el.setAttribute("title", text)],
];

let currentLang = "en";
const listeners = new Set();

/** Pick the saved language, else the best browser match, else English. */
function resolveLang() {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved && DICTS[saved]) return saved;
  } catch {
    /* storage unavailable */
  }
  const candidates = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const candidate of candidates) {
    if (DICTS[candidate]) return candidate;
    const base = String(candidate).split("-")[0];
    const match = Object.keys(DICTS).find((code) => code.split("-")[0] === base);
    if (match) return match;
  }
  return "en";
}

/** Translate a key, with {placeholder} substitution. Falls back to English, then the key itself. */
export function t(key, vars = {}) {
  const dict = DICTS[currentLang] ?? DICTS.en;
  let text = dict[key] ?? DICTS.en[key] ?? key;
  for (const [name, value] of Object.entries(vars)) {
    text = text.split(`{${name}}`).join(String(value));
  }
  return text;
}

export function getLang() {
  return currentLang;
}

/** Subscribe to language changes. Returns an unsubscribe function. */
export function onChange(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** Re-apply translations to every attributed element under `root`. */
export function applyTranslations(root = document) {
  for (const [attr, apply] of ATTR_HANDLERS) {
    root.querySelectorAll(`[${attr}]`).forEach((el) => apply(el, t(el.getAttribute(attr))));
  }
}

export function setLang(lang) {
  if (!DICTS[lang] || lang === currentLang) return;
  currentLang = lang;
  try {
    localStorage.setItem(STORAGE_KEY, lang);
  } catch {
    /* ignore */
  }
  document.documentElement.setAttribute("lang", lang);
  document.title = t("meta.title");
  applyTranslations();
  renderSwitcher();
  listeners.forEach((fn) => fn(currentLang));
}

export function initI18n() {
  currentLang = resolveLang();
  document.documentElement.setAttribute("lang", currentLang);
  document.title = t("meta.title");
  renderSwitcher();
  applyTranslations();
}

function renderSwitcher() {
  const host = document.getElementById("langSwitcher");
  if (!host) return;
  host.innerHTML = "";
  for (const { code, label } of LANGUAGES) {
    const btn = document.createElement("button");
    btn.type = "button";
    btn.className = "lang-btn" + (code === currentLang ? " is-active" : "");
    btn.textContent = label;
    btn.setAttribute("lang", code); // keep each label in its own language for screen readers
    btn.setAttribute("aria-pressed", String(code === currentLang));
    btn.addEventListener("click", () => setLang(code));
    host.appendChild(btn);
  }
}
