import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';

const savedLanguage = localStorage.getItem('preferredLanguage') || 'en';

const dynamicLoaders: Record<string, () => Promise<{ default: Record<string, unknown> }>> = {
  hi: () => import('./locales/hi.json'),
  ta: () => import('./locales/ta.json'),
};

// Bundle English synchronously for fast startup; other languages load on demand or fallback to English.
const resources = {
  en: { translation: en },
  bn: { translation: en },
  te: { translation: en },
  mr: { translation: en },
  gu: { translation: en },
  kn: { translation: en },
  ml: { translation: en },
  pa: { translation: en },
  or: { translation: en },
  as: { translation: en },
  ur: { translation: en },
  sa: { translation: en },
  ks: { translation: en },
  ne: { translation: en },
  kok: { translation: en },
  sd: { translation: en },
  doi: { translation: en },
  mni: { translation: en },
  mai: { translation: en },
  sat: { translation: en },
  brx: { translation: en },
};

async function ensureLanguageLoaded(lng: string) {
  const loader = dynamicLoaders[lng];
  if (!loader || i18n.hasResourceBundle(lng, 'translation')) return;
  try {
    const mod = await loader();
    i18n.addResourceBundle(lng, 'translation', mod.default, true, true);
  } catch {
    // Keep English fallback on error
  }
}

i18n
  .use(initReactI18next)
  .init({
    resources,
    lng: savedLanguage,
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
    returnEmptyString: false,
    returnNull: false,
  });

if (savedLanguage in dynamicLoaders) {
  void ensureLanguageLoaded(savedLanguage);
}

i18n.on('languageChanged', (lng) => {
  void ensureLanguageLoaded(lng);
});

export default i18n;
