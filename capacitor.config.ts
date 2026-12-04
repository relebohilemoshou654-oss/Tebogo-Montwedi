// Capacitor native shell configuration for standalone Android (.apk / .aab) and iOS (.ipa) builds
const config = {
  appId: 'com.dopecloud.trading',
  appName: 'DOPE CLOUD TRADING',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
    iosScheme: 'https',
    allowNavigation: [
      'ais-pre-32sifoayop5j2chlro7z36-1028226050940.europe-west2.run.app',
      '*.firebaseapp.com',
      '*.googleapis.com',
      'accounts.google.com',
    ],
  },
  android: {
    backgroundColor: '#05070D',
    allowMixedContent: false,
  },
  ios: {
    backgroundColor: '#05070D',
    contentInset: 'automatic',
  },
};

export default config;
