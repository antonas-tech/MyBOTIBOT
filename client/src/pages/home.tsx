import { useQuery } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Bot, Music, Users, Search, Clock, ExternalLink, Send, Headphones } from "lucide-react";
import { SiTelegram, SiSoundcloud } from "react-icons/si";
import { Button } from "@/components/ui/button";

interface BotStatus {
  isRunning: boolean;
  startedAt: string;
  totalSearches: number;
  totalUsers: number;
  botUsername: string | null;
  uptimeSeconds: number;
}

function formatUptime(seconds: number): string {
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  const secs = seconds % 60;

  const parts: string[] = [];
  if (days > 0) parts.push(`${days}д`);
  if (hours > 0) parts.push(`${hours}ч`);
  if (minutes > 0) parts.push(`${minutes}м`);
  parts.push(`${secs}с`);
  return parts.join(" ");
}

export default function Home() {
  const { data: status, isLoading } = useQuery<BotStatus>({
    queryKey: ["/api/bot/status"],
    refetchInterval: 5000,
  });

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-4xl mx-auto px-4 py-8 sm:py-12">
        <header className="text-center mb-10">
          <div className="flex items-center justify-center gap-3 mb-4">
            <div className="p-3 rounded-md bg-[#FF5500]/10 dark:bg-[#FF5500]/20">
              <Headphones className="w-8 h-8 text-[#FF5500]" />
            </div>
            <h1 className="text-3xl sm:text-4xl font-bold tracking-tight">
              SoundCloud Search Bot
            </h1>
          </div>
          <p className="text-muted-foreground text-lg max-w-xl mx-auto">
            Telegram-бот для поиска музыки на SoundCloud. Отправь название песни — получи ссылку.
          </p>
        </header>

        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 mb-8">
          <Card data-testid="card-status">
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Статус</CardTitle>
              <Bot className="w-4 h-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="h-6 w-20 bg-muted animate-pulse rounded-md" />
              ) : (
                <Badge
                  variant={status?.isRunning ? "default" : "destructive"}
                  data-testid="badge-status"
                >
                  {status?.isRunning ? "Online" : "Offline"}
                </Badge>
              )}
            </CardContent>
          </Card>

          <Card data-testid="card-searches">
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Поисков</CardTitle>
              <Search className="w-4 h-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="h-8 w-12 bg-muted animate-pulse rounded-md" />
              ) : (
                <p className="text-2xl font-bold" data-testid="text-searches">
                  {status?.totalSearches ?? 0}
                </p>
              )}
            </CardContent>
          </Card>

          <Card data-testid="card-users">
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Пользователей</CardTitle>
              <Users className="w-4 h-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="h-8 w-12 bg-muted animate-pulse rounded-md" />
              ) : (
                <p className="text-2xl font-bold" data-testid="text-users">
                  {status?.totalUsers ?? 0}
                </p>
              )}
            </CardContent>
          </Card>

          <Card data-testid="card-uptime">
            <CardHeader className="flex flex-row items-center justify-between gap-2 space-y-0 pb-2">
              <CardTitle className="text-sm font-medium text-muted-foreground">Аптайм</CardTitle>
              <Clock className="w-4 h-4 text-muted-foreground" />
            </CardHeader>
            <CardContent>
              {isLoading ? (
                <div className="h-8 w-24 bg-muted animate-pulse rounded-md" />
              ) : (
                <p className="text-2xl font-bold" data-testid="text-uptime">
                  {status ? formatUptime(status.uptimeSeconds) : "—"}
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        {status?.botUsername && (
          <Card className="mb-8" data-testid="card-open-bot">
            <CardContent className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-6">
              <div className="flex items-center gap-3">
                <SiTelegram className="w-10 h-10 text-[#26A5E4]" />
                <div>
                  <p className="font-semibold text-lg">@{status.botUsername}</p>
                  <p className="text-sm text-muted-foreground">Telegram Bot</p>
                </div>
              </div>
              <a
                href={`https://t.me/${status.botUsername}`}
                target="_blank"
                rel="noopener noreferrer"
              >
                <Button data-testid="button-open-bot">
                  <Send className="w-4 h-4 mr-2" />
                  Открыть бота
                </Button>
              </a>
            </CardContent>
          </Card>
        )}

        <Card data-testid="card-how-to-use">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Music className="w-5 h-5" />
              Как пользоваться
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-6 sm:grid-cols-3">
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-center w-10 h-10 rounded-md bg-[#26A5E4]/10 dark:bg-[#26A5E4]/20">
                  <span className="text-lg font-bold text-[#26A5E4]">1</span>
                </div>
                <h3 className="font-semibold">Открой бота</h3>
                <p className="text-sm text-muted-foreground">
                  Найди бота в Telegram по ссылке выше или в поиске
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-center w-10 h-10 rounded-md bg-[#FF5500]/10 dark:bg-[#FF5500]/20">
                  <span className="text-lg font-bold text-[#FF5500]">2</span>
                </div>
                <h3 className="font-semibold">Отправь запрос</h3>
                <p className="text-sm text-muted-foreground">
                  Напиши название песни, исполнителя или альбома
                </p>
              </div>
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-center w-10 h-10 rounded-md bg-green-500/10 dark:bg-green-500/20">
                  <span className="text-lg font-bold text-green-600 dark:text-green-400">3</span>
                </div>
                <h3 className="font-semibold">Слушай музыку</h3>
                <p className="text-sm text-muted-foreground">
                  Получи ссылки на треки и слушай прямо в SoundCloud
                </p>
              </div>
            </div>
          </CardContent>
        </Card>

        <Card className="mt-4" data-testid="card-commands">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <SiSoundcloud className="w-5 h-5 text-[#FF5500]" />
              Команды бота
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div className="flex items-start gap-3 p-3 rounded-md bg-muted/50">
                <code className="text-sm font-mono text-foreground bg-muted px-2 py-0.5 rounded-md whitespace-nowrap">/start</code>
                <span className="text-sm text-muted-foreground">Начать работу с ботом</span>
              </div>
              <div className="flex items-start gap-3 p-3 rounded-md bg-muted/50">
                <code className="text-sm font-mono text-foreground bg-muted px-2 py-0.5 rounded-md whitespace-nowrap">/search</code>
                <span className="text-sm text-muted-foreground">Поиск трека по названию, например: /search Radiohead Creep</span>
              </div>
              <div className="flex items-start gap-3 p-3 rounded-md bg-muted/50">
                <code className="text-sm font-mono text-foreground bg-muted px-2 py-0.5 rounded-md whitespace-nowrap">/help</code>
                <span className="text-sm text-muted-foreground">Показать справку по командам</span>
              </div>
              <div className="flex items-start gap-3 p-3 rounded-md bg-muted/50">
                <code className="text-sm font-mono text-foreground bg-muted px-2 py-0.5 rounded-md whitespace-nowrap">текст</code>
                <span className="text-sm text-muted-foreground">Просто отправь текст — бот автоматически выполнит поиск</span>
              </div>
            </div>
          </CardContent>
        </Card>

        <footer className="mt-8 text-center">
          <p className="text-xs text-muted-foreground">
            Powered by SoundCloud API & Telegram Bot API
          </p>
        </footer>
      </div>
    </div>
  );
}
