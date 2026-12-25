/** Markdown imported as text: `import text from './file.md' with { loader: 'text' }`. */
declare module '*.md' {
  const text: string;
  export default text;
}
