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
- Click the record to see it with its album cover, and click again to go back.
- A graphite pressing is shown when Discogs has a photo of one. Next come colored and marbled pressings, then the one most people own.

Hover over the record and open the "…" menu to add a Discogs token. The same options are under Real Vinyl options in Spotify's profile menu.

## Change it

`real-vinyl.js` is built, so edit the files in `src/` and run `npm run build`.

- `src/main.js`: finding the record, cutting it out, spinning, crackle
- `src/ui.js`: swapping the cover, tonearm, background colors, menu
- `src/tonearm/`: the 3D model the tonearm images are rendered from

`npm install` then `npm test` checks it in a mock Spotify page. It uses your installed Chrome.

Discogs photos are for non-commercial use, are not shown once they are six hours old, and carry a "Data provided by Discogs" link.
