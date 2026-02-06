import TelegramBot from "node-telegram-bot-api";
import { log } from "./index";

interface SoundCloudTrack {
  id: number;
  title: string;
  permalink_url: string;
  duration: number;
  artwork_url: string | null;
  user: {
    username: string;
    avatar_url: string | null;
  };
  playback_count: number;
  likes_count: number;
  genre: string;
  stream_url?: string;
}

interface BotStats {
  startedAt: Date;
  totalSearches: number;
  totalUsers: Set<number>;
  isRunning: boolean;
  botUsername: string | null;
}

const stats: BotStats = {
  startedAt: new Date(),
  totalSearches: 0,
  totalUsers: new Set(),
  isRunning: false,
  botUsername: null,
};

let soundcloudClientId: string | null = null;

async function getSoundCloudClientId(): Promise<string | null> {
  if (soundcloudClientId) return soundcloudClientId;

  try {
    const pageRes = await fetch("https://soundcloud.com/");
    const html = await pageRes.text();

    const scriptUrls = html.match(/https:\/\/a-v2\.sndcdn\.com\/assets\/[^\s"]+\.js/g);
    if (!scriptUrls) return null;

    for (const scriptUrl of scriptUrls.slice(-5)) {
      try {
        const scriptRes = await fetch(scriptUrl);
        const scriptContent = await scriptRes.text();
        const clientIdMatch = scriptContent.match(/client_id:"([a-zA-Z0-9]+)"/);
        if (clientIdMatch) {
          soundcloudClientId = clientIdMatch[1];
          log(`SoundCloud client_id obtained`, "bot");
          return soundcloudClientId;
        }
      } catch {
        continue;
      }
    }
  } catch (err) {
    log(`Failed to get SoundCloud client_id: ${err}`, "bot");
  }
  return null;
}

async function searchSoundCloud(query: string, limit = 5): Promise<SoundCloudTrack[]> {
  const clientId = await getSoundCloudClientId();
  if (!clientId) {
    throw new Error("Could not obtain SoundCloud client ID");
  }

  const params = new URLSearchParams({
    q: query,
    limit: String(limit),
    client_id: clientId,
    linked_partitioning: "true",
  });

  const res = await fetch(`https://api-v2.soundcloud.com/search/tracks?${params}`);
  if (!res.ok) {
    soundcloudClientId = null;
    throw new Error(`SoundCloud API error: ${res.status}`);
  }

  const data = await res.json();
  return data.collection || [];
}

function formatDuration(ms: number): string {
  const totalSeconds = Math.floor(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function formatNumber(num: number): string {
  if (!num) return "0";
  if (num >= 1000000) return `${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) return `${(num / 1000).toFixed(1)}K`;
  return String(num);
}

function escapeMarkdown(text: string): string {
  return text.replace(/([_*\[\]()~`>#+\-=|{}.!\\])/g, "\\$1");
}

export function getBotStats() {
  return {
    isRunning: stats.isRunning,
    startedAt: stats.startedAt.toISOString(),
    totalSearches: stats.totalSearches,
    totalUsers: stats.totalUsers.size,
    botUsername: stats.botUsername,
    uptimeSeconds: Math.floor((Date.now() - stats.startedAt.getTime()) / 1000),
  };
}

export function startBot() {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) {
    log("TELEGRAM_BOT_TOKEN not set, bot will not start", "bot");
    return;
  }

  const bot = new TelegramBot(token, { polling: true });

  bot.getMe().then((me) => {
    stats.botUsername = me.username || null;
    stats.isRunning = true;
    log(`Bot started as @${me.username}`, "bot");
  }).catch((err) => {
    log(`Failed to get bot info: ${err}`, "bot");
  });

  bot.onText(/\/start/, async (msg) => {
    const chatId = msg.chat.id;
    stats.totalUsers.add(chatId);

    const welcomeMessage =
      `*SoundCloud Search Bot*\n\n` +
      `Привет\\! Я помогу тебе найти музыку на SoundCloud\\.\n\n` +
      `*Как пользоваться:*\n` +
      `\\- Просто отправь название песни или исполнителя\n` +
      `\\- Используй /search \\<запрос\\> для поиска\n` +
      `\\- /help \\- показать справку\n\n` +
      `Попробуй прямо сейчас\\!`;

    await bot.sendMessage(chatId, welcomeMessage, {
      parse_mode: "MarkdownV2",
    });
  });

  bot.onText(/\/help/, async (msg) => {
    const chatId = msg.chat.id;
    stats.totalUsers.add(chatId);

    const helpMessage =
      `*Справка*\n\n` +
      `*Команды:*\n` +
      `/start \\- начать работу с ботом\n` +
      `/search \\<запрос\\> \\- поиск треков\n` +
      `/help \\- показать эту справку\n\n` +
      `*Поиск:*\n` +
      `Просто отправь текстовое сообщение с названием песни, исполнителя или альбома\\. ` +
      `Я найду до 5 лучших результатов на SoundCloud\\.\n\n` +
      `Каждый результат содержит ссылку для прослушивания\\.`;

    await bot.sendMessage(chatId, helpMessage, {
      parse_mode: "MarkdownV2",
    });
  });

  bot.onText(/\/search (.+)/, async (msg, match) => {
    const chatId = msg.chat.id;
    stats.totalUsers.add(chatId);
    const query = match?.[1];

    if (!query) {
      await bot.sendMessage(chatId, "Укажи запрос после /search, например:\n/search Radiohead Creep");
      return;
    }

    await performSearch(bot, chatId, query);
  });

  bot.on("message", async (msg) => {
    const chatId = msg.chat.id;
    stats.totalUsers.add(chatId);

    if (!msg.text || msg.text.startsWith("/")) return;

    await performSearch(bot, chatId, msg.text);
  });

  bot.on("callback_query", async (query) => {
    const data = query.data;
    if (!data) return;

    if (data.startsWith("more:")) {
      const searchQuery = data.substring(5);
      const chatId = query.message?.chat.id;
      if (chatId) {
        await performSearch(bot, chatId, searchQuery, 10);
      }
    }

    await bot.answerCallbackQuery(query.id);
  });

  bot.on("polling_error", (err) => {
    log(`Polling error: ${err.message}`, "bot");
  });
}

async function performSearch(bot: TelegramBot, chatId: number, query: string, limit = 5) {
  stats.totalSearches++;

  const loadingMsg = await bot.sendMessage(chatId, `Ищу "${query}" на SoundCloud...`);

  try {
    const tracks = await searchSoundCloud(query, limit);

    if (tracks.length === 0) {
      await bot.editMessageText(
        `По запросу "${query}" ничего не найдено. Попробуй другой запрос.`,
        { chat_id: chatId, message_id: loadingMsg.message_id }
      );
      return;
    }

    let resultText = `*Результаты поиска: "${escapeMarkdown(query)}"*\n\n`;

    tracks.forEach((track, i) => {
      const title = escapeMarkdown(track.title || "Без названия");
      const artist = escapeMarkdown(track.user?.username || "Неизвестный");
      const duration = formatDuration(track.duration);
      const plays = formatNumber(track.playback_count);
      const likes = formatNumber(track.likes_count);
      const url = track.permalink_url;

      resultText +=
        `*${i + 1}\\. ${title}*\n` +
        `    ${artist}\n` +
        `    ${escapeMarkdown(duration)} \\| ${escapeMarkdown(plays)} plays \\| ${escapeMarkdown(likes)} likes\n` +
        `    [Слушать на SoundCloud](${url})\n\n`;
    });

    const inlineKeyboard: TelegramBot.InlineKeyboardButton[][] = [];

    if (limit <= 5) {
      inlineKeyboard.push([
        { text: "Показать больше результатов", callback_data: `more:${query}` },
      ]);
    }

    await bot.editMessageText(resultText, {
      chat_id: chatId,
      message_id: loadingMsg.message_id,
      parse_mode: "MarkdownV2",
      disable_web_page_preview: true,
      reply_markup: inlineKeyboard.length > 0 ? { inline_keyboard: inlineKeyboard } : undefined,
    });
  } catch (err: any) {
    log(`Search error: ${err.message}`, "bot");
    await bot.editMessageText(
      `Произошла ошибка при поиске. Попробуй ещё раз позже.`,
      { chat_id: chatId, message_id: loadingMsg.message_id }
    );
  }
}
