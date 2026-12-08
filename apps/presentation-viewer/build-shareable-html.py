"""Embed a reviewed PDF's slides in one offline HTML using the shared viewer UI."""
import argparse,base64,html,json,re,subprocess,tempfile
from pathlib import Path

def build(pdf,output,title,width=1920):
    root=Path(__file__).resolve().parent
    with tempfile.TemporaryDirectory() as temp:
        subprocess.run(['pdftoppm','-jpeg','-jpegopt','quality=92','-scale-to',str(width),str(pdf),str(Path(temp)/'slide')],check=True)
        pages=sorted(Path(temp).glob('slide-*.jpg'),key=lambda p:int(p.stem.split('-')[-1]))
        if not pages:raise ValueError('PDF has no rendered pages')
        slides=['data:image/jpeg;base64,'+base64.b64encode(p.read_bytes()).decode() for p in pages]
    template=(root/'index.html').read_text()
    css=re.sub(r'@font-face\{[^}]*\}','',(root/'viewer.css').read_text()).replace('font-family:Stratos,Arial,sans-serif','font-family:system-ui,Arial,sans-serif')
    template=template.replace('<link rel="stylesheet" href="./viewer.css">','<style>'+css+'</style>')
    template=re.sub(r'<div class="actions">.*?</header>','</header>',template,flags=re.S)
    template=re.sub(r'<dialog id="open-dialog".*?</dialog>','',template,flags=re.S)
    logo=root.parents[1]/'scripts/pptx/assets/wordmark-black.svg'
    template=template.replace('./assets/wordmark-black.svg','data:image/svg+xml;base64,'+base64.b64encode(logo.read_bytes()).decode())
    template=template.replace('Rocket Tech · Просмотр презентаций',html.escape(title)+' · Rocket Tech').replace('id="deck-title">Просмотр презентации','id="deck-title">'+html.escape(title))
    runtime=(root/'navigation.js').read_text().replace('export ','')+'\n'+(root/'share.js').read_text()
    payload='<script id="embedded-slides" type="application/json">'+json.dumps(slides)+'</script><script>'+runtime+'</script>'
    template=template.replace('<script type="module" src="./app.js"></script>',payload)
    if re.search(r'(?:src|href)=["\x27](?!data:|#)[^"\x27]+',template):raise ValueError('External dependency in generated HTML')
    output.parent.mkdir(parents=True,exist_ok=True);output.write_text(template)
    print(f'{output}: {len(slides)} embedded slides, {output.stat().st_size} bytes')

if __name__=='__main__':
    parser=argparse.ArgumentParser(description=__doc__);parser.add_argument('pdf',type=Path);parser.add_argument('output',type=Path);parser.add_argument('--title');parser.add_argument('--width',type=int,default=1920)
    args=parser.parse_args();build(args.pdf,args.output,args.title or args.pdf.stem,args.width)
