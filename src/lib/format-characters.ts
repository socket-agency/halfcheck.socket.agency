export const withoutFormatCharacters = (text: string): string => text.replace(/\p{Cf}/gu, "");
