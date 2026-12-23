import { describe, expect, it } from "vitest";
import {
  HTML_DOCUMENT_CSP,
  buildHtmlDocument,
  markdownToHtmlFragment,
} from "./markdownHtml";
import type { SanitizedHtml } from "./sanitizeHtml";

/**
 * テスト環境(node)には DOM が無く DOMPurify を動かせないため、
 * 「無害化済み」とみなした断片を型だけ付けて渡す。実際の無害化は E2E で検証する。
 */
const asSanitized = (html: string): SanitizedHtml => html as SanitizedHtml;

describe("markdownToHtmlFragment", () => {
  it("見出し・強調・表を含むGFMをHTMLに変換する", () => {
    const html = markdownToHtmlFragment(
      "# 題名\n\n**太字** です\n\n| a | b |\n| --- | --- |\n| 1 | 2 |",
    );
    expect(html).toContain("<h1>題名</h1>");
    expect(html).toContain("<strong>太字</strong>");
    expect(html).toContain("<table>");
  });
});

describe("buildHtmlDocument", () => {
  it("無害化済み断片をスタイル込みの完全なHTML文書に包む", () => {
    const doc = buildHtmlDocument(
      asSanitized("<h1>こんにちは</h1>"),
      "テスト文書",
    );
    expect(doc).toContain("<!doctype html>");
    expect(doc).toContain("<title>テスト文書</title>");
    expect(doc).toContain("<h1>こんにちは</h1>");
    expect(doc).toContain(".markdown-body");
  });

  it("受け取った断片を加工せずそのまま埋め込む(画面のプレビューと一致させるため)", () => {
    const fragment = '<p>本文 <a href="https://example.com">リンク</a></p>';
    const doc = buildHtmlDocument(asSanitized(fragment), "t");
    expect(doc).toContain(fragment);
  });

  it("タイトル内のHTML特殊文字をエスケープする", () => {
    const doc = buildHtmlDocument(asSanitized("本文"), '<script>&"x"</script>');
    expect(doc).toContain(
      "<title>&lt;script&gt;&amp;&quot;x&quot;&lt;/script&gt;</title>",
    );
    expect(doc).not.toContain("<script>");
  });

  it("CSPを<head>内・本文より前に入れ、スクリプトとフォーム送信を禁止する", () => {
    const doc = buildHtmlDocument(asSanitized("<p>x</p>"), "t");
    const cspTag = `<meta http-equiv="Content-Security-Policy" content="${HTML_DOCUMENT_CSP}">`;
    expect(doc).toContain(cspTag);
    expect(doc.indexOf(cspTag)).toBeLessThan(doc.indexOf("<style>"));
    expect(doc.indexOf(cspTag)).toBeLessThan(doc.indexOf("<body>"));
    expect(HTML_DOCUMENT_CSP).toContain("default-src 'none'");
    expect(HTML_DOCUMENT_CSP).not.toMatch(/script-src/);
    expect(HTML_DOCUMENT_CSP).toContain("form-action 'none'");
    expect(HTML_DOCUMENT_CSP).not.toContain('"');
  });

  it("無害化していない素の文字列は型エラーになる", () => {
    // @ts-expect-error SanitizedHtml 以外(素の string)は受け付けない
    const doc = buildHtmlDocument("<p>raw</p>", "t");
    expect(doc).toContain("<p>raw</p>");
  });
});
