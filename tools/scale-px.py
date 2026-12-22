"""One-off migration (already applied): rewrites every pixel size in the site's CSS as calc(Npx*var(--u)), where --u is 1 on
laptops and phones and steps up on big screens and TVs (see the :root block at the top of the stylesheet), so the whole page
(type, spacing, cards, buttons) grows with the screen. Media-query breakpoints, comments, strings and url()s are left alone.
When you add new CSS, write sizes the same way: calc(14px*var(--u)).   (Running this twice would double-wrap; it refuses.)"""
import re, sys

def convert(css):
    if 'var(--u)' in css: raise SystemExit('already converted')
    masks = []
    def mask(m):
        masks.append(m.group(0)); return '\x00%d\x00' % (len(masks) - 1)
    css = re.sub(r'/\*.*?\*/', mask, css, flags=re.S)
    css = re.sub(r'url\((?:[^()"\']|"[^"]*"|\'[^\']*\')*\)', mask, css)
    css = re.sub(r'"[^"\n]*"|\'[^\'\n]*\'', mask, css)
    css = re.sub(r'@(?:media|supports|container|import)[^{;]*(?=[{;])', mask, css)
    def px(m):
        n = m.group(1)
        if float(n) == 0: return m.group(0)
        return 'calc(%spx*var(--u))' % n
    css = re.sub(r'(?<![\w#.$%-])(-?(?:\d+\.?\d*|\.\d+))px(?![\w-])', px, css)
    for i in reversed(range(len(masks))): css = css.replace('\x00%d\x00' % i, masks[i])
    return css

SCALE = """/* Screen scale: 1 on phones, tablets and laptops; steps up on big monitors and TVs so the whole page (type, spacing, cards) grows with the screen
   and always looks like the laptop layout. Every px size in this stylesheet is calc(Npx*var(--u)). Breakpoints (@media) stay in real px. */
:root{--u:1}
@media(min-width:1800px) and (min-height:1000px){:root{--u:1.25}}
@media(min-width:2300px) and (min-height:1300px){:root{--u:1.65}}
@media(min-width:3000px) and (min-height:1700px){:root{--u:2.1}}
@media(min-width:3600px) and (min-height:2000px){:root{--u:2.5}}
"""

if __name__ == '__main__':
    p = 'index.html'; s = open(p, encoding='utf-8').read()
    a = s.index('<style>') + len('<style>\n'); b = s.index('</style>')
    s = s[:a] + SCALE + convert(s[a:b]) + s[b:]
    open(p, 'w', encoding='utf-8').write(s)
    p = 'assets/3d/vetrina/river.css'; c = open(p, encoding='utf-8').read()
    open(p, 'w', encoding='utf-8').write(convert(c))
    print('done')
