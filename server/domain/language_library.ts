// SPDX-FileCopyrightText: 2026 Applied Policy Systems LLC
// SPDX-License-Identifier: LicenseRef-Proprietary

/**
 * @file A pick-list of language codes and names for the State to choose letter languages from. Names only: no tagline, notice or fair hearing wording is held here, because required wording comes from the State's approved notices.
 * @module domain/language_library
 * @see X-11.1
 * @remarks
 * Data handled: none; fixed list of language names.
 * Access: none; read-only reference.
 */
export const LANGUAGE_LIBRARY: readonly {
  code: string;
  name: string;
  native: string;
}[] = [
  { code: "en", name: "English", native: "English" },
  { code: "es", name: "Spanish", native: "Español" },
  { code: "zh-Hans", name: "Chinese (Simplified)", native: "简体中文" },
  { code: "zh-Hant", name: "Chinese (Traditional)", native: "繁體中文" },
  { code: "vi", name: "Vietnamese", native: "Tiếng Việt" },
  { code: "ko", name: "Korean", native: "한국어" },
  { code: "tl", name: "Tagalog", native: "Tagalog" },
  { code: "fr", name: "French", native: "Français" },
  { code: "ht", name: "Haitian Creole", native: "Kreyòl Ayisyen" },
  { code: "ar", name: "Arabic", native: "العربية" },
  { code: "ru", name: "Russian", native: "Русский" },
  { code: "pt", name: "Portuguese", native: "Português" },
  { code: "de", name: "German", native: "Deutsch" },
  { code: "hi", name: "Hindi", native: "हिन्दी" },
  { code: "pl", name: "Polish", native: "Polski" },
  { code: "it", name: "Italian", native: "Italiano" },
  { code: "bn", name: "Bengali", native: "বাংলা" },
  { code: "ur", name: "Urdu", native: "اردو" },
  { code: "fa", name: "Persian", native: "فارسی" },
  { code: "so", name: "Somali", native: "Soomaali" },
  { code: "am", name: "Amharic", native: "አማርኛ" },
  { code: "ne", name: "Nepali", native: "नेपाली" },
  { code: "my", name: "Burmese", native: "မြန်မာ" },
  { code: "sw", name: "Swahili", native: "Kiswahili" },
  { code: "gu", name: "Gujarati", native: "ગુજરાતી" },
  { code: "pa", name: "Punjabi", native: "ਪੰਜਾਬੀ" },
  { code: "ja", name: "Japanese", native: "日本語" },
  { code: "uk", name: "Ukrainian", native: "Українська" },
];
