// A request's person of contact is kept as one line of its special instructions, written the same way the server writes it for Send gift.
const LINE = /^Contact person: (.+?)(?:, (\+?\d{8,15}))?$/;

export function contactLine(name: string, mobile: string): string {
  return name.trim() ? `Contact person: ${name.trim()}${mobile ? `, ${mobile}` : ""}` : "";
}

/** The saved text back as the typed instructions and the contact, so a draft reopens with both in their own boxes. */
export function splitContact(text: string): { instructions: string; name: string; mobile: string } {
  const lines = text.split("\n");
  for (let i = lines.length - 1; i >= 0; i -= 1) {
    const found = LINE.exec(lines[i].trim());
    if (found) return { instructions: lines.filter((_, at) => at !== i).join("\n").trim(), name: found[1], mobile: found[2] ?? "" };
  }
  return { instructions: text, name: "", mobile: "" };
}
