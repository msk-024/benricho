import DOMPurify from "dompurify";

declare const sanitizedHtmlBrand: unique symbol;

/**
 * DOMPurify で無害化済みであることを型で表した HTML 文字列。
 * 生成は sanitizeHtml() 経由に限定し、HTML を画面・ファイルへ出す関数はこの型だけを受け取る。
 *
 * @invariant 値に <script>・イベントハンドラ属性・<style>・入力フォームを含まない
 *            (例外は GFM タスクリスト由来の disabled なチェックボックスのみ)
 */
export type SanitizedHtml = string & { readonly [sanitizedHtmlBrand]: true };

/**
 * DOMPurify 既定に加えて除去するタグ。
 * - style: プレビューはアプリ本体の DOM に入るため、アプリ全体の見た目を書き換え・隠せてしまう
 * - フォーム系: 偽のログインフォーム等を表示・送信できてしまう
 * input は GFM のタスクリスト(- [ ])で使われるため、ここでは消さず後段で選別する
 */
const FORBIDDEN_TAGS = [
  "style",
  "form",
  "button",
  "textarea",
  "select",
  "option",
  "optgroup",
  "datalist",
];

/** チェックボックスとして残す input に許す属性 */
const CHECKBOX_ATTRIBUTES = new Set(["type", "checked", "disabled"]);

/**
 * input 要素のうち、チェックボックス以外を除去し、残すものは押せない状態に固定する。
 *
 * @postcondition fragment 内の input は type="checkbox" かつ disabled のみ
 */
function keepOnlyDisabledCheckboxes(fragment: DocumentFragment): void {
  for (const input of fragment.querySelectorAll("input")) {
    if (input.getAttribute("type")?.toLowerCase() !== "checkbox") {
      input.remove();
      continue;
    }
    for (const attribute of [...input.attributes]) {
      if (!CHECKBOX_ATTRIBUTES.has(attribute.name)) {
        input.removeAttribute(attribute.name);
      }
    }
    input.setAttribute("disabled", "");
  }
}

/**
 * HTML 文字列を DOMPurify で無害化する。
 *
 * @precondition ブラウザ(DOM が使える環境)で呼ぶこと
 * @postcondition 戻り値は <script>・on* 属性・javascript: URL・<style>・入力フォームを
 *                取り除いた HTML(タスクリストの disabled チェックボックスのみ残る)
 */
export function sanitizeHtml(html: string): SanitizedHtml {
  const fragment = DOMPurify.sanitize(html, {
    FORBID_TAGS: FORBIDDEN_TAGS,
    RETURN_DOM_FRAGMENT: true,
  });
  keepOnlyDisabledCheckboxes(fragment);
  const container = document.createElement("div");
  container.append(fragment);
  return container.innerHTML as SanitizedHtml;
}
