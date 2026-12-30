# Spinyl

Single-file [Spicetify](https://spicetify.app) extension for the Spotify desktop app on Windows. It replaces the album cover with a photo of the album's real vinyl record, turning with the music, in the Now Playing panel, full screen and lyrics. Looks only: no prices or shopping. What users see is described in README.md. The Android app is a separate repo, Spinyl-Android.

**Keep this file current and short.** A pull request that changes something described here updates it too. Replace what is no longer true, and leave out what the code already shows.

## Commands

```
npm install           # once, for the tests
npm run build         # src/ -> spinyl.js, needs Python
node test/test.mjs 2  # one part, 1 to 5, several minutes for some
npm test              # all five parts
```

- Never edit `spinyl.js` by hand. Edit `src/`, build, and commit both: people install that file from the repo. The Spicetify Marketplace also loads it straight from `main` (`manifest.json`), so a merge reaches everyone within about half a day. Don't move or rename `spinyl.js`, `manifest.json` or the picture it names.
- The tests use a mock Spotify page, made-up servers and the installed Chrome (`CHROME=<path>` for another).
- Run only the parts a change touches. Timing checks, mostly in part 4, can fail on a busy computer: run that part alone and compare with `main` before looking for a bug.

## Git

- Work on a branch and open a pull request. Don't push to `main` or force-push, and merge only when the owner says so.

## Code

- `src/main.js`: the engine (search, photo checks, cutting out, saving, turning). `makeshift.js`, `check.js` and `ui.js` are pasted into it at build time and share its scope. No imports.
- `src/ui.js`: everything on screen. It gets the engine as an object; the comment at its top lists the interface.
- Both files are large and have long lines. Search for a function by name instead of reading them whole.
- Song to record: `update()` > own photo, saved records or `search()` > `findDisc()`, `isRecord()`, `cutDisc()` in a worker > `order()`. `offColor()` decides when a made-up record is shown instead.
- A made-up record is drawn twice (`press()`): small so that a pick shows at once, then at full size. Both have to look the same, so random numbers mustn't depend on the size.
- Spotify's cover: `rvFindCover()` finds it, `rvFreeBox()` sizes the record. Spotify's elements are hidden, never removed.

## Decisions, ask the owner before changing

- Spotify keeps its own screen, controls and lyrics. Only the cover changes, and extras can be switched off.
- The background comes from the cover's own colors, never one flat color.
- Record photos stay natural. Strong sharpening, contrast and AI upscaling were tried and turned down.
- Records in the cover's colors and special pressings first, plain black last. If only plain black exists, show a made-up colored one, named as such, with the real one a click away.
- When in doubt, refuse a photo: a wrong picture is worse than none.
- Song changes are one smooth movement. Spotify's cover never flashes up between two records.
- Discogs photos: non-commercial, deleted after six hours, always with the "Data provided by Discogs" link. The token goes only to Discogs, never through the proxy.
- Stored data and `window.__realVinyl` keep the old name Real Vinyl. Renaming them loses tokens and photos.

## Pitfalls

- Spotify's class names change with most releases. Use ids, `data-testid` and what an element looks like. After a Spotify update, look at `RV_SURFACES` and `RV_COVER_MARKERS` first.
- The music may play on a phone, with Spotify on the laptop as its remote. State comes back about a second late and orders can cross, so send one order when the hand lets go, and read the time with `songTime()`, not `getProgress()`. Part 5 tests this.
- While Spotify changes its cover the record is held (`holdStill()` to `watchChange()`). Nothing may change the layout then: lyrics that come or go wait for the end, and the record, lyrics and name move together. The next cover can wait beside the view before it slides in, so check `inView()`. Moving the record to another part of the page needs its transitions off, and `glide()` for the movement.
- Don't use `toBlob()` for something that is shown at a song change: it waits for idle moments, a second or more.
- The mock page misses real problems, so say when a change wasn't tried in the real Spotify.
- Worker code is passed as text (`${findDisc}` and so on). A new helper has to be added to that list.
- Raising the number in the keys `dg16`, `ca16` or `pick10` deletes everyone's saved records.
- Chromium frees pictures late: give them back with `giveBack()`. Don't set the record's angle in every frame at normal speed. Both cost hundreds of megabytes.
- `tidyStyles()` fixes a Spicetify bug that makes the library jump, and must run even when the vinyl is off.
