# Project memory

## Product intent & audience

- “Bubble” is a Vite + React chat/messaging app, hosted at `https://bubble.bolt.host`, expected to be polished, reliable, and production-ready.
- Core use cases: 1:1 and group chats, replies, message selection/editing, saved messages, file sharing, translation, wallpapers, notifications, availability, account/security settings, and cross-device consistency (phone/computer).
- A terminal CLI companion (`bubble`, bash + curl only, no installs) exists: device sign-in via browser approval flow (single-use, 10-minute codes), lists chats/history/unread, sends messages visible immediately in web/phone apps, searches people to start chats, updates display name, persists session locally until `logout`, with friendly empty/offline messages. A README documents run steps and a sample session.
- Terminal install flow: Settings > Developer Settings > Terminal card provides one install command that downloads the app and writes its configuration automatically.

## Brand personality & voice

- Polished, capable, feature-rich — never generic or barebones.
- Chat, security, and CLI flows should feel stable, immediate, and trustworthy.
- Empty states, errors, and fallback UI should feel intentionally designed (e.g., “(no messages yet)” instead of errors, clear offline messaging).

## Visual design & UX direction

- Preserve existing Vite/React patterns and icon system; avoid unnecessary UI dependencies.
- Composer is bottom-oriented, multi-line, preserves drafts without awkward page scrolling.
- Chat opening lands at the bottom or last-read position without loading flicker or jumps.
- Replies retain and display the exact selected excerpt, with clear source context near the composer and sender/header.
- Editing uses a multi-line editor preserving full content for text, code, HTML, embeds.
- Menus need reliable layering, hit targets, and dismiss behavior; three-dot options must stay clickable above backdrops.
- Avatar/PIN-screen images need loading/failure handling with polished initials/colored fallbacks.
- File handling accepts broad types (PDFs, MIME detection) with appropriate preview/download behavior.
- Settings use selectable geographic controls (province/state, postal/ZIP), visibility controls for profile/location details, and availability prominently near the top.
- Favor responsive, accessible controls and explicit loading/error/empty states (auth, uploads, translation, menus, settings).

## Decisions, constraints & rationale

- Canonical URL is `https://bubble.bolt.host`; stale references fixed as found.
- Reply selections store the exact excerpt in the message model so replies and sync preserve what was selected.
- Editing is enabled for the user’s own text/code/HTML/embed messages.
- Three-dot menu label is “Copy invite link” (copies the chat link). Server-validated auto-join links are NOT complete — authorization, abuse prevention, expiry/revocation, and membership behavior are undefined; do not present as done.
- Sign-in service issuer URL fixed: opens the real “Sign in with Bubble” page on `bubble.bolt.host`, preserving app details from the link (client-ID links land on the approval flow); without details, shows a service description plus link to open Bubble. Client ID “Copy sign-in link” and the displayed address use the real page URL, not the machine endpoint.
- Earlier sign-in service deployment hadn’t gone live (duplicate code block); fixed and redeployed — verify deployments actually go live for sign-in changes.
- The CLI sign-in flow (open link while signed in on web → Approve) is implemented; end-to-end test pending.
- Lock-screen recovery must clear after the alternate credential succeeds and stay cleared after reload; unverified.
- Email reset reports rate-limit exhaustion even when likely incorrect; delivery and rate-limit handling need investigation.
- Draft sync across devices is required; local-only storage is insufficient.
- Very large files (PDFs, up to 20 GB) require dedicated resumable upload/storage behavior.
- Product rules: group wallpaper changes are creator-only; 1:1 wallpaper changes are either participant; silenced contacts suppress unread indicators, nudges, and push notifications; prioritized contacts get elevated treatment.
- Security/message rules: saved-message filtering with revert, specific file-type detection, Face ID alongside fingerprint/PIN.

## Open questions & assumptions

- Email reset rate-limit source, cooldown/window, scope, and provider behavior unknown.
- Lock-state persistence/clearing needs tests (correct credential, reload, restart, tab switching, failed attempts).
- Draft sync backend and conflict behavior unverified.
- Composer auto-resize/scroll, bottom anchoring, last-read restoration, and older-message reading need testing.
- Invite-link authorization, auto-join, revocation, expiration, and abuse controls unspecified.
- Upload limits, resumability, progress, failure recovery, and real 20 GB support unspecified.
- Translation provider, languages, and offline/error behavior unspecified.
- Random logout still needs investigation (session expiry, token renewal, multi-device auth).
- Province/state and ZIP/postal data sources, validation, and per-field visibility rules unspecified.
- End-to-end OAuth/sign-in flow via the fixed issuer URL (consent, approve/deny, callback) needs testing, as does the CLI device sign-in flow.
- Long-chat performance profiling, map/fullscreen location sharing, alert tones, and repo/platform integration remain open.