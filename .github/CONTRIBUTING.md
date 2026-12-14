# Contributing to Stranger Card Exchange 💌

First off — thank you! This project exists so strangers can leave kind words
for each other, and community-designed card templates are its heart.
Even if you have never opened a Pull Request before, this guide walks you
through everything.

## Ways to contribute

| Type | Where |
| ---- | ----- |
| 🎨 Design a card template | `templates/` + `templates/registry.json` |
| 🌍 Add a translation | `js/i18n.js` |
| 🐛 Fix a bug / improve docs | anywhere |

---

## 1. Run the project locally

There is **no build step** — it is plain HTML/CSS/JS. The only rule: open it
through a local web server (not `file://`), because ES Modules and `fetch()`
need HTTP.

Pick whichever you have:

```bash
# Python
python3 -m http.server 8000

# Node.js
npx serve .
```

Then visit <http://localhost:8000>.
(VS Code users: the **Live Server** extension works great.)

> The site runs in **demo mode** until you connect Supabase — you can design
> and test templates without a database. See `README.md` to connect one.

## 2. Add a new card template (the most wanted contribution 🎨)

A template is one CSS file that styles the postcard. Cards are built from
a few standard classes:

| Class | What it is |
| ----- | ---------- |
| `.card-surface` | The postcard itself — background, border, shadow, text color |
| `.card-body` | The message text |
| `.card-signature` | The sign-off (“— A Kind Stranger”) |
| `.card-date` | The date in the corner |
| `.card-tags` / `.card-tag-chip` | *(optional)* the little tag chips |

### Step by step

1. **Branch** from `main`:
   ```bash
   git checkout -b feat/template-my-lofi-diary
   ```
2. **Copy an existing template** as your starting point:
   ```bash
   cp templates/minimal-paper.css templates/my-lofi-diary.css
   ```
   File names: lowercase, matching your template id (hyphens or underscores).
3. **Style only the standard classes above.** Your CSS must:
   - ✅ Be self-contained: **no external fonts, images, `@import`, JavaScript
     or tracking** — system font stacks only.
   - ✅ Keep text readable (aim for WCAG AA contrast) even for 250-character
     messages.
   - ✅ Use **`px` font sizes inside the card** — cards render at a fixed
     560×420 design size and are scaled to fit the screen, so `rem`/`em`
     (which react to browser font-size settings) would break the uniform
     layout.
   - ✅ Not style anything outside the card classes — page styles live in
     `css/main.css`, and your file is loaded *after* it, so your rules win.
   - ✅ Use **relative paths only** (`./templates/...`), never `/absolute`.
4. **Register the template** in `templates/registry.json`:
   ```json
   {
     "id": "my-lofi-diary",
     "name": "My Lofi Diary",
     "author": "your-github-handle",
     "cssPath": "./templates/my-lofi-diary.css",
     "isDark": false
   }
   ```
   - `id` must equal the CSS file name without `.css`.
   - `isDark`: `true` if your background is dark (adapts the preview backdrop).
5. **Test it**:
   - Step 2 live preview (switch templates while writing) and the Step 3
     received card.
   - Mobile width (~375px) and desktop.
   - Both English and 繁體中文 (labels get longer).
6. **Commit & push**:
   ```bash
   git add templates/my-lofi-diary.css templates/registry.json
   git commit -m "feat: add my-lofi-diary card template"
   git push origin feat/template-my-lofi-diary
   ```
7. **Open a Pull Request** to `main`. A checklist appears automatically —
   fill it in and attach a screenshot 📸.

## 3. Git workflow for first-timers

1. **Fork** this repo (top-right **Fork** button on GitHub).
2. **Clone your fork**:
   ```bash
   git clone https://github.com/<your-username>/<repo-name>.git
   cd <repo-name>
   ```
3. **Create a branch** for your change (see above). One branch = one feature.
4. **Commit** small and often. Message style: `feat: …`, `fix: …`, `docs: …`,
   `i18n: …`.
5. **Push** and open a **Pull Request to `main`**.
   Don't worry about making it perfect — reviewers will help you.

## 4. Add a translation 🌍

1. Open `js/i18n.js`.
2. Copy the whole `en` block, rename the key to a language code
   (e.g. `ja`, `ko`, `vi`).
3. Translate every value — keep the `tag.*` keys and `{placeholders}` intact.
4. Register it in `LANGUAGES` with its native label, e.g.
   `{ code: "ja", label: "日本語" }`.
5. The header language switcher picks it up automatically.

## 5. Ground rules

- Vanilla HTML/CSS/JS only — no build tools, no frameworks, no npm packages.
- Mobile-first: interactive elements need ≥ 44px touch targets.
- No malicious code, trackers, or content you don't have the right to share.
- Be the kind stranger the project is named after. 💛

## Questions?

Open an issue — no question is too small.
