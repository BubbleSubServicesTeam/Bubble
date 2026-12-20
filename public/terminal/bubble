#!/bin/bash
# Bubble Terminal — chat from your shell.
# Needs only curl, which is built into macOS. No Node.js, no installs.

set -u

DIR="$HOME/.bubble"
SESS="$DIR/session"
STATE="$DIR/chats"
PEOPLE="$DIR/people"
CURR="$DIR/current"
ENVF="$DIR/bubble.env"
TIMEOUT=15
CR=$(printf '\r')

# Restore the cursor and, critically, terminal echo: the hidden-keypress menus
# turn echo off, and an interrupted read (Ctrl+C) would otherwise leave every
# later keystroke invisible.
trap 'printf "\033[?25h" 2>/dev/null; stty echo 2>/dev/null' EXIT INT TERM

[ -f "$ENVF" ] && . "$ENVF"
API="${BUBBLE_SUPABASE_URL:-}"
KEY="${BUBBLE_SUPABASE_ANON_KEY:-}"
ORIGIN="${BUBBLE_APP_ORIGIN:-https://bubble.bolt.host}"

if [ -z "$API" ] || [ -z "$KEY" ]; then
  echo "Bubble is missing its configuration. Reinstall from Bubble > Settings > Developer."
  exit 1
fi
command -v curl >/dev/null 2>&1 || { echo "curl is required."; exit 1; }

jsonget() {
  printf '%s' "$1" | grep -o "\"$2\"[[:space:]]*:[[:space:]]*\"[^\"]*\"" | head -n1 | sed 's/.*:[[:space:]]*"//; s/"$//'
}

esc() {
  printf '%s' "$1" | sed -e 's/\\/\\\\/g' -e 's/"/\\"/g' | awk '{printf "%s\\n", $0}' | sed 's/\\n$//'
}

save_session() {
  mkdir -p "$DIR"
  umask 077
  printf "ACCESS='%s'\nREFRESH='%s'\nSAVED='%s'\nEMAIL='%s'\n" "$1" "$2" "$(date +%s)" "${3:-}" > "$SESS"
  chmod 600 "$SESS"
  umask 022
}

clear_session() { rm -f "$SESS"; }

sess_field() {
  sed -n "s/^$1='\(.*\)'$/\1/p" "$SESS" 2>/dev/null | head -n1
}

# Parse the session file with sed, never execute it. A file that does not
# match the expected format (or holds non-JWT tokens) is deleted so a corrupt
# or ancient file can never break startup or print shell errors.
load_session() {
  [ -f "$SESS" ] || return 1
  ACCESS=$(sess_field ACCESS)
  REFRESH=$(sess_field REFRESH)
  SAVED=$(sess_field SAVED)
  EMAIL=$(sess_field EMAIL)
  case "${ACCESS:-}" in eyJ*) ;; *) rm -f "$SESS"; return 1 ;; esac
  case "${REFRESH:-}" in eyJ*) ;; *) rm -f "$SESS"; return 1 ;; esac
  return 0
}

valid_jwt_pair() {
  case "$1" in eyJ*) ;; *) return 1 ;; esac
  case "$2" in eyJ*) ;; *) return 1 ;; esac
  return 0
}

refresh_tokens() {
  [ -n "${REFRESH:-}" ] || return 1
  resp=$(curl -sS --max-time "$TIMEOUT" -X POST "$API/auth/v1/token?grant_type=refresh_token" \
    -H "apikey: $KEY" -H "Content-Type: application/json" \
    -d "{\"refresh_token\":\"$REFRESH\"}") || return 1
  at=$(jsonget "$resp" access_token)
  rt=$(jsonget "$resp" refresh_token)
  valid_jwt_pair "$at" "$rt" || return 1
  save_session "$at" "$rt" "${EMAIL:-}"
  ACCESS="$at"
  REFRESH="$rt"
}

need_auth() {
  load_session || { echo "Not signed in. Run: login"; return 1; }
  now=$(date +%s)
  if [ $((now - ${SAVED:-0})) -gt 2700 ]; then
    refresh_tokens || { echo "Session expired. Run: login"; return 1; }
  fi
  return 0
}

fn() {
  local action="$1" data="${2:-}" out
  local body="{\"action\":\"$action\""
  [ -n "$data" ] && body="$body,$data"
  body="$body}"
  out=$(curl -sS --max-time "$TIMEOUT" -X POST "$API/functions/v1/terminal-auth" \
    -H "apikey: $KEY" -H "Authorization: Bearer $ACCESS" \
    -H "Content-Type: application/json" -d "$body") || { echo "ERROR: Could not reach Bubble. Check your internet."; return; }
  printf '%s' "$out"
}

show_err() { echo "$1" | sed 's/^ERROR: //'; }

choose_login() {
  [ -t 0 ] || return 0

  local selected=0 key rest first=1
  printf '\033[?25l'
  while true; do
    if [ "$first" -eq 0 ]; then printf '\033[4A'; fi
    printf '\033[2K\r  ? What would you like to do?\n'
    if [ "$selected" -eq 0 ]; then
      printf '\033[2K\r\033[7m  1 (o) Sign in to Bubble\033[0m\n'
      printf '\033[2K\r    ( ) Cancel\n'
    else
      printf '\033[2K\r    ( ) Sign in to Bubble\n'
      printf '\033[2K\r\033[7m  2 (o) Cancel\033[0m\n'
    fi
    printf '\033[2K\r  Use Up/Down, then press Return\n'
    first=0

    IFS= read -r -s -n 1 key
    if [ -z "$key" ] || [ "$key" = "$CR" ]; then
      break
    fi
    if [ "$key" = $'\033' ]; then
      IFS= read -r -s -n 2 rest
      case "$rest" in
        '[A') selected=0 ;;
        '[B') selected=1 ;;
      esac
    elif [ "$key" = "1" ]; then
      selected=0
    elif [ "$key" = "2" ]; then
      selected=1
    fi
  done

  printf '\033[4A\033[J\033[?25h'
  [ "$selected" -eq 0 ]
}

choose_again() {
  [ -t 0 ] || return 0
  printf "  Press Return to try again, or n to quit: "
  local key
  IFS= read -r -s -n 1 key
  case "$key" in
    ""|"$CR"|y|Y) printf 'y\n'; return 0 ;;
    *) printf 'n\n'; return 1 ;;
  esac
}

open_browser() {
  if command -v open >/dev/null 2>&1; then
    open "$1" >/dev/null 2>&1 || true
  elif command -v xdg-open >/dev/null 2>&1; then
    xdg-open "$1" >/dev/null 2>&1 || true
  fi
}

login_attempt() {
  choose_login || return 2

  # The code is generated locally — no server round-trip before the browser
  # opens, so sign-in starts instantly even on a slow first hop.
  local alphabet="ABCDEFGHJKMNPQRSTUVWXYZ23456789" code="" i
  for _ in 1 2 3 4 5 6 7 8; do
    i=$((RANDOM % 32))
    code="$code${alphabet:$i:1}"
  done
  code="${code:0:4}-${code:4}"
  url="$ORIGIN/terminal-login/$code"

  echo ""
  echo "  Sign in to Bubble in your browser:"
  echo ""
  echo "      $url"
  echo ""
  echo "  Opening Bubble sign-in in your browser..."
  open_browser "$url"
  echo "  If nothing opened, copy the link above into your browser."
  echo ""
  echo "  Approve in the browser after signing in."
  printf "  Waiting for approval"
  i=0
  fails=0
  while [ $i -lt 300 ]; do
    resp=$(curl -sS --connect-timeout 8 --max-time 20 "$API/functions/v1/terminal-auth?device_code=$code" -H "apikey: $KEY" 2>/dev/null)
    if [ $? -ne 0 ] || [ -z "$resp" ]; then
      fails=$((fails+1))
      if [ "$fails" -eq 5 ]; then printf "\n  Having trouble reaching Bubble. Still trying...\n  Waiting for approval"; fi
      sleep 2; i=$((i+1)); continue
    fi
    fails=0
    st=$(jsonget "$resp" status)
    case "$st" in
      approved)
        echo ""
        hash=$(jsonget "$resp" token_hash)
        typ=$(jsonget "$resp" type)
        [ -n "$typ" ] || typ=magiclink
        at=""; rt=""; em=""
        # Two attempts: a one-time token can race, so retry once before giving up.
        for _ in 1 2; do
          vresp=$(curl -sS --max-time "$TIMEOUT" -X POST "$API/auth/v1/verify" \
            -H "apikey: $KEY" -H "Content-Type: application/json" \
            -d "{\"type\":\"$typ\",\"token_hash\":\"$hash\"}")
          at=$(jsonget "$vresp" access_token)
          rt=$(jsonget "$vresp" refresh_token)
          em=$(jsonget "$vresp" email)
          valid_jwt_pair "$at" "$rt" && break
        done
        if valid_jwt_pair "$at" "$rt"; then
          save_session "$at" "$rt" "$em"
          ACCESS="$at"
          REFRESH="$rt"
          EMAIL="$em"
          echo "  Signed in as ${em:-your Bubble account}. Type help for commands."
          return 0
        fi
        echo "  Sorry, it did not work. Want to try again?"
        return 1
        ;;
      denied)
        echo ""
        echo "  Sorry, it did not work. Want to try again?"
        return 1
        ;;
      expired)
        echo ""
        echo "  That code timed out. Want to try again?"
        return 1
        ;;
      *)
        sleep 2
        i=$((i+1))
        printf "."
        ;;
    esac
  done
  echo ""
  echo "  Sorry, it did not work. Want to try again?"
  return 1
}

cmd_login() {
  while true; do
    login_attempt
    rc=$?
    [ "$rc" -eq 0 ] && return
    [ "$rc" -eq 2 ] && return
    if ! choose_again; then echo "  Okay. You can sign in later by typing: login"; return; fi
  done
}

cmd_whoami() {
  need_auth || return
  resp=$(fn whoami)
  case "$resp" in ERROR*) show_err "$resp" ;; *) echo "$resp" ;; esac
}

cmd_chats() {
  need_auth || return
  resp=$(fn chats)
  case "$resp" in ERROR*) show_err "$resp"; return ;; esac
  if [ -z "$resp" ]; then echo "No chats yet. Use: search <name>"; return; fi
  : > "$STATE"
  n=0
  while IFS='|' read -r id title ts preview unread; do
    n=$((n+1))
    echo "$id" >> "$STATE"
    printf '  %2d) %-26s %s\n' "$n" "$title" "$preview"
    if [ "${unread:-0}" != "0" ]; then printf '      (%s unread)\n' "$unread"; fi
  done <<< "$resp"
}

cmd_open() {
  need_auth || return
  pick="${1:-}"
  [ -n "$pick" ] || { echo "Usage: open <number>"; return; }
  case "$pick" in
    *[!0-9]*) echo "Use a chat number from the chats list."; return ;;
  esac
  conv=$(sed -n "${pick}p" "$STATE" 2>/dev/null)
  [ -n "$conv" ] || { echo "No such chat. Run chats first."; return; }
  CURRENT="$conv"
  echo "$conv" > "$CURR"
  cmd_refresh full
}

cmd_refresh() {
  need_auth || return
  if [ -z "${CURRENT:-}" ] && [ -f "$CURR" ]; then CURRENT=$(cat "$CURR"); fi
  [ -n "${CURRENT:-}" ] || { echo "No chat open. Run: open <number>"; return; }
  after=""
  [ -f "$DIR/ts_$CURRENT" ] && after=$(cat "$DIR/ts_$CURRENT")
  data="\"conversation_id\":\"$CURRENT\""
  if [ -n "$after" ] && [ "${1:-}" != "full" ]; then data="$data,\"after\":\"$after\""; fi
  resp=$(fn messages "$data")
  case "$resp" in ERROR*) show_err "$resp"; return ;; esac
  if [ -z "$resp" ]; then
    [ "${1:-}" = "full" ] && echo "(no messages yet)"
    return
  fi
  while IFS='|' read -r ts sender text; do
    printf '  [%s] %-14s %s\n' "${ts:5:11}" "$sender" "$text"
  done <<< "$resp"
  last=$(printf '%s\n' "$resp" | tail -n1 | cut -d'|' -f1)
  echo "$last" > "$DIR/ts_$CURRENT"
}

cmd_send() {
  need_auth || return
  if [ -z "${CURRENT:-}" ] && [ -f "$CURR" ]; then CURRENT=$(cat "$CURR"); fi
  [ -n "${CURRENT:-}" ] || { echo "No chat open. Run: open <number>"; return; }
  msg="${1:-}"
  [ -n "$msg" ] || { echo "Usage: send <message>"; return; }
  resp=$(fn send "\"conversation_id\":\"$CURRENT\",\"text\":\"$(esc "$msg")\"")
  case "$resp" in
    OK) : ;;
    ERROR*) show_err "$resp" ;;
    *) echo "Could not send. Try again." ;;
  esac
}

cmd_search() {
  need_auth || return
  q="${1:-}"
  [ -n "$q" ] || { echo "Usage: search <name>"; return; }
  resp=$(fn search "\"query\":\"$(esc "$q")\"")
  case "$resp" in ERROR*) show_err "$resp"; return ;; esac
  [ -n "$resp" ] || { echo "No people found."; return; }
  : > "$PEOPLE"
  n=0
  while IFS='|' read -r uid nm em; do
    n=$((n+1))
    echo "$uid" >> "$PEOPLE"
    printf '  %2d) %-26s %s\n' "$n" "$nm" "$em"
  done <<< "$resp"
  echo "  Start a chat with: dm <number>"
}

cmd_dm() {
  need_auth || return
  num="${1:-}"
  [ -n "$num" ] || { echo "Usage: dm <number from search>"; return; }
  case "$num" in *[!0-9]*) echo "Use a number from the search list."; return ;; esac
  uid=$(sed -n "${num}p" "$PEOPLE" 2>/dev/null)
  [ -n "$uid" ] || { echo "Run search first."; return; }
  resp=$(fn dm "\"user_id\":\"$uid\"")
  case "$resp" in ERROR*) show_err "$resp"; return ;; esac
  CURRENT="$resp"
  echo "$resp" > "$CURR"
  rm -f "$DIR/ts_$resp"
  echo "Chat started. Type: send <message>"
}

cmd_name() {
  need_auth || return
  val="${1:-}"
  [ -n "$val" ] || { echo "Usage: name <new display name>"; return; }
  resp=$(fn name "\"display_name\":\"$(esc "$val")\"")
  case "$resp" in OK) echo "Name updated." ;; ERROR*) show_err "$resp" ;; *) echo "Could not update name." ;; esac
}

cmd_logout() {
  clear_session
  echo "Signed out."
}

cmd_help() {
  cat <<'EOF'

  Bubble Terminal commands

    login             Sign in using the selectable browser approval menu
    chats             List your chats with previews and unread counts
    open <number>     Open a chat from the list and show recent history
    send <message>    Send a message to the open chat
    refresh           Show new messages since the last refresh
    search <name>     Find people, then: dm <number> to start a chat
    dm <number>       Open or create a direct chat with a search result
    whoami            Show the signed-in account
    name <new name>   Change your display name
    logout            Sign out on this computer
    help              Show this list
    exit              Quit

  Tip: run one command directly, e.g. bubble chats, or just run bubble
  for the interactive prompt.
EOF
}

[ -f "$CURR" ] && CURRENT=$(cat "$CURR")

if [ $# -gt 0 ]; then
  cmd="$1"
  shift
  case "$cmd" in
    chats|ls) cmd_chats ;;
    open) cmd_open "$*" ;;
    send) cmd_send "$*" ;;
    refresh) cmd_refresh "$*" ;;
    search) cmd_search "$*" ;;
    dm) cmd_dm "$*" ;;
    whoami) cmd_whoami ;;
    name) cmd_name "$*" ;;
    login) cmd_login ;;
    logout) cmd_logout ;;
    help|-h|--help) cmd_help ;;
    *) echo "Unknown command: $cmd"; cmd_help ;;
  esac
  exit 0
fi

if ! load_session; then
  echo "Welcome to Bubble. Let's sign you in."
  cmd_login
else
  echo "Signed in as ${EMAIL:-Bubble user}. Type help for commands."
fi

while true; do
  printf 'bubble> '
  IFS= read -r line || { echo; break; }
  cmd="${line%% *}"
  args="${line#* }"
  [ "$args" = "$line" ] && args=""
  case "$cmd" in
    "") : ;;
    login) cmd_login ;;
    chats|ls) cmd_chats ;;
    open) cmd_open "$args" ;;
    send) cmd_send "$args" ;;
    refresh) cmd_refresh "$args" ;;
    search) cmd_search "$args" ;;
    dm) cmd_dm "$args" ;;
    whoami) cmd_whoami ;;
    name) cmd_name "$args" ;;
    logout) cmd_logout ;;
    exit|quit|q) exit 0 ;;
    help|-h|--help) cmd_help ;;
    *) echo "Unknown: $cmd. Type help." ;;
  esac
done
