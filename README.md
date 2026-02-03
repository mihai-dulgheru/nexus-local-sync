# Nexus Local Sync

A cleanly designed, offline-first To-Do application built with Next.js, Tauri, and Supabase syncing.

## Features

- **Offline-First**: Items are stored locally and accessible offline
- **Sync**: Automatic synchronization with Supabase when online
- **Master/Client Mode**: Run as a local sync server (Master) or connect to one (Client)
- **mDNS Discovery**: Automatic discovery of Master nodes on local network
- **Cross-platform**: Web, Windows, macOS, Linux, and Android

## Prerequisites

- [Node.js](https://nodejs.org/) (v18+)
- [Rust](https://rustup.rs/) (for Tauri builds)
- [Android SDK & NDK](https://developer.android.com/studio) (for Android builds)

## Development

### Install Dependencies

```bash
npm install
```

### Web Development Server

```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) in your browser.

### Build Static Export

```bash
npm run build
```

### Preview Static Build

```bash
npx serve out
```

## Desktop (Tauri)

### Desktop Development

Runs Next.js dev server + Tauri in development mode:

```bash
npm run tauri dev
```

### Production Build

Builds optimized desktop installers (MSI, NSIS on Windows):

```bash
npm run tauri build
```

Output: `src-tauri/target/release/bundle/`

## Android

### Check Connected Devices

```bash
adb devices
```

### Development (Live Reload)

```bash
npm run tauri android dev
```

### Debug APK Build

```bash
npm run tauri android build -- --debug --apk
```

Output: `src-tauri/gen/android/app/build/outputs/apk/universal/debug/`

### Release Build

```bash
npm run tauri android build
```

Output: `src-tauri/gen/android/app/build/outputs/apk/universal/release/`

### Reinitialize Android Project

Required after changing `identifier` in `tauri.conf.json`:

```bash
rm -rf src-tauri/gen/android/
npm run tauri android init
```

## Code Quality

### Lint JavaScript

```bash
npm run lint
```

### Format & Fix

```bash
npx prettier --write src/ && npx eslint --fix src/
```

### Rust Format & Lint

```bash
cd src-tauri && cargo fmt && cargo clippy
```

### Full Clean

Remove all build artifacts:

```bash
rm -rf .next/ out/ src-tauri/target/
```

### Clean + Lint + Rebuild

Complete project reset with linting:

```bash
cd src-tauri/ && cargo fmt && cargo clippy && cargo clean && cd ../ && npm run lint && rm -rf .next/ out/ src-tauri/target/
```

## Project Structure

```text
├── src/                    # Next.js frontend
│   ├── pages/              # Routes (index.js, settings.js)
│   ├── hooks/              # React hooks (useAppMode, useSync, useTodos)
│   ├── lib/                # Data management, Supabase client
│   └── styles/             # Global CSS
├── src-tauri/              # Tauri Rust backend
│   ├── src/                # Rust source (commands, HTTP server, mDNS)
│   └── gen/android/        # Generated Android project
└── out/                    # Static export output
```

## Technologies

- **Next.js** - React framework with static export
- **Tauri** - Cross-platform desktop and mobile framework
- **Rust** - Backend with SQLite, Axum HTTP server, mDNS
- **Supabase** - Cloud database and realtime subscriptions
- **TailwindCSS** - Utility-first styling
