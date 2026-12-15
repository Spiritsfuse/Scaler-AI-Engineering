const NUMBERED_LINE = /^\s*(\d{1,2})[.)]\s+\S/;

/** Returns the numbers that start a numbered line, in order. */
export const numberedLines = (text) =>
  text
    .split("\n")
    .map((line) => NUMBERED_LINE.exec(line))
    .filter(Boolean)
    .map((m) => Number(m[1]));

/** True when the text has exactly questions 1..count, each on a numbered line. */
export function hasExactQuestionCount(text, count) {
  const numbers = numberedLines(text);
  return numbers.length === count && numbers.every((n, i) => n === i + 1);
}
