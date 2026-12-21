export interface ParsedScheduleTime {
  hour: number;
  minute: number;
  minutes: number;
  formatted: string;
}

export const parseHHMM = (
  timeStr?: string,
  fallbackHour = 17,
  fallbackMinute = 20
): ParsedScheduleTime => {
  if (typeof timeStr === 'string') {
    const match = timeStr.trim().match(/^(\d{1,2}):(\d{1,2})$/);
    if (match) {
      const h = parseInt(match[1], 10);
      const m = parseInt(match[2], 10);
      if (h >= 0 && h <= 23 && m >= 0 && m <= 59) {
        return {
          hour: h,
          minute: m,
          minutes: h * 60 + m,
          formatted: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
        };
      }
    }
  }
  return {
    hour: fallbackHour,
    minute: fallbackMinute,
    minutes: fallbackHour * 60 + fallbackMinute,
    formatted: `${String(fallbackHour).padStart(2, '0')}:${String(fallbackMinute).padStart(2, '0')}`,
  };
};

export const getCutoffFromGames = (
  games: any[],
  code: string,
  fallbackHour = 17,
  fallbackMinute = 20
): ParsedScheduleTime => {
  const game = Array.isArray(games)
    ? games.find((g) => (g?.code || '').toLowerCase() === code.toLowerCase())
    : null;
  return parseHHMM(game?.cutoffTime, fallbackHour, fallbackMinute);
};

export const getSecondCutoffFromGames = (
  games: any[],
  code: string,
  fallbackHour = 20,
  fallbackMinute = 0
): ParsedScheduleTime => {
  const game = Array.isArray(games)
    ? games.find((g) => (g?.code || '').toLowerCase() === code.toLowerCase())
    : null;
  return parseHHMM(game?.secondCutoffTime, fallbackHour, fallbackMinute);
};

export const getDrawTimeFromGames = (
  games: any[],
  code: string,
  fallbackHour = 18,
  fallbackMinute = 15
): ParsedScheduleTime => {
  const game = Array.isArray(games)
    ? games.find((g) => (g?.code || '').toLowerCase() === code.toLowerCase())
    : null;
  const cron = game?.cronExpression;
  if (typeof cron === 'string' && !cron.startsWith('*/')) {
    const parts = cron.trim().split(/\s+/);
    if (parts.length === 5) {
      const m = parseInt(parts[0], 10);
      const h = parseInt(parts[1].split(',')[0], 10);
      if (!isNaN(h) && !isNaN(m) && h >= 0 && h <= 23 && m >= 0 && m <= 59) {
        return {
          hour: h,
          minute: m,
          minutes: h * 60 + m,
          formatted: `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`,
        };
      }
    }
  }
  return {
    hour: fallbackHour,
    minute: fallbackMinute,
    minutes: fallbackHour * 60 + fallbackMinute,
    formatted: `${String(fallbackHour).padStart(2, '0')}:${String(fallbackMinute).padStart(2, '0')}`,
  };
};
