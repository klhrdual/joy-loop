# 💌 Stranger Card Exchange

Write a warm card for a stranger, instantly receive one back.
No accounts, no feeds, no algorithm — just words, one exchange at a time.

**Zero-build static site**: HTML5 + vanilla CSS + ES modules. Drop it on
GitHub Pages (or any static host) and it just works.

## ✨ Features

- **Friendly landing → 3-step exchange** — pick your vibe → write a card →
  receive one back
- **Two-dimension tags** — optional Role/Stage (0–1) + Current State (0–2),
  with tiered matching fallbacks so nobody goes home empty-handed
- **Weighted matching** — tag precision + letter-length similarity + exposure
  fairness, with a random draw among the top 5 candidates (SQL RPC)
- **Community card templates** — anyone can contribute paper designs via PR
- **Live preview** — switch stationery while you write
- **Font-size modes** — Auto / Small / Medium / Large, shared by the writer,
  the reader and the exported image (stored on every card)
- **Honest timestamps** — relative while fresh ("5h ago"), full local date-time
  once older, shown on cards and burned into exported images
- **Download as image** — 2× PNG export via Canvas, with copy/.txt fallback;
  cards render at a fixed 560×420 design size scaled to any screen
- **Card language** — auto-detected, manually adjustable, same-language
  matching preferred (cross-language fallback so nobody gets silence)
- **Thoughtful guards** — anti-fluff message checks, draft autosave,
  send-lock, 30s cooldown, one ❤️ per card per browser
- **Mobile-first** — 44px touch targets, thumb-zone buttons, 3D card flip
- **i18n** — English & 繁體中文 built in (`js/i18n.js`, zero dependencies)

## 🚀 Quick start

```bash
# any static server works
python3 -m http.server 8000
# or
npx serve .
```

Open <http://localhost:8000>. Without Supabase the site runs in **demo mode**
(cards stay in your browser) — perfect for trying it out or designing templates.

## 🗄️ Connect Supabase (5 minutes)

1. Create a free project at [supabase.com](https://supabase.com).
2. Open **SQL Editor** → paste the whole [`supabase_setup.sql`](./supabase_setup.sql) → **Run**.
   (Creates the `cards` table, seed cards, RPCs and RLS policies.)
3. Copy your **Project URL** and **anon public key** into `js/config.js`.

## 🌍 Deploy to GitHub Pages

1. Push this folder to a GitHub repository.
2. **Settings → Pages → Build and deployment → Deploy from a branch** → `main` / `(root)`.
3. Done. All paths are relative, so sub-path hosting (`https://<username>.github.io/<repo>/`)
   works out of the box.

## 🎨 Add your own card template

See [CONTRIBUTING.md](./CONTRIBUTING.md) — a beginner-friendly, step-by-step guide.
Templates are single CSS files registered in [`templates/registry.json`](./templates/registry.json).

## 🧩 How the pieces fit

| File | Role |
| ---- | ---- |
| `index.html` | Semantic single-page app (3 steps) |
| `css/main.css` | Mobile-first styles, transitions, flip animation |
| `js/config.js` | Supabase keys, tag list (single source of truth), limits |
| `js/i18n.js` | Tiny i18n engine (`en`, `zh-TW`, extensible) |
| `js/app.js` | Flow, matching, live preview, warmth interactions |
| `templates/registry.json` | Registry of card templates |
| `supabase_setup.sql` | One-click database setup (table + RLS + RPCs + seeds) |

Tags are stored in the database as English codes (`exam_prep`, `anyone`, …)
and translated in the UI, so people across languages can match each other's cards.
