#!/bin/sh
root="${0%/*}"
n=1
while ! mkdir "$root/call-$n" 2>/dev/null; do n=$((n + 1)); done
printf '%s\n' "$@" > "$root/call-$n/args"
cat > "$root/call-$n/input"
sent="$* $(cat "$root/call-$n/input")"
printf '%s' 'secret-cli-diagnostic' >&2
for file in "$root"/pattern-*; do
  IFS= read -r pattern < "$file"
  case "$sent" in *"$pattern"*) ;; *) continue;; esac
  n="${file##*-}"
  if [ -e "$root/once-$n" ]; then rm "$file"; fi
  IFS= read -r code < "$root/exit-$n"
  cat "$root/response-$n"
  exit "$code"
done
exit 2
