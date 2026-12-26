# src/main.js + src/makeshift.js + src/check.js + src/ui.js + sprites -> real-vinyl.js
import re, base64, os, hashlib
here = os.path.dirname(os.path.abspath(__file__))
src = here
ui = open(src + '/ui.js', encoding='utf-8').read()
ui = re.sub(r'@@(.+?)@@', lambda m: 'data:image/webp;base64,' + base64.b64encode(open(src + '/' + m[1], 'rb').read()).decode(), ui)
out = open(src + '/main.js', encoding='utf-8').read().replace('/*@@makeshift.js@@*/\n', open(src + '/makeshift.js', encoding='utf-8').read()).replace('/*@@check.js@@*/\n', open(src + '/check.js', encoding='utf-8').read()).replace('/*@@ui.js@@*/', ui)
# Which version it is, for the problem report: changes with every change
out = out.replace('@VERSION@', hashlib.sha256(out.encode()).hexdigest()[:7])
open(os.path.join(here, '..', 'real-vinyl.js'), 'w', encoding='utf-8', newline='\n').write(out)
print(len(out))
