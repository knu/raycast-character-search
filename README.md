# Character Search

A Raycast and Vicinae extension for searching and previewing Unicode characters, emoji, and Nerd Fonts glyphs.

Open **Search Characters** and search by character, name, code point, Unicode block, emoji tag, or GitHub shortcode.  Use the action panel to copy or paste the character, its name, its code point, or a GitHub shortcode when available.  Press Ctrl+U to clear the search.

## Install from source

Use Node.js 24.  From this directory, run `npm ci`, then follow the steps for your launcher.

**Raycast on macOS.** Run `npm run dev` to register the extension.  Once **Search Characters** appears in Raycast, stop the development process with Ctrl+C.

**Vicinae.** Run `npm run build:vicinae`.  Place the generated `dist/vicinae/character-search` directory in `~/.local/share/vicinae/extensions/` or the extensions directory under your configured data directory.

## Install with mise

Add the following to `~/.config/mise/conf.d/character-search.toml`:

```toml
[tool_alias]
raycast-character-search = "github:knu/raycast-character-search"
vicinae-character-search = "github:knu/raycast-character-search"

[tools.raycast-character-search]
version = "latest"
asset_pattern = "character-search-raycast.tar.gz"
strip_components = 1
bin_path = "."

[tools.vicinae-character-search]
version = "latest"
asset_pattern = "character-search-vicinae.tar.gz"
strip_components = 1
bin_path = "."
```

Keep the alias and tool table for each launcher you use.  For this private repository, supply a [mise GitHub token](https://mise.jdx.dev/dev-tools/github-tokens) with read access to the repository.  If your GitHub CLI is already authenticated with that access, replace `mise install ...` below with `MISE_GITHUB_TOKEN="$(gh auth token)" mise install ...`.

### Raycast

Register the extension once on each Mac using the Raycast source installation above.  After stopping `npm run dev`, move the generated `~/.config/raycast/extensions/character-search` directory outside `extensions` as a backup.  Then run:

```sh
mise install raycast-character-search
mkdir -p "$HOME/.config/raycast/extensions"
ln -s "$HOME/.local/share/mise/installs/raycast-character-search/latest" \
  "$HOME/.config/raycast/extensions/character-search"
```

Move the symlink aside before running `npm run dev` again.  The development build writes to the extension path.

### Vicinae

Move any existing `character-search` extension directory outside `extensions` as a backup, then run:

```sh
mise install vicinae-character-search
mkdir -p "${XDG_DATA_HOME:-$HOME/.local/share}/vicinae/extensions"
ln -s "$HOME/.local/share/mise/installs/vicinae-character-search/latest" \
  "${XDG_DATA_HOME:-$HOME/.local/share}/vicinae/extensions/character-search"
```

The links use mise's default data directory.  Adjust the target if you set `MISE_DATA_DIR`.  Run `mise upgrade` with the launcher alias to update the installed extension.

## Build and regenerate previews

Run `npm ci`, then `npm run build` for Raycast or `npm run build:vicinae` for Vicinae.
Both commands use the checked-in preview data and bundle the required license notices.

To regenerate the SVG outline data, install [FontTools](https://fonttools.readthedocs.io/) for Python and the [Brotli command-line tool](https://github.com/google/brotli).

- For Han previews, download [Jigmo-20250912.zip](https://kamichikoichi.github.io/jigmo/Jigmo-20250912.zip) and [u2b81e-g.svg](https://glyphwiki.org/glyph/u2b81e-g.svg).  Run `python3 scripts/update-han-paths.py Jigmo-20250912.zip u2b81e-g.svg` with the downloaded paths.
- For kana and symbol previews, use the source URLs and filenames in [the generator](scripts/update-kana-symbol-paths.py).  Keep the listed paths relative to the download directory and run `python3 scripts/update-kana-symbol-paths.py <download-directory>`.

The generators verify the pinned source checksums and write `assets/han-paths.bin` and `assets/kana-symbol-paths.bin`, respectively.

## License

Character Search code is distributed under the [MIT License](LICENSE).
Third-party assets retain their own terms.  Both launcher builds include the project license and third-party notices in `assets/`.

| Asset | Terms and attribution |
| --- | --- |
| Han previews | [Jigmo (CC0 1.0) and GlyphWiki](assets/LICENSE-Jigmo.txt) |
| Kana and symbol previews (SIL OFL 1.1) | [Noto Serif Hentaigana](assets/LICENSE-Noto-Serif-Hentaigana.txt), [Noto Music](assets/LICENSE-Noto-Music.txt), [Noto Sans Symbols 2](assets/LICENSE-Noto-Sans-Symbols-2.txt), [Noto Sans Symbols](assets/LICENSE-Noto-Sans-Symbols.txt), [GNU Unifont Upper](assets/LICENSE-Unifont-Upper.txt), [GNU Unifont](assets/LICENSE-Unifont.txt) |
| Nerd Fonts names and previews | [Nerd Fonts license](assets/LICENSE-Nerd-Fonts.txt) and [upstream icon notices](assets/NOTICE-Nerd-Fonts.txt) |
| Unicode and emoji data | [Unicode](assets/LICENSE-Unicode.txt), [CLDR](assets/LICENSE-CLDR.txt), and [Gemoji](assets/LICENSE-Gemoji.txt) |
