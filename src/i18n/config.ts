import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import en from './locales/en.json';
import hi from './locales/hi.json';
import ta from './locales/ta.json';

const savedLanguage = localStorage.getItem('preferredLanguage') || 'en';

// Language resources - other languages fallback to English
const resources = {
  en: { translation: en },
  hi: { translation: hi },
  ta: { translation: ta },
  // All other Indian languages will fallback to English
  bn: { translation: en }, // Bengali
  te: { translation: en }, // Telugu
  mr: { translation: en }, // Marathi
  gu: { translation: en }, // Gujarati
  kn: { translation: en }, // Kannada
  ml: { translation: en }, // Malayalam
  pa: { translation: en }, // Punjabi
  or: { translation: en }, // Odia
  as: { translation: en }, // Assamese
  ur: { translation: en }, // Urdu
  sa: { translation: en }, // Sanskrit
  ks: { translation: en }, // Kashmiri
  ne: { translation: en }, // Nepali
  kok: { translation: en }, // Konkani
  sd: { translation: en }, // Sindhi
  doi: { translation: en }, // Dogri
  mni: { translation: en }, // Manipuri
  mai: { translation: en }, // Maithili
  sat: { translation: en }, // Santali
  brx: { translation: en }, // Bodo
};

i18n
  .use(initReactI18next)
  .init({
    resources,
    lng: savedLanguage,
    fallbackLng: 'en',
    interpolation: {
      escapeValue: false,
    },
    // Enable fallback to English for missing keys
    returnEmptyString: false,
    returnNull: false,
  });

export default i18n;
