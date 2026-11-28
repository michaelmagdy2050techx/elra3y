import { getRequestConfig } from 'next-intl/server';

// العربي هو اللغة الوحيدة دلوقتي. الإنجليزي بعدين = ملف messages/en.json وتحديد اللغة هنا.
export const defaultLocale = 'ar';

export default getRequestConfig(async () => {
  const locale = defaultLocale;
  return {
    locale,
    messages: (await import(`../../messages/${locale}.json`)).default,
  };
});
