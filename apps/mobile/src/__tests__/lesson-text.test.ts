import { decodeEntities, editableTextToHtml, hasRichFormatting, htmlToEditableText } from '@/lib/lesson-text';

describe('lesson content editing on the phone', () => {
  const html = '<h2>Rẽ nhánh</h2><p>Python dùng thụt lề.</p><pre><code>if diem &gt;= 8:\n    print("Giỏi")</code></pre><ul><li>break</li><li>continue</li></ul>';

  it('turns lesson HTML into readable text, decoding entities', () => {
    expect(htmlToEditableText(html)).toBe('Rẽ nhánh\n\nPython dùng thụt lề.\n\nif diem >= 8:\n    print("Giỏi")\n\n• break\n\n• continue');
    expect(decodeEntities('a &lt; b &amp;&amp; c &#39;x&#39; &#x2713;')).toBe("a < b && c 'x' ✓");
  });

  it('escapes typed characters when saving back to HTML', () => {
    expect(editableTextToHtml('a < b & c\ndòng 2\n\nđoạn 2')).toBe('<p>a &lt; b &amp; c<br/>dòng 2</p><p>đoạn 2</p>');
    expect(editableTextToHtml('   ')).toBeUndefined();
  });

  it('round-trips plain paragraphs and flags rich lessons', () => {
    const plain = '<p>Đoạn 1 &gt; 0</p><p>Đoạn 2</p>';
    expect(editableTextToHtml(htmlToEditableText(plain))).toBe(plain);
    expect(hasRichFormatting(html)).toBe(true);
    expect(hasRichFormatting(plain)).toBe(false);
  });
});
