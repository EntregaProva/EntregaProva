import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ComponentRef, type ReactNode } from "react";
import { AccessibilityInfo, Platform, useColorScheme, View } from "react-native";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { createPreferenceStorage, defaults, type DisplayPreferences } from "./accessibility";
import { resolveTheme, type AccessibilityTheme } from "./accessibility-theme";

type AccessibilityTarget = ComponentRef<typeof View>;

type Context = {
  preferences: DisplayPreferences;
  readPreferences: () => DisplayPreferences;
  change: (patch: Partial<DisplayPreferences>) => void;
  theme: AccessibilityTheme;
  ready: boolean;
  reduceMotion: boolean;
  settingsOpen: boolean;
  openSettings: (trigger: AccessibilityTarget | null) => void;
  closeSettings: () => void;
  restoreSettingsFocus: () => void;
};

const AccessibilityContext = createContext<Context | null>(null);
const storage = createPreferenceStorage(AsyncStorage);

function useSystemAccessibility() {
  const [moreContrast, setMoreContrast] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(true);

  useEffect(() => {
    if (Platform.OS === "web") {
      if (typeof window === "undefined" || typeof window.matchMedia !== "function") return;
      const contrast = window.matchMedia("(prefers-contrast: more)");
      const motion = window.matchMedia("(prefers-reduced-motion: reduce)");
      const update = () => {
        setMoreContrast(contrast.matches);
        setReduceMotion(motion.matches);
      };
      update();
      contrast.addEventListener("change", update);
      motion.addEventListener("change", update);
      return () => {
        contrast.removeEventListener("change", update);
        motion.removeEventListener("change", update);
      };
    }

    const ios = Platform.OS === "ios";
    let active = true;
    let motionChanged = false;
    let contrastChanged = false;
    const motionSubscription = AccessibilityInfo.addEventListener("reduceMotionChanged", value => {
      motionChanged = true;
      setReduceMotion(value);
    });
    const contrastSubscription = AccessibilityInfo.addEventListener(
      ios ? "darkerSystemColorsChanged" : "highTextContrastChanged", value => {
        contrastChanged = true;
        setMoreContrast(value);
      },
    );
    void AccessibilityInfo.isReduceMotionEnabled().then(value => {
      if (active && !motionChanged) setReduceMotion(value);
    }).catch(() => undefined);
    void (ios ? AccessibilityInfo.isDarkerSystemColorsEnabled() : AccessibilityInfo.isHighTextContrastEnabled())
      .then(value => { if (active && !contrastChanged) setMoreContrast(value); }).catch(() => undefined);

    return () => {
      active = false;
      motionSubscription.remove();
      contrastSubscription.remove();
    };
  }, []);

  return { moreContrast, reduceMotion };
}

export function AccessibilityProvider({ children }: { children: ReactNode }) {
  const [preferences, setPreferences] = useState(defaults);
  const current = useRef(defaults);
  const [ready, setReady] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const trigger = useRef<AccessibilityTarget | null>(null);
  const scheme = useColorScheme();
  const { moreContrast, reduceMotion } = useSystemAccessibility();

  useEffect(() => {
    let active = true;
    void storage.restore().then(value => {
      if (!active) return;
      current.current = value;
      setPreferences(value);
      setReady(true);
    });
    return () => { active = false; };
  }, []);

  const readPreferences = useCallback(() => current.current, []);
  const change = useCallback((patch: Partial<DisplayPreferences>) => {
    const value = { ...current.current, ...patch };
    current.current = value;
    setPreferences(value);
    void storage.save(value);
  }, []);

  const theme = useMemo(() => resolveTheme(preferences, scheme, moreContrast), [preferences, scheme, moreContrast]);
  const openSettings = useCallback((source: AccessibilityTarget | null) => {
    trigger.current = source;
    setSettingsOpen(true);
  }, []);
  const closeSettings = useCallback(() => setSettingsOpen(false), []);
  const restoreSettingsFocus = useCallback(() => {
    const source = trigger.current;
    trigger.current = null;
    if (!source) return;
    if (Platform.OS === "web") source.focus();
    else AccessibilityInfo.sendAccessibilityEvent(source, "focus");
  }, []);
  const value = useMemo(() => ({
    preferences, readPreferences, change, theme, ready, reduceMotion, settingsOpen, openSettings, closeSettings, restoreSettingsFocus,
  }), [preferences, readPreferences, change, theme, ready, reduceMotion, settingsOpen, openSettings, closeSettings, restoreSettingsFocus]);

  return <AccessibilityContext.Provider value={value}>{children}</AccessibilityContext.Provider>;
}

export function useAccessibility() {
  const value = useContext(AccessibilityContext);
  if (!value) throw new Error("O provedor de acessibilidade precisa envolver o aplicativo.");
  return value;
}
