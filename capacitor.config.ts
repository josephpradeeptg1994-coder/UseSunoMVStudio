import type { CapacitorConfig } from '@capacitor/cli';

// Private testing identity; the debug APK keeps the existing Android package ID.
const config: CapacitorConfig = {
  appId: 'com.usesuno.mvstudio',
  appName: 'EE Lyrics Engine',
  webDir: 'dist',
  bundledWebRuntime: false,
  android: {
    allowMixedContent: false,
  },
};

export default config;
