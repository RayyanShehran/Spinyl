# Spinyl

Spinyl is an add-on for the Spotify desktop app on Windows. It replaces the album cover with a photo of the album's actual vinyl record, spinning with the music. The rest of Spotify stays as it is.

![Demo: the tonearm is dragged across a clear record with blue splatter, a click shows the record beside its album cover, the arm brings on the next song with a yellow and purple record, and its lyrics open beside it](docs/demo.gif)

*Moving through a song with the arm, showing the cover, going to the next song and opening the lyrics. First Cameron Winter's "Heavy Metal", then "We Were Wolves" from [Adult Prom](https://neutronfriends.bandcamp.com/album/adult-prom) by Conan Neutron & the Secret Friends. That song's lyrics and the album's artwork (by Aaron Cross) are shared under [CC BY-NC-SA 3.0](https://creativecommons.org/licenses/by-nc-sa/3.0/), and so is that part of the recording. The pictures were resized and cropped, and the lyrics aren't timed to the song. Record photos from the Cover Art Archive ([Heavy Metal](https://musicbrainz.org/release/779ce930-01bb-4d79-bd4b-a0bea84da781), [Adult Prom](https://musicbrainz.org/release/3ea5959c-2b62-4a71-9352-24af7db2d189)). They belong to their owners.*

![Full screen: Cameron Winter's Heavy Metal, a clear record with blue splatter and a metal tonearm beside its album cover, on a background in the cover's colors](docs/full-screen.jpg)

*Cameron Winter's "Heavy Metal" in full screen, after a click on the record to show the cover beside it. Record photo and cover from the [Cover Art Archive](https://musicbrainz.org/release/779ce930-01bb-4d79-bd4b-a0bea84da781). They belong to their owners.*

![Lyrics: the record on the left, and the song's lyrics beside it with the current line in white](docs/lyrics.jpg)

*The lyrics view, with a record, song and lyrics made up for this picture. The recording and both pictures were made in the project's test page.*

It runs on [Spicetify](https://spicetify.app), a free tool that adds extensions to Spotify. It was last used with **Spotify 1.3.14** and **Spicetify 2.46.7** on Windows. Other versions may work but haven't been tried.

## Install

You need the Spotify desktop app from [spotify.com](https://www.spotify.com/download/windows/), opened and signed in at least once. Run the commands in PowerShell (press Start and type "PowerShell"), not as administrator.

### 1. Install Spicetify

Skip this if you already have it.

```powershell
iwr -useb https://raw.githubusercontent.com/spicetify/cli/main/install.ps1 | iex
```

It asks whether you also want Spicetify Marketplace. Answer Yes to install Spinyl from inside Spotify. Then close PowerShell and open it again.

### 2. Add Spinyl

**From the Marketplace:** open **Marketplace** in Spotify, search for Spinyl under **Extensions**, install it and let Spotify reload. Then go on with step 3.

**By hand, without the Marketplace:** download it first. Use one of the two ways, not both.

With [Git](https://git-scm.com/download/win):

```powershell
git clone https://github.com/RayyanShehran/Spinyl.git
cd Spinyl
```

Without Git: choose **Code > Download ZIP** at the top of this page, unzip it, and `cd` to the folder that has `spinyl.js` in it.

Then add it to Spotify:

```powershell
mkdir -Force "$env:APPDATA\spicetify\Extensions" | Out-Null
copy spinyl.js "$env:APPDATA\spicetify\Extensions\"
spicetify config extensions spinyl.js
spicetify config inject_css 0 inject_theme_js 0 replace_colors 0 overwrite_assets 0
spicetify backup apply
```

The fourth line keeps Spotify's own look. Leave it out if you use a Spicetify theme.

If the last command says that a backup already exists, run `spicetify apply` instead.

Spotify restarts. Play a song and open the Now Playing panel or full screen.

### 3. Add a Discogs token (recommended)

Most record photos come from [Discogs](https://www.discogs.com), which needs a free token. Without one, only the Cover Art Archive is searched and far fewer albums get a record.

1. Sign in to Discogs and open [Settings > Developers](https://www.discogs.com/settings/developers).
2. Choose **Generate new token** and copy it.
3. In Spotify, press **Alt+V**, choose **Discogs token**, paste it and save.

The token is stored on your computer and sent only to Discogs. Don't share it or post it anywhere.

## Use it

- **Tonearm:** tap it to pause, and tap again to play. You can also drag it across the record to move through the song. Lift it off to pause, and put it back to play. Drag it in over the label for the next song, or push it out past its rest for the previous one. The small text at the needle says what letting go does. When the music plays on your phone or another device, it plays on until you let go of the arm.
- **Record:** hold it to stop the music, turn it to move through the song (one turn is 15 seconds), and let go to play on.
- **Click the record** to see it next to its album cover. Click again to go back.
- **Full screen** shows only the record, the song and the album. Press **Esc**, or the second button beside the record, to get Spotify's controls back. The button hides them again, and another Esc leaves full screen.
- **Volume knob:** in full screen, turn the knob in front of the tonearm, or scroll over the record. Click the knob to mute, and click again to go back. It is Spotify's own volume. With Spotify's controls showing, use Spotify's slider.
- **Lyrics:** in full screen, press **L** or the third button beside the record to see the lyrics next to it. Click a line to jump there, or scroll through them. Press **L** again to go back. With Spotify's controls showing, the lyrics stay inside its own page, so a side panel such as the friends list stays visible. Click the record to go through three looks: the whole record, a larger one partly off the screen with larger lyrics, and the record with its album cover. The one with the cover is left out where there is no room for it, for example next to a wide side panel.

Hover over the record and open the **…** menu, or press **Alt+V** anywhere in Spotify:

| Option | What it does |
| --- | --- |
| Show the vinyl | Turns the add-on on or off |
| Use my own photo | Uses a picture from your computer for this album. You can also drop a picture on the record |
| Find a photo | Opens an image search in your browser. Copy a picture that shows the whole record, go back to Spotify and press Ctrl+V |
| Remove my photo | Goes back to the photo that was found (only shown when you use your own) |
| Try another photo | Shows all the real records that were found for this album, to pick one. Where there are photos of both sides, you can pick either. More can appear while it is still looking. Your choice is remembered |
| Change the design | For a makeshift record: nine styles (marbled, splatter, picture disc, half and half, color in color, galaxy, smoke, glitter, zoetrope) and the cover's colors to choose from. Remembered for this album |
| Save records for downloads | Finds the records of the music you downloaded in Spotify ahead of time, one album every two minutes at most while Spotify is open. On from the start |
| Vinyl crackle | Adds a quiet crackle |
| Tonearm | Silver, graphite or off |
| Volume knob | Shows the volume knob in full screen |
| Album color background | Colors the background from the album cover |
| Discogs token | Adds or changes your token |
| Show a made-up record | Shows a makeshift record in place of the real one. It's there for every album with a photo of a real record, whatever its color. Your choice is remembered for this album |
| Show the real record | Goes back to the real one. It appears whenever a makeshift record is shown although a real one was found, and is called **Show the real black record** if that one is black |
| Check my albums | Looks up 30 of your albums in the background, which takes several minutes. Afterwards **Copy album check** copies what was found and why photos were refused, and **Copy its photos** copies a picture of the photos of albums without a colored record. Needs a Discogs token, which isn't in either |
| Copy problem report | Copies details that help to find out what went wrong. Your token isn't in it |

### Which record it shows

Records in the cover's colors come first. Among those, picture discs come before splatter and mixed colors, then marbled, then plain colors. Records in other colors come next, then black ones with a label in color.

When the sleeve shows through a clear record, that part is filled in from the rest of the same photo.

Many black records are only photographed as close-ups of their paper label. Then the real label is shown on drawn black vinyl, and the … menu says so. A photo of the whole record always comes first.

If no photo of the real record can be found, you get a **makeshift record**: a marbled, splatter or picture disc design made from the album cover. The same happens when all the real records found are plain black with a black, white or grey label, when they are picture discs with another picture than the cover's, or when the cover is one strong color and they all have other colors. The … menu says when a record is made up, and **Show the real record** switches to the real one.

## Update

From the Marketplace, Spinyl updates itself: Spotify loads the newest version when it starts. A new version can take about half a day to arrive.

If you installed it by hand with Git, run this in the `Spinyl` folder:

```powershell
git pull
copy spinyl.js "$env:APPDATA\spicetify\Extensions\"
spicetify apply
```

If you downloaded the ZIP, download it again and run the last two lines.

### If yours is still called Real Vinyl

Spinyl was called Real Vinyl at first. Run this once in place of the lines above. It adds Spinyl, and takes out the old name and its file. Your token, settings, own photos and saved records stay.

```powershell
git pull
copy spinyl.js "$env:APPDATA\spicetify\Extensions\"
spicetify config extensions spinyl.js
spicetify config extensions real-vinyl.js-
del "$env:APPDATA\spicetify\Extensions\real-vinyl.js"
spicetify apply
```

### Switch to the Marketplace

If you installed Spinyl by hand, take that copy out first. Otherwise the old copy can be the one that runs, and it never updates. Your token, settings, own photos and saved records stay.

```powershell
spicetify config extensions spinyl.js-
del "$env:APPDATA\spicetify\Extensions\spinyl.js"
spicetify apply
```

Then install it from the Marketplace.

## Turn it off or remove it

- **Turn it off for now:** press Alt+V and switch off **Show the vinyl**.
- **Remove only Spinyl:** if it came from the Marketplace, open it there and choose **Remove**. If you installed it by hand, run this (the minus at the end takes it off the list):

  ```powershell
  spicetify config extensions spinyl.js-
  spicetify apply
  ```

- **Go back to plain Spotify:** `spicetify restore`. To turn everything on again, run `spicetify backup apply`.

## If something goes wrong

| Problem | What to do |
| --- | --- |
| The record is gone after Spotify updated itself | Spotify updates undo Spicetify. Run `spicetify backup apply`. If that fails, run `spicetify update`, or `spicetify restore backup apply` |
| `spicetify` is not recognized | Close PowerShell and open it again |
| Many albums get a makeshift record | Add a Discogs token. If you have one, choose **Copy problem report**: it lists the last albums and what became of their photos |
| Spotify's cover stays | Open the … menu, which says why |
| A song shows a short looping video | That is Spotify's Canvas, and there is no cover to replace. Turn Canvas off in Spotify's settings |
| The photo is soft | Discogs only offers photos up to 600 pixels. **Find a photo** lets you use a larger one |
| It shows a wrong or ugly record | Use **Try another photo**, or your own |
| The library jumps while scrolling | Spicetify 2.46.7 causes this on Spotify 1.3.14. Spinyl fixes it while it is installed, also when it's switched off in the menu |

For anything else, choose **Copy problem report** in the menu and add it to a [new issue](https://github.com/RayyanShehran/Spinyl/issues).

## Photos and limits

- Discogs photos are for non-commercial use only, aren't shown once they are six hours old, and carry a "Data provided by Discogs" link.
- Photos from the Cover Art Archive, your own pictures and made-up records stay saved and need no internet. Photos from Discogs are deleted after six hours. The add-on remembers which one it was, so later it loads just that photo and doesn't search again. For the 10 albums you play most, that happens before the six hours are over.
- The lyrics come from Spotify itself. They are kept only until Spotify is closed.
- Without internet, an album whose Discogs photo has run out shows a made-up record until you're back online.
- Other photos come from the [Cover Art Archive](https://coverartarchive.org), found through [MusicBrainz](https://musicbrainz.org).
- If a server refuses a direct download, the address of the photo goes through Spicetify's proxy. Your token never does.
- Spinyl isn't affiliated with, sponsored or endorsed by Spotify, Discogs or Spicetify. This application uses Discogs' API but is not affiliated with, sponsored or endorsed by Discogs. 'Discogs' is a trademark of Zink Media, LLC.

## Change the code

`tools/memory-test.ps1` measures Spotify's memory while songs are skipped, with parts of Spinyl switched off one by one (Windows, about 15 minutes, restarts Spotify several times).

`spinyl.js` is built, so edit the files in `src/` and run `npm run build` (needs Python and Node.js).

- `src/main.js`: finding the record, cutting it out, spinning, crackle
- `src/makeshift.js`: designing a record from the cover
- `src/check.js`: "Check my albums"
- `src/ui.js`: swapping the cover, tonearm, background colors, menu
- `src/tonearm/`: the 3D model that the tonearm images are rendered from

`npm install` and then `npm test` checks it in a mock Spotify page. It uses your installed Chrome.
