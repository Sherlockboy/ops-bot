// Markdown files imported as text (wrangler "Text" rule).
declare module "*.md" {
  const content: string;
  export default content;
}
