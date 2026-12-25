# Spinyl

Real Vinyl (working name) is a [Spicetify](https://spicetify.app) extension for the Spotify desktop app. It puts a photo of the album's actual record where the cover is, spinning with the music. The rest of Spotify stays as it is.

## Install (Windows, PowerShell)

```powershell
git pull
copy real-vinyl.js "$env:APPDATA\spicetify\Extensions\"
spicetify config extensions real-vinyl.js
spicetify apply
```

## Use it

- Drag the tonearm across the record to move through the song. Lift it off to pause, and put it back to play.
- Hold the record to stop it, turn it to move through the song (one turn is 15 seconds), and let go to play on. Let go while turning and it runs on for a moment.
- Moving the tonearm turns the record too, forward or back. Spotify's progress bar follows both.
- Click the record to see it with its album cover, and click again to go back.
- It shows the most special pressing with a good photo: picture discs first, then splatter and split colors, then marbled, then plain colors. Of similar ones it takes the one closest to the cover's colors. Black records are for when there is no such photo. Photos come from Discogs and the [Cover Art Archive](https://coverartarchive.org).

Hover over the record and open the "…" menu to add a Discogs token. It also works without one, but finds far fewer records. Alt+V opens the same options anywhere in Spotify.

## Change it

`real-vinyl.js` is built, so edit the files in `src/` and run `npm run build`.

- `src/main.js`: finding the record, cutting it out, spinning, crackle
- `src/ui.js`: swapping the cover, tonearm, background colors, menu
- `src/tonearm/`: the 3D model the tonearm images are rendered from

`npm install` then `npm test` checks it in a mock Spotify page. It uses your installed Chrome.

Discogs photos are for non-commercial use, are not shown once they are six hours old, and carry a "Data provided by Discogs" link.
