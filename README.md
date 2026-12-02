# Telegram Media Scheduler Bot

This Telegram bot allows administrators to send media messages directly to a Telegram channel. The bot automatically processes media received in private messages, schedules them for posting, and deletes the original message after posting to the channel. There is a 10-minute delay before adding a media message to the queue to allow for editing, and the bot sends posts every hour.

## Features

- Automatically processes media messages received in private messages.
- Supports various media types:
  - Photos
  - Videos
  - GIFs
  - Stickers
  - Audio
  - Documents
  - Video notes
  - Voice messages
- A 10-minute delay is applied before adding media to the queue, giving users time to edit the messages.
- Posts are sent to the channel every hour.
- Deletes the original message after posting to the channel.
- Includes a server for monitoring the bot’s status and operation.

## Installation

1. Clone the repository:
   ```bash
   git clone https://github.com/yourusername/telegram-media-scheduler-bot.git
   ```

2. Navigate to the project directory:
   ```bash
   cd telegram-media-scheduler-bot
   ```

3. Install the dependencies:
   ```bash
   npm ci --omit=dev
   ```

4. Create a `.env` file in the project root with your bot and database settings:
   ```dotenv
   BOT_TOKEN=YOUR_BOT_TOKEN
   CHANNEL_ID=YOUR_CHANNEL_ID
   ADMIN_ID=YOUR_ADMIN_ID
   MONGODB_URI=YOUR_MONGODB_URI
   MONGODB_COLLECTION=YOUR_QUEUE_COLLECTION
   MONGODB_LOG_COLLECTION=YOUR_LOG_COLLECTION
   MONGODB_SCHEDULED_MESSAGE_COLLECTION=YOUR_SCHEDULED_COLLECTION
   ```

   Replace placeholders with your actual values.

5. Start the bot and the server:
   ```bash
   npm start
   ```

6. The bot will start processing messages sent to it and automatically post them to the specified channel every hour. The server will be running to monitor the bot’s status.

## Tests

Run `npm test` with Node.js 22 or newer. Before running the full suite, install dependencies in both packages: `npm ci` at the repository root and `npm ci` in `mobile/`. Mobile logic tests use the TypeScript compiler already declared in the mobile package. Tests use Node's built-in test runner and do not contact Telegram or MongoDB. API tests exercise Express in process without listening on a network port. Session-storage tests create and remove temporary files in `test/`.

The suite covers album collection and ordering, standalone and album scheduling, restart restoration, queue publication and failures, administrator commands, remote-host environment settings, control API authentication, media previews, model validation, cleanup, logging, and desktop session storage. It includes a flow from incoming album updates through the real scheduling and sending modules with mocked external services.

Messages containing `DD-MM-YYYY HH:mm` are scheduled in `Europe/Kiev`, independently of the ordinary queue, its cooldown, and its pause state. Put the date in an album caption to schedule the entire album. The date marker is removed from the published caption.

See [the reliability review](docs/reliability-review.md) for remaining risks and checks needed on the remote host. These tests do not verify real Telegram permissions, a running MongoDB instance, or desktop/mobile rendering.

## Monitoring the Bot

The bot includes a simple monitoring server. By default, it runs on port `10000`. You can access its public check by visiting:
```
http://localhost:10000/bot/
```

This returns a basic response when the server is running. Detailed status is available in the desktop app.

## Remote desktop control

Пошаговая инструкция на русском: [сборка и подключение панели на другом ноутбуке](docs/remote-panel-setup.md).

The bot stays on the server. The Electron app connects to its existing Express server; it does not start a second bot process.

1. On the server, set `CONTROL_API_TOKEN` in `.env` to a long random secret (for example, generate one with `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`). Keep the existing bot and MongoDB settings there too.
2. Start the bot with `npm start`. The control API is available at `/api/control` only when `CONTROL_API_TOKEN` is set.
3. Expose the server through HTTPS (for example, with a reverse proxy). Do not send the control token over plain HTTP on the internet.
4. On your computer, install dependencies with `npm install` and run `npm run desktop`. Enter the server origin, such as `https://bot.example.com`, and the same token once. The desktop app encrypts and saves the connection with the operating system's secure storage, restores it on launch, and removes it when you disconnect. A temporary server outage does not erase the saved connection.

The app shows bot and MongoDB status, the queue, scheduled records, process CPU/memory/event-loop metrics, and recent process logs. It can pause or resume automatic queue posting, send the next queued item, and remove a pending queue item. The CPU profile button records ten seconds and saves a `.cpuprofile` file locally for inspection in Chromium DevTools. Data refreshes every five seconds. Pause state is in memory and resets on bot restart.

Queue entries show image previews and Telegram thumbnails for videos and other media, plus file names when available. Preview requests use the protected control API; the Telegram bot token stays on the server. Existing queued videos without saved thumbnails show a media placeholder until they are sent; new entries save thumbnails when Telegram provides them.

The logs are a rolling in-memory buffer of the last 500 `console` entries from the current process; the app requests up to 100 at a time. The database view shows counts and up to 100 queue and scheduled records, not arbitrary MongoDB collections. Scheduled messages are displayed for monitoring; they are managed through Telegram. If MongoDB is disconnected, database-dependent views may report an error until it reconnects.

### Build the Windows desktop installer

On Windows, run `npm ci` and then `npm run build:desktop` from the repository root. The NSIS installer is written to `release/desktop/`. It contains only the desktop control app; run the bot separately on the server. The installer is unsigned, so Windows may show a publisher warning until it is code signed.

## Mobile app (Android and iOS)

The separate Expo app is in `mobile/`. It uses the same HTTPS control API and supports status, pause/resume, immediate sending, queue deletion, MongoDB monitoring, logs, metrics, and sharing a 10-second CPU profile. It refreshes while the app is active and supports pull-to-refresh. The token is stored in the device's secure storage and removed on disconnect.

```bash
cd mobile
npm ci
npx expo start
```

Open the project in Expo Go on your phone, or build an installable app with Expo EAS. Set `CONTROL_API_TOKEN` on the bot server first, then enter its HTTPS origin and token in the mobile app. A physical phone needs an address reachable from the phone; `localhost` points to the phone itself.

For installable Android and iOS builds, run `npm ci` in `mobile/`, sign in with `npx eas login`, then use `npm run build:android` (APK) or `npm run build:ios` (IPA for registered devices). EAS links the project to your Expo account on the first build and provides an artifact download link. iOS device builds require an Apple Developer account and device registration. Use `npm run build:android:store` (AAB) or `npm run build:ios:store` for store builds. Change the Android package name and iOS bundle identifier in `mobile/app.json` before publishing if `com.autopost.control` is not your desired permanent app ID. No APK or IPA is committed to this repository.

## How It Works

- **Sending Media**: To send media, simply send the media (photo, video, audio, etc.) directly to the bot in a private message. The bot will automatically process and queue it for posting to the channel.
- **Editing Messages**: You have a 10-minute window to edit your media message. After 10 minutes, the bot will add it to the queue.
- **Sending Posts**: The bot will send posts to the channel every hour. If multiple items are in the queue, they will be sent one by one.
- **Message Deletion**: After successfully sending the media to the channel, the bot will delete the original message from the private chat to keep it clean.

## Notes

- The bot does not require any commands. It processes all media sent to it in private messages.
- The 10-minute delay gives you time to edit or change the media message before it is added to the queue.
- Posts will be sent every hour. The bot will continue to post even if no new media is added to the queue.
- If there are issues with sending a post, the bot will attempt to resend it during the next scheduled post.

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
