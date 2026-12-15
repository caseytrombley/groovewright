# Groovewright

Write MIDI drum libraries the way EZ Drummer ships them: an intro, a verse, a pre-chorus, a chorus, a bridge, fills, and an outro, each with a few variations of the same idea.

You describe the song. You can name a feel, a tempo, a drummer's tendencies, or a record ("70s classic rock, mid tempo, played like Steve Gadd"). You can also tap the beat on the pads or hum a melody. The app writes original grooves. A name or a song only sets tempo, pocket, and touch. It does not transcribe the record.

The files are General MIDI, channel 10. Drop them on a drum track in EZ Drummer, Superior Drummer, Addictive Drums, Logic, or Ableton.

## Run it

```bash
npm install
npm start
```

- `w` opens it in the browser. That is the Mac and Windows app.
- `i` opens the iOS simulator. The same build runs on iPhone and iPad.
- `a` opens Android.

On a phone or iPad, Expo Go can open the dev server QR code.

```bash
npm run check
```

Checks the style grids, the prompt reader, MIDI headers, the zip library, and a hummed phrase.

## What you get

- A shelf of loop libraries, saved on the device.
- A song-form preview that plays intro through outro.
- One MIDI file per loop, or a zip laid out in section folders.
- A tap recorder with a count-in, and a hum recorder that follows either the melody or the rhythm of your voice.
