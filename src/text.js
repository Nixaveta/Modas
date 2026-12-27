import { Parser } from "htmlparser2";

// Only plain text ever reaches the reader. No embedded images or executable markup.
export function plainText(mail) {
  if (mail.text?.trim()) return mail.text;
  const output = [];
  let hidden = 0;
  const ignored = new Set(["head", "style", "script", "template", "svg"]);
  const blocks = new Set(["p", "div", "br", "li", "tr", "h1", "h2", "h3"]);
  let link = "";
  const parser = new Parser({
    onopentag(tag, attrs) {
      if (ignored.has(tag)) hidden++;
      if (hidden) return;
      if (blocks.has(tag)) output.push("\n");
      if (tag === "a" && /^https?:\/\//i.test(attrs.href)) link = attrs.href;
    },
    ontext(value) {
      if (!hidden) output.push(value.replace(/\s+/g, " "));
    },
    onclosetag(tag) {
      if (ignored.has(tag)) hidden--;
      if (hidden) return;
      if (tag === "a" && link) {
        output.push(" (" + link + ")");
        link = "";
      }
      if (blocks.has(tag)) output.push("\n");
    },
  });
  parser.end(mail.html || "");
  return output
    .join("")
    .replace(/ *\n */g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
