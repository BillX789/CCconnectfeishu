#!/bin/bash
# Install CCCONNECT Feishu Bot as a launchd service (auto-start on boot)
set -e

PLIST_SRC="$(dirname "$0")/com.ccconnect.bot.plist"
PLIST_DST="$HOME/Library/LaunchAgents/com.ccconnect.bot.plist"

echo "Installing launchd service..."
cp "$PLIST_SRC" "$PLIST_DST"
launchctl unload "$PLIST_DST" 2>/dev/null || true
launchctl load "$PLIST_DST"
echo "✅ CCCONNECT bot installed and started."
echo ""
echo "Commands:"
echo "  launchctl unload $PLIST_DST   # Stop the bot"
echo "  launchctl load $PLIST_DST     # Start the bot"
echo "  launchctl kickstart gui/\$(id -u)/com.ccconnect.bot  # Restart"
echo ""
echo "Logs:"
echo "  tail -f $HOME/.ccconnect/logs/stdout.log"
echo "  tail -f $HOME/.ccconnect/logs/stderr.log"
