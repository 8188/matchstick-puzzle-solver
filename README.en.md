
# Matchstick Puzzle Solver 🔥

[🇨🇳 中文](./README.md) | [🇬🇧 English](#)

**Version: v0.10**

---

A modern matchstick equation solver supporting both standard and handwritten modes.

## Features

- 🎯 **Smart Solving**: Automatically finds all possible solutions
- 🎨 **Dual Modes**: Supports standard and handwritten modes
- 🔀 **Move Selection**: Supports solving by moving 1 or 2 matchsticks
- 🧮 **Advanced Syntax**: Supports signed numbers (=+, =-, leading +/-) and leading zero filtering
- 🔧 **Advanced Configuration**: 
  - **Search Limit**: Set maximum search iterations (default 10000, range 1000-500000), affects solving speed and completeness
  - **Filter Signed Solutions**: Optionally filter out equations with signs (like `+5-3=2` or `5-3=+2`)
- 📊 **Detailed Display**: Shows solving method, descriptions, and computation time
- 🖼️ **SVG Display**: Beautiful vector matchstick display with realistic heads
- 🧩 **Solver Improvements**: Safe arithmetic evaluation without `eval`, filtering of invalid consecutive signs, and updated handwritten rules and test cases
- 🎮 **3D Game Page**: `game.html` includes match burning, paper-flip puzzle transition, and doodle-paper style interaction
- 📦 **APK Packaging**: Supports Capacitor Android local packaging and GitHub Actions cloud packaging
- 📱 **Xiaohongshu Minitool**: Single-page offline build with embedded cases and fonts, covering the solver, rules view, and 3D game page
- 🎨 **Minitool Icon**: Includes a 1024×1024, 1:1 PNG icon ready for the creator platform

## Quick Start

```bash
pnpm install
pnpm serve
```

Then open `http://localhost:8080` in your browser.

[Online address](https://8188.github.io/matchstick-puzzle-solver)

## Xiaohongshu Minitool Build

```bash
# Compile static files to dist/minitool/
pnpm build:minitool

# Also create the uploadable dist/tool.zip (~200 KB)
pnpm pack:minitool
```

- The package contains a single `index.html` plus local scripts and a font, following Xiaohongshu minitool offline and security restrictions (no external URLs, Workers, or `eval`).
- `dist/` is build output and is ignored by `.gitignore`.
- The minitool icon is [assets/images/minitool-icon.png](assets/images/minitool-icon.png), 1024×1024 PNG, 1:1.

## Project Structure

```
matchstick-puzzle-solver/
├── src/
│   ├── core/              # Core solving modules
│   ├── data/              # Embedded puzzle data for offline minitool
│   ├── lib/               # Local Three.js / Vanta.js
│   ├── minitool/          # Minitool single-page entry and template
│   ├── modes/             # Mode definitions (standard, handwritten)
│   ├── ui/                # UI layer
│   ├── utils/             # Utility modules
│   └── workers/           # Solver worker
├── scripts/               # Minitool build and validation script
├── assets/                # Assets (fonts, images, music, minitool icon)
├── doc/                   # Documentation
├── test/                  # Test files
├── index.html             # Solver main page
├── game.html              # 3D game page
├── rules.html             # Rules display page
└── package.json           # Project config
```

## Documentation

- Handwritten mode rules: [doc/hand-written-rules.md](doc/hand-written-rules.md)
- Standard seven-segment mode rules: [doc/stantard-rules.md](doc/stantard-rules.md)

## Testing

```bash
pnpm test
# or run directly
node test/test-solver.js
```

## 📋 TODO List

Planned features for future versions:

- [x] **Two-Match Mode**: Support solving by moving two matchsticks (✅ v0.2)
- [x] **Performance Optimization**: Pruning algorithms, non-blocking solving (✅ v0.3), Rule cache + generator lazy evaluation, 180× speedup (✅ v0.5)
- [x] **Statistics Features**: Solving time tracking (✅ v0.3)
- [x] **Puzzle Generator**: Automatically generate matchstick puzzles of varying difficulty (✅ v0.6)
- [x] **Hint System**: Provide step-by-step hints (✅ v0.6)
- [x] **Difficulty Ratings**: Evaluate difficulty based on complexity of equation (✅ v0.6), moves and solution count
- [ ] **Custom Rules**: Allow users to define custom matchstick transformation rules

## Changelog

- See the changelog: [doc/CHANGELOG.en.md](doc/CHANGELOG.en.md)

## Screenshots

![index screenshot](assets/images/index.png)

## License

MIT License

## Acknowledgments

Inspired by [narve/matchstick-puzzle-solver](https://github.com/narve/matchstick-puzzle-solver)

- [Three.js](https://threejs.org/): 3D rendering and match model/animation support
- [Vanta.js](https://www.vantajs.com/): animated background effects

---
