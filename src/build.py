# src/main.js + src/ui.js + src/pressing.js + sprites -> real-vinyl.js
import re, base64, os
here = os.path.dirname(os.path.abspath(__file__))
src = here
ui = open(src + '/ui.js', encoding='utf-8').read()
ui = re.sub(r'@@(.+?)@@', lambda m: 'data:image/webp;base64,' + base64.b64encode(open(src + '/' + m[1], 'rb').read()).decode(), ui)
out = open(src + '/main.js', encoding='utf-8').read().replace('/*@@ui.js@@*/', ui)
out = out.replace('/*@@pressing.js@@*/', open(src + '/pressing.js', encoding='utf-8').read())
open(os.path.join(here, '..', 'real-vinyl.js'), 'w', encoding='utf-8', newline='\n').write(out)
print(len(out))
