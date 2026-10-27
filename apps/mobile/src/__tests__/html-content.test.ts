import { isOpenableLink, stripUnsafeHtml } from '@/components/content/HtmlContent';

describe('lesson HTML in the WebView', () => {
  it('drops scripts, handlers and javascript links but keeps formatting', () => {
    const clean = stripUnsafeHtml('<h2>Bài 1</h2><p onclick="x()">Xin <b>chào</b></p><script>alert(1)</script><img src="a.png" onerror="alert(1)"><a href="javascript:alert(1)">x</a><a href=\'data:text/html,hi\'>y</a>');
    expect(clean).toContain('<h2>Bài 1</h2>');
    expect(clean).toContain('<b>chào</b>');
    expect(clean).not.toMatch(/script|onclick|onerror|javascript:|data:/i);
    expect(clean).toContain('href="#"');
  });

  it('removes unclosed embeds too', () => {
    expect(stripUnsafeHtml('<p>a</p><iframe src="https://www.youtube.com/embed/x"></iframe><object data="x"><embed src="y">')).toBe('<p>a</p><iframe src="https://www.youtube.com/embed/x"></iframe>');
  });

  it('opens only web and mail links outside the app', () => {
    expect(isOpenableLink('https://drive.google.com/x')).toBe(true);
    expect(isOpenableLink('mailto:gv@lms.edu.vn')).toBe(true);
    expect(isOpenableLink('intent://evil#Intent;end')).toBe(false);
    expect(isOpenableLink('tel:123')).toBe(false);
  });
});
