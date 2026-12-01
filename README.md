<h1 align="center">Duovra</h1>

<p align="center">
  <strong>Claude Code and OpenAI Codex in one Windows workspace.</strong><br>
  Open a project and choose who handles each message in the same conversation.
</p>

<p align="center">
  <a href="https://github.com/yagues1/duovra/releases/latest"><strong>Download for Windows</strong></a> ·
  <a href="https://duovra.pages.dev/en">Official website</a> ·
  <a href="docs/README.es.md" lang="es">Español</a>
</p>

<p align="center">
  <a href="https://github.com/yagues1/duovra/releases/latest"><img src="https://img.shields.io/github/v/release/yagues1/duovra?display_name=tag&amp;label=release&amp;color=526829" alt="Latest release"></a>
  <a href="LICENSE"><img src="https://img.shields.io/github/license/yagues1/duovra?color=526829" alt="MIT license"></a>
  <a href="#download-and-get-started"><img src="https://img.shields.io/badge/platform-Windows%2011%20x64-526829" alt="Windows 11 x64"></a>
  <a href="https://github.com/yagues1/duovra/releases"><img src="https://img.shields.io/github/downloads/yagues1/duovra/total?label=downloads&amp;color=526829" alt="Total GitHub release asset downloads"></a>
</p>

<p align="center">
  <a href="docs/screenshots/1.0.10/conversation.webp"><img src="docs/screenshots/1.0.10/duovra-hero.webp" width="1280" height="700" alt="Open the full-size screenshot of Duovra, where Claude Code and Codex share a conversation beside a Git diff. Aura and Flujo frame the window."></a>
</p>

Duovra is a free, open-source desktop app for the official Claude Code and Codex CLIs. Choose the agent, model and reasoning effort in the composer. Duovra passes recent context when you switch agents and stores your projects, drafts and conversation history locally.

## Experience & Efficiency · 1.0.14

This update makes chat smoother and Duo easier to use: progressive streaming, collapsed command details, a cleaner composer and Workbench, grouped approvals and live context indicators. Duo sends less unnecessary context, reports partially completed goals honestly and lets you continue from the work already done.

“Approve for this session” remembers only the exact request within its conversation, account, provider session and permission scope. It installs no broad CLI rules. Voluntary telemetry keeps aggregates from earlier versions when migrating to schema 3. See the [release notes](CHANGELOG.md#1014) and [validation record](docs/duovra-1.0.14.md).

One test run per version observed lower Duo input usage and duration; this is not a guaranteed saving. Review results still need your judgment.

## Duo Mode

**Claude plans. Codex builds. Claude verifies. Duovra coordinates.**

One request, two agents: **Claude thinks, Codex builds, Duovra connects them.** Turn on Duo in the composer and Claude Code plans without touching your project, Codex implements the approved plan and, in the *With review* and *Automatic* modes, Claude reviews the actual changes and Codex fixes what it finds. Every phase stays in your conversation with its agent, model and evidence. No new servers or accounts: Duo uses the official CLIs you already have.

- **Quick:** Claude analyzes the project and prepares a plan you can approve; Codex implements it. Without an independent review.
- **With review** (recommended): Claude also reviews the actual changes Codex made.
- **Automatic:** Codex fixes what Claude's review finds and Claude reviews again, within your cycle limit (3 by default). Incomplete or unverified criteria remain visible.

A passed review means the changes met the criteria Claude reviewed, not that they are free of bugs. See [Duo Mode](docs/duo-mode-1.0.13.md) and the [release notes](CHANGELOG.md#1013).

<p><img src="docs/screenshots/1.0.14/duo-menu-en.png" width="760" alt="The simplified Duo menu with Quick, With review and Automatic modes, automatic plan approval and Codex permissions."></p>

The Duo Mode screenshot comes from an isolated QA build of 1.0.14 with a test project.

## Agent Experience · 1.0.11

This source version brings a richer shared workspace: adaptive model catalogs, persistent shared memory, native compaction, conversation and session forks, import/export and organization, Build/Plan modes, interactive decisions, quick commands, conversation goals and an Activity Center for runs, tasks and subagents. Steering is available for compatible Codex turns; native actions depend on the detected CLI capabilities. The existing worktree and Live Preview workflows remain part of the workspace.

See the [bilingual release notes](CHANGELOG.md#1011) and [provider compatibility](docs/compatibility.md). The download link always points to the latest **published** stable release.

## Claude Code and Codex

Switch agents mid-conversation. Follow streamed responses and tool activity, review approvals inline, stop a run or queue the next message.

<p><a href="docs/screenshots/1.0.10/conversation.webp"><img src="docs/screenshots/1.0.10/agents.webp" width="760" alt="Claude Code and Codex messages in a shared conversation, with a shared-context note between turns."></a></p>

<details>
<summary>Watch Claude Code switch to Codex</summary>

![The composer opens the agent selector, switches from Claude Code to Codex and shows Flujo while the same conversation stays open.](docs/screenshots/1.0.10/switch-agent.gif)

[Open the agent-switch GIF](docs/screenshots/1.0.10/switch-agent.gif)

</details>

## Git Worktrees

Create or import Git worktrees and keep conversations, files, changes and previews tied to their branch folders.

<p><img src="docs/screenshots/1.0.10/worktrees.webp" width="605" alt="The Fieldnotes project menu shows options to create or import a Git worktree beside the Trail theme branch."></p>

## Live Preview

Open a local dev server in Workbench. Inspect elements, check console and network activity, simulate screen sizes or attach captures to your next prompt.

<p><img src="docs/screenshots/1.0.10/live-preview.webp" width="760" alt="The Fieldnotes demo running in Duovra’s expanded Live Preview with browser and inspection controls."></p>

<details>
<summary>Watch the Live Preview inspector</summary>

![Live Preview selects the Fieldnotes heading and opens the element panel with its selector and actions.](docs/screenshots/1.0.10/live-inspector.gif)

[Open the inspector GIF](docs/screenshots/1.0.10/live-inspector.gif)

</details>

## Workbench

Browse project files, inspect Git changes and diffs, and open diagrams, static previews and supported widgets. Use conversation search, the command palette and file references to move around your workspace. Usage and provider limits appear when the CLIs report them.

<p><img src="docs/screenshots/1.0.10/workbench.webp" width="760" alt="Workbench shows files in the selected Trail theme worktree alongside the conversation."></p>

## Personalization

Customize Graphite Glass with built-in patterns or a local image, adjust motion and switch between English and Spanish from Settings.

<p><img src="docs/screenshots/1.0.10/appearance.webp" width="760" alt="Appearance settings with the language selector, background presets and the selected Duovra Original background."></p>

The images and demos show Duovra 1.0.10 with a sample project and conversation.

## Download and get started

Duovra runs on **Windows 11 x64** and needs [WebView2 Evergreen](https://developer.microsoft.com/en-us/microsoft-edge/webview2/).

1. Get the per-user installer or extract the full portable ZIP from the [latest release](https://github.com/yagues1/duovra/releases/latest).
2. Install and sign in to at least one official CLI. Use `claude auth login` for [Claude Code](https://code.claude.com/docs/en/setup) or `codex login` for [Codex](https://developers.openai.com/codex/cli). Install both to switch between them in the same conversation. Model access and billing follow your provider account.
3. Open **Settings → Agents and models** to confirm Duovra detects the CLIs. Choose **Add folder as project**, press `Ctrl+N`, and select an agent, model and reasoning effort in the composer.

Windows SmartScreen may appear because the installer and executable lack an Authenticode signature. For signed in-app updates, open **Settings → Updates and notifications**. If you are migrating from the beta, back up your profile first. [Windows distribution guide](docs/distribution.md)

## Privacy and permissions

Since 1.0.12, Duovra can share voluntary usage statistics, only if you accept them in the first-run notice: daily totals computed on your computer, sent without installation, user, session or device identifiers. Declining limits nothing, and you can withdraw consent at any time in Settings → Data and diagnostics. See the [privacy policy](https://duovra.pages.dev/en/privacy) and the [technical specification](docs/telemetry-analytics.md).

Duovra keeps its workspace data locally in SQLite. The CLIs handle authentication and may send prompts, conversation context, attachments or project information to their providers during a turn. Review commands and file changes before approving them. [Local data and privacy](docs/distribution.md#reportes-y-privacidad) · [Report a security issue](SECURITY.md)

## Support Duovra

Duovra is free and open source. Everyone gets the same features. You can help by reporting an issue, starring the repository or contributing through the links below. Payments are handled by those platforms. [Official support page](https://duovra.pages.dev/en#support)

<p>
  <a href="https://ko-fi.com/duovra"><img src="https://img.shields.io/badge/Ko--fi-Support%20Duovra-526829?logo=ko-fi&amp;logoColor=white" alt="Support Duovra on Ko-fi"></a>
  <a href="https://giveth.io/project/duovra"><img src="https://img.shields.io/badge/Giveth-Donate%20with%20crypto-526829" alt="Support Duovra on Giveth"></a>
</p>

## Build and contribute

Duovra uses Tauri 2, React, TypeScript, Rust and SQLite. [Build from source](CONTRIBUTING.md#set-up-the-environment) · [Architecture](docs/architecture.md) · [Agent integration](docs/agent-integration.md) · [Contributing](CONTRIBUTING.md) · [Changelog](CHANGELOG.md)

## License

[MIT](LICENSE). Third-party components retain their own terms. See the [third-party notices](THIRD_PARTY_NOTICES.md).
