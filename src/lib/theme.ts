/** 主题模式：auto 按设备本地时间自动，sage 固定浅色，dracula 固定深色 */
export const THEME_STORAGE_KEY = "theme:v2";
/** 旧 key：本次更新强制迁移到 auto，之后不再读取 */
export const LEGACY_THEME_STORAGE_KEY = "theme";
export const AUTO_THEME = "auto" as const;
export const DEFAULT_THEME = "sage" as const;
export const DARK_THEME = "dracula" as const;

export type Theme = typeof DEFAULT_THEME | typeof DARK_THEME;
export type ThemeMode = Theme | typeof AUTO_THEME;

export const THEME_COLORS: Record<Theme, string> = {
  sage: "#FFFDF9",
  dracula: "#282a36",
};

/** 自动模式的夜间时段：[19:00, 次日 07:00) 用深色，其余浅色 */
export const NIGHT_START_HOUR = 19;
export const NIGHT_END_HOUR = 7;

export const THEME_MODE_LABEL: Record<ThemeMode, string> = {
  auto: "自动",
  sage: "浅色",
  dracula: "深色",
};

export function isTheme(value: string | null): value is Theme {
  return value === DEFAULT_THEME || value === DARK_THEME;
}

export function isThemeMode(value: string | null): value is ThemeMode {
  return value === AUTO_THEME || isTheme(value);
}

/** 解析最终主题；auto 用设备本地时间判断，不依赖服务器时区 */
export function resolveTheme(mode: ThemeMode, now: Date = new Date()): Theme {
  if (mode !== AUTO_THEME) return mode;
  const hour = now.getHours();
  return hour >= NIGHT_START_HOUR || hour < NIGHT_END_HOUR ? DARK_THEME : DEFAULT_THEME;
}

/** 手动切换顺序：自动 → 浅色 → 深色 → 自动 */
export function nextThemeMode(mode: ThemeMode): ThemeMode {
  if (mode === AUTO_THEME) return DEFAULT_THEME;
  if (mode === DEFAULT_THEME) return DARK_THEME;
  return AUTO_THEME;
}
