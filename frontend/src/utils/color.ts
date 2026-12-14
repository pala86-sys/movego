/** 路線色上的文字色：黃色系路線用深色字，其餘用白字，兩者都取對比較高者。 */
const DARK_TEXT = "#0f172a";

function luminance(hex: string): number {
  const channel = (i: number) => {
    const c = parseInt(hex.slice(i, i + 2), 16) / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * channel(1) + 0.7152 * channel(3) + 0.0722 * channel(5);
}

export function contrastRatio(a: string, b: string): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

export function textColorOn(background: string): string {
  if (!/^#[0-9a-f]{6}$/i.test(background)) return "#ffffff";
  return contrastRatio(background, "#ffffff") >= contrastRatio(background, DARK_TEXT)
    ? "#ffffff"
    : DARK_TEXT;
}
