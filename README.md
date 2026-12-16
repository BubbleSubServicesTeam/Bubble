# Bubble Terminal

Chat on Bubble from your Mac's Terminal — no Node.js, no installs, nothing to configure. The terminal app is a single script that uses only `curl` and `bash`, which every Mac already has.

Messages you send from the terminal appear instantly in the Bubble web app (and on phones), and messages sent in the web app show up in the terminal. It is the same account and the same chats.

## Install (one time)

1. Open the Bubble web app, go to **Settings > Developer Settings**, stay on the **Setup Guide** tab, and scroll to the **Terminal** card.
2. Copy the **Install & sign in** command, paste it into Apple Terminal, and press Return. It downloads the app, sets everything up, and immediately starts the sign-in below.
3. The `bubble` command works in every new terminal window afterwards (open a new window if the current one says "command not found").

## Sign in (Claude Code style)

Right after installing — or any time you run `bubble` — it shows a selectable menu like this:

```
  ? What would you like to do?
> 1 (o) Sign in to Bubble
    ( ) Cancel

  Use Up/Down, then press Return
```

Leave **Sign in to Bubble** selected and press Return. Bubble opens automatically in your default browser and shows the approval page with a real **Approve** button. Make sure you are signed in to Bubble there, then press **Approve**. The terminal immediately signs in to the same Bubble account. Codes expire after 10 minutes, work only once, and can be denied instead of approved.

Your session is saved on this computer in `~/.bubble/session` (readable only by you), so you stay signed in until you run `logout`.

## Commands

Run `bubble` by itself for the interactive prompt (`bubble>`), or run one command directly, like `bubble chats`.

| Command | What it does |
| --- | --- |
| `login` | Sign in by approving in your browser |
| `chats` | List your chats with last-message previews and unread counts |
| `open <number>` | Open a chat from the list and show recent history (sender + time) |
| `send <message>` | Send a message to the open chat |
| `refresh` | Show only messages that arrived since the last refresh |
| `search <name>` | Find people by name or email |
| `dm <number>` | Open or create a direct chat with a search result |
| `whoami` | Show the signed-in account, name, status, language |
| `name <new name>` | Change your display name |
| `logout` | Sign out on this computer |
| `help` | List all commands |

## Example session

```
$ bubble
bubble> login
  Sign in to Bubble in your browser:
      https://bubble.bolt.host/terminal-login/ABCD-EFGH
  Waiting for approval....
  Signed in as you@example.com. Type help for commands.

bubble> chats
   1  Emma                  sure, see you then!        (2 unread)
   2  Weekend Trip          [Photo]
   3  You (Saved Messages)  notes from yesterday

bubble> open 1
  [15/12 09:14] Emma        Are we still on for tonight?
  [15/12 09:15] Me          Yes! Leaving at 6.

bubble> send Can't wait!
bubble> refresh
```

## Notes

- An empty chat shows "(no messages yet)" — it never crashes.
- Photos, polls, files and other attachments appear as labels like `[Photo]`; text is shown in full.
- Signing out in the terminal does not sign out your phone or the web app, and vice versa.
- To reinstall later, just repeat the Install command — it also refreshes the app.
