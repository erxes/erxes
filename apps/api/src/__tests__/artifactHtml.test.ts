import { load } from 'cheerio';
import { describe, expect, it } from 'vite-plus/test';
import { cleanArtifactHtml, publishedPage } from '~/modules/assistant/artifactHtml';

const PNG =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==';

const clean = (html: string) => {
  const cleaned = cleanArtifactHtml(html);

  if (!cleaned) throw new Error('not cleaned');

  return cleaned;
};

/** Every element and attribute the cleaned HTML holds, as a browser would read it again. */
const reread = (html: string) => {
  const $ = load(html, null, false);

  return $.root()
    .find('*')
    .toArray()
    .map((element) => ({ tag: element.name.toLowerCase(), attribs: element.attribs }));
};

const attributesOf = (html: string) => reread(html).flatMap(({ attribs }) => Object.keys(attribs));

const valuesOf = (html: string) => reread(html).flatMap(({ attribs }) => Object.values(attribs));

describe('published report HTML', () => {
  it('keeps a report as written: headings, KPIs, tables, inline SVG charts, CSS and PNG pictures', () => {
    const report = [
      '<h1>Sales</h1>',
      '<ul class="kpis"><li class="kpi"><span>Won</span><strong>12</strong></li></ul>',
      '<style>.kpi strong{color:var(--up)} .bar{background:linear-gradient(90deg,#000,#fff)}</style>',
      '<figure><svg viewBox="0 0 100 40" role="img" aria-label="Revenue">',
      '<defs><linearGradient id="g"><stop offset="0" stop-color="red"></stop></linearGradient></defs>',
      '<rect class="mark" x="0" y="10" width="40" height="30" fill="url(#g)"></rect>',
      '<path class="line" d="M0 40 L100 0"></path><text x="50" y="38" text-anchor="middle">Q3</text>',
      '<use href="#g"></use></svg><figcaption>Revenue by month</figcaption></figure>',
      '<table><caption>Top</caption><tbody><tr><th scope="col">City</th></tr><tr><td colspan="2">UB</td></tr></tbody></table>',
      `<img src="${PNG}" alt="logo" width="1" height="1">`,
      '<p style="color: red; font-weight: 600">Up <span class="up">4%</span></p>',
    ].join('');

    const cleaned = clean(report);

    expect(cleaned.removed).toEqual([]);
    expect(cleaned.html).toBe(report);
  });

  it('cuts scripts, event handlers and script links, however they are spelled', () => {
    const cleaned = clean(
      [
        '<p>Hi</p><script>alert(1)</script><SCRIPT SRC=//evil/x.js></SCRIPT>',
        '<img src="x" onerror="alert(1)"><svg onload="alert(1)"><circle r="2"></circle></svg>',
        '<p OnMouseOver="alert(1)">hover</p>',
        '<a href="javascript:alert(1)">a</a><a href=" JaVa&#x09;ScRiPt:alert(1)">b</a>',
        '<a href="&#106;avascript:alert(1)">c</a><a href="vbscript:msgbox(1)">d</a>',
        '<a href="data:text/html,<script>alert(1)</script>">e</a>',
      ].join(''),
    );

    expect(cleaned.html).not.toMatch(/script|alert|onerror|onload|onmouseover/i);
    expect(attributesOf(cleaned.html).filter((name) => name.startsWith('on'))).toEqual([]);
    expect(reread(cleaned.html).filter(({ attribs }) => attribs.href)).toEqual([]);
    expect(cleaned.removed).toEqual(
      expect.arrayContaining([
        'a <script> tag',
        'an event handler attribute',
        'a link that is not http, https or mailto',
      ]),
    );
  });

  it('opens outside links in a new tab without the referrer, and keeps links into the page', () => {
    const cleaned = clean(
      '<a href="https://erxes.io/a?b=1" target="_top" rel="opener">site</a><a href="mailto:hi@erxes.io">mail</a><a href="#total">total</a>',
    );

    expect(reread(cleaned.html).map(({ attribs }) => attribs)).toEqual([
      { href: 'https://erxes.io/a?b=1', target: '_blank', rel: 'noopener noreferrer' },
      { href: 'mailto:hi@erxes.io', target: '_blank', rel: 'noopener noreferrer' },
      { href: '#total', target: '_self' },
    ]);
  });

  it('keeps only PNG, JPEG, GIF and WebP pictures written into the page', () => {
    const cleaned = clean(
      [
        '<img src="https://tracker.example/p.png">',
        '<img src="//tracker.example/p.png">',
        '<img src="data:image/svg+xml;base64,PHN2ZyBvbmxvYWQ9YWxlcnQoMSk+">',
        '<img src="data:text/html;base64,PHNjcmlwdD4=">',
        '<img srcset="https://tracker.example/p.png 1x">',
        '<video poster="https://e/p.png" src="https://e/v.mp4"></video>',
        '<table background="https://e/bg.png"><tbody><tr><td>x</td></tr></tbody></table>',
        `<img src="${PNG}" alt="ok">`,
      ].join(''),
    );

    expect(valuesOf(cleaned.html).filter((value) => value.includes(':'))).toEqual([PNG]);
    expect(cleaned.removed).toContain('an outside resource');
  });

  it('cuts frames, objects, forms, head tags, templates and SVG animation', () => {
    const cleaned = clean(
      [
        '<iframe src="https://evil"></iframe><frameset></frameset><object data="x"></object><embed src="x">',
        '<form action="https://evil"><input name="q"><button formaction="https://e">Go</button><select></select><textarea></textarea></form>',
        '<meta http-equiv="refresh" content="0;url=https://evil"><link rel="stylesheet" href="https://e"><base href="https://evil/">',
        '<template><img src=x onerror=alert(1)></template><noscript><p>no</p></noscript>',
        '<svg><foreignObject><p>html in svg</p></foreignObject><animate attributeName="href" to="javascript:alert(1)"></animate>',
        '<set attributeName="onmouseover" to="alert(1)"></set><image href="https://e/x.png"></image></svg>',
        '<p>kept</p>',
      ].join(''),
    );

    expect(reread(cleaned.html).map(({ tag }) => tag)).toEqual(['svg', 'p']);
    expect(cleaned.removed).toEqual(
      expect.arrayContaining([
        'an embedded frame or object',
        'a form control',
        'a <link>, <meta> or <base> tag',
        'an element that runs or plays something',
      ]),
    );
  });

  it('keeps SVG references inside the page only', () => {
    const cleaned = clean(
      '<svg><use href="https://evil/sprite.svg#a"></use><use xlink:href="#ok"></use><rect fill="url(https://evil/x)" stroke="url(#g)"></rect><a xlink:href="javascript:alert(1)"><text>t</text></a></svg>',
    );

    expect(cleaned.html).toBe(
      '<svg><use></use><use xlink:href="#ok"></use><rect stroke="url(#g)"></rect><a><text>t</text></a></svg>',
    );
  });

  it('cuts CSS that loads or runs something, in style blocks and attributes', () => {
    const cleaned = clean(
      [
        '<style>@import url(https://evil/x.css);@import "//evil/y.css";@font-face{font-family:x;src:url(https://evil/f.woff)}',
        'body{color:red}.a{background:url(https://evil/p.png)}.b{width:expression(alert(1))}.c{behavior:url(x.htc)}',
        '.d{-moz-binding:url(x.xml#b)}.e{background-image:image-set("https://evil/x.png" 1x)}',
        `.f{background:url("${PNG}")}.g{background:u\\72l(https://evil/esc.png)}.h{background:url(javascript:alert(1))}</style>`,
        '<p style="background:url(//evil/x.png);color:blue">a</p>',
        '<p style="color:red} body{background:url(https://evil)">b</p>',
      ].join(''),
    );

    const css = load(cleaned.html, null, false)('style').text();

    expect(css).not.toMatch(
      /evil|expression|behavior|binding|image-set|javascript|@import|@font-face/i,
    );
    expect(css).toContain('body{color:red}');
    expect(css).toContain(PNG);
    expect(reread(cleaned.html).map(({ attribs }) => attribs.style)).toEqual([
      undefined,
      'color:blue',
      undefined,
    ]);
    expect(cleaned.removed).toEqual(['a style that loads or runs something']);
  });

  it('never lets a style block end early or text become markup', () => {
    const cleaned = clean(
      [
        '<style>p::after{content:"a<b"}</style>',
        '<style>p{color:red}</style><p>x</p></style><script>alert(1)</script>',
        '<noscript><p title="</noscript><img src=x onerror=alert(1)>"></noscript>',
        '<math><mtext><table><mglyph><style><img src=x onerror=alert(1)>',
        '<svg><style>circle{fill:red}</style><p>out</p></svg>',
        '<!-- <img src=x onerror=alert(1)> --><![CDATA[<script>]]><?xml x?>',
      ].join(''),
    );

    expect(cleaned.html).not.toMatch(/<script|onerror|alert\(1\)/i);
    expect(cleaned.html).toContain('content:"a\\3c b"');
    expect(clean(cleaned.html).html).toBe(cleaned.html);
  });

  it('closes malformed HTML and unwraps elements it does not know', () => {
    const cleaned = clean(
      '<table><tr><td>1<td>2</table><p>open <b>bold<font color=red>f</font><center>c</center><custom-el data-x="1">z</custom-el>',
    );

    // As the browser reads it: <center> closes the paragraph and the open <b> carries on.
    expect(cleaned.html).toBe(
      '<table><tbody><tr><td>1</td><td>2</td></tr></tbody></table><p>open <b>boldf</b></p><b>c</b><b>z</b>',
    );
    expect(cleaned.removed).toEqual([]);
  });

  it('wraps the page in its own document: escaped title, charset, viewport, policy and the report styles', () => {
    const page = publishedPage(
      '</title><script>alert(1)</script>',
      '<!doctype html><html><head><title>x</title></head><body><h1>Q3 [[ref:abc123]]</h1></body></html>',
    );

    const $ = load(page ?? '');

    expect(page?.startsWith('<!doctype html>')).toBe(true);
    // A screen reader picks its voice from the page's language: English unless the member's is given.
    expect($('html').attr('lang')).toBe('en');
    expect(load(publishedPage('Тайлан', '<p>Сайн уу</p>', 'mn') ?? '')('html').attr('lang')).toBe(
      'mn',
    );
    expect($('title').text()).toBe('</title><script>alert(1)</script>');
    expect($('script')).toHaveLength(0);
    expect($('meta[charset]').attr('charset')).toBe('utf-8');
    expect($('meta[name=viewport]').attr('content')).toBe('width=device-width, initial-scale=1');
    expect($('meta[http-equiv=Content-Security-Policy]').attr('content')).toMatch(
      /default-src 'none'.*script-src 'none'/,
    );
    expect($('base').attr('target')).toBe('_blank');
    expect($('style').text()).toContain('.kpi');
    expect($('body').html()?.trim()).toBe('<h1>Q3 </h1>');
  });
});
