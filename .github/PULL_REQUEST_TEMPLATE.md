## What does this PR do?

<!-- Example: Adds a new card template "sunset-linen" -->

## Type of change

- [ ] 🎨 New card template
- [ ] 🌍 Translation / i18n
- [ ] 🐛 Bug fix
- [ ] 📝 Docs
- [ ] Other

## Screenshots

<!-- 📸 Required for card templates: mobile (375px) and desktop -->

| Mobile | Desktop |
| ------ | ------- |
|  |  |

## Checklist

- [ ] I added a standalone CSS file under `templates/` (one template per file)
- [ ] I registered the template in `templates/registry.json` (`id`, `name`, `author`, `cssPath`, `isDark`)
- [ ] I only styled the standard classes: `.card-surface`, `.card-body`, `.card-signature`, `.card-date` (plus optional `.card-tags` / `.card-tag-chip`)
- [ ] The CSS is self-contained — no external fonts/images, no JavaScript, no tracking scripts
- [ ] All paths are relative (e.g. `./templates/my-card.css`), nothing starts with `/`
- [ ] Tested on mobile (375px) and desktop, in both the Step 2 preview and the Step 3 received card
- [ ] Long messages (250 characters) still look good and text stays readable
- [ ] No malicious code, and I have the right to submit this content
