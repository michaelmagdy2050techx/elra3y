import i18n from 'i18next';
import { initReactI18next } from 'react-i18next';
import ar from './locales/ar.json';

// اللغة العربي بس دلوقتي. الإنجليزي بعدين = ملف locales/en.json وتضيفه هنا.
void i18n.use(initReactI18next).init({
  resources: { ar: { translation: ar } },
  lng: 'ar',
  fallbackLng: 'ar',
  // نفس شكل المتغيرات في ملفات الموقع: {name}
  interpolation: { escapeValue: false, prefix: '{', suffix: '}' },
});

export default i18n;
