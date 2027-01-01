/** Plain terminal output. Colours are left out when the output is not a terminal. */
const colour = process.stdout.isTTY && !process.env.NO_COLOR;
const wrap = (code: number) => (text: string) =>
  colour ? `\u001b[${code}m${text}\u001b[0m` : text;

export const strong = wrap(1);
export const dim = wrap(2);

export function line(text = ""): void {
  process.stdout.write(`${text}\n`);
}

let sections = 0;

/** A numbered heading, for a story with parts. */
export function heading(text: string): void {
  line();
  line(strong(`${++sections}. ${text}`));
}

/** Something that was checked and is as it should be, and where to see it. */
export function fact(text: string, link?: string): void {
  line(`   ok  ${text}`);
  if (link) line(dim(`       ${link}`));
}

export function note(text: string): void {
  line(dim(`       ${text}`));
}
