# Contributing to Nakkaş

Thank you for your interest in contributing to **Nakkaş**!

## Development Setup

### Prerequisites
- Python 3.12+ (managed via [`uv`](https://docs.astral.sh/uv/))
- Node.js 22+ & npm
- `exiftool` (for local CLI unit tests; desktop builds bundle their own standalone runtime)
- Java 17+ & Gradle 8.9+ (optional, only for compiling the Android `.apk` locally)

### Running Tests

```bash
# 1. Core Python 9-format & metadata pipeline tests
uv run python -m unittest discover -s tests -v

# 2. Offline Android binary image/EXIF/ZIP engine tests
node android-app/test-engine.mjs
```

### Pull Request Guidelines
1. Keep changes minimal, focused, and well-tested.
2. Add or update unit tests for any non-trivial logic changes.
3. Never commit secrets, personal data, or binary build outputs (`*.exe`, `*.dmg`, `*.apk`, `*.deb`, `*.AppImage`).
4. By submitting a pull request, you agree that your contribution will be licensed under the [MIT License](LICENSE).
