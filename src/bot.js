const { Telegraf } = require('telegraf');
const schedule = require('node-schedule');

const { startServer } = require('./server/server');
const { captureConsole } = require('./server/logBuffer');
const launchBot = require('./utils/launchBot');

const { restoreScheduledMessages } = require('./utils/scheduler');
const { scheduleMessage } = require('./utils/scheduler');
const { setupCleanup } = require('./utils/cleanup');
const { getFileId } = require('./utils/getFileId');

const setupMessageHandlers = require('./handlers/messageHandler');
const setupDeleteHandlers = require('./handlers/deleteHandlers');
const setupEditedMessageHandler = require('./handlers/editedMessageHandler');

const QueueManager = require('./managers/queueManager');
const {
	sendPauseKeyboard,
	registerPauseHandlers,
} = require('./managers/pauseManager');

const {
	sendMessage,
	sendMediaGroup,
	sendReply,
	sendReplyWithDeleteButton,
} = require('./services/Sends');

const { BOT_TOKEN, ADMIN_ID, SEND_TIMER, SEND_COOLDOWN } = require('./config');

captureConsole();
const bot = new Telegraf(BOT_TOKEN);
const queueManager = new QueueManager();

// Инициализация очистки
setupCleanup(schedule, bot, ADMIN_ID);
registerPauseHandlers(bot);

const sendNext = () =>
	queueManager.sendMessageFromQueue(
		bot,
		ADMIN_ID,
		sendMediaGroup,
		sendMessage
	);

// Инициализация отправки из очереди
const sendJob = schedule.scheduleJob(SEND_TIMER, async () => {
	await sendNext();
});

// Запуск сервера
let botReady = false;
startServer({
	bot,
	sendNext,
	getBotReady: () => botReady,
	getNextRun: () => sendJob?.nextInvocation()?.toISOString() || null,
});

// Отслеживание сообщений
setupMessageHandlers(bot, queueManager);

// Отслеживание удалений
setupDeleteHandlers(bot, queueManager);

// Отслеживание редактирования сообщений
setupEditedMessageHandler(bot, queueManager);

restoreScheduledMessages(bot);

bot.telegram.sendMessage(ADMIN_ID, '🤖 Бота увімкнено!').catch((error) => {
	console.error('[START] Не вдалося надіслати сповіщення:', error.code || 'UNKNOWN');
});
launchBot(bot, () => {
	botReady = true;
	sendPauseKeyboard(bot, ADMIN_ID).catch((error) => {
		console.error('[START] Не вдалося надіслати клавіатуру:', error.code || 'UNKNOWN');
	});
}, () => {
	botReady = false;
}).catch((error) => {
	console.error('[START] Не вдалося запустити бота:', error.code || 'UNKNOWN');
	process.exit(1);
});
