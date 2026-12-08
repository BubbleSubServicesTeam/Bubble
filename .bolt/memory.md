# Project memory

## Product intent & audience

- “Bubble” is a Vite + React chat/messaging app intended to feel polished, reliable, and production-ready, now hosted at `https://bubble.bolt.host`.
- Core use cases include 1:1 and group chats, replies, message selection, editing, saved messages, file sharing, translation, wallpapers, notifications, availability, and account/security settings.
- Users expect chats, drafts, authentication state, and message state to work consistently across phone and computer.

## Brand personality & voice

- Polished, capable, and feature-rich rather than generic or barebones.
- Chat and security flows should feel stable, immediate, trustworthy, and predictable.
- Empty states and fallback UI should feel intentionally designed rather than like default platform UI.

## Visual design & UX direction

- Preserve the existing Vite/React patterns and icon system; avoid unnecessary UI dependencies.
- The composer remains bottom-oriented, supports multi-line text, and should preserve drafts without awkward page scrolling.
- Chat opening should land at the bottom or last-read position without repeated loading states or visible jumps.
- Message selection and replies should retain and display the exact selected excerpt, with clear source-message context near the composer and sender/header.
- Editing needs a multi-line editor that preserves complete content for text, code, HTML, embeds, and similar message types.
- Menus must have reliable layering, hit targets, and dismiss behavior; three-dot menu options must remain clickable above any backdrop.
- Avatar and PIN-screen image states need loading and failure handling with polished initials/colored fallbacks.
- File handling should accept and accurately identify broad file types, including PDFs and MIME types, with appropriate preview/download behavior.
- Settings should use selectable geographic controls (province/state and postal/ZIP data), support visibility controls for profile/location details, and expose availability prominently near the top.
- Favor responsive, accessible controls and explicit loading/error/empty states, especially for authentication, uploads, translation, chat menus, and settings.

## Decisions, constraints & rationale

- Canonical app URL migrated to `https://bubble.bolt.host`; remaining stale references were fixed as discovered.
- Reply selections retain the exact excerpt in the message model so sent replies and synchronization preserve what was selected.
- Editing is enabled for the user’s own text, code, HTML, and embed messages through a larger multi-line editor.
- Three-dot menu action label is “Copy invite link,” which currently copies the existing chat link. A server-validated auto-join link is not implemented and must not be represented as complete until authorization, abuse prevention, expiry/revocation, and membership behavior are defined.
- Sign-in service issuer URL fixed: opening it in a browser now redirects to the real “Sign in with Bubble” page on `bubble.bolt.host`, preserving app details from the link (so client-ID links land on the actual approval flow); with no details it shows a short service description plus a link to open Bubble. Previously it was a blank screen because it pointed at a hidden machine endpoint.
- The Client IDs “Copy sign-in link” button and displayed sign-in page address now use the real sign-in page URL, not the machine endpoint.
- An earlier deployment of the sign-in service had not gone live (a duplicate code block broke it); the service was fixed and redeployed — verify deployments actually go live when sign-in changes are made.
- Password/PIN lock recovery must clear correctly after the alternate credential succeeds and remain cleared after reload; still needs verification.
- Email reset currently reports rate-limit exhaustion even when the user believes it is incorrect; reset-link delivery and rate-limit handling require investigation.
- Draft synchronization across devices is required; local-only storage is insufficient.
- Very large files, including PDFs and files up to 20 GB, require dedicated resumable upload/storage behavior.
- Product rules: group wallpaper changes are creator-only; 1:1 wallpaper changes are available to either participant; silenced contacts suppress unread indicators, nudges, and push notifications; prioritized contacts receive elevated treatment.
- Security/message rules: saved-message filtering with revert, specific file-type detection, Face ID alongside fingerprint/PIN security.

## Open questions & assumptions

- Email reset rate-limit source, cooldown/window, scope, provider response, and delivery recording are unknown.
- Lock-state persistence and clearing behavior need tests (correct PIN/password entry, reload, restart, tab switching, failed attempts).
- Draft sync backend and conflict behavior across phone/computer are not verified.
- Composer auto-resize/scroll and bottom anchoring during new messages, chat reopening, last-read restoration, and older-message reading need testing.
- Invite-link authorization, auto-join, revocation, expiration, and abuse controls remain unspecified.
- Upload limits, resumability, progress, failure recovery, and actual 20 GB support are unspecified.
- Translation provider, supported languages, and offline/error behavior are unspecified.
- Random logout still needs investigation (session expiry, token renewal, multi-device auth).
- Province/state and ZIP/postal data sources, validation, and per-field visibility rules are unspecified.
- End-to-end verification of the OAuth/sign-in flow via the fixed issuer URL (consent, approval/deny, callback) still needs testing.
- Long-chat performance profiling and map/fullscreen location sharing, alert tones, and repository/platform integration remain open.