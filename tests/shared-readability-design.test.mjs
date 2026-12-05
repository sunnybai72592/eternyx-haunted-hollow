import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = path => readFileSync(new URL("../" + path, import.meta.url), "utf8");
test("shared text uses readable type hierarchy without pulsing headings", () => {
  const text = read("src/components/ui/responsive-text.tsx");
  assert.match(text, /--eternyx-type-display/);
  assert.match(text, /body: 'text-base leading-relaxed'/);
  assert.match(text, /caption: 'text-sm leading-relaxed text-muted-foreground'/);
  assert.match(text, /code: 'text-sm font-mono/);
  assert.doesNotMatch(text, /animate-|text-transparent/);
});
test("default form controls use readable text and larger targets", () => {
  const input = read("src/components/ui/input.tsx");
  const textarea = read("src/components/ui/textarea.tsx");
  assert.match(input, /h-11 w-full min-w-0/);
  assert.match(input, /text-base/);
  assert.doesNotMatch(input, /md:text-sm/);
  assert.match(textarea, /min-h-\[(?:96|112)px\]/);
  assert.match(textarea, /text-base leading-relaxed/);
  assert.match(read("src/components/ui/label.tsx"), /leading-normal/);
});
test("public enquiry labels are associated with controls and toast presentation is semantic", () => {
  const contact = read("src/pages/Contact.tsx");
  for (const field of ["name","email","phone","company","service","subject","message"]) {
    assert.ok(contact.includes('htmlFor="contact-' + field + '"'));
    assert.ok(contact.includes('id="contact-' + field + '"'));
  }
  assert.match(contact, /onSubmit=\{handleSubmit\}/);
  assert.match(read("src/App.tsx"), /<Sonner theme="dark" \/>/);
  assert.match(read("src/components/ui/sonner.tsx"), /text-muted-foreground/);
});
