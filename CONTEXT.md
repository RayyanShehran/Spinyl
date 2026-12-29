# Context

Background for working on Spinyl's code: what it is, how it is put together, what has been decided and what tends to go wrong. Installing and using it is covered in [README.md](README.md). When this file and the code disagree, the code is right, so please fix this file.

**Keep this file current.** Every pull request that changes something described here (files, build and tests, how it works, what is saved, a decision, a known problem) updates this file in the same pull request. Replace what is no longer true instead of adding a note about the change. Fixes that change nothing described here don't need an edit.

## What it is

Spinyl is a single-file [Spicetify](https://spicetify.app) extension for the Spotify desktop app on Windows. It replaces the album cover with a photo of the album's real vinyl record, which turns while the music plays. It works in the Now Playing panel, in full screen and in the lyrics view.

It is for looks only: no prices, no shopping, no collection tracking. It was last used with Spotify 1.3.14 and Spicetify 2.46.7.

The Android app is a separate project, [Spinyl-Android](https://github.com/RayyanShehran/Spinyl-Android).

## Files

| Path | What it holds |
| --- | --- |
| `spinyl.js` | The built extension that people install. **Never edit it by hand** |
| `src/main.js` | The engine: finding a record, judging and cutting out photos, saving, turning, crackle, lyrics download |
| `src/makeshift.js` | Designs a made-up record from the album cover |
| `src/check.js` | "Check my albums" in the menu |
| `src/ui.js` | Everything on screen: finding Spotify's cover, placing the record, tonearm, volume knob, background, lyrics view, menu |
| `src/*.webp` | Tonearm, base and knob images, rendered from the 3D model in `src/tonearm/` |
| `src/build.py` | Puts the parts above into `spinyl.js` |
| `test/test.mjs`, `test/mock-spotify.html`, `test/fixtures/` | The tests, the mock Spotify page and the photos they use |
| `tools/memory-test.ps1` | Measures the memory of the real Spotify on Windows |
| `docs/` | Pictures for the README |

`makeshift.js`, `check.js` and `ui.js` are pasted into `main.js` at build time, so they share its scope. There are no imports and no runtime dependencies.

## Build, test, install

```powershell
npm install          # once, for the tests
npm run build        # src/ -> spinyl.js, needs Python
npm test             # all four parts at once
node test/test.mjs 2 # only one part, 1 to 4
```

- Commit `spinyl.js` together with the change in `src/`. People install that file straight from the repo.
- The build writes a short hash of the code into the file. "Copy problem report" shows it, which tells you which version someone has.
- The tests open a mock Spotify page in the installed Chrome. Set `CHROME` to use another Chrome or Chromium.
- The tests simulate Discogs, MusicBrainz and the Cover Art Archive, so they need no token or internet.
- To try it for real, copy `spinyl.js` to `%APPDATA%\spicetify\Extensions` and run `spicetify apply`.

## How it works

### From song to record

1. `update()` in `main.js` runs when the song changes. Your own photo for the album comes first, then the saved records, then a search.
2. `search()` asks Discogs (if there is a token) and MusicBrainz with the Cover Art Archive. The titles and colors of the pressings decide which photos are looked at first.
3. Each photo is checked in a worker. `findDisc()` looks for an outer edge and a label with the same center. `isRecord()` then uses the spindle hole, the print on the label and how calm the grooves are, to tell records from sleeves and artwork. `cutDisc()` straightens the record and cuts it out.
4. `order()` sorts what was found, and the first one is shown as soon as it is known. The search goes on for "Try another photo".
5. If a search takes longer than 5 seconds, a made-up record stands in until the real one is there.

Which records come first, and when a made-up one is shown instead, is described under "Which record it shows" in the README. In code that is `taste()`, `kind()`, `order()` and `offColor()`.

The records of the next albums in the queue are prepared ahead of time. In the background, once a minute at most, Spinyl also renews the photos of albums that are played often and looks up downloaded albums.

### On screen

- `ui.js` gets the engine as an object and knows nothing about searching. The comment at its top lists that interface.
- Spotify's cover is recognized by what it is: a large square picture in full screen or in the Now Playing panel, showing the artwork of the song that plays. A `MutationObserver` notices when Spotify changes its page.
- The record is a layer on top of the cover. Spotify's own elements are hidden, never removed, so that everything comes back when Spinyl is switched off.
- `rvFreeBox()` finds out how large the record can be without covering anything of Spotify's.
- Spotify moves its cover between the panel and full screen with a view transition. Spinyl wraps `document.startViewTransition` so that the record takes the cover's place in it.

### What is saved

Everything is stored in Spotify's own browser storage on the computer:

- `localStorage`, keys starting with `real-vinyl:`: settings, the Discogs token, play counts, and the log for the problem report.
- IndexedDB `real-vinyl`, store `discs`:

| Key | Content |
| --- | --- |
| `dg16:<album>`, `ca16:<album>` | Records found with a token, and without one |
| `note:<key>` | A short summary of the above, so that the photos don't have to be loaded to check their age |
| `own:<album>` | Your own photo |
| `mine2:<album>` | The record picked by hand, or `design` for the made-up one |
| `pick10:<album>` | The record the search settled on, so an album keeps its photo |
| `design:<album>` | The chosen made-up design |
| `art:<album>` | A small copy of the cover, for a made-up record without internet |

## Decisions

These were made on purpose. Check with the owner before changing them.

**Look**
- Spotify keeps its usual screen, with its own controls, song name and lyrics. Only the cover becomes the record. Extras such as the tonearm, knob and background can be switched off.
- Full screen starts clean: the record, the song and the album. Esc brings Spotify's controls back.
- The background is made from the cover's own colors and drifts slowly. If the cover has a single color or none, it borrows from the record. One flat color was turned down.
- The record turns at 80 degrees a second. A real one does 200, which looks hectic at this size.
- Record photos stay natural. Stronger sharpening, contrast and glare removal were tried and looked fake. AI upscaling didn't get closer to the real record and changed small print.
- With the lyrics open and Spotify's controls showing, the side panel (such as the friends list) stays visible, and the cover stays beside the record where there is room.
- Song changes are one smooth movement. Spotify's cover must not flash up between two records.

**Which record**
- Prefer records in the cover's colors, and among those the most special ones. Plain black is the last choice, unless its label has a color.
- An album whose only real records are plain black gets a made-up colored one. The real one stays one click away.
- A made-up record is always named as such in the menu.
- When in doubt, a photo is refused. A wrong picture is worse than none.
- Once a colored record is found, black ones may be skipped in the search. The Android app differs here, and that is fine.

**Photo sources**
- Discogs photos are for non-commercial use, may not be shown once they are six hours old, and need the "Data provided by Discogs" link. The code deletes the photo and keeps only which one it was. Don't loosen this.
- Discogs allows 60 requests a minute and MusicBrainz about one a second. The album that plays goes first.
- The Discogs token is sent only to Discogs. Only the address of a photo may go through Spicetify's proxy, never the token.
- Brave image search was left out: it refuses requests from inside Spotify's page. "Find a photo" and pasting a picture cover that case. eBay's terms don't allow changing or storing its photos.

**Name**
- The add-on was first called Real Vinyl. The stored data and `window.__realVinyl` keep that name on purpose. Renaming them would lose people's tokens and photos, and would let an old and a new copy run at once.

## Things that go wrong

- **Spotify's class names change** with most releases, and Spicetify's names for them lag behind. Prefer ids, `data-testid` and what an element looks like. `RV_SURFACES` and `RV_COVER_MARKERS` in `ui.js` are the places to look first after a Spotify update.
- **The mock page isn't Spotify.** It has missed real problems before, such as Spotify's own color covering the background. Spotify's cover can also come more than a second late, and may show the last song's cover once more. Say so when a change was only tried in the mock page.
- **Functions used in workers** are passed as text (`${findDisc}` and so on in `main.js`). They can only use what is in that list. A new helper has to be added to it.
- **The numbers in `dg16`, `ca16` and `pick10`** are versions. Raising one deletes what everyone has saved, and each album has to be searched again. Do it only if the old results are wrong. The clean-up line below `drop` and all uses have to change together.
- **Memory:** Chromium frees canvases, bitmaps and photos late, which added up to hundreds of megabytes. Give them back with `giveBack()`, and let workers end after a rest. JavaScript heap numbers don't show this, only the size of the process does.
- **Turning the record** is left to a browser animation while it runs at normal speed. Setting the angle in every frame made Spotify's memory grow by hundreds of megabytes.
- **Spicetify 2.46.7 makes the library jump** while scrolling on Spotify 1.3.14, because it gives two grids the same name. `tidyStyles()` fixes that, and runs even when the vinyl is switched off.
- **The full-screen cover's address can't always be read** by script. The artwork from the song's own data can.
- **Canvas videos** take the place of the cover, so there is nothing to replace.
- **Timing checks in the tests**, mostly in part 4, can fail on a slow or busy computer. Run that part on its own, and compare with `main`, before you look for a bug.
