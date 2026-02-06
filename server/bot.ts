import TelegramBot from "node-telegram-bot-api";
import { log } from "./index";
import { execFile } from "child_process";
import { promisify } from "util";
import fs from "fs";
import path from "path";
import os from "os";

const execFileAsync = promisify(execFile);

interface SoundCloudTranscoding {
  url: string;
  preset: string;
  duration: number;
  format: {
    protocol: string;
    mime_type: string;
  };
}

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
  media?: {
    transcodings: SoundCloudTranscoding[];
  };
}

interface TrackResult {
  title: string;
  artist: string;
  duration: number;
  url: string;
  thumbnailUrl?: string;
  source: "soundcloud" | "youtube" | "apple";
  sourceData?: any;
}

interface BotStats {
  startedAt: Date;
  totalSearches: number;
  totalUsers: Set<number>;
  isRunning: boolean;
  botUsername: string | null;
}

type ServiceType = "soundcloud" | "youtube" | "apple";

const stats: BotStats = {
  startedAt: new Date(),
  totalSearches: 0,
  totalUsers: new Set(),
  isRunning: false,
  botUsername: null,
};

const userService = new Map<number, ServiceType>();
const searchCache = new Map<string, TrackResult[]>();
let cacheCounter = 0;
let soundcloudClientId: string | null = null;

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

function getServiceLabel(service: ServiceType): string {
  switch (service) {
    case "soundcloud": return "SoundCloud";
    case "youtube": return "YouTube Music";
    case "apple": return "Apple Music";
  }
}

function getServiceEmoji(service: ServiceType): string {
  switch (service) {
    case "soundcloud": return "SC";
    case "youtube": return "YT";
    case "apple": return "AM";
  }
}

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
      } catch { continue; }
    }
  } catch (err) {
    log(`Failed to get SoundCloud client_id: ${err}`, "bot");
  }
  return null;
}

async function searchSoundCloud(query: string, limit = 5): Promise<TrackResult[]> {
  const clientId = await getSoundCloudClientId();
  if (!clientId) throw new Error("Could not obtain SoundCloud client ID");

  const params = new URLSearchParams({
    q: query, limit: String(limit), client_id: clientId, linked_partitioning: "true",
  });
  const res = await fetch(`https://api-v2.soundcloud.com/search/tracks?${params}`);
  if (!res.ok) { soundcloudClientId = null; throw new Error(`SoundCloud API error: ${res.status}`); }
  const data = await res.json();
  const tracks: SoundCloudTrack[] = data.collection || [];

  return tracks.map((t) => ({
    title: t.title,
    artist: t.user?.username || "Unknown",
    duration: t.duration,
    url: t.permalink_url,
    thumbnailUrl: t.artwork_url?.replace("-large", "-t500x500") || undefined,
    source: "soundcloud" as const,
    sourceData: t,
  }));
}

async function getScStreamUrl(track: SoundCloudTrack): Promise<string | null> {
  const clientId = await getSoundCloudClientId();
  if (!clientId || !track.media?.transcodings) return null;
  const progressive = track.media.transcodings.find((t) => t.format.protocol === "progressive");
  const transcoding = progressive || track.media.transcodings[0];
  if (!transcoding) return null;
  try {
    const res = await fetch(`${transcoding.url}?client_id=${clientId}`);
    if (!res.ok) return null;
    const data = await res.json();
    return data.url || null;
  } catch { return null; }
}

async function searchYouTube(query: string, limit = 5): Promise<TrackResult[]> {
  try {
    const args = [
      `ytsearch${limit}:${query} audio`,
      "--dump-json",
      "--flat-playlist",
      "--no-download",
    ];
    const { stdout } = await execFileAsync("yt-dlp", args, { timeout: 30000, maxBuffer: 5 * 1024 * 1024 });

    const results: TrackResult[] = [];
    const lines = stdout.trim().split("\n");

    for (const line of lines) {
      try {
        const info = JSON.parse(line);
        results.push({
          title: info.title || "Unknown",
          artist: info.uploader || info.channel || "Unknown",
          duration: (info.duration || 0) * 1000,
          url: info.url ? `https://www.youtube.com/watch?v=${info.id}` : info.webpage_url || "",
          thumbnailUrl: info.thumbnails?.[0]?.url || undefined,
          source: "youtube",
          sourceData: { id: info.id, url: info.url || info.webpage_url },
        });
      } catch { continue; }
    }
    return results;
  } catch (err: any) {
    log(`YouTube search error: ${err.message}`, "bot");
    return [];
  }
}

async function searchAppleMusic(query: string, limit = 5): Promise<TrackResult[]> {
  try {
    const params = new URLSearchParams({
      term: query, media: "music", entity: "song", limit: String(limit),
    });
    const res = await fetch(`https://itunes.apple.com/search?${params}`);
    if (!res.ok) throw new Error(`iTunes API error: ${res.status}`);
    const data = await res.json();

    return (data.results || []).map((t: any) => ({
      title: t.trackName || "Unknown",
      artist: t.artistName || "Unknown",
      duration: t.trackTimeMillis || 0,
      url: t.trackViewUrl || "",
      thumbnailUrl: t.artworkUrl100?.replace("100x100", "600x600") || undefined,
      source: "apple" as const,
      sourceData: { previewUrl: t.previewUrl, trackId: t.trackId },
    }));
  } catch (err: any) {
    log(`Apple Music search error: ${err.message}`, "bot");
    return [];
  }
}

async function downloadBuffer(url: string): Promise<Buffer | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return Buffer.from(await res.arrayBuffer());
  } catch { return null; }
}

async function downloadYouTubeAudio(videoId: string): Promise<string | null> {
  if (!/^[a-zA-Z0-9_-]{11}$/.test(videoId)) {
    log(`Invalid YouTube video ID: ${videoId}`, "bot");
    return null;
  }
  const tmpDir = os.tmpdir();
  const outPath = path.join(tmpDir, `yt_${videoId}_${Date.now()}.mp3`);
  try {
    const args = [
      "-x",
      "--audio-format", "mp3",
      "--audio-quality", "0",
      "-o", outPath,
      `https://www.youtube.com/watch?v=${videoId}`,
      "--no-playlist",
      "--max-filesize", "50M",
    ];
    await execFileAsync("yt-dlp", args, { timeout: 120000, maxBuffer: 10 * 1024 * 1024 });
    if (fs.existsSync(outPath)) return outPath;
    return null;
  } catch (err: any) {
    log(`yt-dlp download error: ${err.message}`, "bot");
    if (fs.existsSync(outPath)) fs.unlinkSync(outPath);
    return null;
  }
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
    await sendServiceMenu(bot, chatId);
  });

  bot.onText(/\/help/, async (msg) => {
    const chatId = msg.chat.id;
    stats.totalUsers.add(chatId);

    const current = userService.get(chatId);
    const currentLabel = current ? getServiceLabel(current) : "не выбран";

    const helpMessage =
      `*Справка*\n\n` +
      `*Текущий сервис:* ${escapeMarkdown(currentLabel)}\n\n` +
      `*Команды:*\n` +
      `/start \\- выбрать сервис для поиска\n` +
      `/service \\- сменить сервис\n` +
      `/search \\<запрос\\> \\- поиск треков\n` +
      `/help \\- показать эту справку\n\n` +
      `*Поиск:*\n` +
      `Просто отправь название песни\\. ` +
      `Я найду треки и отправлю аудио прямо в чат\\.`;

    await bot.sendMessage(chatId, helpMessage, { parse_mode: "MarkdownV2" });
  });

  bot.onText(/\/service/, async (msg) => {
    const chatId = msg.chat.id;
    stats.totalUsers.add(chatId);
    await sendServiceMenu(bot, chatId);
  });

  bot.onText(/\/search (.+)/, async (msg, match) => {
    const chatId = msg.chat.id;
    stats.totalUsers.add(chatId);
    const query = match?.[1];
    if (!query) {
      await bot.sendMessage(chatId, "Укажи запрос после /search, например:\n/search Radiohead Creep");
      return;
    }
    const service = userService.get(chatId);
    if (!service) {
      await sendServiceMenu(bot, chatId, "Сначала выбери сервис для поиска:");
      return;
    }
    await performSearch(bot, chatId, query, service);
  });

  bot.on("message", async (msg) => {
    const chatId = msg.chat.id;
    stats.totalUsers.add(chatId);
    if (!msg.text || msg.text.startsWith("/")) return;

    const service = userService.get(chatId);
    if (!service) {
      await sendServiceMenu(bot, chatId, "Сначала выбери сервис для поиска:");
      return;
    }
    await performSearch(bot, chatId, msg.text, service);
  });

  bot.on("callback_query", async (query) => {
    const data = query.data;
    if (!data) return;
    const chatId = query.message?.chat.id;
    if (!chatId) { await bot.answerCallbackQuery(query.id); return; }

    if (data.startsWith("svc:")) {
      const service = data.substring(4) as ServiceType;
      userService.set(chatId, service);
      await bot.answerCallbackQuery(query.id, { text: `Выбран: ${getServiceLabel(service)}` });

      await bot.editMessageText(
        `Сервис: *${escapeMarkdown(getServiceLabel(service))}*\n\nТеперь просто отправь название песни для поиска\\!`,
        {
          chat_id: chatId,
          message_id: query.message?.message_id,
          parse_mode: "MarkdownV2",
        }
      );
    } else if (data.startsWith("dl:")) {
      const [, cacheKey, indexStr] = data.split(":");
      const index = parseInt(indexStr, 10);
      const tracks = searchCache.get(cacheKey);
      const track = tracks?.[index];

      if (!track) {
        await bot.answerCallbackQuery(query.id, { text: "Трек не найден, попробуй поиск заново" });
        return;
      }
      await bot.answerCallbackQuery(query.id, { text: "Загружаю аудио..." });
      await sendTrackAudio(bot, chatId, track);
    } else if (data.startsWith("more:")) {
      const parts = data.split(":");
      const service = parts[1] as ServiceType;
      const searchQuery = parts.slice(2).join(":");
      await bot.answerCallbackQuery(query.id);
      await performSearch(bot, chatId, searchQuery, service, 10);
    } else {
      await bot.answerCallbackQuery(query.id);
    }
  });

  bot.on("polling_error", (err) => {
    log(`Polling error: ${err.message}`, "bot");
  });
}

async function sendServiceMenu(bot: TelegramBot, chatId: number, text?: string) {
  const message = text || `*SoundCloud Search Bot*\n\nВыбери сервис для поиска музыки:`;

  await bot.sendMessage(chatId, message, {
    parse_mode: "Markdown",
    reply_markup: {
      inline_keyboard: [
        [{ text: "SoundCloud", callback_data: "svc:soundcloud" }],
        [{ text: "YouTube Music", callback_data: "svc:youtube" }],
        [{ text: "Apple Music (превью 30 сек)", callback_data: "svc:apple" }],
      ],
    },
  });
}

async function sendTrackAudio(bot: TelegramBot, chatId: number, track: TrackResult) {
  const statusMsg = await bot.sendMessage(chatId, `Загружаю "${track.title}"...`);

  try {
    if (track.source === "soundcloud") {
      const scTrack = track.sourceData as SoundCloudTrack;
      const streamUrl = await getScStreamUrl(scTrack);
      if (!streamUrl) {
        await bot.editMessageText(`Не удалось получить аудио для "${track.title}".`, { chat_id: chatId, message_id: statusMsg.message_id });
        return;
      }
      const audioBuffer = await downloadBuffer(streamUrl);
      if (!audioBuffer) {
        await bot.editMessageText(`Ошибка при загрузке "${track.title}".`, { chat_id: chatId, message_id: statusMsg.message_id });
        return;
      }
      await bot.deleteMessage(chatId, statusMsg.message_id).catch(() => {});
      await bot.sendAudio(chatId, audioBuffer, {
        title: track.title,
        performer: track.artist,
        duration: Math.floor(track.duration / 1000),
        caption: `${track.artist} — ${track.title}`,
      }, { filename: `${track.title.replace(/[^\w\s-]/g, "").trim()}.mp3`, contentType: "audio/mpeg" });

    } else if (track.source === "youtube") {
      const videoId = track.sourceData?.id;
      if (!videoId) {
        await bot.editMessageText(`Не удалось найти видео.`, { chat_id: chatId, message_id: statusMsg.message_id });
        return;
      }
      await bot.editMessageText(`Загружаю "${track.title}"... Это может занять до минуты.`, { chat_id: chatId, message_id: statusMsg.message_id });

      const filePath = await downloadYouTubeAudio(videoId);
      if (!filePath) {
        await bot.editMessageText(`Не удалось скачать аудио для "${track.title}".`, { chat_id: chatId, message_id: statusMsg.message_id });
        return;
      }
      try {
        await bot.deleteMessage(chatId, statusMsg.message_id).catch(() => {});
        const audioStream = fs.createReadStream(filePath);
        await bot.sendAudio(chatId, audioStream as any, {
          title: track.title,
          performer: track.artist,
          duration: Math.floor(track.duration / 1000),
          caption: `${track.artist} — ${track.title}`,
        }, { filename: `${track.title.replace(/[^\w\s-]/g, "").trim()}.mp3`, contentType: "audio/mpeg" });
      } finally {
        fs.unlink(filePath, () => {});
      }

    } else if (track.source === "apple") {
      const previewUrl = track.sourceData?.previewUrl;
      if (!previewUrl) {
        await bot.editMessageText(`Превью недоступно для "${track.title}".`, { chat_id: chatId, message_id: statusMsg.message_id });
        return;
      }
      const audioBuffer = await downloadBuffer(previewUrl);
      if (!audioBuffer) {
        await bot.editMessageText(`Ошибка при загрузке превью "${track.title}".`, { chat_id: chatId, message_id: statusMsg.message_id });
        return;
      }
      await bot.deleteMessage(chatId, statusMsg.message_id).catch(() => {});
      await bot.sendAudio(chatId, audioBuffer, {
        title: track.title,
        performer: track.artist,
        duration: 30,
        caption: `${track.artist} — ${track.title} (превью 30 сек)`,
      }, { filename: `${track.title.replace(/[^\w\s-]/g, "").trim()}_preview.m4a`, contentType: "audio/mp4" });
    }
  } catch (err: any) {
    log(`Send audio error: ${err.message}`, "bot");
    await bot.editMessageText(
      `Произошла ошибка при отправке аудио. Попробуй ещё раз.`,
      { chat_id: chatId, message_id: statusMsg.message_id }
    ).catch(() => {});
  }
}

async function performSearch(bot: TelegramBot, chatId: number, query: string, service: ServiceType, limit = 5) {
  stats.totalSearches++;
  const serviceLabel = getServiceLabel(service);
  const loadingMsg = await bot.sendMessage(chatId, `Ищу "${query}" в ${serviceLabel}...`);

  try {
    let tracks: TrackResult[];
    switch (service) {
      case "soundcloud": tracks = await searchSoundCloud(query, limit); break;
      case "youtube": tracks = await searchYouTube(query, limit); break;
      case "apple": tracks = await searchAppleMusic(query, limit); break;
    }

    if (tracks.length === 0) {
      await bot.editMessageText(
        `По запросу "${query}" в ${serviceLabel} ничего не найдено.`,
        { chat_id: chatId, message_id: loadingMsg.message_id }
      );
      return;
    }

    const cacheKey = `s${++cacheCounter}`;
    searchCache.set(cacheKey, tracks);
    setTimeout(() => searchCache.delete(cacheKey), 10 * 60 * 1000);

    let resultText = `*${escapeMarkdown(serviceLabel)} \\- "${escapeMarkdown(query)}"*\n` +
      `Нажми на трек, чтобы получить аудио:\n\n`;

    tracks.forEach((track, i) => {
      const title = escapeMarkdown(track.title || "Без названия");
      const artist = escapeMarkdown(track.artist || "Неизвестный");
      const duration = formatDuration(track.duration);
      resultText += `*${i + 1}\\.* ${title}\n      ${artist} \\| ${escapeMarkdown(duration)}\n\n`;
    });

    if (service === "apple") {
      resultText += `_Доступны превью 30 секунд_\n`;
    }

    const inlineKeyboard: TelegramBot.InlineKeyboardButton[][] = [];
    tracks.forEach((track, i) => {
      const label = `${track.title.substring(0, 35)}${track.title.length > 35 ? "..." : ""} — ${formatDuration(track.duration)}`;
      inlineKeyboard.push([{ text: `${i + 1}. ${label}`, callback_data: `dl:${cacheKey}:${i}` }]);
    });

    if (limit <= 5) {
      inlineKeyboard.push([{ text: "Показать больше", callback_data: `more:${service}:${query}` }]);
    }

    await bot.editMessageText(resultText, {
      chat_id: chatId,
      message_id: loadingMsg.message_id,
      parse_mode: "MarkdownV2",
      disable_web_page_preview: true,
      reply_markup: { inline_keyboard: inlineKeyboard },
    });
  } catch (err: any) {
    log(`Search error (${service}): ${err.message}`, "bot");
    await bot.editMessageText(
      `Произошла ошибка при поиске в ${serviceLabel}. Попробуй позже.`,
      { chat_id: chatId, message_id: loadingMsg.message_id }
    );
  }
}
