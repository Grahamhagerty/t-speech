# T Speech

![T Speech](design/logo/wordmark.svg)

Speech-to-text that stays beside whatever you're working in. Press a shortcut, speak, and your words are typed into the app you're using. Transcription runs on your own computer.

## What it does

- **Dictate anywhere** with a global shortcut you can change
- **A small floating panel** with your recent transcripts and notes. Move it, resize it, or collapse it to a toolbar
- **Find past transcripts**: search, pin, copy, transcribe again, or insert one into the app you were in
- **Notes** you can type or dictate into
- **Projects** that keep transcripts and notes together. While one is open, new transcripts are added to it
- **Make it yours**: rename the app and pick its highlight color

## Download for Windows

**[Download T-Speech-Setup.exe](https://github.com/Grahamhagerty/t-speech/releases/latest/download/T-Speech-Setup.exe)**

1. Run the file. It isn't code-signed, so Windows may show "Windows protected your PC". Choose **More info**, then **Run anyway** if you trust this download.
2. On first run, pick a speech model to download. After that, dictation works offline.

You need a 64-bit Intel or AMD PC. Only Windows is built and tested here. The app doesn't update itself: download the installer again when there's a new version.

Found a problem or have an idea? [Open an issue](https://github.com/Grahamhagerty/t-speech/issues).

## Your data

Recordings, transcripts, notes and settings are kept in `%APPDATA%\local.handy.custom`. Choose how long to keep transcripts in **Settings > History**. Nothing you say is sent to an outside AI service.

## Build it yourself

See [BUILD.md](BUILD.md) for the tools you need, then:

```bash
bun install
bun run tauri dev     # run it
bun run tauri build   # make an installer
```

## Built from Handy

T Speech is built from [Handy](https://github.com/cjpais/Handy) by CJ Pais, and adapted for personal preference and aesthetics. Handy provides the speech-to-text foundation. This version changes the look, layout and workflow.

It's an unofficial version, not affiliated with or endorsed by the Handy project, so please report problems here and not to Handy's developers. This repository starts from a snapshot of Handy 0.10.3; the earlier history is in Handy's own repository.

Released under the [MIT License](LICENSE), with Handy's original copyright notice kept.
