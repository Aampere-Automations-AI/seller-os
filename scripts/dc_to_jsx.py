"""Convert a Claude Design .dc.html artboard into a React client component.

Usage: python3 scripts/dc_to_jsx.py design/Home.dc.html components/Home.jsx HomeView [--link Main.dc.html=/wall]

The template (inside <x-dc>) becomes JSX, the <helmet> styles become a <style> block,
and the logic script (class Component extends DCLogic) is kept as-is and driven by lib/dc.js.
"""
import html, json, re, sys

src, out, name = sys.argv[1], sys.argv[2], sys.argv[3]
links = {}
for a in sys.argv[4:]:
    if a.startswith('--link'):
        continue
    if '=' in a:
        k, v = a.split('=', 1); links[k] = v

text = open(src, encoding='utf-8').read()
tpl = text[text.index('<x-dc>') + 6: text.index('</x-dc>')]
m = re.search(r'<helmet>\s*<style>(.*?)</style>\s*</helmet>', tpl, re.S)
css = m.group(1).strip() if m else ''
tpl = tpl[:m.start()] + tpl[m.end():] if m else tpl
sm = re.search(r"<script type=\"text/x-dc\" data-dc-script data-props='(.*?)'>(.*?)</script>", text, re.S)
props = json.loads(sm.group(1)); logic = sm.group(2).strip('\n')
defaults = {k: v['default'] for k, v in props.items() if not k.startswith('$') and 'default' in v}

VOID = {'input', 'br', 'img', 'meta', 'link', 'hr'}
ATTR_MAP = {'class': 'className', 'for': 'htmlFor', 'tabindex': 'tabIndex', 'autocomplete': 'autoComplete',
            'readonly': 'readOnly', 'maxlength': 'maxLength', 'colspan': 'colSpan', 'rowspan': 'rowSpan'}
tok_re = re.compile(r'<!--.*?-->|<(/?)([a-zA-Z][\w-]*)((?:\s+[^\s=/>]+(?:\s*=\s*(?:"[^"]*"|\'[^\']*\'))?)*)\s*(/?)>', re.S)
attr_re = re.compile(r'([^\s=/>]+)(?:\s*=\s*(?:"([^"]*)"|\'([^\']*)\'))?')
look_re = re.compile(r'\{\{\s*([^}]+?)\s*\}\}')

def camel(s):
    return re.sub(r'-([a-z])', lambda m: m.group(1).upper(), s)

def expr(path, scope):
    parts = path.strip().split('.')
    if not re.fullmatch(r'[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)*', path.strip()):
        raise ValueError('unsupported lookup: ' + path)
    head = parts[0] if parts[0] in scope else 'v?.' + parts[0]
    return head + ''.join('?.' + p for p in parts[1:])

def interp(value, scope):
    """attribute or style value -> JS expression"""
    value = html.unescape(value)
    full = look_re.fullmatch(value.strip())
    if full:
        return expr(full.group(1), scope)
    if not look_re.search(value):
        return json.dumps(value)
    out_, last = '`', 0
    for mm in look_re.finditer(value):
        out_ += value[last:mm.start()].replace('\\', '\\\\').replace('`', '\\`').replace('${', '\\${')
        out_ += '${' + expr(mm.group(1), scope) + '}'
        last = mm.end()
    out_ += value[last:].replace('\\', '\\\\').replace('`', '\\`').replace('${', '\\${') + '`'
    return out_

def style_obj(value, scope):
    items = []
    for decl in value.split(';'):
        if ':' not in decl.strip():
            continue
        k, v = decl.split(':', 1)
        k = k.strip(); v = v.strip()
        key = json.dumps(k) if k.startswith('--') else camel(k)
        items.append(f'{key}: {interp(v, scope)}')
    return '{{ ' + ', '.join(items) + ' }}'

def attrs_jsx(raw, scope):
    res, special = [], {}
    for mm in attr_re.finditer(raw):
        k = mm.group(1); val = mm.group(2) if mm.group(2) is not None else mm.group(3)
        if k.startswith('hint-'):
            continue
        special[k] = val
        if k == 'style':
            res.append('style=' + style_obj(val, scope)); continue
        jk = ATTR_MAP.get(k, k if (k.startswith('aria-') or k.startswith('data-') or k.startswith('on')) else camel(k))
        if val is None:
            res.append(jk); continue
        if k == 'href' and val in links:
            val = links[val]
        e = interp(val, scope)
        res.append(f'{jk}={{{e}}}')
    return res, special

def text_jsx(t, scope):
    t = html.unescape(t)
    if not t.strip():
        return ['{" "}'] if t else []
    t = re.sub(r'\s+', ' ', t)
    parts, last = [], 0
    for mm in look_re.finditer(t):
        if mm.start() > last:
            parts.append('{' + json.dumps(t[last:mm.start()]) + '}')
        parts.append('{' + expr(mm.group(1), scope) + '}')
        last = mm.end()
    if last < len(t):
        parts.append('{' + json.dumps(t[last:]) + '}')
    return parts

# build JSX
outp, stack, scope_stack = [], [], [[]]
pos = 0
counter = [0]
for mm in tok_re.finditer(tpl):
    outp += text_jsx(tpl[pos:mm.start()], scope_stack[-1]); pos = mm.end()
    tok = mm.group(0)
    if tok.startswith('<!--'):
        continue
    closing, tag, raw, selfc = mm.group(1), mm.group(2), mm.group(3) or '', mm.group(4)
    scope = scope_stack[-1]
    if closing:
        top = stack.pop()
        assert top == tag, f'mismatch {top} vs {tag}'
        if tag == 'sc-for':
            outp.append('</React.Fragment>))}'); scope_stack.pop()
        elif tag == 'sc-if':
            outp.append('</>) : null}')
        else:
            outp.append(f'</{tag}>')
        continue
    if tag == 'sc-for':
        _, sp = attrs_jsx(raw, scope)
        lst = look_re.fullmatch(sp['list'].strip()).group(1); var = sp['as']; idx = f'{var}__i'
        outp.append(f'{{({expr(lst, scope)} || []).map(({var}, {idx}) => (<React.Fragment key={{{idx}}}>')
        stack.append(tag); scope_stack.append(scope + [var]); continue
    if tag == 'sc-if':
        _, sp = attrs_jsx(raw, scope)
        cond = look_re.fullmatch(sp['value'].strip()).group(1)
        outp.append(f'{{{expr(cond, scope)} ? (<>'); stack.append(tag); continue
    a, _ = attrs_jsx(raw, scope)
    if tag in VOID or selfc:
        outp.append(f'<{tag} {" ".join(a)} />'); continue
    outp.append(f'<{tag}{(" " + " ".join(a)) if a else ""}>'); stack.append(tag)
outp += text_jsx(tpl[pos:], scope_stack[-1])
assert not stack, stack

# trim leading/trailing whitespace nodes
while outp and outp[0] == '{" "}': outp.pop(0)
while outp and outp[-1] == '{" "}': outp.pop()
jsx = '\n'.join(outp)
css_js = json.dumps(css)
body = f"""'use client';
// GENERATED by scripts/dc_to_jsx.py from {src.split('/')[-1]}. Edit the design file and regenerate,
// or edit this file directly once the design is retired. See README.md.
import React from 'react';
import {{ DCLogic, useDC }} from '../lib/dc';

const CSS = {css_js};
const DEFAULTS = {json.dumps(defaults)};

{logic}

export default function {name}(props) {{
  const v = useDC(Component, {{ ...DEFAULTS, ...props }});
  return (
    <>
      <style dangerouslySetInnerHTML={{{{ __html: CSS }}}} />
{jsx}
    </>
  );
}}
"""
open(out, 'w', encoding='utf-8').write(body)
print('wrote', out, len(body), 'chars; defaults', defaults)
