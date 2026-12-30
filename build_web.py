"""Bundle the page, styles, fonts, sample projects and geometry worker. No network."""
import re,base64,json,sys
from pathlib import Path

here=Path(__file__).resolve().parent
def build(root):
    src=here/'src'
    raw=(src/'index.html').read_text(encoding='utf8')
    css=(src/'app.css').read_text(encoding='utf8')
    css=re.sub(r"url\('assets/([^']+\.woff2)'\)",lambda m:"url('data:font/woff2;base64,"+base64.b64encode((src/'assets'/m[1]).read_bytes()).decode()+"')",css)
    raw=raw.replace('<link rel="stylesheet" href="app.css">','<style>\n'+css+'\n</style>')
    names=['heritage','courtyard','gallery','apartment-c','apartment-d']
    data=[json.loads((root/'plans'/name/(name+'.roomweave.json')).read_text(encoding='utf8')) for name in names]
    def inline(m):
        js=('window.EXAMPLES='+json.dumps(data,separators=(',',':'),ensure_ascii=False)+';') if m[1]=='assets/examples.js' else (src/m[1]).read_text(encoding='utf8')
        return '<script>\n'+js.replace('</script','<\\/script')+'\n</script>'
    raw=re.sub('<script src="([^"]+)"></script>',inline,raw)
    fonts='\n'.join(q.read_text(encoding='utf8') for q in (src/'assets').glob('*.txt'))
    raw=raw.replace('</body>','<template id="font-licenses">'+fonts+'</template>\n</body>')
    (root/'index.html').write_text(raw,encoding='utf8',newline='\n')
    print(root/'index.html',len(raw))
if __name__=='__main__':build(Path(sys.argv[1]) if len(sys.argv)>1 else Path('build/site'))

