---
name: airoute-ui-design
description: >-
  Defines Airoute's Precision AI Infrastructure design system, semantic token rules,
  anti-AI-slop checklist, and WCAG/interaction quality floor. Use this skill whenever
  creating, modifying, reviewing, or refactoring React components, layouts, charts,
  modals, landing pages, or CSS in `web/`.
---

# Airoute Frontend Design System Skill

Synthesized from:
- **`anthropics/skills` (`frontend-design`)**: intentional visual identity, restraint, single memorable focal anchor, purposeful motion.
- **`pbakaus/impeccable`**: deterministic anti-slop guardrails (no nested cards, no emoji/icon-tile soup, no color-era drift).
- **`vercel-labs/agent-skills` (`web-design-guidelines`)**: `tabular-nums`, `:focus-visible`, semantic controls, touch targets, reduced motion.
- **`arumwu/design-md-skill` (Linear / Vercel / OpenRouter)**: high-density precision infrastructure aesthetic.

## 1. Visual Identity & Aesthetic Direction

- **Positioning**: Enterprise, high-concurrency AI routing gateway (**Precision AI Infrastructure**).
- **Surface Hierarchy**:
  - Use **1px semantic hairline borders** (`border-light`) and subtle tonal elevation (`bg-page` -> `bg-surface` -> `bg-subtle`) instead of heavy drop shadows or glowing neon gradients.
  - Light mode uses crisp neutral alabaster canvas (`#F8F9FB`) + pure white surfaces (`#FFFFFF`) with subtle micro-shadow (`0 1px 2px rgba(16, 24, 40, 0.04)`).
  - Dark mode uses deep obsidian neutral (`#0B0D10`) + elevated charcoal (`#12151B`) with top-edge specular hairline (`inset 0 1px 0 rgba(255, 255, 255, 0.03)`).
- **Accent Discipline**:
  - Primary accent (`brand`) is reserved for primary CTAs, active navigation, focused rings, and key active chart elements.
  - Status accents are strictly semantic: `emerald` (healthy / success), `amber` (warning / half-open / off-peak), `rose` (error / tripped / destructive). Never scatter rainbow hues (`pink`, `purple`, `cyan`, `teal`) decoratively.

## 2. Semantic Token Contract (`web/src/index.css`)

Always use semantic Tailwind v4 tokens or `.ui-*` primitives. Never hardcode legacy hexes or mismatched dark surfaces.

| Role | Token / Utility | Avoid |
| :--- | :--- | :--- |
| App canvas | `bg-page` | `bg-[#F7F7F5]`, `dark:bg-[#111214]` |
| Primary surface / card / modal | `bg-surface`, `.ui-card` | `dark:bg-[#111726]`, `dark:bg-[#131b2e]`, `dark:bg-slate-900` |
| Subtle surface / track / hover | `bg-subtle` | `bg-[#F0F1F2]`, `dark:bg-slate-800` |
| Hairline border | `border-light` | `border-[#E4E6E9]`, `border-slate-200`, `dark:border-slate-700` |
| Primary / secondary text | `text-primary`, `text-secondary` | `text-[#202124]`, `text-slate-500` |
| Brand accent / active / tint | `bg-brand`, `text-brand-active`, `bg-brand-selected` | `text-indigo-500`, `bg-indigo-600`, purple gradients |
| Code / terminal surface | `bg-code-bg text-code-text` | ad-hoc `bg-slate-950` mismatches |

### Z-Index Scale
- Sticky header: `z-20`
- Sidebar drawer / backdrop & dropdown menus: `z-30`
- Floating Copilot launcher: `z-40`
- Standard dialogs & drawers: `z-50`
- One-time secret dialogs (`OneTimeKeyDialog`): `z-[70]`
- Global destructive confirmation (`ConfirmDialog`): `z-[80]`
- Toast notifications: `z-[9999]`

## 3. Anti-AI-Slop Hard Rules (`impeccable`)

1. **Zero Unicode Emojis or Raw Glyph Close Buttons in UI Chrome**
   - Never place emojis (`⚡`, `🌐`, `👤`, `🔑`, `🐢`, `💡`, `🎨`, `🔊`, `⚠️`) in logos, buttons, `<select>` options, `<optgroup>` labels, badges, or headings.
   - Never use raw `✕` characters for dismiss buttons; always render `lucide-react` `<X className="w-4 h-4" />` with an accessible `aria-label` or `title`.
2. **No "Cards-in-Cards" (`nested-cards`)**
   - Do not nest bordered gray rounded cards inside a `.ui-card`.
   - Flatten inner metric groups inside a `.ui-card` using `divide-y` / `md:divide-x divide-light`, spacing, and typography contrast.
3. **No Back-to-Back Identical Card Grids on Marketing Pages**
   - Give the landing hero **one memorable architectural focal anchor** (e.g., routing topology diagram).
   - Alternate visual rhythm across sections (Bento capability grid -> terminal endpoint matrix -> structured billing rules) instead of repeating identical 4-column icon-tile cards.
4. **No Distorted SVG Data Visualizations**
   - Never put `<circle>` markers inside an `<svg preserveAspectRatio="none">` (they stretch into horizontal ovals).
   - Always add `vectorEffect="non-scaling-stroke"` to responsive SVG `<polyline>` / `<path>` strokes so line weight remains crisp at every viewport aspect ratio.
5. **No CJK Micro-Uppercase Wide Tracking**
   - Do not apply `uppercase tracking-wider` to `10px–11px` Chinese labels (sidebar group headers, table headers, section titles); Chinese glyphs look sparse and blurry. Keep CJK labels `11px–12px` with crisp weight and normal tracking.
6. **No Redundant Bilingual Parentheticals in Chinese Mode**
   - Avoid clutter like `全平台实时速率遥测 (Platform Telemetry)` inside headings. Reserve dual-language text strictly for protocol identifiers or domain metrics (`TTFT`, `RPM`, `TPM`, `SLA`).
7. **No Fake/Empty Placeholder Tables**
   - Never ship rows repeating the same placeholder copy (`按模型定价配置`) in every cell; show concrete billing dimensions and policy semantics while stating that live rates come from console configuration.

## 4. Typography, Accessibility & Performance Floor

- **Offline-First Font Stack**: Never add external render-blocking Google Fonts links in `web/index.html` (enterprise / mainland CN deployments stall 20–75s on blocked TCP SYN). Use local/system precision stacks including `PingFang SC`, `Hiragino Sans GB`, `Microsoft YaHei UI`, and monospace fallbacks.
- **Tabular Figures**: Apply `font-mono tabular-nums` to all KPIs, latencies, percentages, costs, counts, timestamps, and table numbers so digits align vertically and never jitter on live updates.
- **Theme Initialization**: Keep `.dark` applied synchronously via same-origin `web/public/theme-init.js` loaded in `web/index.html` `<head>` before first paint (honoring `script-src 'self'`, reading `localStorage.getItem('airoute_theme')`, and falling back to `prefers-color-scheme: dark`). Never animate body colors on initial paint.
- **Keyboard Focus**: Never strip outlines with bare `outline-none`. Use `:focus-visible` (`focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand/35`) on buttons, links, icon buttons, and custom interactive items.
- **Interactive Semantics**: Use `<button type="button">` or `<a href>` instead of clickable `<div>`/`<span>`. Ensure icon-only buttons carry `aria-label` (or clear `title`).
- **Reduced Motion**: Keep `@media (prefers-reduced-motion: reduce)` honored in `web/src/index.css`.
- **Dark / Light Parity**: Every overlay, dropdown, toast, chart tooltip, and status badge must be verified for crisp contrast in both light and dark themes.

## 5. Repository Constraints & Verification

Per `docs/ENGINEERING_GUIDELINES.md`:
- Keep business source files **≤ 300 lines** and functions **≤ 60 lines** (split cohesive subcomponents/hooks instead of growing monolithic views).
- Use 2-space indentation, single quotes, and semicolons in JS/JSX.
- Memoize expensive parsing (`marked.lexer`) and lazily mount closed modals so `React.lazy` chunks stay split.
- After any UI change, run and pass:
  ```bash
  cd web && npm run lint && npm run test && npm run build
  ```
  When modifying static asset routing in `web/web.go`, also run:
  ```bash
  go test -race -count=1 ./web/...
  ```
