# SCI802 — ICT & Research Methodology Flashcards

A self-contained, spaced-repetition flashcard web app for the postgraduate course
**SCI802: ICT and Research Methodology** (FULAFIA PG Lecture Manual, Prof. Joshua Abah).
94 graduate-level cards across all 15 modules.

No build step, no framework, no backend — just static files. Progress is saved in the
browser via `localStorage`.

## What's inside

| File | Purpose |
|------|---------|
| `index.html` | App shell |
| `styles.css` | Styling (light + dark themes) |
| `app.js`     | SM-2 spaced-repetition engine, queue, persistence |
| `cards.js`   | The deck — edit this to add/change cards |
| `.nojekyll`  | Tells GitHub Pages to serve files as-is |

## Run it locally

Just open `index.html` in a browser. (Fonts load from Google Fonts, so you need a connection
the first time; everything else is local.)

## Deploy to GitHub Pages

1. Create a new repository and push these files to the root (or to a `/docs` folder).
2. In the repo, go to **Settings → Pages**.
3. Under **Build and deployment → Source**, choose **Deploy from a branch**.
4. Pick your branch (e.g. `main`) and the folder (`/root` or `/docs`), then **Save**.
5. Wait a minute; your deck is live at `https://<your-username>.github.io/<repo>/`.

That's it — no Jekyll config needed.

## How studying works

Cards are scheduled with the **SM-2** algorithm (the SuperMemo-2 method used by Anki):

- After revealing an answer, rate your recall: **Again / Hard / Good / Easy** (keys `1`–`4`).
- Each button previews when the card will next appear.
- *Again* sends the card back into the current session; the others push it days, weeks, or
  months ahead depending on how well you know it.
- A card counts as **Mastered** once its interval reaches 21 days.

**Keyboard:** `Space` reveals the answer · `1` Again · `2` Hard · `3` Good · `4` Easy.

Use the syllabus list to study a single module; the badge shows how many cards are due in each.

## Editing the deck

Open `cards.js` and add entries to the `CARDS` array:

```js
{ id: "m3-21", module: 3,
  front: "Your question…",
  back:  "Your answer…" }
```

`id` must be unique; `module` must match a key in the `MODULES` object at the top of the file.
Reload the page and your cards appear. Existing progress is keyed by `id`, so changing a card's
wording keeps its review history.

To wipe all progress, use the **Reset progress** button in the app.
