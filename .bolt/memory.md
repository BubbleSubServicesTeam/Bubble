# Project memory

## Product intent & audience

- "Bubble" is a Vite + React chat/messaging app at `https://bubble.bolt.host`, expected to be polished, reliable, production-ready.
- Core use cases: 1:1 and group chats, replies, message editing/selection, saved messages, file sharing, translation, wallpapers, notifications, availability, pins, shared docs, account/security settings, cross-device consistency.
- Terminal CLI companion (`bubble`, bash + curl only, no installs): browser-approval device sign-in, lists chats/history/unread, sends messages visible in web/phone apps, person search, display-name updates, persisted local session, friendly empty/offline messages.
- Install flow: one-time install command from Settings > Developer Settings downloads the app, configures it, and runs sign-in immediately. A separate "Update (if already installed)" command refreshes the app without sign-in.

## Brand personality & voice

- Polished, capable, feature-rich — never generic.
- Chat, security, and CLI flows feel stable, immediate, trustworthy.
- Empty states, errors, fallbacks are intentionally designed (clear copy, offline messaging).

## Visual design & UX direction

- Preserve Vite/React patterns and lucide-react icons; avoid extra UI dependencies.
- Bottom-oriented multi-line composer preserving drafts; chat opens at bottom/last-read without flicker or jumps.
- Replies retain exact selected excerpt with source context near composer and sender/header.
- Editing is multi-line, preserving full content (text, code, HTML, embeds).
- Menus need reliable layering, hit targets, dismissal; three-dot options clickable above backdrops.
- Avatar/PIN images need loading/failure handling with polished initials/colored fallbacks.
- File handling accepts broad types with preview/download; shared docs open full-width with per-member edit permissions.
- Pinned messages tray at chat bottom with numbered ordering.
- Settings: geographic select controls (province/state, postal/ZIP), profile/location visibility, availability near top.
- Responsive, accessible controls; explicit loading/error/empty states everywhere.
- CLI output should include actionable fallback guidance (e.g., print sign-in link with "copy this into your browser" reminder in case auto-open fails).
- Approval pages must handle signed-out users: instruct them to sign in, then return to the same link to approve.

## Decisions, constraints & rationale

- Canonical URL `https://bubble.bolt.host`.
- Reply excerpts stored in the message model for faithful display and sync.
- Editing enabled for own text/code/HTML/embed messages.
- Three-dot menu "Copy invite link" copies chat link; server-side auto-join authorization/abuse controls are NOT complete — don't present as done.
- CLI "command not found" root cause: PATH only updated for future windows; fixed by running sign-in inside the install command; Terminal card explains the current-window caveat.
- Sign-in sessions persist on the machine and silently refresh in the background, so users never reinstall or re-sign-in after first setup.
- CLI sign-in flow redesigned (latest fix): terminal generates its device code locally — no server call before opening the browser, so "Contacting Bubble…" can no longer hang/fail before the sign-in page appears. Browser opens instantly with the printed link as copy-paste fallback.
- The approval page registers the device code server-side only when the user clicks Approve; the terminal polls and signs in automatically within seconds after approval. Server side of this flow deployed.
- If a CLI/sign-in change misbehaves, the "Update (if already installed)" command refreshes the script instantly without signing the user out.
- Signed-out approval flow returns users to the Approve screen via the same link after sign-in.
- Pinning: per-message option; "pin for yourself"/"pin for everyone" for docs/polls/surveys/embeds; shared pins unpinable by recipients; numbered order picker; Ctrl+Z undoes unpinning/reactions/pinning and otherwise returns to previous chat.
- Product rules: group wallpapers creator-only; 1:1 wallpapers either participant; silenced contacts suppress unread indicators, nudges, push; prioritized contacts elevated.
- Very large files (PDFs, up to 20 GB) need dedicated resumable upload/storage.
- Draft sync across devices required; local-only storage insufficient.
- Security rules: saved-message filtering with revert, file-type detection, Face ID alongside fingerprint/PIN.
- Lock-screen recovery must clear after alternate-credential success and stay cleared after reload; unverified.
- Email reset reports rate-limit exhaustion even when likely incorrect; needs investigation.
- Verify deployments actually go live for sign-in service changes (past duplicate-codeblock incident).

## Open questions & assumptions

- New local-code CLI sign-in flow (instant browser open, approve-registers-code, terminal auto-sign-in) not yet verified end-to-end by the user on a real Mac.
- End-to-end OAuth/device sign-in (consent, approve/deny, callback, silent token refresh) needs testing.
- Email reset rate-limit source, cooldown/window, and provider behavior unknown.
- Lock-state persistence/clearing needs tests (correct credential, reload, restart, tab switching, failures).
- Draft sync backend and conflict behavior unverified.
- Composer auto-resize/scroll, bottom anchoring, last-read restoration need testing.
- Invite-link authorization, revocation, expiry, abuse controls unspecified.
- Upload limits, resumability, progress, real 20 GB support unspecified.
- Translation provider, languages, offline/error behavior unspecified.
- Random logout investigation (session expiry, token renewal, multi-device auth) ongoing.
- Province/state and ZIP data sources, validation, per-field visibility unspecified.
- Long-chat performance, map/fullscreen location sharing, alert tones, repo/platform integration open.