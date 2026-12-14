"use client";

import { Moon, Sun, SunMoon } from "lucide-react";
import { useEffect, useState, useSyncExternalStore } from "react";
import {
  AUTO_THEME,
  DARK_THEME,
  THEME_COLORS,
  THEME_MODE_LABEL,
  THEME_STORAGE_KEY,
  isThemeMode,
  nextThemeMode,
  resolveTheme,
  type Theme,
  type ThemeMode,
} from "@/lib/theme";

const emptySubscribe = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

function storedMode(): ThemeMode {
  try {
    const value = localStorage.getItem(THEME_STORAGE_KEY);
    return isThemeMode(value) ? value : AUTO_THEME;
  } catch {
    return AUTO_THEME;
  }
}

function applyTheme(theme: Theme, mode: ThemeMode) {
  const root = document.documentElement;
  root.dataset.theme = theme;
  root.dataset.themeMode = mode;
  root.style.colorScheme = theme === DARK_THEME ? "dark" : "light";
  document
    .querySelector('meta[name="theme-color"]')
    ?.setAttribute("content", THEME_COLORS[theme]);
}

export function ThemeToggle() {
  // 服务端渲染 auto；客户端首帧直接读 localStorage，避免 effect 里再 setState
  const [mode, setMode] = useState<ThemeMode>(() =>
    typeof document === "undefined" ? AUTO_THEME : storedMode(),
  );
  // 水合完成前按钮仍显示服务端的 auto，避免图标/aria-label 不一致
  const hydrated = useSyncExternalStore(emptySubscribe, getClientSnapshot, getServerSnapshot);

  // 应用当前模式；auto 时每分钟和回到前台各检查一次，跨过 19:00 / 07:00 自动换
  useEffect(() => {
    applyTheme(resolveTheme(mode), mode);
    if (mode !== AUTO_THEME) return;

    const sync = () => {
      const theme = resolveTheme(AUTO_THEME);
      if (document.documentElement.dataset.theme !== theme) applyTheme(theme, AUTO_THEME);
    };
    const timer = setInterval(sync, 60_000);
    const onVisible = () => {
      if (document.visibilityState === "visible") sync();
    };
    window.addEventListener("focus", sync);
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      window.removeEventListener("focus", sync);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [mode]);

  // 多标签同步
  useEffect(() => {
    function onStorage(event: StorageEvent) {
      if (event.key !== THEME_STORAGE_KEY) return;
      const next = isThemeMode(event.newValue) ? event.newValue : AUTO_THEME;
      setMode(next);
      applyTheme(resolveTheme(next), next);
    }
    window.addEventListener("storage", onStorage);
    return () => window.removeEventListener("storage", onStorage);
  }, []);

  function toggle() {
    const next = nextThemeMode(mode);
    setMode(next);
    applyTheme(resolveTheme(next), next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // 隐私模式下 localStorage 可能不可用，本次切换仍然生效
    }
  }

  const displayMode = hydrated ? mode : AUTO_THEME;
  const label = THEME_MODE_LABEL[displayMode];
  const Icon =
    displayMode === AUTO_THEME ? SunMoon : displayMode === DARK_THEME ? Moon : Sun;

  return (
    <button
      type="button"
      className="btn btn-ghost btn-circle size-9 min-h-0 sm:size-10"
      aria-label={`主题：${label}，点击切换`}
      title={`主题：${label}`}
      onClick={toggle}
    >
      <Icon className="size-5" />
    </button>
  );
}
